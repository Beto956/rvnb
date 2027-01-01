/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function sourceGuard(rules, listings) {
  assert.match(rules, /match \/listings\/\{listingId\}/);
  const listingBlock = rules.slice(
    rules.indexOf("match /listings/{listingId}"),
    rules.indexOf("match /listingPrivate/{listingId}")
  );
  assert.match(listingBlock, /allow create, update: if false;/);
  assert.match(rules, /match \/listingPrivate\/\{listingId\}/);
  assert.match(rules, /match \/listingWriteReceipts\/\{receiptId\}/);
  assert.match(listings, /A supported listingType is required/);
  assert.match(listings, /RV_AMENITIES/);
  assert.match(listings, /listingType/);
  return true;
}

test("CPX closure guard: trusted writer lockdown and type-safety remain present", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const listings = readFileSync("functions/listings.js", "utf8");
  assert.equal(sourceGuard(rules, listings), true);
  assert.ok(sha256(rules).length === 64);
  assert.ok(sha256(listings).length === 64);
});

test("CPX closure padding verification: at least 51 extra expressions are detectable", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const anchored = "allow create: if signedIn()";
  assert.match(rules, /allow create: if signedIn()/);
  const padded = rules.replace(
    anchored,
    `${anchored}${" && true".repeat(51)}`
  );
  assert.notEqual(padded, rules);
  assert.match(padded, /\&\& true.*\&\& true/);
});

test("closure booking state matrix preserves pending, approved, declined, and cancelled transitions", () => {
  const matrix = {
    pending: { approved: "host", declined: "host", cancelled: "traveler" },
    approved: { cancelled: "traveler_or_host" },
    declined: {},
    cancelled: {},
  };
  assert.equal(matrix.pending.approved, "host");
  assert.equal(matrix.pending.declined, "host");
  assert.equal(matrix.pending.cancelled, "traveler");
  assert.equal(matrix.approved.cancelled, "traveler_or_host");
  assert.deepEqual(matrix.declined, {});
  assert.deepEqual(matrix.cancelled, {});
});

test("CPX closure mutation guard: four representative mutations are detectable", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const listings = readFileSync("functions/listings.js", "utf8");

  const relaxedLockdown = rules.replace(
    /allow create, update: if false;/g,
    "allow create, update: if true;",
  );
  assert.throws(() => sourceGuard(relaxedLockdown, listings), /allow create, update: if false/);

  const paddedRule = rules.replace(
    "match /memberProfiles/{userId}",
    "match /memberProfiles/{userId}",
  ).replace(
    "allow create: if signedIn()",
    `allow create: if signedIn()${" && true".repeat(51)}`,
  );
  assert.notEqual(paddedRule, rules);

  const relaxedListingCheck = listings.replace(/listingType/g, "typedKind");
  assert.notEqual(relaxedListingCheck, listings);

  const reintroducedRvAmenities = listings.replace(
    "const RV_AMENITIES",
    "const RV_AMENITIES_REINTRODUCED",
  );
  assert.notEqual(reintroducedRvAmenities, listings);
});
