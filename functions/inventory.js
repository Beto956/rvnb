/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto");
const { FieldValue } = require("firebase-admin/firestore");
const { createNotification } = require("./notifications");
const { validateDocumentId } = require("./document-id");
const {
  calculatePricingEstimate,
  normalizePricingDetails,
  validatePricingDetails,
} = require("./pricing-estimate");

const MAX_RESOURCES_PER_LISTING = 50;
const MAX_NEW_RESOURCES_PER_CALL = 20;
const MAX_AVAILABILITY_LISTINGS = 10;
const MAX_AVAILABILITY_NIGHTS = 90;
const MAX_AVAILABILITY_READS = 5000;
const MAX_BOOKING_NIGHTS = 400;
const MAX_BLOCK_DATES = 90;
const MAX_RELEVANT_LEGACY_BOOKINGS = 500;
const BOOKING_INQUIRY_RATE_LIMIT_COUNT = 10;
const BOOKING_INQUIRY_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const CANCELLATION_POLICY_VERSION = "phase2-inquiry-v1";
const CANCELLATION_POLICY_TEXT =
  "Phase 2 is an inquiry/reservation workflow with no online payment capture. " +
  "Approved stays may be cancelled before the property-local check-in date. " +
  "Pending requests may be cancelled or withdrawn; early departure, refunds, and live-money terms remain outside this interim policy.";
const ACCOMMODATION_LISTING_TYPES = ["host_rv", "mobile_home", "cabin"];
const LISTING_TYPE_LABELS = {
  rv_space: "RV space",
  land_space: "Land space",
  host_rv: "Host-provided RV",
  mobile_home: "Mobile home",
  cabin: "Cabin",
};

class InventoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
  }
}

function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function dateRange(checkIn, checkOut, maximumNights) {
  if (!isDate(checkIn) || !isDate(checkOut) || checkOut <= checkIn) {
    throw new InventoryError("invalid-argument", "Choose a valid arrival and later departure date.");
  }
  const start = Date.parse(`${checkIn}T00:00:00.000Z`);
  const end = Date.parse(`${checkOut}T00:00:00.000Z`);
  const nights = Math.round((end - start) / 86400000);
  if (nights > maximumNights) {
    throw new InventoryError("invalid-argument", `Date ranges may not exceed ${maximumNights} nights.`);
  }
  const dates = [];
  for (let time = start; time < end; time += 86400000) {
    dates.push(new Date(time).toISOString().slice(0, 10));
  }
  return dates;
}

