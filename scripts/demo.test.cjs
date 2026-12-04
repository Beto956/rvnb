/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const net = require("node:net");
const test = require("node:test");
const { demoEnvironment, assertPortFree } = require("./demo.cjs");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

function loadTypeScript(file, env, imports) {
  const source = readFileSync(path.join(__dirname, "..", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, process: { env },
    require: (name) => {
      if (Object.hasOwn(imports, name)) return imports[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

test("demo startup overrides live Firebase and Maps configuration without changing parent env", () => {
  const original = {
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "live-project",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false",
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "live-maps",
    GOOGLE_GEOCODING_API_KEY: "live-geocoding",
    GOOGLE_APPLICATION_CREDENTIALS: "credentials.json",
    FIREBASE_TOKEN: "token",
    FIREBASE_CONFIG: '{"projectId":"live-project"}',
    FIRESTORE_EMULATOR_HOST: "remote:8080",
  };
  const env = demoEnvironment(original);
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS, "true");
  assert.equal(env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, "demo-rvnb-local");
  assert.equal(env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET, "demo-rvnb-local.appspot.com");
  assert.equal(env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
  assert.equal(env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8080");
  assert.equal(env.FIREBASE_STORAGE_EMULATOR_HOST, "127.0.0.1:9199");
  assert.equal(env.FUNCTIONS_EMULATOR_HOST, "127.0.0.1:5001");
  assert.equal(env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY, "");
  assert.equal(env.GOOGLE_GEOCODING_API_KEY, "");
  for (const key of ["GOOGLE_APPLICATION_CREDENTIALS", "FIREBASE_TOKEN", "FIREBASE_CONFIG"]) {
    assert.equal(key in env, false);
  }
  assert.equal(original.NEXT_PUBLIC_FIREBASE_PROJECT_ID, "live-project");
});

test("demo startup refuses an occupied port instead of silently selecting another website", async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await assert.rejects(assertPortFree(server.address().port), /already occupied/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("map components never mount Google loaders in demo mode, even with an inherited key", () => {
  const imports = {
    react: React,
    "react/jsx-runtime": require("react/jsx-runtime"),
    "next/link": () => null,
    "@react-google-maps/api": {
      useJsApiLoader: () => { throw new Error("External Maps loader must not run"); },
    },
    "@/lib/location-privacy": {},
    "@/lib/listing-location": { hasListingCoordinates: () => true },
    "./listingsMapPanel.module.css": {},
  };
  for (const file of ["ListingsMap", "ListingsMapPanel", "HostLocationPicker"]) {
    for (const env of [
      { NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true", NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "inherited-key" },
      { NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false", NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: "" },
    ]) {
      const Component = loadTypeScript(`src/app/components/${file}.tsx`, env, imports).default;
      assert.match(renderToStaticMarkup(React.createElement(Component, {
        listings: [], onChange: () => {},
      })), /disabled in demo mode/);
    }
  }
});

test("demo geocoding returns an explicit unavailable response before any external authentication or Maps call", async () => {
  const { POST } = loadTypeScript("src/app/api/geocode/route.ts", {
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    GOOGLE_GEOCODING_API_KEY: "inherited-key",
  }, { "next/server": require("next/server") });
  const response = await POST(new Request("http://localhost:3000/api/geocode", { method: "POST" }));
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /disabled/);
});

test("demo response policy permits local emulators but not production APIs or Maps", async () => {
  const demo = loadTypeScript("next.config.ts", { NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true" }, {}).default;
  const headers = await demo.headers();
  const policy = headers[0].headers[0];
  assert.equal(policy.key, "Content-Security-Policy");
  assert.match(policy.value, /connect-src 'self' http:\/\/127\.0\.0\.1:\*/);
  assert.doesNotMatch(policy.value, /googleapis|https:|firebaseapp|google\.com/);
  const normal = loadTypeScript("next.config.ts", { NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false" }, {}).default;
  assert.equal((await normal.headers()).length, 0);
});

test("unsafe demo configurations fail before Firebase initialization", () => {
  for (const [mode, projectId] of [["production", "demo-rvnb-local"], ["development", "live-project"]]) {
    let initialized = false;
    assert.throws(() => loadTypeScript("src/lib/firebase.ts", {
      NODE_ENV: mode,
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
    }, {
      "firebase/app": { initializeApp: () => { initialized = true; } },
      "firebase/firestore": {},
      "firebase/auth": {},
      "firebase/storage": {},
      "firebase/functions": {},
    }), /Refusing Firebase initialization/);
    assert.equal(initialized, false);
  }
});
