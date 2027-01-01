/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto");
const { FieldValue } = require("firebase-admin/firestore");
const { isValidMoneyAmount, validatePricingDetails } = require("./pricing-estimate");

const LISTING_TYPES = new Set(["rv_space", "land_space", "host_rv", "mobile_home", "cabin"]);
const ACCOMMODATION_TYPES = new Set(["host_rv", "mobile_home", "cabin"]);
const RV_TYPES = new Set([
  "Class A", "Class B", "Class C", "Travel trailer", "5th wheel",
  "Toy hauler", "Pop-up", "Truck camper", "Other",
]);
const BED_TYPES = ["single", "double", "queen", "king", "bunk", "sofa"];
const AMENITY_STATES = new Set([
  "unknown", "available", "private", "shared", "unavailable", "not_applicable",
]);
const STAY_AMENITIES = new Set([
  "wifi", "heating", "airConditioning", "fullKitchen", "kitchenette", "refrigerator",
  "microwave", "cooktop", "oven", "bathroom", "shower", "hotWater", "linens", "towels",
  "laundry", "parking", "outdoorSeating", "picnicTable", "grill", "firePit", "porchDeck",
  "petsAllowed", "stepFreeEntrance", "connectedPower", "potableWater", "sewerConnection",
  "holdingTank", "smokeAlarm", "coAlarm", "fireExtinguisher",
]);
const RV_AMENITIES = new Set([
  "connectedPower", "potableWater", "sewerConnection", "holdingTank",
]);
const LISTING_FIELD_KEYS = new Set([
  "title", "city", "state", "price", "pricingType", "pricing", "description",
  "nearbyAttractions", "listingType", "maxLengthFt", "hookups", "rvCompatibility",
  "power", "water", "sewer", "laundry", "wifi", "petsAllowed", "firePit",
  "picnicTable", "pullThrough", "trashPickup", "securityCameras", "gym",
  "bathrooms", "showers", "accommodation", "stayAmenities",
]);
const PRIVATE_FIELD_KEYS = new Set([
  "hostId", "accessInstructions", "exactLat", "exactLng", "geocodeAddress",
  "placeId", "isDemoRecord", "updatedAt", "writeRevision",
]);
const PUBLIC_SECRET_KEYS = new Set([
  "exactLat", "exactLng", "formattedAddress", "address", "streetAddress",
  "exactAddress", "privateAddress", "accessInstructions", "arrivalInstructions",
  "gateCode", "email", "emailAddress", "phone", "phoneNumber", "telephone",
  "contact", "contactInfo", "contactDetails", "contactEmail", "contactPhone",
  "hostEmail", "hostPhone", "ownerEmail", "ownerPhone", "requesterEmail",
  "requesterPhone",
]);
const OPERATION_RECEIPT_TTL_POLICY = "Receipts are retained indefinitely; cleanup requires a separately reviewed policy.";
const MAX_LISTING_PHOTOS = 8;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class ListingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ListingError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new ListingError(code, message);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function exactKeys(value, allowed, field) {
  if (!isRecord(value) || Object.keys(value).some((key) => !allowed.has(key))) {
    fail("invalid-argument", `${field} contains unsupported fields.`);
  }
}

function boundedString(value, maximum, field, allowEmpty = true) {
  if (typeof value !== "string" || value.length > maximum || (!allowEmpty && !value.trim())) {
    fail("invalid-argument", `${field} is invalid.`);
  }
}

function identifier(value, field) {
  if (typeof value !== "string" || value.length < 1 || value.length > 150 || value.includes("/")) {
    fail("invalid-argument", `${field} is invalid.`);
  }
}

