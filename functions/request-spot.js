/* eslint-disable @typescript-eslint/no-require-imports */
const { FieldValue } = require("firebase-admin/firestore");
const { isDeepStrictEqual } = require("node:util");
const { createNotification } = require("./notifications");

const MAX_ADDITIONAL_RVS = 10;
const MAX_GUESTS_OR_WORKERS = 100;
const MAX_BUDGET_USD = 100_000;
const PUBLIC_FIELDS = [
  "requestType", "locationText", "city", "state", "startDate", "endDate",
  "flexibleDates", "employerName", "teamName", "teamLocation",
  "representativeRole", "workersCount", "rigsCount", "spotsNeeded",
  "separateSpotsNeeded", "singleCoordinator", "stayDurationType", "primaryRv",
  "moreThanOneRv", "additionalRvs", "hookupsNeeded", "budgetMax",
  "budgetPeriod", "rvDetails", "note",
];
const RV_FIELDS = [
  "rigType", "rigLength", "hookupsPreference", "pullThroughPreference",
  "laundryNeed", "petsTraveling",
];
const RESPONSE_FIELDS = [
  "listingId", "hostingReadiness", "cityLocation", "stateRegion", "matchCity", "matchState",
  "rvSpotsOffered", "rvSpotsCount", "spaceDescription", "distanceToArea",
  "timeFrame", "stayLength", "accessType", "powerOption", "hasWater",
  "hasSewer", "hasWifi", "allowsPets", "fencedArea", "extraNotes", "fullName",
  "email", "phone", "openToCall",
];

class RequestSpotError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RequestSpotError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new RequestSpotError(code, message);
}

function authenticatedUid(auth, requireVerified) {
  if (!auth || typeof auth.uid !== "string" || !auth.uid) {
    fail("unauthenticated", "Sign in before managing this request.");
  }
  if (requireVerified && auth.token?.email_verified !== true) {
    fail("failed-precondition", "Verify your email before submitting this request.");
  }
  return auth.uid;
}

function boundedString(value, maximum, field, allowEmpty) {
  if (typeof value !== "string" || value.length > maximum
    || (!allowEmpty && value.trim().length === 0)) {
    fail("invalid-argument", `${field} is invalid.`);
  }
  return value.trim();
}

function validDate(value) {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateRvProfile(profile) {
  if (!profile || typeof profile !== "object" || Array.isArray(profile)
    || Object.keys(profile).some((key) => !RV_FIELDS.includes(key))) {
    fail("invalid-argument", "An RV profile contains unsupported fields.");
  }
  for (const [field, maximum] of [
    ["rigType", 40],
    ["hookupsPreference", 40],
    ["pullThroughPreference", 24],
    ["laundryNeed", 24],
  ]) {
    if (profile[field] !== undefined) boundedString(profile[field], maximum, field, true);
  }
  if (profile.rigLength !== undefined) {
    const length = profile.rigLength;
    if (!((typeof length === "string" && length.length <= 8)
      || (typeof length === "number" && Number.isFinite(length) && length >= 0 && length <= 200))) {
      fail("invalid-argument", "RV length is invalid.");
    }
  }
  if (profile.petsTraveling !== undefined
    && typeof profile.petsTraveling !== "boolean"
    && !(typeof profile.petsTraveling === "string" && profile.petsTraveling.length <= 8)) {
    fail("invalid-argument", "Pet preference is invalid.");
  }
}

function validatePublicSource(source, uid) {
  if (!source || source.requesterId !== uid || source.status !== "draft"
    || source.isFinalized !== false) {
    fail("failed-precondition", "Only your editable draft can be submitted.");
  }
  if (source.primaryRv !== undefined) validateRvProfile(source.primaryRv);
  if (!source.createdAt || typeof source.createdAt.toDate !== "function") {
    fail("failed-precondition", "This request draft has no trusted creation timestamp.");
  }
  if (source.additionalRvs !== undefined) {
    if (!Array.isArray(source.additionalRvs) || source.additionalRvs.length > MAX_ADDITIONAL_RVS) {
      fail("invalid-argument", "The legacy RV profile list is invalid.");
    }
    source.additionalRvs.forEach(validateRvProfile);
  }
  for (const [field, maximum] of [
    ["requestType", 80], ["locationText", 80], ["city", 120], ["state", 40],
    ["employerName", 100], ["teamName", 100], ["teamLocation", 120],
    ["representativeRole", 80], ["stayDurationType", 40],
    ["hookupsNeeded", 80], ["budgetPeriod", 20], ["rvDetails", 1600], ["note", 500],
  ]) {
    if (source[field] !== undefined) boundedString(source[field], maximum, field, true);
  }
  for (const field of ["startDate", "endDate"]) {
    if (!validDate(source[field])) fail("invalid-argument", `${field} is invalid.`);
  }
  if (source.startDate && source.endDate && source.endDate <= source.startDate) {
    fail("invalid-argument", "The departure date must be after arrival.");
  }
  for (const field of ["flexibleDates", "separateSpotsNeeded", "singleCoordinator", "moreThanOneRv"]) {
    if (source[field] !== undefined && typeof source[field] !== "boolean") {
      fail("invalid-argument", `${field} is invalid.`);
    }
  }
  for (const field of ["workersCount", "rigsCount", "spotsNeeded"]) {
    if (source[field] !== undefined
        && (!Number.isInteger(source[field]) || source[field] < 0
          || (field === "workersCount" || field === "spotsNeeded"
            ? source[field] > MAX_GUESTS_OR_WORKERS
            : source[field] > MAX_ADDITIONAL_RVS + 1))) {
        fail("invalid-argument", `${field} must be within the approved marketplace limits.`);
    }
  }
  if (source.budgetMax !== undefined
    && (typeof source.budgetMax !== "number" || !Number.isFinite(source.budgetMax)
      || source.budgetMax < 0 || source.budgetMax > MAX_BUDGET_USD)) {
      fail("invalid-argument", "The stay budget must not exceed USD $100,000.");
  }
}

function validateDraft(data, uid) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    fail("invalid-argument", "Request draft data is required.");
  }
  const allowedFields = new Set([
    ...PUBLIC_FIELDS, "requesterId", "publicVersion", "status", "isFinalized",
  ]);
  if (Object.keys(data).some((key) => !allowedFields.has(key))) {
    fail("invalid-argument", "The request draft contains unsupported fields.");
  }
  if (data.requesterId !== uid || data.publicVersion !== 2
    || data.status !== "draft" || data.isFinalized !== false) {
    fail("invalid-argument", "Request draft ownership or status is invalid.");
  }
  validatePublicSource({
    ...data,
    createdAt: { toDate: () => new Date() },
  }, uid);
  const result = {};
  for (const field of PUBLIC_FIELDS) {
    if (data[field] !== undefined) result[field] = data[field];
  }
  return result;
}

