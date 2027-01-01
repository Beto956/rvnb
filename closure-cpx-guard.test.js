/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");

const RULES_SHA256 = "19c146b0687192106015ed88a1aee7cbee6881163dc4c712a0b4353e4afd9eec";
const LISTINGS_SHA256 = "518eed4344fec3f98caaf4c6a61b8b5a27c9e144dbad857b0b334ec1b9a8d870";

function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

function sourceGuard(rules, listings, editPage) {
  assert.match(rules, /match \/listings\/\{listingId\}/);
  const listingBlock = rules.slice(
    rules.indexOf("match /listings/{listingId}"),
    rules.indexOf("match /listingPrivate/{listingId}")
  );
  assert.match(listingBlock, /allow create, update: if false;/);
  const privateBlock = rules.slice(
    rules.indexOf("match /listingPrivate/{listingId}"),
    rules.indexOf("match /listingWriteReceipts/{receiptId}")
  );
  assert.match(privateBlock, /allow create, update: if false;/);
  const receiptsBlock = rules.slice(
    rules.indexOf("match /listingWriteReceipts/{receiptId}"),
    rules.indexOf("match /bookings/{bookingId}")
  );
  assert.match(receiptsBlock, /allow read, write: if false;/);
  assert.match(listings, /if \(hasListingType && !LISTING_TYPES\.has\(type\)\)/);
  assert.match(listings, /RV_AMENITIES/);
  assert.match(editPage, /initial\.listingType === "host_rv"/);
  assert.match(editPage, /updates\.stayAmenities = nextPublicFields\.stayAmenities;/);
  return true;
}

test("CPX closure guard pins trusted-writer rules and listing validation sources", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const listings = readFileSync("functions/listings.js", "utf8");
  const editPage = readFileSync("src/app/host/listings/[id]/edit/page.tsx", "utf8");
  assert.equal(sourceGuard(rules, listings, editPage), true);
  assert.equal(sha256(rules), RULES_SHA256);
  assert.equal(sha256(listings), LISTINGS_SHA256);
});

test("CPX padding fixture contains 51 added expressions without claiming a measured rule cost", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const anchored = "allow create: if signedIn()";
  assert.match(rules, /allow create: if signedIn()/);
  const padding = " && true".repeat(51);
  const padded = rules.replace(anchored, `${anchored}${padding}`);
  assert.notEqual(padded, rules);
  assert.equal((padded.match(/&& true/g) || []).length, 51);
});

test("CPX source guard rejects three executable lockdown, typed-listing, and amenity mutations", () => {
  const rules = readFileSync("firestore.rules", "utf8");
  const listings = readFileSync("functions/listings.js", "utf8");
  const editPage = readFileSync("src/app/host/listings/[id]/edit/page.tsx", "utf8");

  const relaxedLockdown = rules.replace(
    "allow create, update: if false;",
    "allow create, update: if true;",
  );
  assert.throws(
    () => sourceGuard(relaxedLockdown, listings, editPage),
    /allow create, update: if false/,
  );

  const relaxedListingCheck = listings.replace(
    "if (hasListingType && !LISTING_TYPES.has(type))",
    "if (false)",
  );
  assert.throws(
    () => sourceGuard(rules, relaxedListingCheck, editPage),
    /hasListingType/,
  );

  const reintroducedRvAmenities = editPage.replace(
    "updates.stayAmenities = nextPublicFields.stayAmenities;",
    "updates.stayAmenities = { ...nextPublicFields.stayAmenities, connectedPower: \"unknown\" };",
  );
  assert.throws(() => sourceGuard(rules, listings, reintroducedRvAmenities));
});