function operationId(value) {
  if (typeof value !== "string" || !UUID_V4.test(value)) {
    fail("invalid-argument", "operationId must be a UUID v4.");
  }
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

function canonicalDigest(value) {
  return createHash("sha256").update(JSON.stringify(stableValue(value))).digest("hex");
}

function receiptRef(db, uid, opId) {
  const key = createHash("sha256").update(`${uid}\u0000${opId}`).digest("hex");
  return db.collection("listingWriteReceipts").doc(key);
}

function requireVerifiedHostClaim(auth) {
  if (!auth || typeof auth.uid !== "string" || !auth.uid) {
    fail("unauthenticated", "Sign in before managing listings.");
  }
  if (auth.token?.email_verified !== true) {
    fail("failed-precondition", "Verify your email before managing listings.");
  }
  return auth.uid;
}

function validatePricing(pricing) {
  const error = validatePricingDetails(pricing);
  if (error) fail("invalid-argument", error);
}

function validateRvCompatibility(value) {
  const keys = new Set([
    "rvTypesAllowed", "maxHeightFt", "maxWidthFt", "entranceClearanceFt",
    "roadSurface", "siteAccess", "stepFreeEntrance", "additionalParkingSpaces",
    "accessInstructions", "turningLimitations", "restrictions",
  ]);
  exactKeys(value, keys, "rvCompatibility");
  if (Object.keys(value).length !== keys.size) {
    fail("invalid-argument", "rvCompatibility is incomplete.");
  }
  if (!Array.isArray(value.rvTypesAllowed) || value.rvTypesAllowed.length > RV_TYPES.size
    || value.rvTypesAllowed.some((type) => !RV_TYPES.has(type))
    || new Set(value.rvTypesAllowed).size !== value.rvTypesAllowed.length) {
    fail("invalid-argument", "rvCompatibility contains unsupported RV types.");
  }
  for (const [field, minimum, maximum] of [
    ["maxHeightFt", 6, 30],
    ["maxWidthFt", 6, 15],
    ["entranceClearanceFt", 6, 30],
  ]) {
    const number = value[field];
    if (number !== null && (typeof number !== "number" || !Number.isFinite(number)
      || number < minimum || number > maximum)) {
      fail("invalid-argument", `rvCompatibility.${field} is invalid.`);
    }
  }
  if (!["paved", "gravel", "dirt", "mixed", "unknown"].includes(value.roadSurface)
    || !["pull_through", "back_in", "both", "unknown"].includes(value.siteAccess)
    || !["available", "unavailable", "unknown"].includes(value.stepFreeEntrance)) {
    fail("invalid-argument", "rvCompatibility contains unsupported access values.");
  }
  if (value.additionalParkingSpaces !== null
    && (!Number.isInteger(value.additionalParkingSpaces)
      || value.additionalParkingSpaces < 0 || value.additionalParkingSpaces > 50)) {
    fail("invalid-argument", "rvCompatibility.additionalParkingSpaces is invalid.");
  }
  if (value.accessInstructions !== "") {
    fail("invalid-argument", "Private arrival instructions must not be stored on public listings.");
  }
  boundedString(value.turningLimitations, 500, "rvCompatibility.turningLimitations");
  boundedString(value.restrictions, 500, "rvCompatibility.restrictions");
}

function validateAccommodation(value, type) {
  const keys = new Set([
    "maxGuests", "bedrooms", "sleepingAreas", "beds", "bathrooms",
    "checkInFrom", "checkInTo", "checkOutBy", "houseRules", "rvType",
    "rvLengthFt", "utilityNotes", "accessNotes",
  ]);
  exactKeys(value, keys, "accommodation");
  if (Object.keys(value).length !== keys.size) {
    fail("invalid-argument", "Accommodation details are incomplete.");
  }
  if (!Number.isInteger(value.maxGuests) || value.maxGuests < 1 || value.maxGuests > 30
    || !Number.isInteger(value.bedrooms) || value.bedrooms < 0 || value.bedrooms > 20
    || !Number.isInteger(value.sleepingAreas) || value.sleepingAreas < 1 || value.sleepingAreas > 20
    || typeof value.bathrooms !== "number" || !Number.isFinite(value.bathrooms)
    || value.bathrooms < 0 || value.bathrooms > 20 || !Number.isInteger(value.bathrooms * 2)) {
    fail("invalid-argument", "Accommodation capacity values are invalid.");
  }
  exactKeys(value.beds, new Set(BED_TYPES), "accommodation.beds");
  if (Object.keys(value.beds).length !== BED_TYPES.length
    || BED_TYPES.some((key) => !Number.isInteger(value.beds[key])
      || value.beds[key] < 0 || value.beds[key] > 30)
    || !BED_TYPES.some((key) => value.beds[key] > 0)) {
    fail("invalid-argument", "Accommodation bed counts are invalid.");
  }
  for (const key of ["checkInFrom", "checkInTo", "checkOutBy"]) {
    if (typeof value[key] !== "string" || (value[key] !== ""
      && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value[key]))) {
      fail("invalid-argument", `accommodation.${key} is invalid.`);
    }
  }
  if (value.checkInFrom && value.checkInTo && value.checkInFrom > value.checkInTo) {
    fail("invalid-argument", "Accommodation check-in times are inconsistent.");
  }
  boundedString(value.houseRules, 2000, "accommodation.houseRules");
  boundedString(value.utilityNotes, 1000, "accommodation.utilityNotes");
  boundedString(value.accessNotes, 500, "accommodation.accessNotes");
  boundedString(value.rvType, 80, "accommodation.rvType");
  if (value.rvLengthFt !== null && (typeof value.rvLengthFt !== "number"
    || !Number.isFinite(value.rvLengthFt) || value.rvLengthFt <= 0 || value.rvLengthFt > 100)) {
    fail("invalid-argument", "accommodation.rvLengthFt is invalid.");
  }
  if (type === "host_rv" && (!value.rvType.trim() || value.rvLengthFt === null)) {
    fail("invalid-argument", "Host-provided RV type and length are required.");
  }
}

function validateStayAmenities(value, type) {
  exactKeys(value, STAY_AMENITIES, "stayAmenities");
  for (const [key, state] of Object.entries(value)) {
    if (!AMENITY_STATES.has(state) || (RV_AMENITIES.has(key) && type !== "host_rv")) {
      fail("invalid-argument", `stayAmenities.${key} is invalid for this listing type.`);
    }
  }
}