function validatePrivateFields(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    fail("invalid-argument", "Private contact details are required.");
  }
  const allowed = new Set([
    "contactName", "contactEmail", "contactPhone", "bestContactMethod",
    "openToNearby", "notifyMatches", "finalNotes", "priorityPreferences",
  ]);
  if (Object.keys(data).some((key) => !allowed.has(key))) {
    fail("invalid-argument", "Private contact details contain unsupported fields.");
  }
  const contactName = boundedString(data.contactName, 120, "Contact name");
  const contactEmail = boundedString(data.contactEmail, 160, "Contact email");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    fail("invalid-argument", "Contact email is invalid.");
  }
  const contactPhone = data.contactPhone === undefined
    ? ""
    : boundedString(data.contactPhone, 40, "Contact phone", true);
  if (data.bestContactMethod !== undefined
    && !["Email", "Phone", "Text"].includes(data.bestContactMethod)) {
    fail("invalid-argument", "Preferred contact method is invalid.");
  }
  for (const field of ["openToNearby", "notifyMatches"]) {
    if (data[field] !== undefined && typeof data[field] !== "boolean") {
      fail("invalid-argument", `${field} is invalid.`);
    }
  }
  const finalNotes = data.finalNotes === undefined
    ? ""
    : boundedString(data.finalNotes, 1000, "Final notes", true);
  const priorityPreferences = data.priorityPreferences ?? [];
  const allowedPreferences = new Set([
    "Safe Area", "Full Hookups", "50A Power", "Pet Friendly",
    "Pull-Through", "Laundry Access", "Wi-Fi", "Near Jobsite",
    "Quiet Stay", "Flexible Dates",
  ]);
  if (!Array.isArray(priorityPreferences) || priorityPreferences.length > 10
    || priorityPreferences.some((value) => !allowedPreferences.has(value))) {
    fail("invalid-argument", "Contact preferences are invalid.");
  }
  return {
    contactName,
    contactEmail,
    contactPhone,
    bestContactMethod: data.bestContactMethod ?? "Email",
    openToNearby: data.openToNearby ?? false,
    notifyMatches: data.notifyMatches ?? false,
    finalNotes,
    priorityPreferences,
  };
}

function validateChildProfile(data, requestId, uid) {
  if (!data || data.requestId !== requestId || data.requesterId !== uid
    || !data.profile || typeof data.profile !== "object" || Array.isArray(data.profile)) {
    fail("failed-precondition", "An additional RV profile could not be verified.");
  }
  validateRvProfile(data.profile);
}

