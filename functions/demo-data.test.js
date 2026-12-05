/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const {
  buildDemoListing,
  DEMO_COUNTS,
  DEMO_PROJECT_ID,
  generateDemoPassword,
  assertSafeDemoListingForPrivacyMigration,
  validateDemoEnvironment,
} = require("./demo-data");

test("demo account password is generated locally rather than embedded in source", () => {
  const first = generateDemoPassword();
  const second = generateDemoPassword();
  assert.match(first, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(first, second);
});

test("demo seeding is restricted to loopback emulators and matching demo-prefixed projects", () => {
  const valid = validateDemoEnvironment({});
  assert.equal(valid.projectId, DEMO_PROJECT_ID);
  assert.equal(valid.auth.endpoint, "127.0.0.1:9099");
  assert.equal(valid.firestore.endpoint, "127.0.0.1:8080");
  assert.equal(DEMO_COUNTS.listings + DEMO_COUNTS.spotRequests + DEMO_COUNTS.prospectiveHostInquiries, 30);

  assert.throws(
    () => validateDemoEnvironment({ GCLOUD_PROJECT: "rvnb-production" }),
    /demo-prefixed local project/
  );
  assert.equal(validateDemoEnvironment({
    RVNB_DEMO_PROJECT_ID: "demo-rvnb-fresh-clone",
    GCLOUD_PROJECT: "demo-rvnb-fresh-clone",
  }).projectId, "demo-rvnb-fresh-clone");
  assert.throws(
    () => validateDemoEnvironment({
      RVNB_DEMO_PROJECT_ID: "demo-rvnb-fresh-clone",
      GCLOUD_PROJECT: "demo-rvnb-local",
    }),
    /demo-prefixed local project/
  );
  assert.throws(
    () => validateDemoEnvironment({ FIRESTORE_EMULATOR_HOST: "firestore.googleapis.com:443" }),
    /localhost or 127\.0\.0\.1/
  );
  assert.throws(
    () => validateDemoEnvironment({ GOOGLE_APPLICATION_CREDENTIALS: "service-account.json" }),
    /without Firebase credentials/
  );
  assert.throws(
    () => validateDemoEnvironment({ FIREBASE_TOKEN: "token" }),
    /without Firebase credentials/
  );
  assert.throws(
    () => validateDemoEnvironment({ FIREBASE_CONFIG: '{"projectId":"demo-rvnb-local"}' }),
    /without Firebase credentials/
  );
});

test("demo listings keep exact coordinates private and exercise pricing and compatibility variants", () => {
  const city = { city: "Austin", state: "TX", timeZone: "America/Chicago", lat: 30, lng: -97 };
  const now = { seconds: 1, nanoseconds: 0 };
  const nightly = buildDemoListing(1, "demo-host-01", city, now);
  const weekly = buildDemoListing(2, "demo-host-02", city, now);
  const monthly = buildDemoListing(3, "demo-host-03", city, now);

  assert.equal(nightly.pricingType, "Night");
  assert.equal(nightly.publicPrivacyVersion, 1);
  assert.equal(nightly.pricing.electricityMode, "metered");
  assert.equal(nightly.pricing.refundableDeposit, 150);
  assert.equal(nightly.pricing.cleaningFee, 25);
  assert.equal(weekly.pricingType, "Weekly");
  assert.equal(weekly.price, 420);
  assert.equal(weekly.pricing.electricityMode, "capped");
  assert.equal(monthly.pricingType, "Monthly");
  assert.equal(monthly.price, 1800);
  assert.equal(monthly.pricing.electricityMode, "included");
  assert.deepEqual(nightly.rvCompatibility.rvTypesAllowed, ["Travel trailer", "5th wheel", "Class A"]);
  assert.equal(nightly.rvCompatibility.accessInstructions, "");
  assert.equal(nightly.lat, 30.01);
  assert.equal(nightly.lng, -96.99);
  assert.equal(nightly.locationPrecision, "coarse");
  assert.notEqual(nightly.lat, city.lat);
  assert.notEqual(nightly.lng, city.lng);
  assert.equal(nightly.exactLat, undefined);
  assert.equal(nightly.exactLng, undefined);
});

test("demo privacy migration only accepts verified synthetic public/private location pairs", () => {
  const city = { city: "Austin", state: "TX", timeZone: "America/Chicago", lat: 30.2672, lng: -97.7431 };
  const listing = buildDemoListing(1, "rvnb-demo-host-01", city, { seconds: 1, nanoseconds: 0 });
  listing.isDemoRecord = true;
  const privateListing = {
    hostId: "rvnb-demo-host-01",
    exactLat: city.lat,
    exactLng: city.lng,
  };
  assert.doesNotThrow(() => assertSafeDemoListingForPrivacyMigration(1, listing, privateListing));
  assert.throws(() => assertSafeDemoListingForPrivacyMigration(1, {
    ...listing,
    address: "Private address",
  }, privateListing), /privacy-safe/);
  assert.throws(() => assertSafeDemoListingForPrivacyMigration(1, listing, {
    ...privateListing,
    exactLng: -97,
  }), /verified private location/);
});