function validatePublicFields(data, { create = false } = {}) {
  if (!isRecord(data)) fail("invalid-argument", "publicFields must be an object.");
  for (const key of Object.keys(data)) {
    if (!LISTING_FIELD_KEYS.has(key)) fail("invalid-argument", `Unsupported listing field: ${key}.`);
  }
  if (create && !LISTING_TYPES.has(data.listingType)) {
    fail("invalid-argument", "A supported listingType is required.");
  }
  const type = data.listingType;
  const hasListingType = Object.hasOwn(data, "listingType");
  if (hasListingType && !LISTING_TYPES.has(type)) {
    fail("invalid-argument", "A supported listingType is required.");
  }
  const typed = hasListingType && LISTING_TYPES.has(type);
  if (typed) {
    boundedString(data.title, 200, "title", false);
    boundedString(data.city, 120, "city", false);
    if (typeof data.state !== "string" || !/^[A-Z]{2}$/.test(data.state)) {
      fail("invalid-argument", "state must be a two-letter region code.");
    }
    boundedString(data.description, 800, "description", !ACCOMMODATION_TYPES.has(type));
    if (!isValidMoneyAmount(data.price)) fail("invalid-argument", "price is invalid.");
    if (!["Night", "Weekly", "Monthly"].includes(data.pricingType)) {
      fail("invalid-argument", "pricingType is invalid.");
    }
    validatePricing(data.pricing);
    if (data.nearbyAttractions !== undefined) {
      boundedString(data.nearbyAttractions, 1000, "nearbyAttractions");
    }
    if (ACCOMMODATION_TYPES.has(type)) {
      for (const key of [
        "maxLengthFt", "hookups", "rvCompatibility", "power", "water", "sewer", "laundry",
        "pullThrough", "trashPickup", "securityCameras", "gym",
      ]) {
        if (Object.hasOwn(data, key)) {
          fail("invalid-argument", `${key} is not valid for accommodation listings.`);
        }
      }
      validateAccommodation(data.accommodation, type);
      if (data.stayAmenities === undefined) {
        fail("invalid-argument", "stayAmenities is required for accommodation listings.");
      }
      validateStayAmenities(data.stayAmenities, type);
      for (const key of ["wifi", "petsAllowed", "firePit", "picnicTable", "bathrooms", "showers"]) {
        if (data[key] !== undefined && typeof data[key] !== "boolean") {
          fail("invalid-argument", `${key} must be a boolean.`);
        }
      }
    } else {
      if (data.maxLengthFt !== undefined && (typeof data.maxLengthFt !== "number"
        || !Number.isFinite(data.maxLengthFt) || !Number.isInteger(data.maxLengthFt)
        || data.maxLengthFt < 0 || data.maxLengthFt > 50)) {
        fail("invalid-argument", "Maximum RV length must be a whole number from 0 to 50 feet.");
      }
      if (data.hookups !== undefined && !["Full", "Partial", "None"].includes(data.hookups)) {
        fail("invalid-argument", "hookups is invalid.");
      }
      if (data.rvCompatibility !== undefined) validateRvCompatibility(data.rvCompatibility);
      for (const key of ["power", "water", "sewer", "laundry"]) {
        if (data[key] !== undefined) boundedString(data[key], 80, key);
      }
      for (const key of [
        "wifi", "petsAllowed", "firePit", "picnicTable", "pullThrough",
        "trashPickup", "securityCameras", "gym", "bathrooms", "showers",
      ]) {
        if (data[key] !== undefined && typeof data[key] !== "boolean") {
          fail("invalid-argument", `${key} must be a boolean.`);
        }
      }
      if (data.accommodation !== undefined || data.stayAmenities !== undefined) {
        fail("invalid-argument", "RV and land listings cannot contain accommodation fields.");
      }
    }
    return;
  }

  if (create) fail("invalid-argument", "A supported listing type is required.");
  validateLegacyPublicFields(data);
}

function validateLegacyPublicFields(data) {
  if (data.title !== undefined) boundedString(data.title, 200, "title", false);
  if (data.city !== undefined) boundedString(data.city, 120, "city", false);
  if (data.state !== undefined && (typeof data.state !== "string" || data.state.length !== 2)) {
    fail("failed-precondition", "This legacy listing has an unsupported state value.");
  }
  if (data.description !== undefined) boundedString(data.description, 800, "description");
  if (data.nearbyAttractions !== undefined) boundedString(data.nearbyAttractions, 1000, "nearbyAttractions");
  if (data.price !== undefined && !isValidMoneyAmount(data.price)) fail("invalid-argument", "price is invalid.");
  if (data.pricePerNight !== undefined && !isValidMoneyAmount(data.pricePerNight)) {
    fail("failed-precondition", "This legacy listing has an unsupported price.");
  }
  if (data.pricingType !== undefined && !["Night", "Weekly", "Monthly"].includes(data.pricingType)) {
    fail("failed-precondition", "This legacy listing has an unsupported pricing period.");
  }
  if (data.pricing !== undefined) validatePricing(data.pricing);
  if (data.rvCompatibility !== undefined) validateRvCompatibility(data.rvCompatibility);
}