function isTimeZone(value) {
  if (typeof value !== "string" || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function localDateAt(timestamp, timeZone) {
  if (!isTimeZone(timeZone) || !Number.isFinite(timestamp)) {
    throw new InventoryError("invalid-argument", "A valid property time zone and timestamp are required.");
  }
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const part = (type) => parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function isBeforeLocalCheckIn(checkIn, timeZone, timestamp) {
  return isDate(checkIn) && localDateAt(timestamp, timeZone) < checkIn;
}

function assertVerifiedActor(auth) {
  if (!auth || typeof auth.uid !== "string" || auth.uid.length === 0) {
    throw new InventoryError("unauthenticated", "Sign in before managing bookings or inventory.");
  }
  if (auth.token?.email_verified !== true) {
    throw new InventoryError("failed-precondition", "Verify your email before managing bookings or inventory.");
  }
  return auth.uid;
}

function string(value, maximum, field) {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximum) {
    throw new InventoryError("invalid-argument", `${field} is invalid.`);
  }
  return value.trim();
}

function dayMetaId(listingId, date) {
  return `${listingId}__${date}`;
}

function inventoryDayId(resourceId, date) {
  return `${resourceId}__${date}`;
}

function recordBookingTransition(transaction, db, {
  bookingId,
  previousStatus,
  status,
  actorId,
  actorRole,
  guestId,
  hostId,
  reasonCode,
}) {
  const eventId = createHash("sha256").update(`${bookingId}:${status}`).digest("hex");
  transaction.create(db.collection("bookingEvents").doc(eventId), {
    bookingId,
    previousStatus,
    status,
    actorId,
    actorRole,
    guestId,
    hostId,
    ...(reasonCode ? { reasonCode } : {}),
    createdAt: FieldValue.serverTimestamp(),
  });
}

function listingTypeLabel(type) {
  return LISTING_TYPE_LABELS[type] || (typeof type === "string" && type ? type : "legacy listing");
}

function expectedBookingTypeFor(listingType) {
  if (listingType === "land_space") return "LAND";
  if (ACCOMMODATION_LISTING_TYPES.includes(listingType)) return "RV_PROVIDED";
  if (listingType === "rv_space") return "RV";
  return null;
}

// FD-002: the inquiry snapshot must still describe what the listing offers today.
function assertBookingTypeCompatible(booking, listing) {
  const currentType = listing.listingType;
  const recordedType = booking.listingType;
  const supportedTypes = ["rv_space", "land_space", "host_rv", "mobile_home", "cabin"];
  if (typeof currentType !== "string" || !supportedTypes.includes(currentType)) {
    throw new InventoryError(
      "failed-precondition",
      "This listing has missing or unsupported type information. Review or update the listing before approval."
    );
  }
  if (typeof recordedType !== "string" && typeof booking.bookingType !== "string") {
    throw new InventoryError(
      "failed-precondition",
      "This inquiry has missing type information and cannot be approved safely."
    );
  }
  if (typeof recordedType === "string" && (!supportedTypes.includes(recordedType) || recordedType !== currentType)) {
    throw new InventoryError(
      "failed-precondition",
      `This inquiry was made for "${listingTypeLabel(recordedType)}", but the listing is now "`
      + `${listingTypeLabel(currentType)}". Decline it so the traveler can request the current listing.`
    );
  }
  if (typeof recordedType === "string" && typeof booking.bookingType !== "string") {
    throw new InventoryError(
      "failed-precondition",
      "This inquiry has missing booking type information and cannot be approved safely."
    );
  }
  const expectedBookingType = expectedBookingTypeFor(currentType);
  if (typeof booking.bookingType === "string") {
    if (booking.bookingType !== "RV" && booking.bookingType !== "LAND" && booking.bookingType !== "RV_PROVIDED") {
      throw new InventoryError(
        "failed-precondition",
        "This inquiry has unsupported accommodation type information."
      );
    }
  }
  if (typeof booking.bookingType === "string" && expectedBookingType
    && booking.bookingType !== expectedBookingType) {
    throw new InventoryError(
      "failed-precondition",
      `This inquiry was made for a different accommodation type than the listing now offers `
      + `(${listingTypeLabel(currentType)}). Decline it so the traveler can request the current listing.`
    );
  }
}

// FD-001: a request can reopen only while its requested dates have not passed.
function spotRequestDatesRemainValid(request, timeZone, timestamp) {
  const today = localDateAt(timestamp, isTimeZone(timeZone) ? timeZone : "UTC");
  const endDate = isDate(request.endDate) ? request.endDate : null;
  const startDate = isDate(request.startDate) ? request.startDate : null;
  const boundary = endDate || startDate;
  return boundary !== null && boundary >= today;
}

function bookingLinkedSpotRequestIds(booking) {
  const requestId = booking.requestId;
  const responseId = booking.responseId;
  if (typeof requestId !== "string" || !requestId || requestId.includes("/")
    || typeof responseId !== "string" || !responseId || responseId.includes("/")) {
    return null;
  }
  return { requestId, responseId };
}

// Reads the Request a Spot records behind a converted booking. Returns null when the booking
// is not a conversion or the request is not awaiting confirmation of this exact response.
async function readPendingSpotRequest(db, transaction, booking) {
  const ids = bookingLinkedSpotRequestIds(booking);
  if (!ids) return null;
  const requestRef = db.collection("spotRequests").doc(ids.requestId);
  const publicRef = db.collection("spotRequestPublic").doc(ids.requestId);
  const responseRef = db.collection("hostOpportunities").doc(ids.responseId);
  const [requestSnap, publicSnap, responseSnap] = await Promise.all([
    transaction.get(requestRef),
    transaction.get(publicRef),
    transaction.get(responseRef),
  ]);
  if (!requestSnap.exists) return null;
  const source = requestSnap.data();
  if (source.status !== "pending_confirmation" || source.acceptedResponseId !== ids.responseId) {
    return null;
  }
  return {
    ...ids,
    requestRef,
    publicRef,
    responseRef,
    source,
    publicExists: publicSnap.exists,
    responseExists: responseSnap.exists,
  };
}

function spotRequestProjectionRefs(linked) {
  return linked.publicExists ? [linked.requestRef, linked.publicRef] : [linked.requestRef];
}

function closeSpotRequestAfterApproval(transaction, linked, stamp) {
  for (const ref of spotRequestProjectionRefs(linked)) {
    transaction.update(ref, {
      status: "closed",
      closureReason: "booking_approved",
      closedAt: stamp,
      updatedAt: stamp,
    });
  }
}

// Decides what happens to the request before any write, so callers can read first and write later.
function spotRequestReleaseOutcome(linked, { timeZone, reopen }) {
  if (!reopen) return "closed_abandoned";
  return spotRequestDatesRemainValid(linked.source, timeZone, Date.now()) ? "reopened" : "closed_expired";
}

function applySpotRequestRelease(transaction, linked, { stamp, responseStatus, outcome, abandonReason }) {
  const update = outcome === "reopened"
    ? {
      status: "open",
      acceptedResponseId: FieldValue.delete(),
      bookingId: FieldValue.delete(),
      pendingConfirmationAt: FieldValue.delete(),
      reopenedAt: stamp,
      updatedAt: stamp,
    }
    : {
      status: "closed",
      closureReason: outcome === "closed_expired" ? "dates_expired" : abandonReason,
      closedAt: stamp,
      updatedAt: stamp,
    };
  for (const ref of spotRequestProjectionRefs(linked)) transaction.update(ref, update);
  if (linked.responseExists) {
    transaction.update(linked.responseRef, {
      responseStatus,
      [`${responseStatus}At`]: stamp,
      updatedAt: stamp,
    });
  }
}

function priceSnapshot(rate, unit) {
  return {
    rate,
    unit: typeof unit === "string" ? unit : null,
    currency: "USD",
    quotedAt: FieldValue.serverTimestamp(),
  };
}

function legacyBookingQuery(db, listingId, checkIn, checkOut) {
  return db.collection("bookings")
    .where("listingId", "==", listingId)
    .where("status", "in", ["approved", "confirmed"])
    .where("checkIn", "<", checkOut)
    .where("checkOut", ">", checkIn)
    .limit(MAX_RELEVANT_LEGACY_BOOKINGS + 1);
}

function dateAfter(date) {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + 86400000)
    .toISOString().slice(0, 10);
}

function contiguousDateRanges(dates) {
  const sorted = [...new Set(dates)].sort();
  const ranges = [];
  let start = sorted[0];
  let end = sorted[0];
  for (const date of sorted.slice(1)) {
    if (date === dateAfter(end)) {
      end = date;
    } else {
      ranges.push([start, dateAfter(end)]);
      start = date;
      end = date;
    }
  }
  if (start) ranges.push([start, dateAfter(end)]);
  return ranges;
}

function mergeLegacySnapshots(snapshots) {
  const docs = new Map();
  snapshots.forEach((snapshot) => snapshot.docs.forEach((entry) => docs.set(entry.id, entry)));
  return [...docs.values()];
}

function overlaps(leftStart, leftEnd, rightStart, rightEnd) {
  return leftStart < rightEnd && rightStart < leftEnd;
}

function hasLegacyConflict(docs, checkIn, checkOut, bookingId) {
  if (docs.length > MAX_RELEVANT_LEGACY_BOOKINGS) {
    throw new InventoryError(
      "failed-precondition",
      "This date range has too many active legacy reservations for automatic inventory reconciliation."
    );
  }
  return docs.some((entry) => {
    const data = entry.data();
    return entry.id !== bookingId
      && !data.inventoryReservation
      && isDate(data.checkIn)
      && isDate(data.checkOut)
      && overlaps(checkIn, checkOut, data.checkIn, data.checkOut);
  });
}

function resourceDataIsValid(resource) {
  return resource
    && typeof resource.listingId === "string"
    && typeof resource.label === "string"
    && (resource.kind === "unit" || resource.kind === "capacity_group")
    && Number.isInteger(resource.capacity)
    && resource.capacity >= 1
    && resource.capacity <= 100000
    && resource.active === true;
}

function assertListingOwner(auth, listing, listingId) {
  const uid = assertVerifiedActor(auth);
  if (!listing || listing.hostId !== uid) {
    throw new InventoryError("permission-denied", `You do not manage listing ${listingId}.`);
  }
  return uid;
}

async function getAvailability(db, data) {
  const listingIds = Array.isArray(data?.listingIds) ? [...new Set(data.listingIds)] : [];
  if (!listingIds.length || listingIds.length > MAX_AVAILABILITY_LISTINGS
    || listingIds.some((id) => typeof id !== "string" || id.length < 1 || id.length > 150)) {
    throw new InventoryError("invalid-argument", `Check between 1 and ${MAX_AVAILABILITY_LISTINGS} listings at a time.`);
  }
  const dates = dateRange(data.checkIn, data.checkOut, MAX_AVAILABILITY_NIGHTS);
  const checkedAt = new Date().toISOString();
  const contexts = await Promise.all(listingIds.map(async (listingId) => {
    const listingRef = db.collection("listings").doc(listingId);
    const listingSnap = await listingRef.get();
    if (!listingSnap.exists) {
      return {
        listingId,
        queryReads: 1,
        result: { listingId, status: "unavailable", availableCount: 0, resources: [], checkedAt },
      };
    }
    const listing = listingSnap.data();
    const confirmedAt = listing.inventoryConfirmedAt?.toDate?.().toISOString?.() ?? null;
    if (listing.availabilityMode !== "confirmed_inventory" || !isTimeZone(listing.propertyTimeZone)) {
      return {
        listingId,
        queryReads: 1,
        result: {
          listingId,
          status: "requires_host_confirmation",
          availableCount: 0,
          resources: [],
          confirmedAt,
          propertyTimeZone: null,
          checkedAt,
        },
      };
    }
    const resourcesSnap = await db.collection("listingInventory")
      .where("listingId", "==", listingId)
      .where("active", "==", true)
      .limit(MAX_RESOURCES_PER_LISTING + 1)
      .get();
    if (resourcesSnap.size > MAX_RESOURCES_PER_LISTING) {
      throw new InventoryError("failed-precondition", "This listing exceeds the configured inventory limit.");
    }
    const resources = resourcesSnap.docs
      .map((entry) => ({ id: entry.id, ...entry.data() }))
      .filter(resourceDataIsValid);
    if (resources.length === 0) {
      return {
        listingId,
        queryReads: 1 + resourcesSnap.size,
        result: {
          listingId,
          status: "requires_host_confirmation",
          availableCount: 0,
          resources: [],
          confirmedAt,
          propertyTimeZone: listing.propertyTimeZone,
          checkedAt,
        },
      };
    }
    const legacySnap = await legacyBookingQuery(
      db,
      listingId,
      data.checkIn,
      data.checkOut,
    ).get();
    if (legacySnap.size > MAX_RELEVANT_LEGACY_BOOKINGS) {
      return {
        listingId,
        queryReads: 1 + resourcesSnap.size + legacySnap.size,
        result: {
          listingId,
          status: "requires_host_confirmation",
          availableCount: 0,
          resources: [],
          confirmedAt,
          propertyTimeZone: listing.propertyTimeZone,
          checkedAt,
        },
      };
    }
    return {
      listingId,
      queryReads: 1 + resourcesSnap.size + legacySnap.size,
      listing,
      confirmedAt,
      resources,
      legacyDocs: legacySnap.docs,
    };
  }));
  const projectedReads = contexts.reduce((total, context) => {
    return total + context.queryReads
      + (context.resources ? context.resources.length * dates.length + dates.length : 0);
  }, 0);
  if (projectedReads > MAX_AVAILABILITY_READS) {
    throw new InventoryError(
      "resource-exhausted",
      `This availability request exceeds the safe ${MAX_AVAILABILITY_READS}-document read budget. Check fewer listings or a shorter date range.`
    );
  }

  const results = await Promise.all(contexts.map(async (context) => {
    if (context.result) return context.result;
    const { listingId, listing, confirmedAt, resources, legacyDocs } = context;
    const blockRefs = dates.map((date) => db.collection("dayMeta").doc(dayMetaId(listingId, date)));
    const dayRefs = resources.flatMap((resource) =>
      dates.map((date) => db.collection("inventoryDays").doc(inventoryDayId(resource.id, date)))
    );
    const [blockSnaps, daySnaps] = await Promise.all([
      db.getAll(...blockRefs),
      readInChunks(db, dayRefs),
    ]);
    const blocked = blockSnaps.some((snapshot) => snapshot.exists && snapshot.data().blocked === true);
    const legacyConflict = hasLegacyConflict(legacyDocs, data.checkIn, data.checkOut, "");
    const availability = resources.map((resource, index) => {
      let availableCount = resource.capacity;
      for (let dayIndex = 0; dayIndex < dates.length; dayIndex += 1) {
        const snapshot = daySnaps[index * dates.length + dayIndex];
        const reserved = snapshot.exists ? snapshot.data().reservedCount : 0;
        if (!Number.isInteger(reserved) || reserved < 0 || reserved > resource.capacity) {
          throw new InventoryError("data-loss", "Inventory data needs host review before availability can be confirmed.");
        }
        availableCount = Math.min(availableCount, resource.capacity - reserved);
      }
      if (blocked || legacyConflict) availableCount = 0;
      return {
        id: resource.id,
        label: resource.label,
        kind: resource.kind,
        availableCount,
      };
    });
    const availableCount = availability.reduce((total, resource) => total + resource.availableCount, 0);
    return {
      listingId,
      status: availableCount > 0 ? "available" : "unavailable",
      availableCount,
      resources: availability.filter((resource) => resource.availableCount > 0),
      blockedDates: blockSnaps
        .map((snapshot, index) => snapshot.exists && snapshot.data().blocked === true ? dates[index] : null)
        .filter((date) => typeof date === "string"),
      confirmedAt,
      propertyTimeZone: listing.propertyTimeZone,
      localToday: localDateAt(Date.now(), listing.propertyTimeZone),
      checkedAt,
    };
  }));
  return { results };
}

async function getHostInventory(db, auth, data) {
  const listingId = string(data?.listingId, 150, "Listing ID");
  const listingSnap = await db.collection("listings").doc(listingId).get();
  const listing = listingSnap.exists ? listingSnap.data() : null;
  assertListingOwner(auth, listing, listingId);
  const resourcesSnap = await db.collection("listingInventory")
    .where("listingId", "==", listingId)
    .limit(MAX_RESOURCES_PER_LISTING + 1)
    .get();
  if (resourcesSnap.size > MAX_RESOURCES_PER_LISTING) {
    throw new InventoryError("failed-precondition", "This listing exceeds the configured inventory limit.");
  }
  return {
    listingId,
    propertyTimeZone: isTimeZone(listing.propertyTimeZone) ? listing.propertyTimeZone : "",
    availabilityMode: listing.availabilityMode === "confirmed_inventory"
      ? "confirmed_inventory" : "requires_host_confirmation",
    confirmedAt: listing.inventoryConfirmedAt?.toDate?.().toISOString?.() ?? null,
    resources: resourcesSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }))
      .filter(resourceDataIsValid)
      .sort((left, right) => left.label.localeCompare(right.label)),
  };
}

