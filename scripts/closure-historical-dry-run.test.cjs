"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { H, assertSafeMode, scan } = require("./closure-historical-dry-run.cjs");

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

test("H1-H14 report preserves historical records and performs no mutation", async () => {
  const docs = (entries) => entries.map(([id, data]) => ({ id, data: () => data }));
  const db = {
    collection(name) {
      const collections = {
        bookings: docs([["h1", { status: "pending" }]]),
        listings: docs([["h1-listing", {}]]),
        listingReservations: docs([["h4", { listingId: "h1-listing" }]]),
        conversations: docs([["h7", { guestId: "g", hostId: "h" }]]),
        spotRequests: docs([["h8", { status: "closed" }]]),
        hostOpportunities: docs([["h10", { responseStatus: "withdrawn" }]]),
        inventoryDays: docs([["h13", {}]]),
      };
      return {
        get: async () => ({
          forEach(callback) {
            for (const entry of collections[name]) callback(entry);
          },
        }),
      };
    },
  };
  const report = await scan(db);
  assert.equal(report.mode, "dry-run");
  assert.equal(report.mutationCount, 0);
  assert.equal(H.length, 14);
  assert.deepEqual(report.findings["H7 legacy conversation missing lastMessageAt"], ["h7"]);
  assert.deepEqual(report.findings["H14 legacy closed Request a Spot"], ["h8"]);
});