function publicSecrets(value, location = "listing") {
  if (!isRecord(value) && !Array.isArray(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (PUBLIC_SECRET_KEYS.has(key)
      && !(key === "accessInstructions" && child === "")) {
      fail("failed-precondition", `Unsafe public field ${location}.${key} requires review.`);
    }
    publicSecrets(child, `${location}.${key}`);
  }
}

function validCoordinatePair(value) {
  return isRecord(value)
    && typeof value.lat === "number" && Number.isFinite(value.lat)
    && value.lat >= -90 && value.lat <= 90
    && typeof value.lng === "number" && Number.isFinite(value.lng)
    && value.lng >= -180 && value.lng <= 180;
}

function coarseCoordinate(value, minimum, maximum) {
  const rounded = Math.round(value / 0.01) * 0.01;
  if (Math.abs(rounded - value) > 0.000001) return Number(rounded.toFixed(2));
  const shifted = rounded + 0.01 <= maximum ? rounded + 0.01 : rounded - 0.01;
  return Number(Math.max(minimum, Math.min(maximum, shifted)).toFixed(2));
}

function publicLocationFields(location) {
  if (location === null) return {};
  if (!validCoordinatePair(location)) fail("invalid-argument", "Exact location coordinates are invalid.");
  return {
    lat: coarseCoordinate(location.lat, -90, 90),
    lng: coarseCoordinate(location.lng, -180, 180),
    locationPrecision: "coarse",
  };
}

function validateExactLocation(value) {
  if (value === null) return;
  exactKeys(value, new Set(["lat", "lng", "geocodeAddress", "placeId"]), "exactLocation");
  if (!validCoordinatePair(value)) fail("invalid-argument", "Exact location coordinates are invalid.");
  boundedString(value.geocodeAddress, 512, "exactLocation.geocodeAddress");
  boundedString(value.placeId, 256, "exactLocation.placeId");
}

function validatePrivateFields(value) {
  exactKeys(value, new Set(["accessInstructions", "exactLocation"]), "privateFields");
  boundedString(value.accessInstructions, 2000, "accessInstructions");
  if (!Object.hasOwn(value, "exactLocation")) {
    fail("invalid-argument", "privateFields.exactLocation is required.");
  }
  validateExactLocation(value.exactLocation);
}

function validatePrivateDocument(data, uid) {
  exactKeys(data, PRIVATE_FIELD_KEYS, "listingPrivate");
  if (data.hostId !== uid) fail("permission-denied", "The private listing owner does not match.");
  if (data.accessInstructions !== undefined) boundedString(data.accessInstructions, 2000, "accessInstructions");
  if (data.updatedAt !== undefined
    && !(data.updatedAt instanceof Date)
    && typeof data.updatedAt?.toDate !== "function") {
    fail("failed-precondition", "This private listing has an unsupported update timestamp.");
  }
  if (data.isDemoRecord !== undefined && data.isDemoRecord !== true) {
    fail("failed-precondition", "This private listing has an unsupported demo marker.");
  }
  const hasLat = Object.hasOwn(data, "exactLat");
  const hasLng = Object.hasOwn(data, "exactLng");
  if (hasLat !== hasLng || (hasLat && !validCoordinatePair({ lat: data.exactLat, lng: data.exactLng }))) {
    fail("failed-precondition", "This private listing has invalid exact coordinates.");
  }
  if (data.geocodeAddress !== undefined) boundedString(data.geocodeAddress, 512, "geocodeAddress");
  if (data.placeId !== undefined) boundedString(data.placeId, 256, "placeId");
  if (data.writeRevision !== undefined
    && (!Number.isSafeInteger(data.writeRevision) || data.writeRevision < 0)) {
    fail("failed-precondition", "This private listing has an unsupported write revision.");
  }
}

function cloneValue(value) {
  if (Array.isArray(value)) return value.map(cloneValue);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, cloneValue(child)]));
  }
  return value;
}

const NESTED_PATCH_KEYS = {
  pricing: new Set([
    "electricityMode", "includedElectricityKwh", "electricityRatePerKwh",
    "refundableDeposit", "cleaningFee", "mandatoryFee", "mandatoryFeeLabel",
    "petFee", "additionalVehicleFee",
  ]),
  rvCompatibility: new Set([
    "rvTypesAllowed", "maxHeightFt", "maxWidthFt", "entranceClearanceFt",
    "roadSurface", "siteAccess", "stepFreeEntrance", "additionalParkingSpaces",
    "accessInstructions", "turningLimitations", "restrictions",
  ]),
  accommodation: new Set([
    "maxGuests", "bedrooms", "sleepingAreas", "beds", "bathrooms",
    "checkInFrom", "checkInTo", "checkOutBy", "houseRules", "rvType",
    "rvLengthFt", "utilityNotes", "accessNotes",
  ]),
  stayAmenities: STAY_AMENITIES,
};

function applyPublicPatch(current, patch) {
  exactKeys(patch, new Set(Object.keys(patch || {})), "publicPatch");
  const result = cloneValue(current);
  for (const [path, value] of Object.entries(patch)) {
    const parts = path.split(".");
    const isBedCountPath = parts.length === 3
      && parts[0] === "accommodation"
      && parts[1] === "beds"
      && BED_TYPES.includes(parts[2]);
    if (parts.length > 3 || !LISTING_FIELD_KEYS.has(parts[0])
      || (parts.length === 2 && !NESTED_PATCH_KEYS[parts[0]]?.has(parts[1]))
      || (parts.length === 3 && !isBedCountPath)) {
      fail("invalid-argument", `Unsupported listing field path: ${path}.`);
    }
    if (["publicPrivacyVersion", "hostId", "createdAt", "lat", "lng", "locationPrecision"].includes(parts[0])) {
      fail("invalid-argument", `Server-managed listing field ${parts[0]} cannot be updated.`);
    }
    if (parts.length === 1) {
      if (value === null) {
        delete result[parts[0]];
        continue;
      }
      result[parts[0]] = cloneValue(value);
      continue;
    }
    if (isBedCountPath) {
      if (!Number.isInteger(value) || value < 0 || value > 30) {
        fail("invalid-argument", "Accommodation bed counts must be between 0 and 30.");
      }
      if (!isRecord(result.accommodation)) result.accommodation = {};
      if (!isRecord(result.accommodation.beds)) result.accommodation.beds = {};
      result.accommodation.beds[parts[2]] = value;
      continue;
    }
    if (!isRecord(result[parts[0]])) result[parts[0]] = {};
    if (parts[0] === "accommodation" && parts[1] === "beds") {
      if (!isRecord(value) || Object.keys(value).some((key) => !BED_TYPES.includes(key))) {
        fail("invalid-argument", "Accommodation bed updates contain unsupported fields.");
      }
      result.accommodation.beds = { ...result.accommodation.beds, ...cloneValue(value) };
      continue;
    }
    result[parts[0]][parts[1]] = cloneValue(value);
  }
  result.publicPrivacyVersion = 1;
  for (const field of ["geocodeAddress", "formattedAddress", "placeId"]) delete result[field];
  return result;
}

function isTypedPrivacyShape(data) {
  return data.publicPrivacyVersion === 1 && (
    Object.hasOwn(data, "listingType")
    || Object.hasOwn(data, "accommodation")
    || Object.hasOwn(data, "stayAmenities")
    || Object.hasOwn(data, "rvCompatibility")
    || Object.hasOwn(data, "maxLengthFt")
    || Object.hasOwn(data, "hookups")
  );
}

