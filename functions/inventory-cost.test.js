/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const inventory = require("./inventory");

function fakeDb(listingCount, resourceCount) {
  let pointReadCount = 0;
  let queryReadCount = 0;
  const resources = Array.from({ length: resourceCount }, (_, index) => ({
    id: `resource-${index}`,
    data: () => ({
      listingId: "listing",
      label: `Resource ${index}`,
      kind: "unit",
      capacity: 1,
      active: true,
    }),
  }));
  const emptySnapshot = { size: 0, docs: [] };
  const query = (collectionName) => ({
    where() { return this; },
    limit() { return this; },
    async get() {
      if (collectionName === "listingInventory") {
        queryReadCount += resources.length;
        return { size: resources.length, docs: resources };
      }
      return emptySnapshot;
    },
  });
  return {
    collection(name) {
      return {
        doc(id) {
          if (name === "listings") {
            return {
              async get() {
                queryReadCount += 1;
                if (Number(id.slice("listing-".length)) >= listingCount) {
                  return { exists: false };
                }
                return {
                  exists: true,
                  data: () => ({
                    availabilityMode: "confirmed_inventory",
                    propertyTimeZone: "UTC",
                    inventoryConfirmedAt: null,
                  }),
                };
              },
            };
          }
          return { id };
        },
        where() { return query(name); },
      };
    },
    async getAll(...refs) {
      pointReadCount += refs.length;
      return refs.map(() => ({ exists: false, data: () => ({}) }));
    },
    get pointReadCount() { return pointReadCount; },
    get queryReadCount() { return queryReadCount; },
    get totalReadCount() { return pointReadCount + queryReadCount; },
  };
}

test("availability rejects the 46,000-document shape before reading inventory days", async () => {
  const db = fakeDb(10, 50);
  await assert.rejects(
    () => inventory.getAvailability(db, {
      listingIds: Array.from({ length: 10 }, (_, index) => `listing-${index}`),
      checkIn: "2099-01-01",
      checkOut: "2099-04-01",
    }),
    (error) => error.code === "resource-exhausted" && /safe 5000-document read budget/.test(error.message),
  );
  assert.equal(db.pointReadCount, 0);
  assert.equal(db.queryReadCount, 510);
  assert.equal(db.totalReadCount, 510);
});

test("single-listing 50-resource, 90-night availability stays within the bounded read budget", async () => {
  const db = fakeDb(1, 50);
  const result = await inventory.getAvailability(db, {
    listingIds: ["listing-0"],
    checkIn: "2099-01-01",
    checkOut: "2099-04-01",
  });
  assert.equal(result.results[0].status, "available");
  assert.equal(result.results[0].availableCount, 50);
  assert.equal(db.pointReadCount, 4590);
  assert.equal(db.queryReadCount, 51);
  assert.equal(db.totalReadCount, 4641);
});
