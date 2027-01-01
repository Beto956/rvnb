"use strict";

const H = Object.freeze([
  "H1 missing listingType",
  "H2 missing bookingType",
  "H3 missing listingPrivate",
  "H4 legacy listingReservations",
  "H5 cancelled legacy reservation",
  "H6 approved historical stay",
  "H7 legacy conversation missing lastMessageAt",
  "H8 legacy request missing date fields",
  "H9 pending legacy inquiry",
  "H10 declined/withdrawn response",
  "H11 legacy UTC cancellationTimeZone",
  "H12 missing cancellation policy snapshot",
  "H13 missing inventory resource",
  "H14 legacy closed Request a Spot",
]);

const LISTING_TYPES = new Set(["rv_space", "land_space", "host_rv", "mobile_home", "cabin"]);
const BOOKING_TYPES = new Set(["RV", "LAND", "RV_PROVIDED"]);

function assertSafeMode(env) {
  const projectId = env.RVNB_DRY_RUN_PROJECT_ID || env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  if (!/^demo-[a-z0-9][a-z0-9-]{0,48}$/.test(projectId || "")) {
    throw new Error("H1-H14 dry-run requires a demo-prefixed emulator project.");
  }
  if (!env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("H1-H14 dry-run requires FIRESTORE_EMULATOR_HOST.");
  }
  if (env.GOOGLE_APPLICATION_CREDENTIALS || env.FIREBASE_TOKEN) {
    throw new Error("Production credentials are prohibited for historical dry-run.");
  }
  return projectId;
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function expectedBookingType(listingType) {
  if (listingType === "land_space") return "LAND";
  if (["host_rv", "mobile_home", "cabin"].includes(listingType)) return "RV_PROVIDED";
  if (listingType === "rv_space") return "RV";
  return null;
}

function legacyBookingEligibility(booking, listing) {
  const reasons = [];
  if (!listing) reasons.push("linked listing is missing");
  if (!["pending", "requested"].includes(booking.status)) reasons.push("booking is not pending");
  if (!listing || !LISTING_TYPES.has(listing.listingType)) reasons.push("listing type is missing or unsupported");
  const expectedType = listing ? expectedBookingType(listing.listingType) : null;
  if (!BOOKING_TYPES.has(booking.bookingType) || booking.bookingType !== expectedType) {
    reasons.push("booking type is missing, unsupported, or incompatible");
  }
  if (booking.listingType !== undefined
    && (!listing || booking.listingType !== listing.listingType)) {
    reasons.push("recorded listing type does not match the current listing");
  }
  if (typeof booking.guestId !== "string" || !booking.guestId
    || !listing || typeof listing.hostId !== "string" || !listing.hostId
    || booking.guestId === listing.hostId
    || (booking.hostId && booking.hostId !== listing.hostId)) {
    reasons.push("traveler or host identity is incomplete or inconsistent");
  }
  if (!validDate(booking.checkIn) || !validDate(booking.checkOut)
    || booking.checkIn >= booking.checkOut) {
    reasons.push("stay dates are missing or invalid");
  }
  return { eligible: reasons.length === 0, reasons };
}

async function scan(db, now = new Date()) {
  const findings = {};
  for (const id of H) findings[id] = [];

  const [bookings, listings, listingPrivate, reservations, conversations, requests, responses, inventoryDays] =
    await Promise.all([
      db.collection("bookings").get(),
      db.collection("listings").get(),
      db.collection("listingPrivate").get(),
      db.collection("listingReservations").get(),
      db.collection("conversations").get(),
      db.collection("spotRequests").get(),
      db.collection("hostOpportunities").get(),
      db.collection("inventoryDays").get(),
    ]);

  const listingById = new Map();
  listings.forEach((snapshot) => listingById.set(snapshot.id, snapshot.data()));
  const privateListingIds = new Set();
  listingPrivate.forEach((snapshot) => privateListingIds.add(snapshot.id));
  const legacyBookingEligibilityById = {};

  bookings.forEach((snapshot) => {
    const data = snapshot.data();
    if (!BOOKING_TYPES.has(data.bookingType)) {
      findings["H2 missing bookingType"].push(snapshot.id);
    }
    if (["approved", "confirmed", "completed"].includes(data.status)
      && validDate(data.checkOut)
      && data.checkOut < now.toISOString().slice(0, 10)) {
      findings["H6 approved historical stay"].push(snapshot.id);
    }
    if (data.status === "requested" && !data.inventoryReservation) {
      findings["H9 pending legacy inquiry"].push(snapshot.id);
    }
    if (!data.cancellationPolicySnapshot || !data.cancellationPolicyVersion) {
      findings["H12 missing cancellation policy snapshot"].push(snapshot.id);
    }
    if (["approved", "confirmed", "cancelled", "completed"].includes(data.status)
      && (!data.cancellationTimeZone || data.cancellationTimeZone === "UTC")) {
      findings["H11 legacy UTC cancellationTimeZone"].push(snapshot.id);
    }
    legacyBookingEligibilityById[snapshot.id] = legacyBookingEligibility(
      data,
      listingById.get(data.listingId),
    );
  });

  listings.forEach((snapshot) => {
    const data = snapshot.data();
    if (!LISTING_TYPES.has(data.listingType)) findings["H1 missing listingType"].push(snapshot.id);
    if (!privateListingIds.has(snapshot.id)) findings["H3 missing listingPrivate"].push(snapshot.id);
  });
  reservations.forEach((snapshot) => {
    findings["H4 legacy listingReservations"].push(snapshot.id);
    if (snapshot.data().status === "cancelled") {
      findings["H5 cancelled legacy reservation"].push(snapshot.id);
    }
  });
  conversations.forEach((snapshot) => {
    if (!snapshot.data().lastMessageAt) findings["H7 legacy conversation missing lastMessageAt"].push(snapshot.id);
  });
  requests.forEach((snapshot) => {
    const data = snapshot.data();
    if (!validDate(data.startDate) || !validDate(data.endDate)) {
      findings["H8 legacy request missing date fields"].push(snapshot.id);
    }
    if (data.status === "closed" || data.closureReason === "booking_approved") {
      findings["H14 legacy closed Request a Spot"].push(snapshot.id);
    }
  });
  responses.forEach((snapshot) => {
    if (["declined", "withdrawn"].includes(snapshot.data().responseStatus)) {
      findings["H10 declined/withdrawn response"].push(snapshot.id);
    }
  });
  inventoryDays.forEach((snapshot) => {
    const data = snapshot.data();
    if (!data.resourceId || typeof data.resourceId !== "string") {
      findings["H13 missing inventory resource"].push(snapshot.id);
    }
  });

  return {
    mode: "dry-run",
    mutationCount: 0,
    h1_h14: H,
    findings,
    legacyBookingEligibilityById,
  };
}

function decodeValue(value) {
  if (Object.hasOwn(value, "stringValue")) return value.stringValue;
  if (Object.hasOwn(value, "integerValue")) return Number(value.integerValue);
  if (Object.hasOwn(value, "doubleValue")) return Number(value.doubleValue);
  if (Object.hasOwn(value, "booleanValue")) return value.booleanValue;
  if (Object.hasOwn(value, "nullValue")) return null;
  if (Object.hasOwn(value, "timestampValue")) return value.timestampValue;
  if (Object.hasOwn(value, "mapValue")) return decodeFields(value.mapValue.fields || {});
  if (Object.hasOwn(value, "arrayValue")) return (value.arrayValue.values || []).map(decodeValue);
  return value;
}

function decodeFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decodeValue(value)]));
}

async function main() {
  const projectId = assertSafeMode(process.env);
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  const [host, port] = emulatorHost.split(":");
  const base = `http://${host}:${port}/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const db = {
    collection(name) {
      return {
        get: async () => {
          const entries = [];
          let pageToken = "";
          do {
            const query = new URLSearchParams({ pageSize: "1000" });
            if (pageToken) query.set("pageToken", pageToken);
            const response = await fetch(`${base}/${encodeURIComponent(name)}?${query}`, {
              signal: AbortSignal.timeout(10000),
            });
            if (!response.ok) throw new Error(`Firestore emulator read failed: ${response.status}`);
            const body = await response.json();
            for (const document of body.documents || []) {
              entries.push({
                id: document.name.split("/").at(-1),
                data: () => decodeFields(document.fields || {}),
              });
            }
            pageToken = body.nextPageToken || "";
          } while (pageToken);
          return {
            forEach(callback) {
              for (const entry of entries) callback(entry);
            },
          };
        },
      };
    },
  };
  const report = await scan(db);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  H,
  assertSafeMode,
  legacyBookingEligibility,
  scan,
};