function validatePublicDocument(data, uid, listingId, { create = false, requireTyped = false } = {}) {
  if (!isRecord(data) || data.hostId !== uid || data.publicPrivacyVersion !== 1) {
    fail("failed-precondition", "The public listing does not satisfy its ownership and privacy invariants.");
  }
  if (requireTyped && !LISTING_TYPES.has(data.listingType)) {
    fail("invalid-argument", "A supported listingType is required for typed listing updates.");
  }
  for (const key of ["exactLat", "exactLng", "accessInstructions", "arrivalInstructions", "gateCode"]) {
    if (Object.hasOwn(data, key)) fail("failed-precondition", "Private information cannot be stored on the public listing.");
  }
  publicSecrets(data);
  if (data.rvCompatibility !== undefined
    && (!isRecord(data.rvCompatibility)
      || (Object.hasOwn(data.rvCompatibility, "accessInstructions")
        && data.rvCompatibility.accessInstructions !== ""))) {
    fail("failed-precondition", "Private arrival information cannot be stored in public RV compatibility.");
  }
  validatePublicFields(Object.fromEntries(
    Object.entries(data).filter(([key]) => LISTING_FIELD_KEYS.has(key)),
  ), { create });
  const hasLat = Object.hasOwn(data, "lat");
  const hasLng = Object.hasOwn(data, "lng");
  const hasPrecision = Object.hasOwn(data, "locationPrecision");
  if (!(hasLat || hasLng || hasPrecision)) return;
  if (!(hasLat && hasLng && hasPrecision) || data.locationPrecision !== "coarse"
    || !validCoordinatePair({ lat: data.lat, lng: data.lng })
    || Math.abs(data.lat * 100 - Math.round(data.lat * 100)) >= 0.000001
    || Math.abs(data.lng * 100 - Math.round(data.lng * 100)) >= 0.000001) {
    fail("failed-precondition", "Public coordinates must be coarse and complete.");
  }
  if (create && !Object.hasOwn(data, "createdAt")) {
    fail("failed-precondition", "The listing creation timestamp is missing.");
  }
  if (typeof listingId !== "string" || !listingId) {
    fail("invalid-argument", "listingId is invalid.");
  }
}

function validatePrivateInputAndBuild(data, uid, revision, existing) {
  validatePrivateFields(data);
  const privateDoc = {
    hostId: uid,
    accessInstructions: data.accessInstructions,
    updatedAt: FieldValue.serverTimestamp(),
    writeRevision: revision,
  };
  if (existing?.isDemoRecord === true) privateDoc.isDemoRecord = true;
  if (data.exactLocation) {
    privateDoc.exactLat = data.exactLocation.lat;
    privateDoc.exactLng = data.exactLocation.lng;
    privateDoc.geocodeAddress = data.exactLocation.geocodeAddress;
    privateDoc.placeId = data.exactLocation.placeId;
  }
  return privateDoc;
}

function validateOperationRequest(data, operation, allowedKeys) {
  exactKeys(data, allowedKeys, operation);
  if (data.schemaVersion !== 1) fail("invalid-argument", "Unsupported listing write schemaVersion.");
  operationId(data.operationId);
  identifier(data.listingId, "listingId");
}

function receiptResult(receipt, { uid, listingId, operation, digest }) {
  const data = receipt.data();
  if (data.uid !== uid || data.listingId !== listingId
    || data.operation !== operation || data.requestDigest !== digest
    || !isRecord(data.result) || data.result.listingId !== listingId
    || !Number.isSafeInteger(data.result.writeRevision)) {
    fail("already-exists", "operationId was already used with a different listing request.");
  }
  return data.result;
}

function writeReceipt(transaction, ref, { uid, listingId, operation, digest, result }) {
  transaction.create(ref, {
    uid,
    listingId,
    operation,
    requestDigest: digest,
    result,
    createdAt: FieldValue.serverTimestamp(),
  });
}

function photoFingerprint(data) {
  return canonicalDigest([
    data.imageUrl ?? null,
    data.photoURL ?? null,
    data.photos ?? null,
    data.photoAssets ?? null,
    data.photoPaths ?? null,
  ]);
}