function validateLinkedResponse(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)
    || Object.keys(data).some((key) => !RESPONSE_FIELDS.includes(key))) {
    fail("invalid-argument", "The host response contains unsupported fields.");
  }
  const result = {};
  result.listingId = boundedString(data.listingId, 150, "Listing ID");
  if (result.listingId.includes("/")) fail("invalid-argument", "Listing ID is invalid.");
  for (const [field, max] of [
    ["hostingReadiness", 40], ["cityLocation", 120], ["stateRegion", 40],
    ["matchCity", 120], ["matchState", 40], ["rvSpotsOffered", 3],
    ["spaceDescription", 1200], ["distanceToArea", 160], ["timeFrame", 40],
    ["stayLength", 40], ["accessType", 40], ["powerOption", 40],
    ["extraNotes", 1000], ["fullName", 120], ["email", 160], ["phone", 40],
  ]) {
    result[field] = boundedString(data[field], max, field, field === "phone" || field === "extraNotes");
  }
  if (!["Exploring potential", "Partial setup available", "Fully rig-ready spot"]
    .includes(result.hostingReadiness)) {
    fail("invalid-argument", "Hosting readiness is invalid.");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) {
    fail("invalid-argument", "Email address is invalid.");
  }
  if (!Number.isInteger(data.rvSpotsCount) || data.rvSpotsCount < 0 || data.rvSpotsCount > 99) {
    fail("invalid-argument", "The offered space count is invalid.");
  }
  result.rvSpotsCount = data.rvSpotsCount;
  for (const field of ["hasWater", "hasSewer", "hasWifi", "allowsPets", "fencedArea", "openToCall"]) {
    if (typeof data[field] !== "boolean") fail("invalid-argument", `${field} is invalid.`);
    result[field] = data[field];
  }
  return result;
}

function requestIdFrom(data) {
  const requestId = data?.requestId;
  if (typeof requestId !== "string" || requestId.length < 1 || requestId.length > 150
    || requestId.includes("/")) {
    fail("invalid-argument", "Request ID is invalid.");
  }
  return requestId;
}

async function saveDraft(db, auth, data) {
  const uid = authenticatedUid(auth, true);
  const requestId = requestIdFrom(data);
  const fields = validateDraft(data.draft, uid);
  const requestRef = db.collection("spotRequests").doc(requestId);
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(requestRef);
    if (snapshot.exists) {
      const current = snapshot.data();
      if (current.requesterId !== uid) {
        fail("permission-denied", "You are not authorized to edit this draft.");
      }
      if (current.status !== "draft" || current.isFinalized !== false) {
        fail("failed-precondition", "This request is no longer an editable draft.");
      }
      transaction.update(requestRef, {
        ...fields,
        requesterId: uid,
        publicVersion: 2,
        status: "draft",
        isFinalized: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }
    transaction.create(requestRef, {
      ...fields,
      requesterId: uid,
      publicVersion: 2,
      status: "draft",
      isFinalized: false,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { requestId, status: "draft" };
}

async function finalizeRequest(db, auth, data) {
  const uid = authenticatedUid(auth, true);
  const requestId = requestIdFrom(data);
  const privateFields = validatePrivateFields(data.privateFields);
  const requestRef = db.collection("spotRequests").doc(requestId);
  const publicRef = db.collection("spotRequestPublic").doc(requestId);
  const privateRef = db.collection("spotRequestPrivate").doc(requestId);
  const sourceProfilesRef = requestRef.collection("additionalRvs");
  const publicProfilesRef = publicRef.collection("additionalRvs");
  const fieldValue = FieldValue;

  await db.runTransaction(async (transaction) => {
    const [requestSnap, publicSnap, privateSnap, sourceProfiles, publicProfiles] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(publicRef),
      transaction.get(privateRef),
      transaction.get(sourceProfilesRef),
      transaction.get(publicProfilesRef),
    ]);
    if (!requestSnap.exists) fail("not-found", "We couldn't find that request.");
    const source = requestSnap.data();
    validatePublicSource(source, uid);
    if (publicSnap.exists) {
      fail("failed-precondition", "This request already has a public projection.");
    }
    if (privateSnap.exists && privateSnap.data().requesterId !== uid) {
      fail("permission-denied", "This request's private details have a different owner.");
    }
    if (sourceProfiles.size > MAX_ADDITIONAL_RVS || publicProfiles.size !== sourceProfiles.size) {
      fail("failed-precondition", "Additional RV profiles need review before submission.");
    }
    const publicProfilesById = new Map(publicProfiles.docs.map((profile) => [profile.id, profile.data()]));
    for (const profile of sourceProfiles.docs) {
      const sourceData = profile.data();
      validateChildProfile(sourceData, requestId, uid);
      const publicData = publicProfilesById.get(profile.id);
      validateChildProfile(publicData, requestId, uid);
      if (!isDeepStrictEqual(publicData.profile, sourceData.profile)) {
        fail("failed-precondition", "An additional RV profile projection is out of sync.");
      }
    }

    const projection = {
      requestId,
      requesterId: uid,
      publicVersion: 2,
      status: "open",
      isFinalized: true,
      createdAt: source.createdAt,
      updatedAt: fieldValue.serverTimestamp(),
      finalizedAt: fieldValue.serverTimestamp(),
    };
    for (const field of PUBLIC_FIELDS) {
      if (source[field] !== undefined) projection[field] = source[field];
    }
    const createdAt = privateSnap.exists
      ? privateSnap.data().createdAt
      : fieldValue.serverTimestamp();
    transaction.update(requestRef, {
      publicVersion: 2,
      status: "open",
      isFinalized: true,
      finalizedAt: fieldValue.serverTimestamp(),
      updatedAt: fieldValue.serverTimestamp(),
    });
    transaction.create(publicRef, projection);
    transaction.set(privateRef, {
      requestId,
      requesterId: uid,
      ...privateFields,
      createdAt,
      updatedAt: fieldValue.serverTimestamp(),
    });
  });
  return { requestId, status: "open" };
}

async function closeRequest(db, auth, data) {
  const uid = authenticatedUid(auth, false);
  const requestId = requestIdFrom(data);
  const requestRef = db.collection("spotRequests").doc(requestId);
  const publicRef = db.collection("spotRequestPublic").doc(requestId);
  const fieldValue = FieldValue;
  await db.runTransaction(async (transaction) => {
    const [requestSnap, publicSnap] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(publicRef),
    ]);
    if (!requestSnap.exists) fail("not-found", "This request could not be found.");
    const source = requestSnap.data();
    if (source.requesterId !== uid) fail("permission-denied", "You are not authorized to close this request.");
    if (source.status !== "open" || source.isFinalized !== true) {
      fail("failed-precondition", "Only an open, finalized request can be closed.");
    }
    if (publicSnap.exists) {
      const projection = publicSnap.data();
      if (projection.requesterId !== uid || projection.status !== "open") {
        fail("failed-precondition", "The public request projection is not in a closable state.");
      }
      transaction.update(publicRef, {
        status: "closed",
        closedAt: fieldValue.serverTimestamp(),
        updatedAt: fieldValue.serverTimestamp(),
      });
    }
    transaction.update(requestRef, {
      status: "closed",
      closedAt: fieldValue.serverTimestamp(),
      updatedAt: fieldValue.serverTimestamp(),
    });
  });
  return { requestId, status: "closed" };
}