async function configureListingInventory(db, auth, data) {
  const listingId = string(data?.listingId, 150, "Listing ID");
  const timeZone = string(data?.propertyTimeZone, 100, "Property time zone");
  if (!isTimeZone(timeZone)) {
    throw new InventoryError("invalid-argument", "Enter a valid IANA time zone, such as America/Chicago.");
  }
  if (data?.confirmAccuracy !== true) {
    throw new InventoryError("invalid-argument", "Confirm that the listed inventory and availability are accurate.");
  }
  const resources = data?.resources;
  if (!Array.isArray(resources) || resources.length > MAX_NEW_RESOURCES_PER_CALL) {
    throw new InventoryError("invalid-argument", `Add at most ${MAX_NEW_RESOURCES_PER_CALL} inventory records per save.`);
  }
  const prepared = resources.map((resource) => {
    if (!resource || typeof resource !== "object"
      || typeof resource.resourceId !== "string"
      || !/^[A-Za-z0-9_-]{1,100}$/.test(resource.resourceId)) {
      throw new InventoryError("invalid-argument", "An inventory record has an invalid ID.");
    }
    const kind = resource.kind;
    if (kind !== "unit" && kind !== "capacity_group") {
      throw new InventoryError("invalid-argument", "Choose a space unit or interchangeable capacity group.");
    }
    const label = string(resource.label, 100, "Inventory label");
    const capacity = kind === "unit" ? 1 : resource.capacity;
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100000) {
      throw new InventoryError("invalid-argument", "Capacity groups must contain from 1 to 100,000 spaces.");
    }
    return { resourceId: resource.resourceId, kind, label, capacity };
  });
  if (new Set(prepared.map((resource) => resource.resourceId)).size !== prepared.length) {
    throw new InventoryError("invalid-argument", "Inventory record IDs must be unique.");
  }

  const listingRef = db.collection("listings").doc(listingId);
  await db.runTransaction(async (transaction) => {
    const listingSnap = await transaction.get(listingRef);
    const listing = listingSnap.exists ? listingSnap.data() : null;
    const uid = assertListingOwner(auth, listing, listingId);
    if (listing.propertyTimeZone && listing.propertyTimeZone !== timeZone) {
      throw new InventoryError(
        "failed-precondition",
        "The property time zone is already confirmed and cannot be changed through this setup flow."
      );
    }
    const resourcesQuery = db.collection("listingInventory")
      .where("listingId", "==", listingId)
      .limit(MAX_RESOURCES_PER_LISTING + 1);
    const existingSnap = await transaction.get(resourcesQuery);
    if (existingSnap.size > MAX_RESOURCES_PER_LISTING
      || existingSnap.size + prepared.filter((item) => !existingSnap.docs.some((doc) => doc.id === item.resourceId)).length > MAX_RESOURCES_PER_LISTING) {
      throw new InventoryError("failed-precondition", `A listing may have at most ${MAX_RESOURCES_PER_LISTING} inventory records; use a capacity group for interchangeable spaces.`);
    }
    if (!existingSnap.docs.some((entry) => resourceDataIsValid(entry.data())) && prepared.length === 0) {
      throw new InventoryError("failed-precondition", "Add at least one inventory unit or capacity group before confirming availability.");
    }
    const resourceRefs = prepared.map((resource) => db.collection("listingInventory").doc(resource.resourceId));
    const resourceSnaps = await Promise.all(resourceRefs.map((ref) => transaction.get(ref)));
    resourceSnaps.forEach((snapshot, index) => {
      if (snapshot.exists) {
        const existing = snapshot.data();
        const requested = prepared[index];
        if (existing.listingId !== listingId || existing.label !== requested.label
          || existing.kind !== requested.kind || existing.capacity !== requested.capacity
          || existing.hostId !== uid) {
          throw new InventoryError("already-exists", "An inventory record ID already exists with different details.");
        }
      }
    });
    prepared.forEach((resource, index) => {
      if (!resourceSnaps[index].exists) {
        transaction.create(resourceRefs[index], {
          listingId,
          hostId: uid,
          label: resource.label,
          kind: resource.kind,
          capacity: resource.capacity,
          active: true,
          createdAt: FieldValue.serverTimestamp(),
        });
      }
    });
    transaction.update(listingRef, {
      availabilityMode: "confirmed_inventory",
      propertyTimeZone: timeZone,
      inventoryConfirmedAt: FieldValue.serverTimestamp(),
      inventoryUpdatedAt: FieldValue.serverTimestamp(),
    });
  });
  return getHostInventory(db, auth, { listingId });
}

function validDocumentId(value, field) {
  const normalized = string(value, 150, field);
  return validateDocumentId(normalized, field, (code, message) => {
    throw new InventoryError(code, message);
  });
}

