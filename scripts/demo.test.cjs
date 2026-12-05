/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const net = require("node:net");
const test = require("node:test");
const {
  demoDataDirectory,
  demoEnvironment,
  resolveProjectId,
  assertPortFree,
} = require("./demo.cjs");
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

test("alternate demo projects use guarded IDs and separate snapshots from the founder demo", () => {
  const projectId = resolveProjectId({ RVNB_DEMO_PROJECT_ID: "demo-rvnb-fresh-clone" });
  const env = demoEnvironment({ RVNB_DEMO_PROJECT_ID: projectId }, projectId);
  assert.equal(env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, projectId);
  assert.equal(env.NEXT_PUBLIC_FIREBASE_APP_ID, projectId);
  assert.equal(env.GCLOUD_PROJECT, projectId);
  assert.notEqual(demoDataDirectory(projectId), demoDataDirectory("demo-rvnb-local"));
  assert.throws(() => resolveProjectId({ RVNB_DEMO_PROJECT_ID: "rvnb-production" }), /demo-prefixed/);
  assert.throws(() => demoDataDirectory("../rvnb-production"), /demo-prefixed/);
});

test("unqualified Firebase CLI commands default to the isolated demo project", () => {
  const config = JSON.parse(readFileSync(path.join(__dirname, "..", ".firebaserc"), "utf8"));
  assert.equal(config.projects.default, "demo-rvnb-local");
  assert.notEqual(config.projects.default, "rvnb-latest");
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
  const policy = headers[0].headers.find((header) => header.key === "Content-Security-Policy");
  assert.equal(policy.key, "Content-Security-Policy");
  assert.match(policy.value, /connect-src 'self' http:\/\/127\.0\.0\.1:\*/);
  assert.doesNotMatch(policy.value, /googleapis|https:|firebaseapp|google\.com/);
  assert.ok(headers[0].headers.some((header) => header.key === "X-Content-Type-Options" && header.value === "nosniff"));
  const normal = loadTypeScript("next.config.ts", { NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false" }, {}).default;
  const normalHeaders = (await normal.headers())[0].headers;
  const productionPolicy = normalHeaders.find((header) => header.key === "Content-Security-Policy");
  assert.match(productionPolicy.value, /maps\.googleapis\.com/);
  assert.match(productionPolicy.value, /firebaseapp/);
  assert.doesNotMatch(productionPolicy.value, /127\.0\.0\.1|unsafe-eval/);
  const development = loadTypeScript("next.config.ts", {
    NODE_ENV: "development",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false",
  }, {}).default;
  assert.match((await development.headers())[0].headers.find(
    (header) => header.key === "Content-Security-Policy"
  ).value, /unsafe-eval/);
  const projectId = "demo-rvnb-csp-test";
  const production = loadTypeScript("next.config.ts", {
    NODE_ENV: "production",
    NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "false",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: projectId,
  }, {}).default;
  const productionHeaders = (await production.headers())[0].headers;
  const callableProductionPolicy = productionHeaders.find((header) => header.key === "Content-Security-Policy");
  assert.ok(callableProductionPolicy.value.includes(
    `https://us-central1-${projectId}.cloudfunctions.net`
  ));
  assert.doesNotMatch(callableProductionPolicy.value, /https:\/\/\*\.cloudfunctions\.net/);
  assert.ok(productionHeaders.some((header) => header.key === "Strict-Transport-Security"));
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
