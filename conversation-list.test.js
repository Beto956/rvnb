/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

// A recording stand-in for firebase/firestore so the query shape can be asserted without an emulator.
function loadConversationList() {
  const calls = [];
  const firestore = {
    collection: (db, name) => ({ kind: "collection", db, name }),
    doc: (db, collectionName, id) => ({ kind: "document", db, collectionName, id }),
    where: (field, op, value) => ({ kind: "where", field, op, value }),
    orderBy: (field, direction) => ({ kind: "orderBy", field, direction }),
    limit: (count) => ({ kind: "limit", count }),
    query: (source, ...constraints) => ({ kind: "query", source, constraints }),
    getDocs: async (built) => {
      calls.push(built);
      return firestore.__results.shift();
    },
    getDoc: async (reference) => {
      firestore.__directReads.push(reference);
      return firestore.__directResult;
    },
    __results: [],
    __directReads: [],
    __directResult: null,
  };
  const exports = {};
  const file = "src/lib/conversation-list.ts";
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, {
    exports,
    console,
    require: (specifier) => {
      if (specifier === "firebase/firestore") return firestore;
      throw new Error(`Unexpected dependency ${specifier}`);
    },
  }, { filename: file });
  return { ...exports, firestore, calls };
}

function snapshot(docs) {
  return { size: docs.length, docs: docs.map(([id, data]) => ({ id, data: () => data })) };
}

const millis = (value) => ({ toMillis: () => value });
const plain = (value) => JSON.parse(JSON.stringify(value));
const ids = (items) => plain(items.map((item) => item.id));

test("FD-003C: both role queries order newest-first before the limit is applied", () => {
  const { conversationRoleQueries, firestore } = loadConversationList();
  const [guestQuery, hostQuery] = conversationRoleQueries("db", "user-1", 50);
  for (const [built, field] of [[guestQuery, "guestId"], [hostQuery, "hostId"]]) {
    assert.equal(built.source.name, "conversations");
    assert.deepEqual(plain(built.constraints.map((c) => c.kind)), ["where", "orderBy", "limit"]);
    assert.deepEqual(plain(built.constraints[0]), { kind: "where", field, op: "==", value: "user-1" });
    assert.deepEqual(plain(built.constraints[1]), { kind: "orderBy", field: "lastMessageAt", direction: "desc" });
    assert.deepEqual(plain(built.constraints[2]), { kind: "limit", count: 50 });
  }
  assert.equal(conversationRoleQueries("db", "user-1", 0)[0].constraints[2].count, 50, "invalid page sizes fall back to the default");
  assert.equal(firestore.collection("db", "x").kind, "collection");
});

test("FD-003C: merged conversations are de-duplicated and ordered consistently across roles", () => {
  const { mergeConversations, normalizeConversation } = loadConversationList();
  const guest = [
    normalizeConversation("c-old", { guestId: "u", hostId: "h", lastMessageAt: millis(100) }),
    normalizeConversation("c-new", { guestId: "u", hostId: "h", lastMessageAt: millis(300) }),
  ];
  const host = [
    normalizeConversation("c-mid", { guestId: "g", hostId: "u", lastMessageAt: millis(200) }),
    normalizeConversation("c-old", { guestId: "u", hostId: "h", lastMessageAt: millis(100) }),
    normalizeConversation("c-tie-b", { guestId: "g", hostId: "u", lastMessageAt: millis(50) }),
    normalizeConversation("c-tie-a", { guestId: "g", hostId: "u", lastMessageAt: millis(50) }),
  ];
  assert.deepEqual(ids(mergeConversations([guest, host])), ["c-new", "c-mid", "c-old", "c-tie-a", "c-tie-b"]);
  assert.deepEqual(ids(mergeConversations([host, guest])), ["c-new", "c-mid", "c-old", "c-tie-a", "c-tie-b"]);
  const normalized = normalizeConversation("x", { contextType: "spot_response", unreadCounts: null, lastMessageAt: "bad" });
  assert.equal(normalized.contextType, "spot_response");
  assert.deepEqual(JSON.parse(JSON.stringify(normalized.unreadCounts)), {});
  assert.equal(normalized.lastMessageAt, 0);
});

test("closure: legacy conversations without lastMessageAt appear in participant lists and direct links resolve safely", async () => {
  const {
    loadConversationPage,
    loadConversationById,
    conversationRoleFallbackQueries,
    firestore,
    calls,
  } = loadConversationList();
  const legacyData = {
    guestId: "u",
    hostId: "h",
    contextType: "booking",
  };
  firestore.__results.push(
    snapshot([]),
    snapshot([]),
    snapshot([["legacy-1", legacyData]]),
    snapshot([]),
  );
  const page = await loadConversationPage("db", "u", 50);
  assert.deepEqual(ids(page.items), ["legacy-1"]);
  assert.equal(page.items[0].lastMessageAt, 0);
  assert.equal(page.hasMore, false);
  assert.equal(calls.length, 4, "ordered and fallback queries run for both participant roles");

  const fallback = conversationRoleFallbackQueries("db", "u", 50);
  assert.equal(fallback.length, 2);
  assert.ok(fallback[0].constraints.some((constraint) => constraint.kind === "where"));
  assert.ok(fallback[0].constraints.some((constraint) => constraint.kind === "limit"));

  firestore.__directResult = {
    id: "legacy-1",
    exists: () => true,
    data: () => legacyData,
  };
  const direct = await loadConversationById("db", "u", "legacy-1");
  assert.equal(direct.id, "legacy-1");
  assert.equal(direct.lastMessageAt, 0);
  assert.equal(await loadConversationById("db", "other", "legacy-1"), null, "non-participants are rejected");
  assert.equal(await loadConversationById("db", "u", "bad/id"), null, "path separators are rejected");
  assert.equal(firestore.__directReads.length, 2, "invalid IDs do not trigger document reads");
});

test("FD-003C: a user with more than one page of conversations still receives the newest and can load more", async () => {
  const { loadConversationPage, firestore, calls } = loadConversationList();
  const hostDocs = Array.from({ length: 50 }, (_, index) => [
    `host-${index}`,
    { guestId: "g", hostId: "u", lastMessageAt: millis(10_000 - index) },
  ]);
  firestore.__results.push(snapshot([["guest-newest", { guestId: "u", hostId: "h", lastMessageAt: millis(99_999) }]]));
  firestore.__results.push(snapshot(hostDocs));
  firestore.__results.push(snapshot([["guest-newest", { guestId: "u", hostId: "h", lastMessageAt: millis(99_999) }]]));
  firestore.__results.push(snapshot(hostDocs));
  const page = await loadConversationPage("db", "u", 50);
  assert.equal(calls.length, 4);
  assert.equal(page.items[0].id, "guest-newest");
  assert.equal(page.items.length, 50);
  assert.equal(page.hasMore, true, "a full host page signals that older conversations may exist");

  firestore.__results.push(snapshot([]));
  firestore.__results.push(snapshot(hostDocs.slice(0, 10)));
  firestore.__results.push(snapshot([]));
  firestore.__results.push(snapshot(hostDocs.slice(0, 10)));
  const shortPage = await loadConversationPage("db", "u", 50);
  assert.equal(shortPage.hasMore, false);
  const limitConstraint = calls.at(-1).constraints.find((constraint) => constraint.kind === "limit");
  assert.equal(limitConstraint.count, 50);
});