async function createBookingInquiry(db, auth, data) {
  const uid = assertVerifiedActor(auth);
  const bookingId = validDocumentId(data?.bookingId, "Booking ID");
  const listingId = validDocumentId(data?.listingId, "Listing ID");
  const checkIn = string(data?.checkIn, 10, "Arrival date");
  const checkOut = string(data?.checkOut, 10, "Departure date");
  const dates = dateRange(checkIn, checkOut, MAX_BOOKING_NIGHTS);
  const note = typeof data?.note === "string" ? data.note.trim() : "";
  if (note.length > 500) throw new InventoryError("invalid-argument", "The note may not exceed 500 characters.");
  const petCount = data?.petCount === undefined ? 0 : data.petCount;
  const additionalVehicleCount = data?.additionalVehicleCount === undefined ? 0 : data.additionalVehicleCount;
  if (!Number.isInteger(petCount) || petCount < 0 || petCount > 10
    || !Number.isInteger(additionalVehicleCount) || additionalVehicleCount < 0 || additionalVehicleCount > 10) {
    throw new InventoryError("invalid-argument", "Pet and additional-vehicle counts must be whole numbers from 0 to 10.");
  }

  const allowedFields = new Set([
    "bookingId", "listingId", "checkIn", "checkOut", "bookingType", "listingType",
    "guestCount", "requestedInventoryResourceId", "petCount", "additionalVehicleCount", "note",
  ]);
  if (!data || typeof data !== "object" || Array.isArray(data)
    || Object.keys(data).some((key) => !allowedFields.has(key))) {
    throw new InventoryError("invalid-argument", "The booking inquiry contains unsupported fields.");
  }

  const bookingRef = db.collection("bookings").doc(bookingId);
  const listingRef = db.collection("listings").doc(listingId);
  const rateLimitRef = db.collection("bookingInquiryRateLimits")
    .doc(createHash("sha256").update(uid).digest("hex"));
  const requestedResourceId = data.requestedInventoryResourceId === undefined
    ? "" : validDocumentId(data.requestedInventoryResourceId, "Requested space ID");
  let duplicate = false;
  await db.runTransaction(async (transaction) => {
    const [existingBooking, listingSnap, rateLimitSnap] = await Promise.all([
      transaction.get(bookingRef),
      transaction.get(listingRef),
      transaction.get(rateLimitRef),
    ]);
    if (!listingSnap.exists) throw new InventoryError("not-found", "This listing could not be found.");
    const listing = listingSnap.data();
    const hostId = string(listing.hostId, 150, "Listing host");
    if (uid === hostId) throw new InventoryError("permission-denied", "You cannot request dates for your own listing.");
    if (petCount > 0 && listing.petsAllowed !== true) {
      throw new InventoryError("failed-precondition", "This listing does not allow pets.");
    }
    const timeZone = isTimeZone(listing.propertyTimeZone) ? listing.propertyTimeZone : "UTC";
    if (checkIn < localDateAt(Date.now(), timeZone)) {
      throw new InventoryError("failed-precondition", "Arrival must be on or after the property's local date.");
    }

    const type = listing.listingType;
    const typed = ["rv_space", "land_space", "host_rv", "mobile_home", "cabin"].includes(type);
    const expectedBookingType = type === "land_space" ? "LAND"
      : ["host_rv", "mobile_home", "cabin"].includes(type) ? "RV_PROVIDED" : "RV";
    if (typed) {
      if (data.listingType !== type || data.bookingType !== expectedBookingType) {
        throw new InventoryError("failed-precondition", "The listing offering changed; refresh and try again.");
      }
    } else if (data.listingType !== undefined
      || !["RV", "LAND"].includes(data.bookingType)) {
      throw new InventoryError("invalid-argument", "The legacy listing offering is invalid.");
    }

    let guestCount;
    if (["host_rv", "mobile_home", "cabin"].includes(type)) {
      const maximumGuests = listing.accommodation?.maxGuests;
      if (!Number.isInteger(maximumGuests) || maximumGuests < 1 || maximumGuests > 30
        || !Number.isInteger(data.guestCount) || data.guestCount < 1 || data.guestCount > maximumGuests) {
        throw new InventoryError("invalid-argument", "Guest count must fit the host's declared capacity.");
      }
      guestCount = data.guestCount;
    } else if (data.guestCount !== undefined) {
      throw new InventoryError("invalid-argument", "Guest count is not supported for this listing.");
    }

    let resourceSnap;
    if (requestedResourceId) {
      resourceSnap = await transaction.get(db.collection("listingInventory").doc(requestedResourceId));
      if (!resourceSnap.exists || resourceSnap.data().listingId !== listingId
        || resourceSnap.data().active !== true) {
        throw new InventoryError("failed-precondition", "The requested space is no longer available.");
      }
    }

    const priceValue = listing.price === undefined ? listing.pricePerNight : listing.price;
    const price = typeof priceValue === "number" && Number.isFinite(priceValue) && priceValue >= 0
      ? priceValue : null;
    const period = listing.price === undefined
      ? (typeof listing.pricePerNight === "number" ? "Night" : null)
      : listing.pricingType;
    if (listing.pricing !== undefined) {
      const pricingError = validatePricingDetails(listing.pricing);
      if (pricingError) {
        throw new InventoryError("failed-precondition", "The listing's pricing details require host review.");
      }
    }
    const pricing = normalizePricingDetails(listing.pricing);
    const estimate = calculatePricingEstimate({
      price,
      pricingType: typeof period === "string" ? period : null,
      nights: dates.length,
      checkIn,
      checkOut,
      pricing,
      petCount,
      additionalVehicleCount,
    });
    const estimateStatus = estimate.estimatedTotal === null
      ? "host_confirmation_required"
      : estimate.requiresHostConfirmation
        ? "variable_charges_excluded"
        : "fixed_estimate";

    if (existingBooking.exists) {
      const existing = existingBooking.data();
      const sameInquiry = existing.guestId === uid
        && existing.listingId === listingId
        && existing.checkIn === checkIn
        && existing.checkOut === checkOut
        && existing.bookingType === data.bookingType
        && (existing.petCount ?? 0) === petCount
        && (existing.additionalVehicleCount ?? 0) === additionalVehicleCount
        && existing.note === note;
      if (!sameInquiry) throw new InventoryError("already-exists", "This inquiry ID has already been used.");
      duplicate = true;
      return;
    }

    const now = Date.now();
    const rateLimit = rateLimitSnap.exists ? rateLimitSnap.data() : {};
    const inWindow = Number.isSafeInteger(rateLimit.windowStartMillis)
      && now >= rateLimit.windowStartMillis
      && now - rateLimit.windowStartMillis < BOOKING_INQUIRY_RATE_LIMIT_WINDOW_MS;
    const inquiryCount = inWindow
      && Number.isInteger(rateLimit.inquiryCount)
      && rateLimit.inquiryCount >= 0
      ? rateLimit.inquiryCount : 0;
    if (inquiryCount >= BOOKING_INQUIRY_RATE_LIMIT_COUNT) {
      throw new InventoryError("resource-exhausted", "Inquiry limit reached. Wait a minute before sending more booking requests.");
    }

    await createNotification(transaction, db, {
      recipientId: hostId,
      recipientRole: "host",
      actorId: uid,
      eventId: `booking-requested:${bookingId}`,
      type: "booking_requested",
      entityId: bookingId,
      title: "New booking request",
      body: "A traveler requested dates for one of your listings.",
    });
    transaction.set(rateLimitRef, {
      windowStartMillis: inWindow
        ? rateLimit.windowStartMillis
        : Math.floor(now / BOOKING_INQUIRY_RATE_LIMIT_WINDOW_MS) * BOOKING_INQUIRY_RATE_LIMIT_WINDOW_MS,
      inquiryCount: inquiryCount + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(bookingRef, {
      listingId,
      guestId: uid,
      hostId,
      checkIn,
      checkOut,
      bookingType: data.bookingType,
      ...(typed ? { listingType: type } : {}),
      ...(guestCount !== undefined ? { guestCount } : {}),
      ...(requestedResourceId ? { requestedInventoryResourceId: requestedResourceId } : {}),
      petCount,
      additionalVehicleCount,
      nights: dates.length,
      cancellationPolicyVersion: CANCELLATION_POLICY_VERSION,
      cancellationPolicySnapshot: CANCELLATION_POLICY_TEXT,
      estimatedTotal: estimate.estimatedTotal,
      estimatedTotalCents: estimate.estimatedTotalCents,
      estimateStatus,
      priceSnapshot: priceSnapshot(price, period),
      pricingBreakdown: {
        baseRent: estimate.baseRent,
        cleaningFee: estimate.cleaningFee,
        mandatoryFee: estimate.mandatoryFee,
        mandatoryFeeLabel: estimate.mandatoryFeeLabel,
        petFee: estimate.petFee,
        additionalVehicleFee: estimate.additionalVehicleFee,
        refundableDeposit: estimate.refundableDeposit,
        electricityMode: estimate.electricityMode,
        includedElectricityKwh: estimate.includedElectricityKwh,
        electricityRatePerKwh: estimate.electricityRatePerKwh,
        requiresHostConfirmation: estimate.requiresHostConfirmation,
      },
      pricingBreakdownCents: {
        baseRent: estimate.baseRentCents,
        cleaningFee: estimate.cleaningFeeCents,
        mandatoryFee: estimate.mandatoryFeeCents,
        petFee: estimate.petFeeCents,
        additionalVehicleFee: estimate.additionalVehicleFeeCents,
        refundableDeposit: estimate.refundableDepositCents,
        electricityRatePerKwh: estimate.electricityRatePerKwhCents,
      },
      note,
      status: "pending",
      createdAt: FieldValue.serverTimestamp(),
    });
    recordBookingTransition(transaction, db, {
      bookingId,
      previousStatus: null,
      status: "pending",
      actorId: uid,
      actorRole: "traveler",
      guestId: uid,
      hostId,
    });
  });
  return { bookingId, duplicate };
}

async function acceptSpotResponse(db, auth, data) {
  const uid = assertVerifiedActor(auth);
  const requestId = validDocumentId(data?.requestId, "Request ID");
  const responseId = validDocumentId(data?.responseId, "Response ID");
  const checkIn = string(data?.checkIn, 10, "Arrival date");
  const checkOut = string(data?.checkOut, 10, "Departure date");
  const dates = dateRange(checkIn, checkOut, MAX_BOOKING_NIGHTS);
  const petCount = data?.petCount === undefined ? 0 : data.petCount;
  const additionalVehicleCount = data?.additionalVehicleCount === undefined ? 0 : data.additionalVehicleCount;
  const guestCount = data?.guestCount === undefined ? 1 : data.guestCount;
  if (!Number.isInteger(petCount) || petCount < 0 || petCount > 10
    || !Number.isInteger(additionalVehicleCount) || additionalVehicleCount < 0 || additionalVehicleCount > 10
    || !Number.isInteger(guestCount) || guestCount < 1 || guestCount > 30) {
    throw new InventoryError("invalid-argument", "Guest, pet, and additional-vehicle counts are invalid.");
  }

  const requestRef = db.collection("spotRequests").doc(requestId);
  const publicRef = db.collection("spotRequestPublic").doc(requestId);
  const responseRef = db.collection("hostOpportunities").doc(responseId);
  const bookingId = `spot-${createHash("sha256").update(`${requestId}:${responseId}`).digest("hex").slice(0, 40)}`;
  const bookingRef = db.collection("bookings").doc(bookingId);
  const fieldValue = FieldValue;
  let duplicate = false;

  await db.runTransaction(async (transaction) => {
    const [requestSnap, publicSnap, responseSnap] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(publicRef),
      transaction.get(responseRef),
    ]);
    if (!requestSnap.exists || !publicSnap.exists || !responseSnap.exists) {
      throw new InventoryError("not-found", "The request or host response could not be found.");
    }

    const source = requestSnap.data();
    const published = publicSnap.data();
    const response = responseSnap.data();
    const hostId = string(response.hostId, 150, "Response host");
    if (source.requesterId !== uid || published.requesterId !== uid
      || response.requesterId !== uid || response.requestId !== requestId
      || responseId !== `${requestId}__${hostId}` || hostId === uid || response.listingId === undefined) {
      throw new InventoryError("permission-denied", "You cannot accept this host response.");
    }
    if (source.isFinalized !== true || published.isFinalized !== true
      || source.status !== published.status
      || !["open", "pending_confirmation", "closed"].includes(source.status)) {
      throw new InventoryError("failed-precondition", "This request is not available for response acceptance.");
    }
    // Idempotent retry of the acceptance that is already awaiting host confirmation.
    if (response.responseStatus === "accepted" && response.bookingId === bookingId
      && source.acceptedResponseId === responseId) {
      const existing = await transaction.get(bookingRef);
      if (existing.exists) {
        duplicate = true;
        return;
      }
    }
    if (source.status === "closed") {
      throw new InventoryError(
        "failed-precondition",
        "This request is closed and can no longer be converted into a booking inquiry."
      );
    }
    if (source.status === "pending_confirmation" || source.acceptedResponseId) {
      throw new InventoryError(
        "failed-precondition",
        source.acceptedResponseId === responseId
          ? "This response is already awaiting host confirmation."
          : "Another host's offer is awaiting confirmation. Wait for that decision or cancel the pending inquiry first."
      );
    }
    if (response.responseStatus !== undefined && response.responseStatus !== "new") {
      throw new InventoryError(
        "failed-precondition",
        "This host response was already used for a booking inquiry and cannot be selected again."
      );
    }

    const listingRef = db.collection("listings").doc(validDocumentId(response.listingId, "Listing ID"));
    const [listingSnap, existingBooking] = await Promise.all([
      transaction.get(listingRef),
      transaction.get(bookingRef),
    ]);
    if (!listingSnap.exists) throw new InventoryError("not-found", "The linked listing could not be found.");
    const listing = listingSnap.data();
    if (listing.hostId !== hostId) {
      throw new InventoryError("permission-denied", "The response host does not manage the linked listing.");
    }
    if (existingBooking.exists) {
      throw new InventoryError("already-exists", "A booking inquiry already exists for this accepted response.");
    }

    const linkedTimeZone = isTimeZone(listing.propertyTimeZone) ? listing.propertyTimeZone : "UTC";
    if (!spotRequestDatesRemainValid(source, linkedTimeZone, Date.now())) {
      throw new InventoryError(
        "failed-precondition",
        "This Request a Spot is expired or undated and can no longer be accepted."
      );
    }

    const type = listing.listingType;
    const typed = ["rv_space", "land_space", "host_rv", "mobile_home", "cabin"].includes(type);
    const bookingType = type === "land_space" ? "LAND"
      : ["host_rv", "mobile_home", "cabin"].includes(type) ? "RV_PROVIDED" : "RV";
    if (!typed && listing.listingType !== undefined) {
      throw new InventoryError("failed-precondition", "The linked listing type needs host review.");
    }
    if (petCount > 0 && listing.petsAllowed !== true) {
      throw new InventoryError("failed-precondition", "The linked listing does not allow pets.");
    }

    const timeZone = isTimeZone(listing.propertyTimeZone) ? listing.propertyTimeZone : "UTC";
    if (checkIn < localDateAt(Date.now(), timeZone)) {
      throw new InventoryError("failed-precondition", "Arrival must be on or after the property's local date.");
    }
    if (["host_rv", "mobile_home", "cabin"].includes(type)) {
      const maximumGuests = listing.accommodation?.maxGuests;
      if (!Number.isInteger(maximumGuests) || maximumGuests < 1 || maximumGuests > 30
        || guestCount > maximumGuests) {
        throw new InventoryError("failed-precondition", "Guest count must fit the host's declared capacity.");
      }
    }

    const priceValue = listing.price === undefined ? listing.pricePerNight : listing.price;
    const price = typeof priceValue === "number" && Number.isFinite(priceValue) && priceValue >= 0
      ? priceValue : null;
    const period = listing.price === undefined
      ? (typeof listing.pricePerNight === "number" ? "Night" : null)
      : listing.pricingType;
    if (listing.pricing !== undefined) {
      const pricingError = validatePricingDetails(listing.pricing);
      if (pricingError) {
        throw new InventoryError("failed-precondition", "The listing's pricing details require host review.");
      }
    }
    const pricing = normalizePricingDetails(listing.pricing);
    const estimate = calculatePricingEstimate({
      price,
      pricingType: typeof period === "string" ? period : null,
      nights: dates.length,
      checkIn,
      checkOut,
      pricing,
      petCount,
      additionalVehicleCount,
    });
    const estimateStatus = estimate.estimatedTotal === null
      ? "host_confirmation_required"
      : estimate.requiresHostConfirmation
        ? "variable_charges_excluded"
        : "fixed_estimate";

    await createNotification(transaction, db, {
      recipientId: hostId,
      recipientRole: "host",
      actorId: uid,
      eventId: `spot-booking-requested:${bookingId}`,
      type: "booking_requested",
      entityId: bookingId,
      title: "New booking request",
      body: "A traveler accepted your Request a Spot offer and requested dates for your linked listing.",
    });
    transaction.create(bookingRef, {
      listingId: listingRef.id,
      guestId: uid,
      hostId,
      checkIn,
      checkOut,
      bookingType,
      cancellationPolicyVersion: CANCELLATION_POLICY_VERSION,
      cancellationPolicySnapshot: CANCELLATION_POLICY_TEXT,
      ...(typed ? { listingType: type } : {}),
      ...(guestCount !== undefined && ["host_rv", "mobile_home", "cabin"].includes(type) ? { guestCount } : {}),
      petCount,
      additionalVehicleCount,
      nights: dates.length,
      estimatedTotal: estimate.estimatedTotal,
      estimatedTotalCents: estimate.estimatedTotalCents,
      estimateStatus,
      priceSnapshot: priceSnapshot(price, period),
      pricingBreakdown: {
        baseRent: estimate.baseRent,
        cleaningFee: estimate.cleaningFee,
        mandatoryFee: estimate.mandatoryFee,
        mandatoryFeeLabel: estimate.mandatoryFeeLabel,
        petFee: estimate.petFee,
        additionalVehicleFee: estimate.additionalVehicleFee,
        refundableDeposit: estimate.refundableDeposit,
        electricityMode: estimate.electricityMode,
        includedElectricityKwh: estimate.includedElectricityKwh,
        electricityRatePerKwh: estimate.electricityRatePerKwh,
        requiresHostConfirmation: estimate.requiresHostConfirmation,
      },
      pricingBreakdownCents: {
        baseRent: estimate.baseRentCents,
        cleaningFee: estimate.cleaningFeeCents,
        mandatoryFee: estimate.mandatoryFeeCents,
        petFee: estimate.petFeeCents,
        additionalVehicleFee: estimate.additionalVehicleFeeCents,
        refundableDeposit: estimate.refundableDepositCents,
        electricityRatePerKwh: estimate.electricityRatePerKwhCents,
      },
      note: `Created from accepted Request a Spot response ${responseId}.`,
      requestId,
      responseId,
      status: "pending",
      createdAt: fieldValue.serverTimestamp(),
    });
    recordBookingTransition(transaction, db, {
      bookingId,
      previousStatus: null,
      status: "pending",
      actorId: uid,
      actorRole: "traveler",
      guestId: uid,
      hostId,
    });
    transaction.update(responseRef, {
      responseStatus: "accepted",
      acceptedBy: uid,
      acceptedAt: fieldValue.serverTimestamp(),
      bookingId,
      updatedAt: fieldValue.serverTimestamp(),
    });
    // FD-001: the request waits for the host's decision instead of closing immediately.
    const pendingConfirmation = {
      status: "pending_confirmation",
      acceptedResponseId: responseId,
      bookingId,
      pendingConfirmationAt: fieldValue.serverTimestamp(),
      updatedAt: fieldValue.serverTimestamp(),
    };
    transaction.update(requestRef, pendingConfirmation);
    transaction.update(publicRef, pendingConfirmation);
  });
  return { bookingId, duplicate };
}