function isSafePhotoUrl(value) {
  if (typeof value !== "string" || !value || value.length > 2048 || /[\u0000-\u0020\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    const emulatorUrl = process.env.FUNCTIONS_EMULATOR === "true"
      && url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port === "9199";
    return (url.protocol === "https:" || emulatorUrl) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function parseManagedPhotoUrl(value, bucketName, expectedPath) {
  if (!isSafePhotoUrl(value)) return false;
  try {
    const url = new URL(value);
    const prefix = `/v0/b/${encodeURIComponent(bucketName)}/o/`;
    const emulatorUrl = process.env.FUNCTIONS_EMULATOR === "true"
      && url.hostname === "127.0.0.1" && url.port === "9199" && url.protocol === "http:";
    if ((!emulatorUrl && url.hostname !== "firebasestorage.googleapis.com")
      || !url.pathname.startsWith(prefix)
      || decodeURIComponent(url.pathname.slice(prefix.length)) !== expectedPath
      || url.searchParams.get("alt") !== "media" || !url.searchParams.get("token")) return false;
    return [...url.searchParams.keys()].every((key) => ["alt", "token"].includes(key));
  } catch {
    return false;
  }
}

function validatePhotoRequest(data) {
  exactKeys(data, new Set(["schemaVersion", "operationId", "listingId", "expectedPhotoFingerprint", "photos", "photoAssets"]), "updateListingPhotos");
  if (data.schemaVersion !== 1) fail("invalid-argument", "Unsupported listing write schemaVersion.");
  operationId(data.operationId);
  identifier(data.listingId, "listingId");
  if (typeof data.expectedPhotoFingerprint !== "string" || !/^[0-9a-f]{64}$/.test(data.expectedPhotoFingerprint)) {
    fail("invalid-argument", "expectedPhotoFingerprint is invalid.");
  }
  if (!Array.isArray(data.photos) || data.photos.length > MAX_LISTING_PHOTOS
    || data.photos.some((photo) => !isSafePhotoUrl(photo))
    || new Set(data.photos).size !== data.photos.length) {
    fail("invalid-argument", "photos must contain up to eight unique safe image URLs.");
  }
  if (!Array.isArray(data.photoAssets) || data.photoAssets.length > MAX_LISTING_PHOTOS) {
    fail("invalid-argument", "photoAssets is invalid.");
  }
  let lastIndex = -1;
  const paths = new Set();
  for (const asset of data.photoAssets) {
    exactKeys(asset, new Set(["url", "path"]), "photoAssets entry");
    if (typeof asset.url !== "string" || !isSafePhotoUrl(asset.url)
      || typeof asset.path !== "string" || !UUID_V4.test(asset.path.split("/").pop()?.replace(/\.webp$/, "") || "")
      || paths.has(asset.path)) {
      fail("invalid-argument", "A photo asset is malformed.");
    }
    const index = data.photos.indexOf(asset.url);
    if (index <= lastIndex) fail("invalid-argument", "Photo asset ordering must match photos ordering.");
    lastIndex = index;
    paths.add(asset.path);
  }
  return data;
}

async function verifyPhotoAssets(storage, uid, listingId, assets, previousPhotos) {
  if (assets.length === 0) return;
  const bucket = storage.bucket();
  for (const asset of assets) {
    const expectedPath = `listingPhotos/${uid}/${listingId}/${asset.path.split("/").pop()}`;
    if (asset.path !== expectedPath) fail("permission-denied", "Photo paths must belong to this host and listing.");
    const unchanged = previousPhotos.includes(asset.url);
    if (unchanged) continue;
    if (!parseManagedPhotoUrl(asset.url, bucket.name, asset.path)) {
      fail("invalid-argument", "New photo URLs must reference the uploaded managed photo.");
    }
    let metadata;
    try {
      [metadata] = await bucket.file(asset.path).getMetadata();
    } catch (error) {
      if (error.code === 404 || error.code === "storage/object-not-found") {
        fail("failed-precondition", "A photo upload is missing; upload it again before saving.");
      }
      throw error;
    }
    if (metadata.contentType !== "image/webp" || Number(metadata.size) < 1
      || Number(metadata.size) > MAX_PHOTO_BYTES) {
      fail("invalid-argument", "Managed listing photos must be WebP files no larger than 5 MiB.");
    }
  }
}

async function createListing(db, auth, data) {
  const uid = requireVerifiedHostClaim(auth);
  validateOperationRequest(data, "createListing", new Set([
    "schemaVersion", "operationId", "listingId", "publicFields", "privateFields",
  ]));
  validatePublicFields(data.publicFields, { create: true });
  validatePrivateFields(data.privateFields);
  const digest = canonicalDigest({
    schemaVersion: data.schemaVersion,
    operation: "createListing",
    listingId: data.listingId,
    publicFields: data.publicFields,
    privateFields: data.privateFields,
  });
  const listingRef = db.collection("listings").doc(data.listingId);
  const privateRef = db.collection("listingPrivate").doc(data.listingId);
  const operationRef = receiptRef(db, uid, data.operationId);

  return db.runTransaction(async (transaction) => {
    const [profile, listing, privateListing, receipt] = await Promise.all([
      transaction.get(db.collection("users").doc(uid)),
      transaction.get(listingRef),
      transaction.get(privateRef),
      transaction.get(operationRef),
    ]);
    if (!profile.exists || profile.data().role !== "host") {
      fail("permission-denied", "A host profile is required to manage listings.");
    }
    if (receipt.exists) {
      const result = receiptResult(receipt, {
        uid, listingId: data.listingId, operation: "createListing", digest,
      });
      if (!listing.exists || !privateListing.exists
        || listing.data().hostId !== uid || privateListing.data().hostId !== uid) {
        fail("failed-precondition", "The original listing operation no longer has a complete owned listing pair.");
      }
      return result;
    }
    if (listing.exists || privateListing.exists) {
      fail("already-exists", "Both listing documents must be absent before creation; existing orphan data requires separate repair.");
    }

    const publicDoc = {
      hostId: uid,
      ...cloneValue(data.publicFields),
      publicPrivacyVersion: 1,
      createdAt: FieldValue.serverTimestamp(),
      ...publicLocationFields(data.privateFields.exactLocation),
    };
    const privateDoc = validatePrivateInputAndBuild(data.privateFields, uid, 1, null);
    validatePublicDocument(publicDoc, uid, data.listingId, { create: true });
    validatePrivateDocument({ ...privateDoc, updatedAt: new Date() }, uid);
    const result = { listingId: data.listingId, writeRevision: 1 };
    transaction.create(listingRef, publicDoc);
    transaction.create(privateRef, privateDoc);
    writeReceipt(transaction, operationRef, {
      uid, listingId: data.listingId, operation: "createListing", digest, result,
    });
    return result;
  });
}

function validateCurrentPhotoState(data, uid, listingId) {
  const photos = Array.isArray(data.photos) ? data.photos : [];
  const displayPhotos = [
    data.imageUrl,
    data.photoURL,
    ...photos,
  ].filter((url) => url !== undefined && url !== null && url !== "");
  if (photos.length > MAX_LISTING_PHOTOS || new Set(photos).size !== photos.length
    || photos.some((url) => !isSafePhotoUrl(url))
    || displayPhotos.some((url) => !isSafePhotoUrl(url))) {
    fail("failed-precondition", "Existing listing photos require a separate owner-authorized repair.");
  }
  const assets = Array.isArray(data.photoAssets) ? data.photoAssets : [];
  const paths = Array.isArray(data.photoPaths) ? data.photoPaths : [];
  const assetPaths = assets.map((asset) => asset?.path);
  if (assets.length > MAX_LISTING_PHOTOS || paths.length > MAX_LISTING_PHOTOS
    || assets.some((asset) => !isRecord(asset)
      || Object.keys(asset).some((key) => !["url", "path"].includes(key))
      || !isSafePhotoUrl(asset.url)
      || !displayPhotos.includes(asset.url)
      || typeof asset.path !== "string"
      || !managedPhotoPath(asset.path, uid, listingId))
    || paths.some((path) => !managedPhotoPath(path, uid, listingId))
    || new Set(assetPaths).size !== assetPaths.length
    || new Set(paths).size !== paths.length
    || (paths.length > 0 && JSON.stringify(paths) !== JSON.stringify(assets.map((asset) => asset.path)))) {
    fail("failed-precondition", "Existing listing photo metadata requires a separate owner-authorized repair.");
  }
}

function managedPhotoPath(path, uid, listingId) {
  const prefix = `listingPhotos/${uid}/${listingId}/`;
  return typeof path === "string" && path.startsWith(prefix)
    && UUID_V4.test(path.slice(prefix.length).replace(/\.webp$/, ""))
    && path.endsWith(".webp");
}

async function updateListing(db, auth, data) {
  const uid = requireVerifiedHostClaim(auth);
  validateOperationRequest(data, "updateListing", new Set([
    "schemaVersion", "operationId", "listingId", "expectedRevision", "publicPatch", "privateFields",
  ]));
  if (!Number.isSafeInteger(data.expectedRevision) || data.expectedRevision < 0) {
    fail("invalid-argument", "expectedRevision must be a non-negative integer.");
  }
  validatePrivateFields(data.privateFields);
  if (!isRecord(data.publicPatch)) fail("invalid-argument", "publicPatch must be an object.");
  const digest = canonicalDigest({
    schemaVersion: data.schemaVersion,
    operation: "updateListing",
    listingId: data.listingId,
    expectedRevision: data.expectedRevision,
    publicPatch: data.publicPatch,
    privateFields: data.privateFields,
  });
  const listingRef = db.collection("listings").doc(data.listingId);
  const privateRef = db.collection("listingPrivate").doc(data.listingId);
  const operationRef = receiptRef(db, uid, data.operationId);

  return db.runTransaction(async (transaction) => {
    const [profile, listing, privateListing, receipt] = await Promise.all([
      transaction.get(db.collection("users").doc(uid)),
      transaction.get(listingRef),
      transaction.get(privateRef),
      transaction.get(operationRef),
    ]);
    if (!profile.exists || profile.data().role !== "host") {
      fail("permission-denied", "A host profile is required to manage listings.");
    }
    if (!listing.exists) fail("not-found", "This listing could not be found.");
    const currentPublic = listing.data();
    if (currentPublic.hostId !== uid) fail("permission-denied", "You do not manage this listing.");
    if (receipt.exists) {
      if (!privateListing.exists || privateListing.data().hostId !== uid) {
        fail("failed-precondition", "The original listing operation no longer has a matching private document.");
      }
      return receiptResult(receipt, {
        uid, listingId: data.listingId, operation: "updateListing", digest,
      });
    }
    const currentPrivate = privateListing.exists ? privateListing.data() : null;
    if (currentPrivate && currentPrivate.hostId !== uid) {
      fail("permission-denied", "The private listing owner does not match.");
    }
    if (currentPrivate) validatePrivateDocument(currentPrivate, uid);
    if (!currentPrivate) {
      const hasPublicCoordinates = Object.hasOwn(currentPublic, "lat")
        || Object.hasOwn(currentPublic, "lng")
        || Object.hasOwn(currentPublic, "locationPrecision");
      if (currentPublic.publicPrivacyVersion !== 1 || !LISTING_TYPES.has(currentPublic.listingType)
        || (hasPublicCoordinates && !data.privateFields.exactLocation)
        || Object.hasOwn(currentPublic, "geocodeAddress")
        || Object.hasOwn(currentPublic, "placeId")
        || Object.hasOwn(currentPublic, "formattedAddress")) {
        fail("failed-precondition", "This listing is not eligible for private-document repair; an owner-authorized review is required.");
      }
      validatePublicDocument(currentPublic, uid, data.listingId, {
        requireTyped: isTypedPrivacyShape(currentPublic),
      });
    }
    validateCurrentPhotoState(currentPublic, uid, data.listingId);
    const currentRevision = currentPrivate?.writeRevision ?? 0;
    if (data.expectedRevision !== currentRevision) {
      fail("aborted", "This listing changed in another session. Reload before saving again.");
    }
    const nextPublic = applyPublicPatch(currentPublic, data.publicPatch);
    nextPublic.hostId = uid;
    Object.assign(nextPublic, publicLocationFields(data.privateFields.exactLocation));
    if (data.privateFields.exactLocation === null) {
      delete nextPublic.lat;
      delete nextPublic.lng;
      delete nextPublic.locationPrecision;
    }
    validatePublicDocument(nextPublic, uid, data.listingId, {
      requireTyped: isTypedPrivacyShape(currentPublic) || isTypedPrivacyShape(nextPublic),
    });
    const privateDoc = validatePrivateInputAndBuild(
      data.privateFields,
      uid,
      currentRevision + 1,
      currentPrivate,
    );
    validatePrivateDocument({ ...privateDoc, updatedAt: new Date() }, uid);
    const result = { listingId: data.listingId, writeRevision: currentRevision + 1 };
    transaction.set(listingRef, nextPublic);
    transaction.set(privateRef, privateDoc);
    writeReceipt(transaction, operationRef, {
      uid, listingId: data.listingId, operation: "updateListing", digest, result,
    });
    return result;
  });
}

async function updateListingPhotos(db, storage, auth, data) {
  const uid = requireVerifiedHostClaim(auth);
  validatePhotoRequest(data);
  const digest = canonicalDigest({
    schemaVersion: data.schemaVersion,
    operation: "updateListingPhotos",
    listingId: data.listingId,
    expectedPhotoFingerprint: data.expectedPhotoFingerprint,
    photos: data.photos,
    photoAssets: data.photoAssets,
  });
  const listingRef = db.collection("listings").doc(data.listingId);
  const privateRef = db.collection("listingPrivate").doc(data.listingId);
  const operationRef = receiptRef(db, uid, data.operationId);

  const authorization = await db.runTransaction(async (transaction) => {
    const [profile, listing, privateListing, receipt] = await Promise.all([
      transaction.get(db.collection("users").doc(uid)),
      transaction.get(listingRef),
      transaction.get(privateRef),
      transaction.get(operationRef),
    ]);
    if (!profile.exists || profile.data().role !== "host") {
      fail("permission-denied", "A host profile is required to manage listing photos.");
    }
    if (!listing.exists) fail("not-found", "This listing could not be found.");
    if (listing.data().hostId !== uid) fail("permission-denied", "You do not manage this listing.");
    if (!privateListing.exists || privateListing.data().hostId !== uid) {
      fail("failed-precondition", "A matching private listing document is required before saving photos.");
    }
    if (receipt.exists) {
      return {
        result: receiptResult(receipt, {
          uid, listingId: data.listingId, operation: "updateListingPhotos", digest,
        }),
      };
    }
    return { currentPhotos: listing.data() };
  });
  if (authorization.result) return authorization.result;
  const currentPhotoUrls = [
    authorization.currentPhotos.imageUrl,
    authorization.currentPhotos.photoURL,
    ...(Array.isArray(authorization.currentPhotos.photos) ? authorization.currentPhotos.photos : []),
  ].filter((url, index, urls) => typeof url === "string" && urls.indexOf(url) === index);
  await verifyPhotoAssets(storage, uid, data.listingId, data.photoAssets, currentPhotoUrls);

  return db.runTransaction(async (transaction) => {
    const [profile, listing, privateListing, receipt] = await Promise.all([
      transaction.get(db.collection("users").doc(uid)),
      transaction.get(listingRef),
      transaction.get(privateRef),
      transaction.get(operationRef),
    ]);
    if (!profile.exists || profile.data().role !== "host") {
      fail("permission-denied", "A host profile is required to manage listing photos.");
    }
    if (!listing.exists || listing.data().hostId !== uid) {
      fail("permission-denied", "You do not manage this listing.");
    }
    if (!privateListing.exists || privateListing.data().hostId !== uid) {
      fail("failed-precondition", "A matching private listing document is required before saving photos.");
    }
    if (receipt.exists) {
      return receiptResult(receipt, {
        uid, listingId: data.listingId, operation: "updateListingPhotos", digest,
      });
    }
    const currentPublic = listing.data();
    const currentPrivate = privateListing.data();
    validatePrivateDocument(currentPrivate, uid);
    if (photoFingerprint(currentPublic) !== data.expectedPhotoFingerprint) {
      fail("aborted", "Photos changed in another session. Reload before saving photo changes.");
    }
    const retainedUrls = new Set([
      currentPublic.imageUrl,
      currentPublic.photoURL,
      ...(Array.isArray(currentPublic.photos) ? currentPublic.photos : []),
    ]);
    const managedUrls = new Set(data.photoAssets.map((asset) => asset.url));
    if (data.photos.some((url) => !managedUrls.has(url) && !retainedUrls.has(url))) {
      fail("invalid-argument", "New listing photo URLs must reference an authorized managed upload.");
    }
    const previousAssets = Array.isArray(currentPublic.photoAssets) ? currentPublic.photoAssets : [];
    for (const asset of data.photoAssets) {
      if (retainedUrls.has(asset.url)
        && !previousAssets.some((previous) => previous.url === asset.url && previous.path === asset.path)) {
        fail("failed-precondition", "Existing photo metadata does not match the stored managed asset.");
      }
    }
    const nextPublic = {
      ...currentPublic,
      imageUrl: data.photos[0] ?? "",
      photoURL: data.photos[0] ?? "",
      photos: data.photos,
      photoAssets: data.photoAssets,
      photoPaths: data.photoAssets.map((asset) => asset.path),
    };
    validatePublicDocument(nextPublic, uid, data.listingId);
    const revision = currentPrivate.writeRevision ?? 0;
    const result = { listingId: data.listingId, writeRevision: revision };
    transaction.set(listingRef, nextPublic);
    writeReceipt(transaction, operationRef, {
      uid, listingId: data.listingId, operation: "updateListingPhotos", digest, result,
    });
    return result;
  });
}

module.exports = {
  ListingError,
  OPERATION_RECEIPT_TTL_POLICY,
  createListing,
  updateListing,
  updateListingPhotos,
  validatePublicFields,
  canonicalDigest,
  photoFingerprint,
};
