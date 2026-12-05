/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");

const moduleExports = {};
const compiled = ts.transpileModule(readFileSync("src/app/components/hostDashboardUtils.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
vm.runInNewContext(compiled, { exports: moduleExports, console });
const {
  getLifetimeRevenue,
  getMonthlyRevenueBreakdown,
  getOccupancyStats,
  getRevenueLast30Days,
  getRevenuePerListing,
  getRevenueThisMonth,
  getUpcomingBookings,
} = moduleExports;

const bookings = [
  { id: "approved", listingId: "listing-a", listingTitle: "A", checkIn: "2099-01-03", checkOut: "2099-01-05", nights: 2, estimatedTotal: 100, status: "approved" },
  { id: "confirmed", listingId: "listing-c", listingTitle: "C", checkIn: "2099-01-02", checkOut: "2099-01-03", nights: 1, estimatedTotal: 25, status: "confirmed" },
  { id: "completed", listingId: "listing-b", listingTitle: "B", checkIn: "2099-01-01", checkOut: "2099-01-02", nights: 1, estimatedTotal: 50, status: "completed" },
  { id: "pending", listingId: "listing-a", listingTitle: "A", checkIn: "2099-01-02", checkOut: "2099-01-04", nights: 2, estimatedTotal: 500, status: "pending" },
  { id: "declined", listingId: "listing-a", listingTitle: "A", checkIn: "2099-01-02", checkOut: "2099-01-04", nights: 2, estimatedTotal: 300, status: "declined" },
  { id: "cancelled", listingId: "listing-a", listingTitle: "A", checkIn: "2099-01-02", checkOut: "2099-01-04", nights: 2, estimatedTotal: 400, status: "cancelled" },
  { id: "host-confirmation", listingId: "listing-a", listingTitle: "A", checkIn: "2099-01-02", checkOut: "2099-01-04", nights: 2, estimatedTotal: 900, estimateStatus: "host_confirmation_required", status: "approved" },
];

test("revenue estimates include approved/completed stays only and exclude host-confirmation totals", () => {
  const now = new Date(2099, 0, 4);
  assert.equal(getLifetimeRevenue(bookings), 175);
  assert.equal(getRevenueThisMonth(bookings, now), 175);
  assert.equal(getRevenueLast30Days(bookings, now), 175);
  assert.deepEqual(Array.from(getMonthlyRevenueBreakdown(bookings), (month) => month.revenue), [175]);
  assert.deepEqual(
    Array.from(getRevenuePerListing([
      { id: "listing-a", title: "A" },
      { id: "listing-b", title: "B" },
      { id: "listing-c", title: "C" },
    ], bookings),
      (listing) => listing.revenue)
      .sort((a, b) => a - b),
    [25, 50, 100],
  );
});

test("upcoming reservations exclude pending/declined inquiries and occupancy excludes unapproved requests", () => {
  const now = new Date(2099, 0, 1);
  assert.deepEqual(
    Array.from(getUpcomingBookings(bookings, now), (booking) => booking.id).sort(),
    ["approved", "confirmed", "host-confirmation"],
  );
  const occupancy = getOccupancyStats([
    { id: "listing-a", title: "A" },
    { id: "listing-b", title: "B" },
    { id: "listing-c", title: "C" },
  ], bookings.filter((booking) => booking.id !== "host-confirmation"), new Date(2099, 0, 4));
  assert.equal(occupancy.overallBookedDays, 6);
});