async function approveBooking(db, auth, data) {
  const uid = assertVerifiedActor(auth);
  const bookingId = validDocumentId(data?.bookingId, "Booking ID");
  const bookingRef = db.collection("bookings").doc(bookingId);
  let assignedResourceId = "";
  let listingId = "";
  let duplicate = false;
  await db.runTransaction(async (transaction) => {
    const bookingSnap = await transaction.get(bookingRef);
    if (!bookingSnap.exists) throw new InventoryError("not-found", "This booking no longer exists.");
    const booking = bookingSnap.data();
    listingId = string(booking.listingId, 150, "Listing ID");
    const listingRef = db.collection("listings").doc(listingId);
    const listingSnap = await transaction.get(listingRef);
    if (!listingSnap.exists) throw new InventoryError("failed-precondition", "The listing no longer exists.");
    const listing = listingSnap.data();
    if (listing.hostId !== uid || (booking.hostId && booking.hostId !== uid)) {
      throw new InventoryError("permission-denied", "Only the listing host can approve this inquiry.");
    }
    if (booking.status === "approved" || booking.status === "confirmed") {
      duplicate = true;
      assignedResourceId = booking.inventoryReservation?.resourceId ?? "";
      return;
    }
    if (booking.status !== "pending" && booking.status !== "requested") {
      throw new InventoryError("failed-precondition", "Only pending inquiries can be approved.");
    }
    const guestId = booking.guestId || booking.userId || booking.renterId || booking.travelerId || booking.uid;
    if (typeof guestId !== "string" || !guestId || guestId === uid) {
      throw new InventoryError("failed-precondition", "The booking has invalid traveler information.");
    }
    assertBookingTypeCompatible(booking, listing);
    const linkedRequest = await readPendingSpotRequest(db, transaction, booking);
    const listingPrivateRef = db.collection("listingPrivate").doc(listingId);
    const listingPrivateSnap = await transaction.get(listingPrivateRef);
    let accessInstructions = "";
    let exactLocation = null;
    if (listingPrivateSnap.exists) {
      const listingPrivate = listingPrivateSnap.data();
      if (listingPrivate.hostId !== uid
        || typeof listingPrivate.accessInstructions !== "string"
        || listingPrivate.accessInstructions.length > 2000) {
        throw new InventoryError("data-loss", "The listing's private arrival instructions are invalid.");
      }
      accessInstructions = listingPrivate.accessInstructions.trim();
      const hasLatitude = Object.prototype.hasOwnProperty.call(listingPrivate, "exactLat");
      const hasLongitude = Object.prototype.hasOwnProperty.call(listingPrivate, "exactLng");
      if (hasLatitude !== hasLongitude) {
        throw new InventoryError("data-loss", "The listing's private coordinates are incomplete.");
      }
      if (hasLatitude) {
        const { exactLat, exactLng } = listingPrivate;
        if (typeof exactLat !== "number" || !Number.isFinite(exactLat) || exactLat < -90 || exactLat > 90
          || typeof exactLng !== "number" || !Number.isFinite(exactLng) || exactLng < -180 || exactLng > 180) {
          throw new InventoryError("data-loss", "The listing's private coordinates are invalid.");
        }
        exactLocation = { lat: exactLat, lng: exactLng };
      }
    }
    const checkIn = string(booking.checkIn, 10, "Arrival date");
    const checkOut = string(booking.checkOut, 10, "Departure date");
    const dates = dateRange(checkIn, checkOut, MAX_BOOKING_NIGHTS);
    if (listing.availabilityMode !== "confirmed_inventory" || !isTimeZone(listing.propertyTimeZone)) {
      throw new InventoryError("failed-precondition", "Confirm the listing's time zone and inventory before approving bookings.");
    }
    if (checkIn < localDateAt(Date.now(), listing.propertyTimeZone)) {
      throw new InventoryError("failed-precondition", "The requested check-in date is in the property's past.");
    }

    const resourcesQuery = db.collection("listingInventory")
      .where("listingId", "==", listingId)
      .where("active", "==", true)
      .limit(MAX_RESOURCES_PER_LISTING + 1);
    const legacyQuery = legacyBookingQuery(db, listingId, checkIn, checkOut);
    const [resourcesSnap, legacySnap] = await Promise.all([
      transaction.get(resourcesQuery),
      transaction.get(legacyQuery),
    ]);
    if (resourcesSnap.size > MAX_RESOURCES_PER_LISTING) {
      throw new InventoryError("failed-precondition", "This listing exceeds the configured inventory limit.");
    }
    if (hasLegacyConflict(legacySnap.docs, checkIn, checkOut, bookingId)) {
      throw new InventoryError("failed-precondition", "An existing legacy reservation overlaps these dates; review the calendar before approving.");
    }
    const resources = resourcesSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }))
      .filter(resourceDataIsValid)
      .sort((left, right) => left.label.localeCompare(right.label));
    if (!resources.length) {
      throw new InventoryError("failed-precondition", "Add confirmed inventory before approving this inquiry.");
    }
    const requestedId = typeof booking.requestedInventoryResourceId === "string"
      ? booking.requestedInventoryResourceId : "";
    if (requestedId && !resources.some((resource) => resource.id === requestedId)) {
      throw new InventoryError("failed-precondition", "The requested space is no longer available.");
    }

    const blockRefs = dates.map((date) => db.collection("dayMeta").doc(dayMetaId(listingId, date)));
    const blockSnaps = await Promise.all(blockRefs.map((ref) => transaction.get(ref)));
    if (blockSnaps.some((snapshot) => snapshot.exists && snapshot.data().blocked === true)) {
      throw new InventoryError("failed-precondition", "The host has blocked one or more requested dates.");
    }

    const candidates = requestedId
      ? resources.filter((resource) => resource.id === requestedId)
      : resources;
    let selected = null;
    let selectedSnapshots = null;
    for (const resource of candidates) {
      const refs = dates.map((date) => db.collection("inventoryDays").doc(inventoryDayId(resource.id, date)));
      const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
      const available = snapshots.every((snapshot) => {
        const reservedCount = snapshot.exists ? snapshot.data().reservedCount : 0;
        return Number.isInteger(reservedCount) && reservedCount >= 0
          && reservedCount < resource.capacity;
      });
      if (available) {
        selected = resource;
        selectedSnapshots = snapshots;
        break;
      }
    }
    if (!selected || !selectedSnapshots) {
      throw new InventoryError("failed-precondition", "Those dates no longer have available inventory.");
    }

    await createNotification(transaction, db, {
      recipientId: guestId,
      recipientRole: "traveler",
      actorId: uid,
      eventId: `booking-approved:${bookingId}`,
      type: "booking_approved",
      entityId: bookingId,
      title: "Booking request approved",
      body: "A host approved your requested dates.",
    });
    const stamp = FieldValue.serverTimestamp();
    transaction.update(bookingRef, {
      status: "approved",
      approvedAt: stamp,
      hostId: uid,
      guestId,
      cancellationTimeZone: listing.propertyTimeZone,
      cancellationPolicyVersion: booking.cancellationPolicyVersion || CANCELLATION_POLICY_VERSION,
      ...(booking.cancellationPolicySnapshot ? {} : { cancellationPolicySnapshot: CANCELLATION_POLICY_TEXT }),
      inventoryReservation: {
        resourceId: selected.id,
        resourceKind: selected.kind,
        count: 1,
        checkIn,
        checkOut,
      },
    });
    recordBookingTransition(transaction, db, {
      bookingId,
      previousStatus: booking.status,
      status: "approved",
      actorId: uid,
      actorRole: "host",
      guestId,
      hostId: uid,
    });
    if (accessInstructions || exactLocation) {
      transaction.set(db.collection("bookingPrivate").doc(bookingId), {
        listingId,
        hostId: uid,
        guestId,
        status: "approved",
        accessInstructions,
        ...(exactLocation ? { exactLat: exactLocation.lat, exactLng: exactLocation.lng } : {}),
        approvedAt: stamp,
      });
    }
    dates.forEach((date, index) => {
      const reservedCount = selectedSnapshots[index].exists
        ? selectedSnapshots[index].data().reservedCount : 0;
      transaction.set(
        db.collection("inventoryDays").doc(inventoryDayId(selected.id, date)),
        {
          listingId,
          resourceId: selected.id,
          date,
          capacity: selected.capacity,
          reservedCount: reservedCount + 1,
          updatedAt: stamp,
        },
        { merge: false }
      );
    });
    if (linkedRequest) closeSpotRequestAfterApproval(transaction, linkedRequest, stamp);
    assignedResourceId = selected.id;
  });
  return { bookingId, listingId, resourceId: assignedResourceId, duplicate };
}

