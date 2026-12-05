/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
const { initializeApp, deleteApp } = require("firebase/app");
const { deleteField, doc, getFirestore, serverTimestamp, writeBatch } = require("firebase/firestore");

function load(file, dependencies = {}) {
  const exports = {};
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  vm.runInNewContext(compiled, {
    exports,
    require: (name) => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency: ${name}`);
      return dependencies[name];
    },
  }, { filename: file });
  return exports;
}

const privacy = load("src/lib/location-privacy.ts");
const location = load("src/lib/listing-location-fields.ts", { "./location-privacy": privacy });

test("manual pin creation persists exact private coordinates and coarse public coordinates without geocoding", async () => {
  const values = { manualLocationEnabled: true, manualLat: 30.2672, manualLng: -97.7431 };
  let geocodeCalls = 0;
  const result = await location.resolveLocationFields(values, "Austin", "TX", async () => {
    geocodeCalls += 1;
    throw new Error("Manual pins must not call geocoding.");
  });

  assert.equal(geocodeCalls, 0);
  assert.equal(result.location.geocodeAddress, "MANUAL_PIN");
  assert.deepEqual(JSON.parse(JSON.stringify(location.buildPrivateLocationFields(result.location))), {
    exactLat: 30.2672,
    exactLng: -97.7431,
    geocodeAddress: "MANUAL_PIN",
    placeId: "",
  });
  const publicFields = location.buildPublicLocationFields(result.location);
  assert.equal(publicFields.locationPrecision, "coarse");
  assert.notEqual(publicFields.lat, values.manualLat);
  assert.notEqual(publicFields.lng, values.manualLng);
});

test("reopening and editing unrelated listing fields restores the private manual pin", async () => {
  const restored = location.restoreManualLocation(
    { lat: 30.27, lng: -97.74 },
    { exactLat: 30.2672, exactLng: -97.7431, geocodeAddress: "MANUAL_PIN" },
  );
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), {
    manualLocationEnabled: true,
    manualLat: 30.2672,
    manualLng: -97.7431,
  });

  let geocodeCalls = 0;
  const result = await location.resolveLocationFields(restored, "Austin", "TX", async () => {
    geocodeCalls += 1;
    return { ok: true, lat: 0, lng: 0 };
  });
  assert.equal(geocodeCalls, 0);
  assert.equal(result.location.geocodeAddress, "MANUAL_PIN");
  assert.equal(result.location.lat, 30.2672);
  assert.equal(result.location.lng, -97.7431);
});

test("listing edit uses a merge write for private location deletion sentinels", async () => {
  const editPage = readFileSync("src/app/host/listings/[id]/edit/page.tsx", "utf8");
  assert.match(editPage, /setPrivateListingDocument\(batch, doc\(db, "listingPrivate", listingId\),/);

  const app = initializeApp(
    { projectId: "demo-rvnb-location-write-test" },
    "listing-location-write-test",
  );
  try {
    const db = getFirestore(app);
    const batch = writeBatch(db);
    assert.doesNotThrow(() => location.setPrivateListingDocument(
      batch,
      doc(db, "listingPrivate", "synthetic-listing"),
      {
        hostId: "synthetic-host",
        exactLat: deleteField(),
        exactLng: deleteField(),
        geocodeAddress: deleteField(),
        placeId: deleteField(),
        updatedAt: serverTimestamp(),
      },
    ));
  } finally {
    await deleteApp(app);
  }
});

test("ordinary location lookup uses only the supplied mocked geocoder", async () => {
  const expected = {
    ok: true,
    lat: 31.9973,
    lng: -102.0779,
    formattedAddress: "Synthetic address",
    placeId: "synthetic-place",
  };
  const calls = [];
  const result = await location.resolveLocationFields(
    { manualLocationEnabled: false, manualLat: null, manualLng: null },
    "Midland",
    "TX",
    async (city, state) => {
      calls.push({ city, state });
      return expected;
    },
  );
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ city: "Midland", state: "TX" }]);
  assert.equal(result.location.geocodeAddress, "Synthetic address");
  assert.equal(result.location.placeId, "synthetic-place");
  assert.equal(result.location.lat, expected.lat);
});