async function createLinkedResponse(db, auth, data) {
  const uid = authenticatedUid(auth, true);
  const requestId = requestIdFrom(data);
  const response = validateLinkedResponse(data.response);
  const requestRef = db.collection("spotRequestPublic").doc(requestId);
  const responseId = `${requestId}__${uid}`;
  const responseRef = db.collection("hostOpportunities").doc(responseId);
  const userRef = db.collection("users").doc(uid);
  const listingRef = db.collection("listings").doc(response.listingId);
  const fieldValue = FieldValue;
  await db.runTransaction(async (transaction) => {
    const [requestSnap, responseSnap, userSnap, listingSnap] = await Promise.all([
      transaction.get(requestRef),
      transaction.get(responseRef),
      transaction.get(userRef),
      transaction.get(listingRef),
    ]);
    if (!requestSnap.exists) fail("not-found", "We couldn't find that request.");
    const request = requestSnap.data();
    if (request.status !== "open" || request.isFinalized !== true) {
      fail("failed-precondition", "This request is not open for host responses.");
    }
    if (request.requesterId === uid) {
      fail("permission-denied", "You cannot respond to your own request.");
    }
    if (!userSnap.exists || userSnap.data().role !== "host") {
      fail("permission-denied", "Only host accounts can respond to requests.");
    }
    if (!listingSnap.exists || listingSnap.data().hostId !== uid) {
      fail("permission-denied", "Link a listing that you manage before responding.");
    }
    if (responseSnap.exists) fail("already-exists", "You already responded to this request.");
    await createNotification(transaction, db, {
      recipientId: request.requesterId,
      recipientRole: "traveler",
      actorId: uid,
      eventId: `spot-response:${responseId}`,
      type: "spot_response",
      entityId: requestId,
      title: "A host responded to your Request a Spot",
      body: "Open your request to review the host's response.",
    });
    transaction.create(responseRef, {
      ...response,
      requestId,
      hostId: uid,
      requesterId: request.requesterId,
      submissionType: "respond_to_request",
      sourceType: "host_opportunity",
      sourcePage: "request-spot/respond",
      status: "new",
      reviewStage: "submitted",
      createdAt: fieldValue.serverTimestamp(),
      updatedAt: fieldValue.serverTimestamp(),
    });
  });
  return { responseId };
}

module.exports = {
  RequestSpotError,
  closeRequest,
  createLinkedResponse,
  finalizeRequest,
  saveDraft,
};