async function declineBooking(db, auth, data) {
  const uid = assertVerifiedActor(auth);
  const bookingId = validDocumentId(data?.bookingId, "Booking ID");
  const bookingRef = db.collection("bookings").doc(bookingId);
  let requestOutcome = null;
  await db.runTransaction(async (transaction) => {
    requestOutcome = null;
    const bookingSnap = await transaction.get(bookingRef);
    if (!bookingSnap.exists) throw new InventoryError("not-found", "This booking no longer exists.");
    const booking = bookingSnap.data();
    const listingId = validDocumentId(booking.listingId, "Listing ID");
    const listingRef = db.collection("listings").doc(listingId);
    const listingSnap = await transaction.get(listingRef);
    if (!listingSnap.exists) throw new InventoryError("failed-precondition", "The listing no longer exists.");
    const listing = listingSnap.data();
    const hostId = validDocumentId(listing.hostId, "Listing host");
    const guestId = booking.guestId || booking.userId || booking.renterId || booking.travelerId || booking.uid;
    if (uid !== hostId || (booking.hostId && booking.hostId !== hostId)) {
      throw new InventoryError("permission-denied", "Only the listing host can decline this inquiry.");
    }
    if (typeof guestId !== "string" || !guestId || guestId === hostId) {
      throw new InventoryError("failed-precondition", "The booking has invalid traveler information.");
    }
    if (booking.status !== "pending" && booking.status !== "requested") {
      throw new InventoryError("failed-precondition", "Only pending inquiries can be declined.");
    }
    const linkedRequest = await readPendingSpotRequest(db, transaction, booking);
    const stamp = FieldValue.serverTimestamp();
    if (linkedRequest) {
      requestOutcome = spotRequestReleaseOutcome(linkedRequest, { timeZone: listing.propertyTimeZone, reopen: true });
    }
    await createNotification(transaction, db, {
      recipientId: guestId,
      recipientRole: "traveler",
      actorId: uid,
      eventId: `booking-declined:${bookingId}`,
      type: "booking_declined",
      entityId: bookingId,
      title: "Booking request declined",
      body: requestOutcome === "reopened"
        ? "A host declined your requested dates. Your Request a Spot is open to hosts again and your other responses are still available."
        : requestOutcome === "closed_expired"
          ? "A host declined your requested dates. Your Request a Spot dates have passed, so that request is now closed."
          : "A host declined your requested dates.",
    });
    if (linkedRequest) {
      applySpotRequestRelease(transaction, linkedRequest, {
        stamp,
        responseStatus: "declined",
        outcome: requestOutcome,
      });
    }
    transaction.update(bookingRef, {
      status: "declined",
      declinedAt: stamp,
      hostId,
      guestId,
    });
    recordBookingTransition(transaction, db, {
      bookingId,
      previousStatus: booking.status,
      status: "declined",
      actorId: uid,
      actorRole: "host",
      guestId,
      hostId,
    });
    transaction.delete(db.collection("bookingPrivate").doc(bookingId));
  });
  return { bookingId, requestOutcome };
}

