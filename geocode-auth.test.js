/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");

function loadRoute(identityResponse) {
  const source = readFileSync("src/app/api/geocode/route.ts", "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const calls = [];
  const exports = {};
  const context = {
    exports,
    require(name) {
      assert.equal(name, "next/server");
      return {
        NextResponse: {
          json(body, init = {}) {
            return { body, status: init.status ?? 200 };
          },
        },
      };
    },
    process: {
      env: {
        NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false",
        NEXT_PUBLIC_FIREBASE_API_KEY: "synthetic-api-key",
        GOOGLE_GEOCODING_API_KEY: "synthetic-geocoding-key",
      },
    },
    fetch: async (url) => {
      calls.push(String(url));
      return {
        ok: true,
        json: async () => ({ users: [identityResponse] }),
      };
    },
    URLSearchParams,
    AbortSignal,
    console,
  };
  vm.runInNewContext(compiled, context);
  return { post: exports.POST, calls };
}

test("geocoding rejects signed-in but unverified accounts before Maps access", async () => {
  const { post, calls } = loadRoute({ localId: "synthetic-user", emailVerified: false });
  const response = await post(new Request("http://localhost/api/geocode", {
    method: "POST",
    headers: { authorization: "Bearer synthetic-token", "content-type": "application/json" },
    body: JSON.stringify({ city: "Austin", state: "TX" }),
  }));
  assert.equal(response.status, 401);
  assert.deepEqual(calls, [
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=synthetic-api-key",
  ]);
});

test("geocoding rejects identities without an explicit verified-email claim", async () => {
  const { post, calls } = loadRoute({ localId: "synthetic-user" });
  const response = await post(new Request("http://localhost/api/geocode", {
    method: "POST",
    headers: { authorization: "Bearer synthetic-token", "content-type": "application/json" },
    body: JSON.stringify({ city: "Austin", state: "TX" }),
  }));
  assert.equal(response.status, 401);
  assert.equal(calls.length, 1);
});
