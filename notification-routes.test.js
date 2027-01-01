/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

function loadLib(name) {
  const file = `src/lib/${name}.ts`;
  const exports = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, { exports, console, require: (d) => { throw new Error(`Unexpected dependency ${d}`); } }, { filename: file });
  return exports;
}

const routes = loadLib("notification-routes");

// Every notification type the trusted Functions can write, discovered from source so the
// client mapping cannot silently drift from the server.
function emittedNotificationTypes() {
  const types = new Set();
  for (const entry of readdirSync("functions")) {
    if (!entry.endsWith(".js") || entry.endsWith(".test.js")) continue;
    const source = readFileSync(path.join("functions", entry), "utf8");
    for (const match of source.matchAll(/^\s+type:\s+"([a-z_]+)",\s*$/gm)) types.add(match[1]);
  }
  return [...types].sort();
}

function routeExists(href) {
  const pathname = href.split(/[?#]/)[0];
  const segments = pathname.split("/").filter(Boolean);
  const candidate = path.join("src", "app", ...segments, "page.tsx");
  return existsSync(candidate);
}

test("FD-003A: the client mapping covers every notification type emitted by the trusted Functions", () => {
  const emitted = emittedNotificationTypes();
  assert.ok(emitted.includes("new_message") && emitted.includes("booking_requested"), "source scan found the emitters");
  assert.deepEqual(emitted, [...routes.KNOWN_NOTIFICATION_TYPES].sort());
  for (const type of emitted) {
    const href = routes.notificationHref({ type, entityId: "entity-1", recipientRole: "traveler" });
    assert.ok(routeExists(href), `${type} -> ${href} must resolve to an existing App Router page`);
  }
});

test("FD-003A: notification destinations open the specific conversation, request, or booking area", () => {
  assert.equal(
    routes.notificationHref({ type: "new_message", entityId: "booking-7/x" }),
    "/account/messages",
    "a malformed entity id falls back to the inbox instead of building a broken link",
  );
  assert.equal(
    routes.notificationHref({ type: "new_message", entityId: "conv 1" }),
    "/account/messages?conversationId=conv%201",
  );
  assert.equal(
    routes.notificationHref({ type: "spot_response", entityId: "request-1" }),
    "/account/requests?requestId=request-1",
  );
  assert.equal(routes.notificationHref({ type: "booking_requested", entityId: "b1" }), "/host#booking-requests");
  assert.equal(routes.notificationHref({ type: "booking_approved", entityId: "b1" }), "/account#my-trips");
  assert.equal(routes.notificationHref({ type: "booking_declined", entityId: "b1" }), "/account#my-trips");
  assert.equal(routes.notificationHref({ type: "account_email_verified", entityId: "uid" }), "/account");
  assert.equal(routes.notificationHref({ type: "something_new", entityId: "x" }), "/account");
  assert.equal(routes.notificationHref({ type: "message", entityId: "legacy" }), "/account", "the retired type name no longer maps to a nonexistent /messages route");
});

test("FD-003A: cancellation notifications follow the recipient role", () => {
  assert.equal(
    routes.notificationHref({ type: "booking_cancelled", entityId: "b1", recipientRole: "host" }),
    "/host#booking-requests",
  );
  assert.equal(
    routes.notificationHref({ type: "booking_cancelled", entityId: "b1", recipientRole: "traveler" }),
    "/account#my-trips",
  );
  assert.equal(
    routes.notificationHref({ type: "booking_cancelled", entityId: "b1" }),
    "/account#my-trips",
    "legacy records without a role default to the traveler view",
  );
  assert.equal(
    routes.notificationHref({ type: "booking_cancelled", entityId: "b1", recipientRole: "admin" }),
    "/account#my-trips",
    "unknown roles are ignored rather than trusted",
  );
});

test("FD-003A: anchored destinations exist in the rendered pages", () => {
  const hostPage = readFileSync("src/app/host/page.tsx", "utf8");
  const tripsPanel = readFileSync("src/app/account/components/AccountTripsPanel.tsx", "utf8");
  assert.match(hostPage, /id="booking-requests"/);
  assert.match(tripsPanel, /id="my-trips"/);
});