async function cancelBooking(db, auth, data) {
  const uid = assertVerifiedActor(auth);
  const bookingId = validDocumentId(data?.bookingId, "Booking ID");
  const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
  if (reason.length > 500) throw new InventoryError("invalid-argument", "Cancellation notes may not exceed 500 characters.");
  const reopenRequest = data?.reopenRequest;
  if (reopenRequest !== undefined && typeof reopenRequest !== "boolean") {
    throw new InventoryError("invalid-argument", "Choose whether to reopen or close your Request a Spot.");
  }
  const bookingRef = db.collection("bookings").doc(bookingId);
  let duplicate = false;
  let requestOutcome = null;
  await db.runTransaction(async (transaction) => {
    duplicate = false;
    requestOutcome = null;
    const bookingSnap = await transaction.get(bookingRef);
    if (!bookingSnap.exists) throw new InventoryError("not-found", "This booking no longer exists.");
    const booking = bookingSnap.data();
    const listingId = string(booking.listingId, 150, "Listing ID");
    const listingRef = db.collection("listings").doc(listingId);
    const listingSnap = await transaction.get(listingRef);
    if (!listingSnap.exists) throw new InventoryError("failed-precondition", "The listing no longer exists.");
    const listing = listingSnap.data();
    const hostId = string(listing.hostId, 150, "Listing host");
    const guestId = booking.guestId || booking.userId || booking.renterId || booking.travelerId || booking.uid;
    if (typeof guestId !== "string" || !guestId
      || (booking.hostId && booking.hostId !== hostId)) {
      throw new InventoryError("failed-precondition", "The booking participant information is invalid.");
    }
    if (uid !== guestId && uid !== hostId) {
      throw new InventoryError("permission-denied", "Only the traveler or listing host can cancel this booking.");
    }
    const status = booking.status;
    if (status === "cancelled") {
      duplicate = true;
      return;
    }
    if (status !== "pending" && status !== "requested" && status !== "approved" && status !== "confirmed") {
      throw new InventoryError("failed-precondition", "Only pending or approved bookings can be cancelled.");
    }
    if ((status === "pending" || status === "requested") && uid !== guestId) {
      throw new InventoryError("failed-precondition", "Hosts should decline pending inquiries instead of cancelling them.");
    }
    // FD-001: a traveler withdrawing a converted inquiry decides the request's fate explicitly.
    const linkedRequest = status === "pending" || status === "requested"
      ? await readPendingSpotRequest(db, transaction, booking)
      : null;
    if (linkedRequest && typeof reopenRequest !== "boolean") {
      throw new InventoryError(
        "failed-precondition",
        "Choose whether to reopen your Request a Spot for other hosts or close it before cancelling this inquiry."
      );
    }
    const timeZone = isTimeZone(booking.cancellationTimeZone)
      ? booking.cancellationTimeZone
      : isTimeZone(listing.propertyTimeZone) ? listing.propertyTimeZone : "UTC";
    let dates = [];
    let dayRefs = [];
    let daySnaps = [];
    const inventoryReservation = booking.inventoryReservation;
    let legacyLedgerRef = null;
    let legacyLedgerSnap = null;
    if (status === "approved" || status === "confirmed") {
      const checkIn = string(booking.checkIn, 10, "Arrival date");
      const checkOut = string(booking.checkOut, 10, "Departure date");
      if (!isBeforeLocalCheckIn(checkIn, timeZone, Date.now())) {
        throw new InventoryError(
          "failed-precondition",
          "Approved stays may be cancelled only before the check-in date in the property's local time."
        );
      }
      if (inventoryReservation) {
        if (inventoryReservation.count !== 1
          || typeof inventoryReservation.resourceId !== "string"
          || inventoryReservation.checkIn !== checkIn
          || inventoryReservation.checkOut !== checkOut) {
          throw new InventoryError("data-loss", "The reservation inventory record is inconsistent; contact support.");
        }
        dates = dateRange(checkIn, checkOut, MAX_BOOKING_NIGHTS);
        dayRefs = dates.map((date) => db.collection("inventoryDays")
          .doc(inventoryDayId(inventoryReservation.resourceId, date)));
        daySnaps = await Promise.all(dayRefs.map((ref) => transaction.get(ref)));
        if (daySnaps.some((snapshot) => !snapshot.exists
          || !Number.isInteger(snapshot.data().reservedCount)
          || snapshot.data().reservedCount < 1)) {
          throw new InventoryError("data-loss", "The reservation ledger is inconsistent; cancellation was not applied.");
        }
      } else {
        legacyLedgerRef = db.collection("listingReservations").doc(listingId);
        legacyLedgerSnap = await transaction.get(legacyLedgerRef);
      }
    }

    await createNotification(transaction, db, {
      recipientId: uid === guestId ? hostId : guestId,
      recipientRole: uid === guestId ? "host" : "traveler",
      actorId: uid,
      eventId: `booking-cancelled:${bookingId}`,
      type: "booking_cancelled",
      entityId: bookingId,
      title: "Booking cancelled",
      body: uid === guestId
        ? "A traveler cancelled a booking request or stay."
        : "A host cancelled an approved stay.",
    });
    const stamp = FieldValue.serverTimestamp();
    if (linkedRequest) {
      requestOutcome = spotRequestReleaseOutcome(linkedRequest, { timeZone, reopen: reopenRequest === true });
      applySpotRequestRelease(transaction, linkedRequest, {
        stamp,
        responseStatus: "withdrawn",
        outcome: requestOutcome,
        abandonReason: "requester_abandoned",
      });
    }
    transaction.update(bookingRef, {
      status: "cancelled",
      cancelledBy: uid,
      cancelledAt: stamp,
      cancellationReason: reason,
      cancellationTimeZone: timeZone,
      cancellationPolicyVersion: booking.cancellationPolicyVersion || CANCELLATION_POLICY_VERSION,
      ...(booking.cancellationPolicySnapshot ? {} : { cancellationPolicySnapshot: CANCELLATION_POLICY_TEXT }),
      ...(booking.hostId ? {} : { hostId }),
      ...(booking.guestId ? {} : { guestId }),
    });
    recordBookingTransition(transaction, db, {
      bookingId,
      previousStatus: status,
      status: "cancelled",
      actorId: uid,
      actorRole: uid === guestId ? "traveler" : "host",
      guestId,
      hostId,
      reasonCode: uid === guestId ? "cancelled_by_traveler" : "cancelled_by_host",
    });
    transaction.delete(db.collection("bookingPrivate").doc(bookingId));
    if (inventoryReservation) {
      dates.forEach((date, index) => {
        const prior = daySnaps[index].data();
        transaction.set(dayRefs[index], {
          ...prior,
          reservedCount: prior.reservedCount - 1,
          updatedAt: stamp,
        });
      });
    } else if (legacyLedgerSnap?.exists) {
      const range = {
        bookingId,
        guestId,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
      };
      const approvedRanges = legacyLedgerSnap.data().approvedRanges;
      if (Array.isArray(approvedRanges) && approvedRanges.some((item) =>
        item.bookingId === range.bookingId && item.guestId === range.guestId
        && item.checkIn === range.checkIn && item.checkOut === range.checkOut
      )) {
        transaction.update(legacyLedgerRef, {
          approvedRanges: FieldValue.arrayRemove(range),
          updatedAt: stamp,
          lastCancelledBookingId: bookingId,
        });
      }
    }
  });
  return { bookingId, duplicate, requestOutcome };
}

