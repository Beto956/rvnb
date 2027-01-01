/* eslint-disable @typescript-eslint/no-require-imports */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  H,
  assertSafeMode,
  legacyBookingEligibility,
  scan,
} = require("./closure-historical-dry-run.cjs");

test("H1-H14 dry-run rejects production configuration", () => {
  assert.throws(
    () => assertSafeMode({ GCLOUD_PROJECT: "rvnb-latest" }),
    /demo-prefixed/
  );
  assert.throws(
    () => assertSafeMode({
      GCLOUD_PROJECT: "demo-rvnb-test",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
      GOOGLE_APPLICATION_CREDENTIALS: "/tmp/key.json",
    }),
    /Production credentials/
  );
});

test("H1-H14 dry-run identifies every legacy condition and preserves source records", async () => {
  const docs = (entries) => entries.map(([id, data]) => ({ id, data: () => data }));
  const collections = {
    bookings: docs([
      ["eligible", {
        status: "pending",
        listingId: "current",
        listingType: "rv_space",
        bookingType: "RV",
        guestId: "traveler",
        hostId: "host",
        checkIn: "2099-02-01",
        checkOut: "2099-02-03",
        cancellationPolicyVersion: "phase2-inquiry-v1",
        cancellationPolicySnapshot: "Synthetic policy snapshot.",
      }],
      ["incomplete", { status: "pending", bookingType: "unknown" }],
      ["historical", { status: "approved", checkOut: "2098-01-01" }],
      ["legacy-requested", { status: "requested" }],
    ]),
    listings: docs([
      ["current", { listingType: "rv_space", hostId: "host" }],
      ["legacy", { hostId: "host" }],
    ]),
    listingPrivate: docs([["current", { hostId: "host" }]]),
    listingReservations: docs([["old-reservation", { status: "cancelled" }]]),
    conversations: docs([["h7", { guestId: "g", hostId: "h" }]]),
    spotRequests: docs([
      ["h8", { status: "open", startDate: "2099-01-01" }],
      ["h14", { status: "closed", closureReason: "booking_approved" }],
    ]),
    hostOpportunities: docs([["h10", { responseStatus: "withdrawn" }]]),
    inventoryDays: docs([["h13", {}]]),
  };
  const before = JSON.stringify(Object.fromEntries(
    Object.entries(collections).map(([name, snapshots]) => [
      name,
      snapshots.map(({ id, data }) => [id, data()]),
    ]),
  ));
  const db = {
    collection(name) {
      return {
        get: async () => ({
          forEach(callback) {
            for (const entry of collections[name]) callback(entry);
          },
        }),
      };
    },
  };
  const report = await scan(db, new Date("2099-01-01T00:00:00.000Z"));
  assert.equal(report.mode, "dry-run");
  assert.equal(report.mutationCount, 0);
  assert.equal(H.length, 14);
  assert.deepEqual(report.findings["H1 missing listingType"], ["legacy"]);
  assert.deepEqual(report.findings["H2 missing bookingType"], ["incomplete", "historical", "legacy-requested"]);
  assert.deepEqual(report.findings["H3 missing listingPrivate"], ["legacy"]);
  assert.deepEqual(report.findings["H4 legacy listingReservations"], ["old-reservation"]);
  assert.deepEqual(report.findings["H5 cancelled legacy reservation"], ["old-reservation"]);
  assert.deepEqual(report.findings["H6 approved historical stay"], ["historical"]);
  assert.deepEqual(report.findings["H7 legacy conversation missing lastMessageAt"], ["h7"]);
  assert.deepEqual(report.findings["H8 legacy request missing date fields"], ["h8", "h14"]);
  assert.deepEqual(report.findings["H9 pending legacy inquiry"], ["legacy-requested"]);
  assert.deepEqual(report.findings["H10 declined/withdrawn response"], ["h10"]);
  assert.deepEqual(report.findings["H11 legacy UTC cancellationTimeZone"], ["historical"]);
  assert.deepEqual(report.findings["H12 missing cancellation policy snapshot"], ["incomplete", "historical", "legacy-requested"]);
  assert.deepEqual(report.findings["H13 missing inventory resource"], ["h13"]);
  assert.deepEqual(report.findings["H14 legacy closed Request a Spot"], ["h14"]);
  assert.equal(report.legacyBookingEligibilityById.eligible.eligible, true);
  assert.equal(report.legacyBookingEligibilityById.incomplete.eligible, false);
  assert.ok(report.legacyBookingEligibilityById.incomplete.reasons.length > 0);
  assert.equal(before, JSON.stringify(Object.fromEntries(
    Object.entries(collections).map(([name, snapshots]) => [
      name,
      snapshots.map(({ id, data }) => [id, data()]),
    ]),
  )));
});

test("legacy booking eligibility fails closed when listing or dates are incomplete", () => {
  const result = legacyBookingEligibility({
    status: "pending",
    listingId: "legacy",
    bookingType: "RV",
    guestId: "traveler",
    checkIn: "2099-02-03",
    checkOut: "2099-02-01",
  }, { listingType: "rv_space", hostId: "host" });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("stay dates are missing or invalid"));
});