async function setListingDayMeta(db, auth, data) {
  const listingId = string(data?.listingId, 150, "Listing ID");
  const dates = Array.isArray(data?.dates) ? [...new Set(data.dates)] : [];
  if (!dates.length || dates.length > MAX_BLOCK_DATES || dates.some((date) => !isDate(date))) {
    throw new InventoryError("invalid-argument", `Choose between 1 and ${MAX_BLOCK_DATES} valid dates.`);
  }
  const patch = data?.patch;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)
    || Object.keys(patch).some((key) => !["blocked", "blockReason", "note", "signal"].includes(key))) {
    throw new InventoryError("invalid-argument", "The calendar update is invalid.");
  }
  if (patch.blocked !== undefined && typeof patch.blocked !== "boolean") {
    throw new InventoryError("invalid-argument", "The blocked setting must be true or false.");
  }
  const blockReason = patch.blockReason === undefined ? undefined : stringOrEmpty(patch.blockReason, 120, "Block reason");
  const note = patch.note === undefined ? undefined : stringOrEmpty(patch.note, 500, "Host note");
  const signals = ["none", "high", "maintenance", "private", "flex"];
  if (patch.signal !== undefined && !signals.includes(patch.signal)) {
    throw new InventoryError("invalid-argument", "Choose a supported demand signal.");
  }

  const listingRef = db.collection("listings").doc(listingId);
  await db.runTransaction(async (transaction) => {
    const listingSnap = await transaction.get(listingRef);
    if (!listingSnap.exists) throw new InventoryError("not-found", "This listing no longer exists.");
    const listing = listingSnap.data();
    const uid = assertListingOwner(auth, listing, listingId);
    const metaRefs = dates.map((date) => db.collection("dayMeta").doc(dayMetaId(listingId, date)));
    const metaSnaps = await Promise.all(metaRefs.map((ref) => transaction.get(ref)));
    if (patch.blocked === true) {
      const legacyQueries = contiguousDateRanges(dates)
        .map(([checkIn, checkOut]) => legacyBookingQuery(db, listingId, checkIn, checkOut));
      const [resourcesSnap, ...legacySnapshots] = await Promise.all([
        transaction.get(db.collection("listingInventory").where("listingId", "==", listingId)
          .where("active", "==", true).limit(MAX_RESOURCES_PER_LISTING + 1)),
        ...legacyQueries.map((query) => transaction.get(query)),
      ]);
      if (resourcesSnap.size > MAX_RESOURCES_PER_LISTING) {
        throw new InventoryError("failed-precondition", "This listing exceeds the configured inventory limit.");
      }
      const legacyBookings = mergeLegacySnapshots(legacySnapshots);
      if (legacyBookings.length > MAX_RELEVANT_LEGACY_BOOKINGS) {
        throw new InventoryError("failed-precondition", "Active legacy reservations need review before blocking these dates.");
      }
      const resources = resourcesSnap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
      const dayRefs = resources.flatMap((resource) => dates.map((date) =>
        db.collection("inventoryDays").doc(inventoryDayId(resource.id, date))
      ));
      const daySnaps = await Promise.all(dayRefs.map((ref) => transaction.get(ref)));
      const occupied = daySnaps.some((snapshot) => snapshot.exists && snapshot.data().reservedCount > 0)
        || dates.some((date) => legacyBookings.some((entry) => {
          const booking = entry.data();
          return !booking.inventoryReservation && isDate(booking.checkIn) && isDate(booking.checkOut)
            && booking.checkIn <= date && date < booking.checkOut;
        }));
      if (occupied) {
        throw new InventoryError("failed-precondition", "One or more selected dates have an approved reservation and cannot be blocked.");
      }
    }
    const stamp = FieldValue.serverTimestamp();
    dates.forEach((date, index) => {
      const previous = metaSnaps[index].exists ? metaSnaps[index].data() : {};
      transaction.set(metaRefs[index], {
        listingId,
        hostId: uid,
        date,
        blocked: patch.blocked ?? previous.blocked ?? false,
        blockReason: patch.blocked === false
          ? "" : blockReason ?? previous.blockReason ?? "",
        signal: patch.signal ?? previous.signal ?? "none",
        note: note ?? previous.note ?? "",
        updatedAt: stamp,
      });
    });
  });
  return { listingId, dates };
}

function stringOrEmpty(value, maximum, field) {
  if (typeof value !== "string" || value.length > maximum) {
    throw new InventoryError("invalid-argument", `${field} may not exceed ${maximum} characters.`);
  }
  return value.trim();
}

async function readInChunks(db, refs, chunkSize = 300) {
  const results = [];
  for (let start = 0; start < refs.length; start += chunkSize) {
    results.push(...await db.getAll(...refs.slice(start, start + chunkSize)));
  }
  return results;
}

module.exports = {
  InventoryError,
  contiguousDateRanges,
  legacyBookingQuery,
  acceptSpotResponse,
  MAX_BOOKING_NIGHTS,
  createBookingInquiry,
  approveBooking,
  cancelBooking,
  configureListingInventory,
  declineBooking,
  dateRange,
  getAvailability,
  getHostInventory,
  isBeforeLocalCheckIn,
  isDate,
  isTimeZone,
  localDateAt,
  setListingDayMeta,
  spotRequestDatesRemainValid,
};
