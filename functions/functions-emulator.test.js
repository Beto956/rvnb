/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const vm = require("node:vm");
const admin = require("firebase-admin");
const { initializeTestEnvironment } = require("@firebase/rules-unit-testing");
const { initializeApp, deleteApp } = require("firebase/app");
const {
  applyActionCode,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  getIdTokenResult,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
} = require("firebase/auth");
const { doc, getDoc, setDoc, updateDoc, Timestamp } = require("firebase/firestore");
const { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes, deleteObject } = require("firebase/storage");
const { connectFunctionsEmulator, getFunctions, httpsCallable } = require("firebase/functions");
const inventoryCore = require("./inventory");
const { notificationIdFor } = require("./notifications");
const { scan: scanHistoricalRecords } = require("../scripts/closure-historical-dry-run.cjs");

const requestDraftHelpers = (() => {
  const loaded = {};
  const compiled = ts.transpileModule(
    readFileSync("src/lib/request-spot-draft.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
  ).outputText;
  vm.runInNewContext(compiled, { exports: loaded });
  return loaded;
})();

const md02AppModules = (() => {
  const stub = new Proxy(function () {}, {
    get: (target, key) => (key === "__esModule" ? true : key === Symbol.toPrimitive ? () => "" : stub),
    apply: () => stub,
    construct: () => stub,
  });
  const cache = new Map();
  function load(relativePath, extraExports = "") {
    const file = path.resolve(relativePath);
    const cacheKey = `${file}:${extraExports}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey).exports;
    const loadedModule = { exports: {} };
    cache.set(cacheKey, loadedModule);
    const source = readFileSync(file, "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
    }).outputText + extraExports;
    const localRequire = (specifier) => {
      let candidate;
      if (specifier.startsWith("@/")) {
        candidate = path.resolve("src", specifier.slice(2));
      } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
        candidate = path.resolve(path.dirname(file), specifier);
      }
      if (candidate && !specifier.endsWith(".module.css")) {
        for (const extension of [".ts", ".tsx", ".js", path.join("index.ts")]) {
          const target = candidate + extension;
          if (!existsSync(target)) continue;
          if (extension === ".js") return require(target);
          if (/[/\\]components[/\\](?!HostListingForm)/.test(target)
            || /[/\\]lib[/\\](firebase|auth-context)\.tsx?$/.test(target)) return stub;
          return load(target);
        }
      }
      return stub;
    };
    vm.runInNewContext(compiled, {
      exports: loadedModule.exports,
      module: loadedModule,
      require: localRequire,
      console,
      process: { env: {} },
      setTimeout,
      Intl,
      Date,
      Math,
      JSON,
      Number,
      String,
      Object,
      Array,
      Set,
      Map,
      RegExp,
      Error,
      Promise,
      Symbol,
      Boolean,
    }, { filename: file });
    return loadedModule.exports;
  }
  return {
    form: load("src/app/components/HostListingForm.tsx"),
    types: load("src/lib/listing-types.ts"),
    amenities: load("src/lib/stay-amenities.ts"),
    rvCompatibility: load("src/lib/rv-compatibility.ts"),
    location: load("src/lib/listing-location-fields.ts"),
    edit: load(
      "src/app/host/listings/[id]/edit/page.tsx",
      "\nexports.__listingToFormValues = listingToFormValues;\nexports.__buildListingEditPatch = buildListingEditPatch;"
    ),
  };
})();

function md02Values(type, size, location) {
  const { form, types, amenities, rvCompatibility } = md02AppModules;
  const accommodationType = types.isAccommodation(type);
  const base = {
    ...form.DEFAULT_LISTING_FORM_VALUES,
    listingType: type,
    city: "Austin",
    stateCode: "TX",
  };
  let values;
  if (size === "minimum") {
    values = {
      ...base,
      title: "M",
      description: accommodationType ? "x" : "",
      ...(accommodationType ? {
        accommodation: {
          ...types.EMPTY_ACCOMMODATION,
          maxGuests: 1,
          bedrooms: 0,
          sleepingAreas: 1,
          beds: { ...types.EMPTY_ACCOMMODATION.beds, single: 1 },
          rvType: type === "host_rv" ? "Motorhome" : "",
          rvLengthFt: type === "host_rv" ? 1 : null,
        },
        stayAmenities: {},
      } : {}),
    };
  } else {
    values = {
      ...base,
      title: "T".repeat(200),
      city: "C".repeat(120),
      description: "D".repeat(800),
      nearbyAttractions: "N".repeat(1000),
      price: 1000000,
      pricingType: "Monthly",
      pricing: {
        electricityMode: "capped",
        includedElectricityKwh: 10000,
        electricityRatePerKwh: 999999.99,
        refundableDeposit: 1000000,
        cleaningFee: 1000000,
        mandatoryFee: 1000000,
        mandatoryFeeLabel: "L".repeat(80),
        petFee: 1000000,
        additionalVehicleFee: 1000000,
      },
      rvCompatibility: {
        ...rvCompatibility.EMPTY_RV_COMPATIBILITY,
        rvTypesAllowed: [...rvCompatibility.RV_TYPES],
        maxHeightFt: 30,
        maxWidthFt: 15,
        entranceClearanceFt: 30,
        roadSurface: "mixed",
        siteAccess: "both",
        stepFreeEntrance: "available",
        additionalParkingSpaces: 50,
        turningLimitations: "t".repeat(500),
        restrictions: "r".repeat(500),
      },
      privateAccessInstructions: "p".repeat(2000),
      maxLengthFt: 50,
      hookups: "Full",
      power30: true,
      power50: true,
      water: true,
      sewer: true,
      dump: true,
      laundry: true,
      washFold: true,
      wifi: true,
      petsAllowed: true,
      firePit: true,
      picnicTable: true,
      pullThrough: true,
      trashPickup: true,
      securityCameras: true,
      gym: true,
      bathrooms: true,
      showers: true,
      ...(accommodationType ? {
        accommodation: {
          ...types.EMPTY_ACCOMMODATION,
          maxGuests: 30,
          bedrooms: 20,
          sleepingAreas: 20,
          beds: Object.fromEntries(types.BED_TYPES.map((bed) => [bed, 30])),
          bathrooms: 20,
          checkInFrom: "00:00",
          checkInTo: "23:59",
          checkOutBy: "23:59",
          houseRules: "h".repeat(2000),
          rvType: type === "host_rv" ? "R".repeat(80) : "",
          rvLengthFt: type === "host_rv" ? 100 : null,
          utilityNotes: "u".repeat(1000),
          accessNotes: "a".repeat(500),
        },
        stayAmenities: Object.fromEntries(
          amenities.relevantAmenities(type).map(([key]) => [key, "available"])
        ),
      } : {}),
    };
  }
  if (location === "manual") {
    Object.assign(values, { manualLocationEnabled: true, manualLat: 29.42412, manualLng: -98.49363 });
  }
  return values;
}

async function md02Build(hostId, type, size, location) {
  const values = md02Values(type, size, location);
  assert.equal(md02AppModules.form.validateListingForm(values), null);
  const geocode = async () => location === "geocoded"
    ? {
      ok: true,
      lat: 30.267153,
      lng: -97.743057,
      formattedAddress: "A".repeat(512),
      placeId: "P".repeat(256),
    }
    : { ok: false, status: "ZERO_RESULTS" };
  const { location: exact } = await md02AppModules.location.resolveLocationFields(
    values,
    values.city.trim(),
    values.stateCode.trim().toUpperCase(),
    geocode
  );
  const listing = {
    hostId,
    ...JSON.parse(JSON.stringify(md02AppModules.form.buildListingFields(values))),
    createdAt: new Date(),
  };
  if (exact) {
    Object.assign(listing, md02AppModules.location.buildPublicLocationFields(exact));
  }
  const privateData = {
    hostId,
    accessInstructions: values.privateAccessInstructions.trim(),
    ...(exact ? md02AppModules.location.buildPrivateLocationFields(exact) : {}),
    updatedAt: new Date(),
  };
  return { values, listing, privateData };
}

function md02CallableCreateRequest(listingId, built) {
  const publicFields = { ...built.listing };
  for (const key of [
    "hostId", "createdAt", "publicPrivacyVersion", "lat", "lng", "locationPrecision",
    "geocodeAddress", "formattedAddress", "placeId",
  ]) delete publicFields[key];
  return {
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId,
    publicFields,
    privateFields: {
      accessInstructions: built.privateData.accessInstructions,
      exactLocation: built.privateData.exactLat === undefined ? null : {
        lat: built.privateData.exactLat,
        lng: built.privateData.exactLng,
        geocodeAddress: built.privateData.geocodeAddress,
        placeId: built.privateData.placeId,
      },
    },
  };
}

function md02PatchFromListing(listing) {
  const patch = { ...listing };
  for (const key of [
    "hostId", "createdAt", "publicPrivacyVersion", "lat", "lng", "locationPrecision",
    "geocodeAddress", "formattedAddress", "placeId",
  ]) delete patch[key];
  return patch;
}

function md02EditPatch(initial, next) {
  const initialFields = md02AppModules.form.buildListingFields(initial);
  const nextFields = md02AppModules.form.buildListingFields(next);
  const patch = md02AppModules.types.listingFieldEdits(initialFields, nextFields);
  for (const field of [
    "maxLengthFt", "hookups", "rvCompatibility", "power", "water", "sewer", "laundry",
    "pullThrough", "trashPickup", "securityCameras", "gym", "accommodation", "stayAmenities",
  ]) {
    if (Object.hasOwn(initialFields, field) && !Object.hasOwn(nextFields, field)) patch[field] = null;
  }
  return Object.fromEntries(Object.entries(patch).filter(([field]) =>
    !["hostId", "createdAt", "publicPrivacyVersion", "lat", "lng", "locationPrecision",
      "geocodeAddress", "formattedAddress", "placeId"].includes(field)
  ));
}

async function md02UpdateCallable(listingId, values, publicPatch) {
  const { location: exactLocation } = await md02AppModules.location.resolveLocationFields(
    values,
    values.city.trim(),
    values.stateCode.trim().toUpperCase(),
    async () => ({ ok: false, status: "ZERO_RESULTS" })
  );
  return httpsCallable(functions, "updateListing")({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId,
    expectedRevision: (await read(`listingPrivate/${listingId}`)).writeRevision,
    publicPatch,
    privateFields: {
      accessInstructions: values.privateAccessInstructions.trim(),
      exactLocation: exactLocation ? {
        lat: exactLocation.lat,
        lng: exactLocation.lng,
        geocodeAddress: exactLocation.geocodeAddress ?? exactLocation.formattedAddress ?? "",
        placeId: exactLocation.placeId ?? "",
      } : null,
    },
  });
}

const projectId = "demo-rvnb-functions-test";
const password = randomUUID();
const authEmulatorUrl = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099"}`;
const functionsEmulatorHost = process.env.RVNB_FUNCTIONS_EMULATOR_HOST || "127.0.0.1:5001";
const [functionsEmulatorAddress, functionsEmulatorPort] = functionsEmulatorHost.split(":");
let app;
let adminApp;
let auth;
let functions;
let storage;
let testEnv;
let users;

async function createVerifiedUser(email) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await sendEmailVerification(credential.user);
  const response = await fetch(`${authEmulatorUrl}/emulator/v1/projects/${projectId}/oobCodes`);
  assert.equal(response.ok, true, "Auth Emulator OOB-code endpoint must be available");
  const body = await response.json();
  const verification = (body.oobCodes || []).filter(
    (item) => item.email === email && item.requestType === "VERIFY_EMAIL"
  ).at(-1);
  assert.ok(verification?.oobCode, "verification action code must be generated");
  await applyActionCode(auth, verification.oobCode);
  await reload(credential.user);
  assert.equal((await getIdTokenResult(credential.user, true)).claims.email_verified, true);
  return credential.user;
}

async function signIn(user) {
  await signOut(auth);
  await signInWithEmailAndPassword(auth, user.email, password);
}

async function invokeAs(user, name, data) {
  const clientApp = initializeApp(
    { apiKey: "fake-api-key", authDomain: "localhost", projectId },
    `functions-client-${randomUUID()}`
  );
  const clientAuth = getAuth(clientApp);
  connectAuthEmulator(clientAuth, authEmulatorUrl, { disableWarnings: true });
  const clientFunctions = getFunctions(clientApp, "us-central1");
  connectFunctionsEmulator(clientFunctions, functionsEmulatorAddress, Number(functionsEmulatorPort));
  try {
    await signInWithEmailAndPassword(clientAuth, user.email, password);
    return await httpsCallable(clientFunctions, name)(data);
  } finally {
    await signOut(clientAuth);
    await deleteApp(clientApp);
  }
}

async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

async function read(path) {
  let value;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const snapshot = await getDoc(doc(context.firestore(), path));
    value = snapshot.exists() ? snapshot.data() : undefined;
  });
  return value;
}

async function patch(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), path), data);
  });
}

function listingWritePayload(type = "rv_space", overrides = {}) {
  const accommodation = {
    maxGuests: 2,
    bedrooms: 1,
    sleepingAreas: 1,
    beds: { single: 0, double: 1, queen: 0, king: 0, bunk: 0, sofa: 0 },
    bathrooms: 1,
    checkInFrom: "15:00",
    checkInTo: "20:00",
    checkOutBy: "11:00",
    houseRules: "Quiet hours after 10 PM.",
    rvType: type === "host_rv" ? "Travel trailer" : "",
    rvLengthFt: type === "host_rv" ? 28 : null,
    utilityNotes: "",
    accessNotes: "",
  };
  const publicFields = {
    title: `Synthetic ${type}`,
    city: "Austin",
    state: "TX",
    price: 90,
    pricingType: "Night",
    pricing: {
      electricityMode: "unconfirmed",
      includedElectricityKwh: 0,
      electricityRatePerKwh: 0,
      refundableDeposit: 0,
      cleaningFee: 0,
      mandatoryFee: 0,
      mandatoryFeeLabel: "",
      petFee: 0,
      additionalVehicleFee: 0,
    },
    description: "An emulator-only listing.",
    nearbyAttractions: "",
    listingType: type,
  };
  if (["host_rv", "mobile_home", "cabin"].includes(type)) {
    publicFields.accommodation = accommodation;
    publicFields.stayAmenities = {
      wifi: "available",
      ...(type === "host_rv" ? { connectedPower: "unknown" } : {}),
    };
    Object.assign(publicFields, {
      wifi: true,
      petsAllowed: false,
      firePit: false,
      picnicTable: false,
      bathrooms: true,
      showers: false,
    });
  } else {
    Object.assign(publicFields, {
      maxLengthFt: 45,
      hookups: "Full",
      rvCompatibility: {
        rvTypesAllowed: ["Class A", "Travel trailer"],
        maxHeightFt: 13,
        maxWidthFt: 8,
        entranceClearanceFt: 12,
        roadSurface: "gravel",
        siteAccess: "back_in",
        stepFreeEntrance: "available",
        additionalParkingSpaces: 2,
        accessInstructions: "",
        turningLimitations: "",
        restrictions: "",
      },
      power: "50A",
      water: "Yes",
      sewer: "Yes",
      laundry: "None",
      wifi: true,
      petsAllowed: true,
      firePit: false,
      picnicTable: true,
      pullThrough: false,
      trashPickup: false,
      securityCameras: false,
      gym: false,
      bathrooms: false,
      showers: false,
    });
  }
  return {
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: `trusted-${randomUUID()}`,
    publicFields: { ...publicFields, ...overrides },
    privateFields: {
      accessInstructions: "Private arrival instructions.",
      exactLocation: {
        lat: 30.2672,
        lng: -97.7431,
        geocodeAddress: "Private emulator address.",
        placeId: "synthetic-place-id",
      },
    },
  };
}

function photoFingerprint(data) {
  const stable = (value) => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]));
    }
    return value;
  };
  const serialized = JSON.stringify(stable([
    data.imageUrl ?? null,
    data.photoURL ?? null,
    data.photos ?? null,
    data.photoAssets ?? null,
    data.photoPaths ?? null,
  ]));
  return createHash("sha256").update(serialized).digest("hex");
}

function draftRequest(requesterId = users.traveler.uid) {
  return {
    requesterId,
    publicVersion: 2,
    status: "draft",
    isFinalized: false,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    requestType: "Work Stay",
    locationText: "Midland",
    state: "TX",
    startDate: "2027-01-10",
    endDate: "2027-01-12",
    primaryRv: {
      rigType: "5th Wheel",
      rigLength: "45",
      hookupsPreference: "50A + Sewer",
      pullThroughPreference: "Preferred",
      laundryNeed: "Any",
      petsTraveling: false,
    },
  };
}

function bookingEventId(bookingId, status) {
  return createHash("sha256").update(`${bookingId}:${status}`).digest("hex");
}

function privateFields(overrides = {}) {
  return {
    contactName: "Traveler One",
    contactEmail: users.traveler.email,
    contactPhone: "555-0100",
    bestContactMethod: "Email",
    openToNearby: true,
    notifyMatches: true,
    finalNotes: "Arrival after work",
    priorityPreferences: ["Full Hookups", "Near Jobsite"],
    ...overrides,
  };
}

function linkedResponse(overrides = {}) {
  return {
    listingId: "host-space",
    hostingReadiness: "Fully rig-ready spot",
    cityLocation: "Midland, TX",
    stateRegion: "TX",
    matchCity: "midland, tx",
    matchState: "TX",
    rvSpotsOffered: "2",
    rvSpotsCount: 2,
    spaceDescription: "Two level gravel spaces with utility access.",
    distanceToArea: "10 minutes",
    timeFrame: "Within 30 Days",
    stayLength: "Long-term",
    accessType: "Gravel / Dirt",
    powerOption: "50 Amp",
    hasWater: true,
    hasSewer: true,
    hasWifi: false,
    allowsPets: true,
    fencedArea: false,
    extraNotes: "",
    fullName: "Host One",
    email: users.host.email,
    phone: "555-0200",
    openToCall: true,
    ...overrides,
  };
}

async function configureInventory(listingId, resources, propertyTimeZone = "America/Chicago") {
  await seed(`listings/${listingId}`, {
    hostId: users.host.uid,
    title: "Emulator inventory listing",
    listingType: "rv_space",
    price: 100,
    pricingType: "Night",
  });
  await signIn(users.host);
  const configure = httpsCallable(functions, "configureListingInventory");
  await configure({
    listingId,
    propertyTimeZone,
    confirmAccuracy: true,
    resources,
  });
}

async function seedBooking(bookingId, listingId, guestId, resourceId, checkIn, checkOut) {
  await seed(`bookings/${bookingId}`, {
    listingId,
    guestId,
    hostId: users.host.uid,
    checkIn,
    checkOut,
    bookingType: "RV",
    status: "pending",
    requestedInventoryResourceId: resourceId,
    createdAt: Timestamp.now(),
  });
}

test.before(async () => {
  app = initializeApp(
    { apiKey: "fake-api-key", authDomain: "localhost", projectId, storageBucket: `${projectId}.appspot.com` },
    `functions-emulator-${randomUUID()}`
  );
  auth = getAuth(app);
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  functions = getFunctions(app, "us-central1");
  connectFunctionsEmulator(functions, functionsEmulatorAddress, Number(functionsEmulatorPort));
  storage = getStorage(app);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: require("node:fs").readFileSync("firestore.rules", "utf8") },
  });
  adminApp = admin.initializeApp({ projectId, storageBucket: `${projectId}.appspot.com` }, `functions-admin-${randomUUID()}`);

  const suffix = randomUUID();
  users = {
    traveler: await createVerifiedUser(`traveler-${suffix}@example.test`),
    host: await createVerifiedUser(`host-${suffix}@example.test`),
    other: await createVerifiedUser(`other-${suffix}@example.test`),
    owner: await createVerifiedUser(`owner-${suffix}@example.test`),
  };
  await admin.auth(adminApp).setCustomUserClaims(users.owner.uid, { owner: true });
  await seed(`users/${users.host.uid}`, { role: "host" });
  await seed(`users/${users.traveler.uid}`, { role: "guest" });
  await seed(`users/${users.other.uid}`, { role: "guest" });
  await seed(`users/${users.owner.uid}`, { role: "guest" });
});

test.after(async () => {
  if (auth?.currentUser) await signOut(auth);
  if (testEnv) await testEnv.cleanup();
  if (app) await deleteApp(app);
  if (adminApp) await adminApp.delete();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed(`users/${users.host.uid}`, { role: "host" });
  await seed(`users/${users.traveler.uid}`, { role: "guest" });
  await seed(`users/${users.other.uid}`, { role: "guest" });
  await seed(`users/${users.owner.uid}`, { role: "guest" });
});

test("trusted listing creation supports all five types and atomically protects exact location", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  for (const type of ["rv_space", "land_space", "host_rv", "mobile_home", "cabin"]) {
    const request = listingWritePayload(type);
    const result = await create(request);
    assert.equal(result.data.listingId, request.listingId);
    assert.equal(result.data.writeRevision, 1);
    const publicListing = await read(`listings/${request.listingId}`);
    const privateListing = await read(`listingPrivate/${request.listingId}`);
    assert.equal(publicListing.hostId, users.host.uid);
    assert.equal(publicListing.locationPrecision, "coarse");
    assert.notEqual(publicListing.lat, request.privateFields.exactLocation.lat);
    assert.notEqual(publicListing.lng, request.privateFields.exactLocation.lng);
    assert.equal(publicListing.geocodeAddress, undefined);
    assert.equal(publicListing.accessInstructions, undefined);
    assert.equal(privateListing.hostId, users.host.uid);
    assert.equal(privateListing.exactLat, request.privateFields.exactLocation.lat);
    assert.equal(privateListing.exactLng, request.privateFields.exactLocation.lng);
    assert.equal(privateListing.accessInstructions, request.privateFields.accessInstructions);
    assert.equal(privateListing.writeRevision, 1);
  }
});

test("MD-01: all 30 original form-built creates pass through the trusted callable", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  let count = 0;
  for (const type of ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"]) {
    for (const size of ["minimum", "complete"]) {
      for (const location of ["none", "geocoded", "manual"]) {
        const listingId = `aud-new-${type}-${size}-${location}`;
        const built = await md02Build(users.host.uid, type, size, location);
        const result = await create(md02CallableCreateRequest(listingId, built));
        assert.equal(result.data.writeRevision, 1, listingId);
        const publicListing = await read(`listings/${listingId}`);
        const privateListing = await read(`listingPrivate/${listingId}`);
        assert.equal(publicListing.hostId, users.host.uid, listingId);
        assert.equal(privateListing.hostId, users.host.uid, listingId);
        if (location === "none") {
          assert.equal(publicListing.lat, undefined, listingId);
          assert.equal(privateListing.exactLat, undefined, listingId);
        } else {
          assert.equal(publicListing.locationPrecision, "coarse", listingId);
          assert.notEqual(publicListing.lat, privateListing.exactLat, listingId);
          assert.notEqual(publicListing.lng, privateListing.exactLng, listingId);
          assert.equal(publicListing.geocodeAddress, undefined, listingId);
          assert.equal(publicListing.placeId, undefined, listingId);
        }
        count += 1;
        console.log(`[MD-01] ${listingId} | expected=ALLOWED | actual=ALLOWED`);
      }
    }
  }
  assert.equal(count, 30);
});

test("MD-02: all 33 original valid listing cases pass through v1 callables", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const caseResults = [];
  const update = async (label, listingId, values, patch) => {
    const result = await md02UpdateCallable(listingId, values, patch);
    assert.equal(result.data.writeRevision, 2, label);
    caseResults.push({ id: label, expected: "ALLOWED", actual: "ALLOWED" });
    console.log(`[MD-02] ${label} | expected=ALLOWED | actual=ALLOWED`);
  };
  const createBaseline = async (type, size, location) => {
    const listingId = `md02-${randomUUID()}`;
    const built = await md02Build(users.host.uid, type, size, location);
    const request = md02CallableCreateRequest(listingId, built);
    await create(request);
    return {
      listingId,
      current: md02AppModules.edit.__listingToFormValues(
        await read(`listings/${listingId}`),
        await read(`listingPrivate/${listingId}`)
      ),
    };
  };
  let updrawCount = 0;
  const updraw = async (label, type, kind) => {
    const { listingId, current } = await createBaseline(type, "minimum", "manual");
    if (kind === "switch") {
      const cabin = md02Values("cabin", "minimum", "manual");
      const next = {
        ...current,
        listingType: "cabin",
        description: "Cabin",
        accommodation: cabin.accommodation,
        stayAmenities: { wifi: "available" },
      };
      await update(label, listingId, next, md02EditPatch(current, next));
    } else {
      const complete = await md02Build(users.host.uid, type, "complete", "manual");
      let patch;
      if (kind === "W1") {
        patch = md02PatchFromListing(complete.listing);
        delete patch.lat;
        delete patch.lng;
        delete patch.locationPrecision;
      } else if (kind === "W2") {
        patch = md02PatchFromListing(complete.listing);
      } else {
        const accommodationType = ["host_rv", "mobile_home", "cabin"].includes(type);
        patch = accommodationType
          ? {
            accommodation: complete.listing.accommodation,
            stayAmenities: complete.listing.stayAmenities,
            pricing: complete.listing.pricing,
          }
          : {
            rvCompatibility: complete.listing.rvCompatibility,
            pricing: complete.listing.pricing,
          };
      }
      const exactLabel = kind === "W6"
        ? `UPDRAW ${type} ${["host_rv", "mobile_home", "cabin"].includes(type)
          ? "W6-accommodation+stayAmenities+pricing"
          : "W6-rvCompatibility+pricing"}`
        : label;
      await update(exactLabel, listingId, current, patch);
    }
    updrawCount += 1;
  };
  await updraw("UPDRAW rv_space->cabin switch (listingType, description, accommodation, stayAmenities)", "rv_space", "switch");
  for (const type of ["cabin", "host_rv", "mobile_home"]) {
    await updraw(`UPDRAW ${type} W1-all-fields-max (no location keys)`, type, "W1");
    await updraw(`UPDRAW ${type} W2-all-fields-max + location keys`, type, "W2");
    await updraw(`UPDRAW ${type} W6-type-specific+pricing`, type, "W6");
  }

  const completeValues = Object.fromEntries(
    ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"]
      .map((type) => [type, md02Values(type, "complete", "manual")])
  );
  const typicalValues = {};
  for (const type of ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"]) {
    const complete = completeValues[type];
    const accommodationType = ["cabin", "host_rv", "mobile_home"].includes(type);
    typicalValues[type] = {
      ...complete,
      title: "Updated title",
      city: "Austin",
      description: "Updated description",
      nearbyAttractions: "Lake",
      privateAccessInstructions: "Gate code at office",
      pricing: {
        ...complete.pricing,
        electricityMode: "metered",
        includedElectricityKwh: 0,
        electricityRatePerKwh: 0.15,
        refundableDeposit: 100,
        cleaningFee: 25,
        mandatoryFee: 10,
        mandatoryFeeLabel: "Resort fee",
        petFee: 10,
        additionalVehicleFee: 5,
      },
      rvCompatibility: {
        ...complete.rvCompatibility,
        rvTypesAllowed: ["Class A", "Class C"],
        turningLimitations: "Tight turn",
        restrictions: "No generators",
      },
      ...(accommodationType ? {
        accommodation: {
          ...complete.accommodation,
          maxGuests: 4,
          bedrooms: 1,
          sleepingAreas: 2,
          beds: { single: 0, double: 0, queen: 1, king: 0, bunk: 0, sofa: 1 },
          bathrooms: 1,
          houseRules: "Quiet hours",
          utilityNotes: "",
          accessNotes: "",
          rvType: type === "host_rv" ? "Class C" : "",
          rvLengthFt: type === "host_rv" ? 28 : null,
        },
      } : {}),
    };
  }
  const editVariants = {
    E1: {
      size: "minimum",
      location: "manual",
      mutate: (type, current) => ({
        ...completeValues[type],
        manualLat: current.manualLat,
        manualLng: current.manualLng,
      }),
    },
    E2: {
      size: "minimum",
      location: "none",
      mutate: (type) => ({ ...completeValues[type] }),
    },
    E3: {
      size: "minimum",
      location: "none",
      mutate: (type) => ({
        ...completeValues[type],
        manualLocationEnabled: false,
        manualLat: null,
        manualLng: null,
      }),
    },
    E4: {
      size: "minimum",
      location: "manual",
      mutate: (type, current) => ({
        ...typicalValues[type],
        manualLat: current.manualLat,
        manualLng: current.manualLng,
      }),
    },
    E5: {
      size: "minimum",
      location: "manual",
      mutate: (type, current) => ({
        ...current,
        pricing: typicalValues[type].pricing,
        ...( ["cabin", "host_rv", "mobile_home"].includes(type)
          ? {
            accommodation: typicalValues[type].accommodation,
            stayAmenities: completeValues[type].stayAmenities,
          }
          : { rvCompatibility: typicalValues[type].rvCompatibility }),
      }),
    },
  };
  const editCases = [
    ["rv_space", "E2"],
    ["land_space", "E2"],
    ...["cabin", "host_rv", "mobile_home"].flatMap((type) =>
      ["E1", "E2", "E3", "E4", "E5"].map((variant) => [type, variant])
    ),
  ];
  const editCaseNames = {
    E1: "complete max values, pin unchanged (from minimum+pin)",
    E2: "complete max values + add pin (from minimum, no location)",
    E3: "complete max values, no location (from minimum, no location)",
    E4: "typical values, same keys, pin unchanged (from minimum+pin)",
    E5: "pricing + rvCompat/accommodation only (from minimum+pin)",
  };
  for (const [type, variant] of editCases) {
    const testCase = editVariants[variant];
    const { listingId, current } = await createBaseline(type, testCase.size, testCase.location);
    const next = testCase.mutate(type, current);
    assert.equal(md02AppModules.form.validateListingForm(next), null, `${type} ${variant} source payload`);
    await update(
      `EDITFORM ${type} | ${variant} ${editCaseNames[variant]}`,
      listingId,
      next,
      md02EditPatch(current, next)
    );
  }

  let retestCount = 0;
  for (const type of ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"]) {
    const { listingId, current } = await createBaseline(type, "minimum", "none");
    const next = {
      ...completeValues[type],
      manualLat: 29.42412 + 0.003,
      manualLng: -98.49363 + 0.003,
    };
    assert.equal(md02AppModules.form.validateListingForm(next), null, `${type} worst-update source payload`);
    await update(
      `WORST-UPD-${type}`,
      listingId,
      next,
      md02EditPatch(current, next)
    );
    retestCount += 1;
  }
  const { listingId, current } = await createBaseline("rv_space", "minimum", "none");
  const goodAccommodation = {
    ...md02AppModules.types.EMPTY_ACCOMMODATION,
    maxGuests: 4,
    sleepingAreas: 1,
    beds: { ...md02AppModules.types.EMPTY_ACCOMMODATION.beds, queen: 1 },
  };
  const switched = {
    ...current,
    listingType: "cabin",
    description: "Cabin now",
    accommodation: goodAccommodation,
    stayAmenities: { wifi: "available" },
  };
  assert.equal(md02AppModules.form.validateListingForm(switched), null, "SW-01 source payload");
  await update("SW-01", listingId, switched, md02EditPatch(current, switched));
  retestCount += 1;

  assert.equal(updrawCount, 10);
  assert.equal(editCases.length, 17);
  assert.equal(retestCount, 6);
  assert.equal(updrawCount + editCases.length + retestCount, 33);
  assert.equal(caseResults.length, 33);
  assert.equal(new Set(caseResults.map((item) => item.id)).size, 33);
});

test("trusted listing updates support all cross-type transitions without stale type fields", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const types = ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"];
  for (const fromType of types) {
    const listingId = `transition-${randomUUID()}`;
    const base = await md02Build(users.host.uid, fromType, "minimum", "manual");
    await create(md02CallableCreateRequest(listingId, base));
    for (const toType of types) {
      if (fromType === toType) continue;
      const current = md02AppModules.edit.__listingToFormValues(
        await read(`listings/${listingId}`),
        await read(`listingPrivate/${listingId}`)
      );
      const next = md02Values(toType, "minimum", "manual");
      assert.equal(md02AppModules.form.validateListingForm(next), null, `${fromType} to ${toType}`);
      const result = await md02UpdateCallable(listingId, next, md02EditPatch(current, next));
      assert.ok(result.data.writeRevision > 1, `${fromType} to ${toType}`);
      const saved = await read(`listings/${listingId}`);
      assert.equal(saved.listingType, toType, `${fromType} to ${toType}`);
      if (["cabin", "host_rv", "mobile_home"].includes(toType)) {
        for (const field of [
          "maxLengthFt", "hookups", "rvCompatibility", "power", "water", "sewer", "laundry",
          "pullThrough", "trashPickup", "securityCameras", "gym",
        ]) assert.equal(saved[field], undefined, `${fromType} to ${toType}: ${field}`);
      } else {
        assert.equal(saved.accommodation, undefined, `${fromType} to ${toType}`);
        assert.equal(saved.stayAmenities, undefined, `${fromType} to ${toType}`);
      }
    }
  }
});

test("host-provided RV amenity removal survives the edit page, callable update, and persisted reload", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const hostRvValues = md02Values("host_rv", "minimum", "none");
  hostRvValues.stayAmenities = {
    wifi: "available",
    heating: "shared",
    connectedPower: "available",
    potableWater: "shared",
    sewerConnection: "available",
    holdingTank: "unavailable",
  };
  const built = {
    listing: {
      hostId: users.host.uid,
      ...JSON.parse(JSON.stringify(md02AppModules.form.buildListingFields(hostRvValues))),
      createdAt: new Date(),
    },
    privateData: { accessInstructions: "" },
  };

  for (const accommodationType of ["cabin", "mobile_home"]) {
    const listingId = `host-rv-${accommodationType}-${randomUUID()}`;
    await create(md02CallableCreateRequest(listingId, built));
    const before = await read(`listings/${listingId}`);
    const privateBefore = await read(`listingPrivate/${listingId}`);
    const initial = md02AppModules.edit.__listingToFormValues(before, privateBefore);
    assert.equal(initial.stayAmenities.connectedPower, "available");

    const next = md02Values(accommodationType, "minimum", "none");
    next.stayAmenities = { ...initial.stayAmenities };
    const patch = md02AppModules.edit.__buildListingEditPatch(
      initial,
      next,
      {},
      {},
      {}
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(patch.stayAmenities)),
      JSON.parse(JSON.stringify(md02AppModules.form.buildListingFields(next).stayAmenities))
    );
    for (const key of ["connectedPower", "potableWater", "sewerConnection", "holdingTank"]) {
      assert.equal(Object.hasOwn(patch.stayAmenities, key), false, key);
    }

    await md02UpdateCallable(listingId, next, patch);
    const saved = await read(`listings/${listingId}`);
    assert.equal(saved.listingType, accommodationType);
    assert.deepEqual(saved.stayAmenities, JSON.parse(JSON.stringify(patch.stayAmenities)));
    assert.equal(saved.stayAmenities.wifi, "available");
    for (const key of ["connectedPower", "potableWater", "sewerConnection", "holdingTank"]) {
      assert.equal(Object.hasOwn(saved.stayAmenities, key), false, key);
    }

    const reloaded = md02AppModules.edit.__listingToFormValues(
      saved,
      await read(`listingPrivate/${listingId}`)
    );
    const backToHostRv = md02Values("host_rv", "minimum", "none");
    backToHostRv.stayAmenities = {
      ...reloaded.stayAmenities,
      connectedPower: "available",
    };
    const backPatch = md02AppModules.edit.__buildListingEditPatch(
      reloaded,
      backToHostRv,
      {},
      {},
      {}
    );
    await md02UpdateCallable(listingId, backToHostRv, backPatch);
    const switchedBack = await read(`listings/${listingId}`);
    assert.equal(switchedBack.listingType, "host_rv");
    assert.equal(switchedBack.stayAmenities.wifi, "available");
    assert.equal(switchedBack.stayAmenities.connectedPower, "available");
  }
});

test("MD-A and MD-B reject invalid typed results and legacy nearbyAttractions boundaries fail closed", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const update = httpsCallable(functions, "updateListing");

  for (const type of ["rv_space", "land_space", "cabin", "host_rv", "mobile_home"]) {
    const listingId = `md-a-${type}-${randomUUID()}`;
    const built = await md02Build(users.host.uid, type, "minimum", "manual");
    await create(md02CallableCreateRequest(listingId, built));
    const privateBefore = await read(`listingPrivate/${listingId}`);
    const publicBefore = await read(`listings/${listingId}`);
    const receiptBefore = await admin.firestore(adminApp).collection("listingWriteReceipts").get();

    const rejectPatch = async (patch, expectedCode, label) => {
      await assert.rejects(
        md02UpdateCallable(listingId, md02AppModules.edit.__listingToFormValues(publicBefore, privateBefore), patch),
        (error) => {
          if (error.code !== `functions/${expectedCode}`) {
            throw new Error(`${type} ${label}: expected functions/${expectedCode}, got ${error.code}: ${error.message}`);
          }
          return true;
        }
      );
      assert.deepEqual(await read(`listings/${listingId}`), publicBefore);
      assert.deepEqual(await read(`listingPrivate/${listingId}`), privateBefore);
      const receiptAfter = await admin.firestore(adminApp).collection("listingWriteReceipts").get();
      assert.equal(receiptAfter.size, receiptBefore.size);
    };

    await rejectPatch({ listingType: null }, "invalid-argument", "remove listingType");
    await rejectPatch({ listingType: "unsupported" }, "invalid-argument", "unsupported listingType");
    await rejectPatch({ listingType: null, nearbyAttractions: "N".repeat(1001) }, "invalid-argument", "remove type and oversized nearby");
    await rejectPatch({ title: "T".repeat(201) }, "invalid-argument", "oversized title");
    await rejectPatch({ description: "D".repeat(801) }, "invalid-argument", "oversized description");

    if (["cabin", "host_rv", "mobile_home"].includes(type)) {
      await rejectPatch({ accommodation: { maxGuests: 0 } }, "invalid-argument", "invalid accommodation");
      await rejectPatch({ stayAmenities: { wifi: "maybe" } }, "invalid-argument", "invalid amenities");
    } else {
      await rejectPatch({ maxLengthFt: -1 }, "invalid-argument", "invalid maxLengthFt");
      await rejectPatch({ maxLengthFt: 51 }, "invalid-argument", "maxLengthFt above the 50-foot limit");
      await rejectPatch({ maxLengthFt: 1e9 }, "invalid-argument", "oversized maxLengthFt");
      await rejectPatch({ hookups: "Impossible" }, "invalid-argument", "invalid hookups");
      await rejectPatch({ rvCompatibility: { rvTypesAllowed: ["Unknown"] } }, "invalid-argument", "invalid RV compatibility");
    }
  }

  for (const baseType of ["rv_space", "land_space"]) {
    const listingId = `md-b-${baseType}-${randomUUID()}`;
    await seed(`listings/${listingId}`, {
      hostId: users.host.uid,
      publicPrivacyVersion: 1,
      title: "Safe legacy listing",
      city: "Austin",
      state: "TX",
      description: "Legacy compatibility fixture",
      price: 90,
      pricingType: "Night",
      nearbyAttractions: "",
    });
    await seed(`listingPrivate/${listingId}`, {
      hostId: users.host.uid,
      accessInstructions: "",
      writeRevision: 0,
    });
    await update({
      schemaVersion: 1,
      operationId: randomUUID(),
      listingId,
      expectedRevision: 0,
      publicPatch: { nearbyAttractions: "N".repeat(1000) },
      privateFields: { accessInstructions: "", exactLocation: null },
    });
    assert.equal((await read(`listings/${listingId}`)).nearbyAttractions.length, 1000);

    await assert.rejects(update({
      schemaVersion: 1,
      operationId: randomUUID(),
      listingId,
      expectedRevision: (await read(`listingPrivate/${listingId}`)).writeRevision,
      publicPatch: { nearbyAttractions: "N".repeat(1001) },
      privateFields: { accessInstructions: "", exactLocation: null },
    }), (error) => error.code === "functions/invalid-argument");
    assert.equal((await read(`listings/${listingId}`)).nearbyAttractions.length, 1000);
  }
});

test("AUD-TW-01 real edit-page patch builder clears stored power across RV and land transitions", async () => {
  for (const fromType of ["rv_space", "land_space"]) {
    for (const toType of ["cabin", "host_rv", "mobile_home"]) {
      const initial = md02Values(fromType, "minimum", "none");
      initial.power30 = true;
      initial.power50 = true;
      const next = md02Values(toType, "minimum", "none");
      const touched = { power30: false, power50: false, water: false, sewer: false, laundry: false };
      const rawAmenities = { power: "30/50 amp", water: "Yes", sewer: "None", laundry: "Washer/Dryer" };
      const patch = md02AppModules.edit.__buildListingEditPatch(
        initial,
        next,
        touched,
        rawAmenities,
        {}
      );
      assert.equal(patch.power, null, `${fromType} to ${toType}`);
      assert.equal(Object.hasOwn(patch, "power"), true);
      assert.equal(patch.listingType, toType);
    }
  }
});

test("SEC-24: all 305 original denial probes fail closed with no partial writes", async () => {
  const unverifiedCredential = await createUserWithEmailAndPassword(
    auth,
    `unverified-host-${randomUUID()}@example.test`,
    password
  );
  const unverifiedHost = unverifiedCredential.user;
  await seed(`users/${unverifiedHost.uid}`, { role: "host" });
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const update = httpsCallable(functions, "updateListing");
  const createCases = [];
  let denialCount = 0;
  const addCreate = (id, publicPatch = {}, privatePatch = {}, actor = "host", expectedCode = "functions/invalid-argument") => {
    createCases.push({ id, publicPatch, privatePatch, actor, expectedCode });
  };
  const chosenTypes = [
    ["rv_space", "manual"],
    ["cabin", "manual"],
    ["land_space", "geocoded"],
    ["host_rv", "manual"],
    ["mobile_home", "geocoded"],
  ];
  const privacyKeys = ["contactEmail", "phone", "placeId", "exactLat", "geocodeAddress", "accessInstructions", "email", "address"];
  const coordinateCases = [
    ["lat91", {}, { lat: 91.004 }],
    ["latm91", {}, { lat: -91.004 }],
    ["lng181", {}, { lng: 181.004 }],
    ["lngm181", {}, { lng: -181.004 }],
    ["latNaN", {}, { lat: "NaN" }],
    ["lngNaN", { lng: "NaN" }, null],
    ["lngString", { lng: "0" }, null],
    ["privLat95", {}, { lat: 95 }],
    ["privLngString", {}, { lng: "0" }],
    ["latInfinity", {}, { lat: "Infinity" }],
  ];
  const privateWith = (base, patch) => ({
    ...base,
    ...Object.fromEntries(Object.entries(patch).filter(([key]) =>
      !["accessInstructions", "exactLocation"].includes(key)
    )),
    ...(patch.accessInstructions === undefined ? {} : { accessInstructions: patch.accessInstructions }),
    ...(patch.exactLocation === null ? { exactLocation: null } : {}),
    ...(patch.exactLocation ? { exactLocation: patch.exactLocation } : {}),
  });
  for (const [type, location] of chosenTypes) {
    const built = await md02Build(users.host.uid, type, "complete", location);
    const baseRequest = md02CallableCreateRequest("denial-placeholder", built);
    const validTwin = `aud-new-${type}-complete-${location}`;
    addCreate(`AUTH-unverified-${type}`, {}, {}, "unverified", "functions/failed-precondition");
    addCreate(`AUTH-signedout-${type}`, {}, {}, "signedout", "functions/unauthenticated");
    addCreate(`OWN-wrongowner-${type}`, { hostId: "aud-host" });
    addCreate(`MAL-junk-${type}`, { adminOnlyFlag: true });
    addCreate(`MAL-demo-${type}`, { isDemoRecord: true });
    addCreate(`MAL-demopriv-${type}`, {}, { isDemoRecord: true });
    addCreate(`PRIV-privhost-${type}`, {}, { hostId: users.other.uid });
    addCreate(`PRIV-othercreates-${type}`, {}, {}, "other", "functions/permission-denied");
    for (const key of privacyKeys) {
      addCreate(
        `PRIV-pubkey-${key}-${type}`,
        { [key]: key === "exactLat" ? 29.42412 : "secret" }
      );
    }
    addCreate(`SIZE-title-${type}`, { title: "T".repeat(201) });
    addCreate(`SIZE-desc-${type}`, { description: "D".repeat(801) });
    addCreate(`SIZE-city-${type}`, { city: "C".repeat(121) });
    addCreate(`SIZE-feelabel-${type}`, {
      pricing: { ...baseRequest.publicFields.pricing, mandatoryFeeLabel: "L".repeat(81) },
    });
    addCreate(`SIZE-privaccess-${type}`, {}, { accessInstructions: "p".repeat(2001) });
    addCreate(`SIZE-geoaddr-${type}`, {}, {
      exactLocation: { ...baseRequest.privateFields.exactLocation, geocodeAddress: "A".repeat(513) },
    });
    addCreate(`TYPE-price-${type}`, { price: "45" });
    addCreate(`TYPE-pricecents-${type}`, { price: 1.234 });
    addCreate(`TYPE-lat-${type}`, { lat: String(built.listing.lat) });
    addCreate(`LOC-exactprec-${type}`, { lat: built.listing.lat, lng: built.listing.lng, locationPrecision: "exact" });
    addCreate(`LOC-noprec-${type}`, { lat: built.listing.lat, lng: built.listing.lng });
    addCreate(`LOC-latonly-${type}`, { lat: built.listing.lat });
    addCreate(`LOC-exactcoords-${type}`, {
      lat: baseRequest.privateFields.exactLocation.lat,
      lng: baseRequest.privateFields.exactLocation.lng,
    });
    addCreate(`LOC-far-${type}`, {
      lat: Math.round((baseRequest.privateFields.exactLocation.lat + 0.5) * 100) / 100,
      lng: built.listing.lng,
    });
    addCreate(`LOC-noexact-${type}`, {
      lat: built.listing.lat,
      lng: built.listing.lng,
    }, { exactLocation: null });
    for (const [suffix, publicPatch, privateCoordinates] of coordinateCases) {
      if (privateCoordinates) {
        addCreate(`COORD-${suffix}-${type}`, {}, {
          exactLocation: {
            ...baseRequest.privateFields.exactLocation,
            ...(Object.hasOwn(privateCoordinates, "lat") ? { lat: privateCoordinates.lat } : {}),
            ...(Object.hasOwn(privateCoordinates, "lng") ? { lng: privateCoordinates.lng } : {}),
          },
        });
      } else {
        addCreate(`COORD-${suffix}-${type}`, publicPatch);
      }
    }
    if (["rv_space", "land_space"].includes(type)) {
      addCreate(`SIZE-restr-${type}`, {
        rvCompatibility: { ...baseRequest.publicFields.rvCompatibility, restrictions: "r".repeat(501) },
      });
      addCreate(`TYPE-height-${type}`, {
        rvCompatibility: { ...baseRequest.publicFields.rvCompatibility, maxHeightFt: "13" },
      });
      addCreate(`PRIV-compataccess-${type}`, {
        rvCompatibility: { ...baseRequest.publicFields.rvCompatibility, accessInstructions: "gate 1234" },
      });
      addCreate(`MAL-compatjunk-${type}`, {
        rvCompatibility: { ...baseRequest.publicFields.rvCompatibility, junk: 1 },
      });
      addCreate(`MAL-accomOnRv-${type}`, { accommodation: {} });
    } else {
      addCreate(`SIZE-house-${type}`, {
        accommodation: { ...baseRequest.publicFields.accommodation, houseRules: "h".repeat(2001) },
      });
      addCreate(`TYPE-guests-${type}`, {
        accommodation: { ...baseRequest.publicFields.accommodation, maxGuests: "3" },
      });
      addCreate(`VAL-guests0-${type}`, {
        accommodation: { ...baseRequest.publicFields.accommodation, maxGuests: 0 },
      });
      addCreate(`VAL-nobeds-${type}`, {
        accommodation: {
          ...baseRequest.publicFields.accommodation,
          beds: { single: 0, double: 0, queen: 0, king: 0, bunk: 0, sofa: 0 },
        },
      });
      addCreate(`TYPE-amenity-${type}`, {
        stayAmenities: { ...baseRequest.publicFields.stayAmenities, wifi: "yes" },
      });
      addCreate(`MAL-accomjunk-${type}`, {
        accommodation: { ...baseRequest.publicFields.accommodation, junk: 1 },
      });
      addCreate(`VAL-nodesc-${type}`, { description: "" });
      addCreate(`MAL-rvcompatOnAcc-${type}`, { rvCompatibility: md02AppModules.rvCompatibility.EMPTY_RV_COMPATIBILITY });
      if (type === "host_rv") {
        addCreate(`VAL-hostrvtype-${type}`, {
          accommodation: { ...baseRequest.publicFields.accommodation, rvType: "" },
        });
      }
    }

    const listingId = validTwin;
    await create(md02CallableCreateRequest(listingId, built));
    const savedPrivate = await read(`listingPrivate/${listingId}`);
    const updateCases = [
      [`UPD-otherhost-${type}`, "other", { price: 10 }, {}, "functions/permission-denied"],
      [`UPD-otherpriv-${type}`, "other", {}, { hostId: users.other.uid }, "functions/invalid-argument"],
      [`UPD-unverified-${type}`, "unverified", { price: 10 }, {}, "functions/failed-precondition"],
      [`UPD-tz-${type}`, "host", { propertyTimeZone: "America/Chicago" }, {}, "functions/invalid-argument"],
      [`UPD-avail-${type}`, "host", { availability: { "2027-01-01": false }, blockedDates: ["2027-01-01"] }, {}, "functions/invalid-argument"],
      [`UPD-junk-${type}`, "host", { adminOnlyFlag: true }, {}, "functions/invalid-argument"],
      [`UPD-demo-${type}`, "host", { isDemoRecord: true }, {}, "functions/invalid-argument"],
      [`UPD-hostid-${type}`, "host", { hostId: users.other.uid }, {}, "functions/invalid-argument"],
      [`UPD-placeId-${type}`, "host", { placeId: "ChIJsecret" }, {}, "functions/invalid-argument"],
      [`UPD-contact-${type}`, "host", { contactEmail: "a@b.c" }, {}, "functions/invalid-argument"],
      [`UPD-title-${type}`, "host", { title: "T".repeat(201) }, {}, "functions/invalid-argument"],
      [`UPD-privdemo-${type}`, "host", {}, { isDemoRecord: true }, "functions/invalid-argument"],
    ];
    if (["cabin", "host_rv", "mobile_home"].includes(type)) {
      updateCases.push([
        `UPD-accbad-${type}`,
        "host",
        { "accommodation.maxGuests": 31 },
        {},
        "functions/invalid-argument",
      ]);
    } else {
      updateCases.push([
        `UPD-compatbad-${type}`,
        "host",
        { "rvCompatibility.maxWidthFt": 16 },
        {},
        "functions/invalid-argument",
      ]);
    }
    for (const [id, actor, publicPatch, privatePatch, expectedCode] of updateCases) {
      const operationId = randomUUID();
      const request = {
        schemaVersion: 1,
        operationId,
        listingId,
        expectedRevision: savedPrivate.writeRevision,
        publicPatch,
        privateFields: privateWith(md02CallableCreateRequest(listingId, built).privateFields, privatePatch),
      };
      await assertDenied(id, actor, expectedCode, async () => update(request), listingId, operationId);
    }
  }

  async function assertDenied(id, actor, expectedCode, invoke, listingId, operationId) {
    if (actor === "host") await signIn(users.host);
    else if (actor === "other") await signIn(users.other);
    else if (actor === "unverified") await signIn(unverifiedHost);
    else if (actor === "signedout") await signOut(auth);
    const beforePublic = await read(`listings/${listingId}`);
    const beforePrivate = await read(`listingPrivate/${listingId}`);
    let caught;
    try {
      await invoke();
    } catch (error) {
      caught = error;
    }
    assert.ok(caught, `${id} must be denied`);
    assert.equal(caught.code, expectedCode, `${id} error class`);
    assert.deepEqual(await read(`listings/${listingId}`), beforePublic, `${id} public atomicity`);
    assert.deepEqual(await read(`listingPrivate/${listingId}`), beforePrivate, `${id} private atomicity`);
    const uid = auth.currentUser?.uid;
    if (uid) {
      const receiptId = createHash("sha256").update(`${uid}\u0000${operationId}`).digest("hex");
      assert.equal(await read(`listingWriteReceipts/${receiptId}`), undefined, `${id} receipt atomicity`);
    }
    denialCount += 1;
    console.log(`[DENIAL] ${id} | expected=${expectedCode} | actual=${caught.code}`);
  }

  for (const [type, location] of chosenTypes) {
    const built = await md02Build(users.host.uid, type, "complete", location);
    const baseRequest = md02CallableCreateRequest("denial-placeholder", built);
    for (const probe of createCases.filter((item) => item.id.endsWith(`-${type}`))) {
      const listingId = `aud-neg-${randomUUID()}`;
      const operationId = randomUUID();
      const request = {
        ...baseRequest,
        operationId,
        listingId,
        publicFields: { ...baseRequest.publicFields, ...probe.publicPatch },
        privateFields: privateWith(baseRequest.privateFields, probe.privatePatch),
      };
      await assertDenied(
        probe.id,
        probe.actor,
        probe.expectedCode,
        () => create(request),
        listingId,
        operationId
      );
    }
  }
  assert.equal(createCases.length, 240);
  assert.equal(denialCount, 305);
});

test("create receipts are UID-bound, create-only, idempotent, and reject changed input", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const request = listingWritePayload();
  const first = await create(request);
  const retry = await create(request);
  assert.deepEqual(retry.data, first.data);
  assert.equal((await read(`listingPrivate/${request.listingId}`)).writeRevision, 1);
  await assert.rejects(
    () => create({ ...request, publicFields: { ...request.publicFields, title: "Changed input" } }),
    (error) => error.code === "functions/already-exists"
  );
  assert.equal((await read(`listings/${request.listingId}`)).title, request.publicFields.title);
  await assert.rejects(
    () => create({ ...request, operationId: randomUUID() }),
    (error) => error.code === "functions/already-exists"
  );

  await signIn(users.other);
  await assert.rejects(
    () => create(request),
    (error) => error.code === "functions/permission-denied"
  );
});

test("listing updates reject stale revisions and preserve bookings and unrelated listing fields", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const request = listingWritePayload();
  await create(request);
  await seed("bookings/trusted-listing-snapshot", {
    listingId: request.listingId,
    hostId: users.host.uid,
    guestId: users.traveler.uid,
    status: "approved",
    quotedPrice: 90,
    priceSnapshot: { amount: 90, period: "Night" },
  });
  await admin.firestore(adminApp).doc(`listings/${request.listingId}`).update({
    availabilityMode: "confirmed_inventory",
    propertyTimeZone: "America/Chicago",
    inventoryConfirmedAt: new Date(),
  });
  const update = httpsCallable(functions, "updateListing");
  const edit = {
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedRevision: 1,
    publicPatch: { price: 105 },
    privateFields: request.privateFields,
  };
  const result = await update(edit);
  assert.equal(result.data.writeRevision, 2);
  assert.equal((await update(edit)).data.writeRevision, 2);
  assert.equal((await read(`listings/${request.listingId}`)).price, 105);
  assert.equal((await read(`listings/${request.listingId}`)).availabilityMode, "confirmed_inventory");
  assert.equal((await read(`listings/${request.listingId}`)).propertyTimeZone, "America/Chicago");
  assert.deepEqual(await read("bookings/trusted-listing-snapshot"), {
    listingId: request.listingId,
    hostId: users.host.uid,
    guestId: users.traveler.uid,
    status: "approved",
    quotedPrice: 90,
    priceSnapshot: { amount: 90, period: "Night" },
  });
  await assert.rejects(
    () => update({ ...edit, operationId: randomUUID(), publicPatch: { price: 120 } }),
    (error) => error.code === "functions/aborted"
  );
  await assert.rejects(
    () => update({
      ...edit,
      operationId: randomUUID(),
      expectedRevision: 2,
      publicPatch: { price: 105, unknownField: true },
    }),
    (error) => error.code === "functions/invalid-argument"
  );
});

test("concurrent listing edits allow one expected-revision winner", async () => {
  await signIn(users.host);
  const request = listingWritePayload();
  await httpsCallable(functions, "createListing")(request);
  const update = httpsCallable(functions, "updateListing");
  const makeEdit = (price) => update({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedRevision: 1,
    publicPatch: { price },
    privateFields: request.privateFields,
  });
  const results = await Promise.allSettled([makeEdit(100), makeEdit(110)]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.equal(rejected.reason.code, "functions/aborted");
  assert.equal((await read(`listingPrivate/${request.listingId}`)).writeRevision, 2);
});

test("SEC-24 orphan records fail closed and only validated missing-private repair is allowed", async () => {
  await signIn(users.host);
  const create = httpsCallable(functions, "createListing");
  const privateOrphan = listingWritePayload();
  await seed(`listingPrivate/${privateOrphan.listingId}`, {
    hostId: users.host.uid,
    accessInstructions: "Preserve this orphan.",
    updatedAt: Timestamp.now(),
  });
  await assert.rejects(
    () => create(privateOrphan),
    (error) => error.code === "functions/already-exists"
  );
  assert.equal((await read(`listingPrivate/${privateOrphan.listingId}`)).accessInstructions, "Preserve this orphan.");

  const publicOrphan = listingWritePayload();
  await seed(`listings/${publicOrphan.listingId}`, {
    hostId: users.host.uid,
    ...publicOrphan.publicFields,
    publicPrivacyVersion: 1,
    locationPrecision: "coarse",
    lat: 30.27,
    lng: -97.74,
    createdAt: Timestamp.now(),
  });
  await assert.rejects(
    () => create(publicOrphan),
    (error) => error.code === "functions/already-exists"
  );
  assert.equal(await read(`listingPrivate/${publicOrphan.listingId}`), undefined);
  const update = httpsCallable(functions, "updateListing");
  const repaired = await update({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: publicOrphan.listingId,
    expectedRevision: 0,
    publicPatch: { title: "Validated repair" },
    privateFields: publicOrphan.privateFields,
  });
  assert.equal(repaired.data.writeRevision, 1);
  assert.equal((await read(`listingPrivate/${publicOrphan.listingId}`)).hostId, users.host.uid);

  const mismatched = listingWritePayload();
  await seed(`listings/${mismatched.listingId}`, {
    hostId: users.host.uid,
    ...mismatched.publicFields,
    publicPrivacyVersion: 1,
    createdAt: Timestamp.now(),
  });
  await seed(`listingPrivate/${mismatched.listingId}`, {
    hostId: users.other.uid,
    accessInstructions: "",
    updatedAt: Timestamp.now(),
  });
  await assert.rejects(
    () => update({
      schemaVersion: 1,
      operationId: randomUUID(),
      listingId: mismatched.listingId,
      expectedRevision: 0,
      publicPatch: {},
      privateFields: mismatched.privateFields,
    }),
    (error) => error.code === "functions/permission-denied"
  );
  assert.equal((await read(`listingPrivate/${mismatched.listingId}`)).hostId, users.other.uid);
});

test("trusted photo metadata removal is idempotent and direct listing metadata stays outside content revisions", async () => {
  await signIn(users.host);
  const request = listingWritePayload();
  await httpsCallable(functions, "createListing")(request);
  const expectedPhotoFingerprint = createHash("sha256").update("[null,null,null,null,null]").digest("hex");
  const photos = {
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedPhotoFingerprint,
    photos: [],
    photoAssets: [],
  };
  const save = httpsCallable(functions, "updateListingPhotos");
  const result = await save(photos);
  assert.equal(result.data.writeRevision, 1);
  assert.equal((await save(photos)).data.writeRevision, 1);
  assert.deepEqual((await read(`listings/${request.listingId}`)).photos, []);
  assert.equal((await read(`listingPrivate/${request.listingId}`)).writeRevision, 1);
});

test("photo uploads, ordering, removals, and concurrent listing edits use the trusted photo callable", async () => {
  await signIn(users.host);
  const request = listingWritePayload();
  await httpsCallable(functions, "createListing")(request);
  const uploads = [];
  for (let index = 0; index < 3; index += 1) {
    const path = `listingPhotos/${users.host.uid}/${request.listingId}/${randomUUID()}.webp`;
    const object = ref(storage, path);
    await uploadBytes(object, new Uint8Array([0x52, 0x49, 0x46, 0x46, index]), { contentType: "image/webp" });
    uploads.push({ path, url: await getDownloadURL(object) });
  }
  const savePhotos = httpsCallable(functions, "updateListingPhotos");
  const current = await read(`listings/${request.listingId}`);
  await savePhotos({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedPhotoFingerprint: photoFingerprint(current),
    photos: [uploads[1].url, uploads[0].url],
    photoAssets: [uploads[1], uploads[0]],
  });
  let saved = await read(`listings/${request.listingId}`);
  assert.deepEqual(saved.photos, [uploads[1].url, uploads[0].url]);
  assert.equal(saved.imageUrl, uploads[1].url);
  assert.deepEqual(saved.photoPaths, [uploads[1].path, uploads[0].path]);

  const third = uploads[2];
  const concurrentPhotoSave = savePhotos({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedPhotoFingerprint: photoFingerprint(saved),
    photos: [uploads[0].url, third.url],
    photoAssets: [uploads[0], third],
  });
  const concurrentContentEdit = httpsCallable(functions, "updateListing")({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedRevision: 1,
    publicPatch: { title: "Concurrent content edit" },
    privateFields: request.privateFields,
  });
  await Promise.all([concurrentPhotoSave, concurrentContentEdit]);
  saved = await read(`listings/${request.listingId}`);
  assert.deepEqual(saved.photos, [uploads[0].url, third.url]);
  assert.equal(saved.title, "Concurrent content edit");
  assert.equal((await read(`listingPrivate/${request.listingId}`)).writeRevision, 2);

  const afterRemove = await read(`listings/${request.listingId}`);
  await savePhotos({
    schemaVersion: 1,
    operationId: randomUUID(),
    listingId: request.listingId,
    expectedPhotoFingerprint: photoFingerprint(afterRemove),
    photos: [third.url],
    photoAssets: [third],
  });
  await deleteObject(ref(storage, uploads[0].path));
  saved = await read(`listings/${request.listingId}`);
  assert.deepEqual(saved.photos, [third.url]);
  assert.deepEqual(saved.photoPaths, [third.path]);
});

test("photo callable rejects forged URLs, foreign paths, bad ordering, excess photos, and stale fingerprints atomically", async () => {
  await signIn(users.host);
  const request = listingWritePayload();
  await httpsCallable(functions, "createListing")(request);
  const initial = await read(`listings/${request.listingId}`);
  const uploads = [];
  for (let index = 0; index < 2; index += 1) {
    const path = `listingPhotos/${users.host.uid}/${request.listingId}/${randomUUID()}.webp`;
    const object = ref(storage, path);
    await uploadBytes(object, new Uint8Array([0x52, 0x49, 0x46, 0x46, index]), { contentType: "image/webp" });
    uploads.push({ path, url: await getDownloadURL(object) });
  }
  const save = httpsCallable(functions, "updateListingPhotos");
  const base = {
    schemaVersion: 1,
    listingId: request.listingId,
    expectedPhotoFingerprint: photoFingerprint(initial),
  };
  const attempts = [
    {
      expectedCode: "functions/invalid-argument",
      data: { photos: ["https://attacker.example/image.webp"], photoAssets: [] },
    },
    {
      expectedCode: "functions/permission-denied",
      data: {
        photos: [uploads[0].url],
        photoAssets: [{
          url: uploads[0].url,
          path: `listingPhotos/${users.other.uid}/${request.listingId}/${randomUUID()}.webp`,
        }],
      },
    },
    {
      expectedCode: "functions/invalid-argument",
      data: {
        photos: [uploads[0].url, uploads[1].url],
        photoAssets: [uploads[1], uploads[0]],
      },
    },
    {
      expectedCode: "functions/invalid-argument",
      data: { photos: Array.from({ length: 9 }, () => "https://example.test/photo.webp"), photoAssets: [] },
    },
    {
      expectedCode: "functions/aborted",
      data: { expectedPhotoFingerprint: "0".repeat(64), photos: [], photoAssets: [] },
    },
  ];
  try {
    for (const attempt of attempts) {
      const beforePublic = await read(`listings/${request.listingId}`);
      const beforePrivate = await read(`listingPrivate/${request.listingId}`);
      await assert.rejects(
        () => save({ ...base, ...attempt.data, operationId: randomUUID() }),
        (error) => error.code === attempt.expectedCode
      );
      assert.deepEqual(await read(`listings/${request.listingId}`), beforePublic);
      assert.deepEqual(await read(`listingPrivate/${request.listingId}`), beforePrivate);
    }
  } finally {
    for (const upload of uploads) await deleteObject(ref(storage, upload.path));
  }
});

test("prospective-host inquiries are private, validated, and idempotent for the authenticated sender", async () => {
  const create = httpsCallable(functions, "createProspectiveHostInquiry");
  const inquiryId = randomUUID();
  const input = {
    inquiryId,
    city: "Dallas",
    region: "TX",
    propertyType: "rv_space",
    message: "I may have a space suitable for visiting RVs.",
  };
  await createUserWithEmailAndPassword(auth, `unverified-${randomUUID()}@example.test`, password);
  await assert.rejects(
    () => create(input),
    (error) => error.code === "functions/failed-precondition"
  );
  await signOut(auth);
  await signIn(users.traveler);
  await assert.rejects(
    () => create({ ...input, propertyType: "private_residence" }),
    (error) => error.code === "functions/invalid-argument"
  );
  await assert.rejects(
    () => create({ ...input, message: "x".repeat(1201) }),
    (error) => error.code === "functions/invalid-argument"
  );
  const first = await create(input);
  assert.equal(first.data.duplicate, false);
  const stored = await read(`prospectiveHostInquiries/${inquiryId}`);
  assert.equal(stored.ownerId, users.traveler.uid);
  assert.equal(stored.contactEmail, users.traveler.email);
  assert.equal(stored.status, "new");
  assert.equal(stored.city, "Dallas");
  assert.equal(stored.region, "TX");
  assert.equal(stored.message, input.message);
  assert.ok(stored.createdAt instanceof Timestamp);
  assert.equal((await create(input)).data.duplicate, true);

  await signIn(users.other);
  await assert.rejects(
    () => create(input),
    (error) => error.code === "functions/already-exists"
  );
  assert.equal((await read(`prospectiveHostInquiries/${inquiryId}`)).ownerId, users.traveler.uid);
});

test("finalization validates contact data and atomically creates private and public projections", async () => {
  await seed("spotRequests/finalize-1", draftRequest());
  await signIn(users.traveler);
  const finalize = httpsCallable(functions, "finalizeSpotRequest");

  await assert.rejects(
    () => finalize({ requestId: "finalize-1", privateFields: privateFields({ contactEmail: "bad-email" }) }),
    (error) => error.code === "functions/invalid-argument"
  );
  await finalize({ requestId: "finalize-1", privateFields: privateFields() });

  const source = await read("spotRequests/finalize-1");
  const projection = await read("spotRequestPublic/finalize-1");
  const privateData = await read("spotRequestPrivate/finalize-1");
  assert.equal(source.status, "open");
  assert.equal(source.isFinalized, true);
  assert.equal(projection.status, "open");
  assert.equal(projection.requestId, "finalize-1");
  assert.equal(projection.contactEmail, undefined);
  assert.equal(privateData.contactEmail, users.traveler.email);
  assert.ok(privateData.createdAt instanceof Timestamp);
  assert.ok(privateData.updatedAt instanceof Timestamp);
  await assert.rejects(
    () => finalize({ requestId: "finalize-1", privateFields: privateFields() }),
    (error) => error.code === "functions/failed-precondition"
  );
});

test("trusted draft saves validate complex multi-RV data and protect ownership and finalization races", async () => {
  const rv = (index) => ({
    rigType: index === 0 ? "Fifth wheel" : "Travel trailer",
    rigLength: index === 0 ? "45" : String(28 + index),
    hookupsPreference: "50A + Sewer",
    pullThroughPreference: "Preferred",
    laundryNeed: "Any",
    petsTraveling: index % 2 === 0,
  });
  const draft = {
    requesterId: users.traveler.uid,
    publicVersion: 2,
    status: "draft",
    isFinalized: false,
    requestType: "Employer / Team Housing",
    locationText: "Permian Basin, TX",
    state: "TX",
    startDate: "2099-05-01",
    endDate: "2099-06-01",
    flexibleDates: true,
    employerName: "Fictional Field Services",
    teamName: "North Crew",
    teamLocation: "County Road 42",
    representativeRole: "Project coordinator",
    workersCount: 20,
    rigsCount: 11,
    spotsNeeded: 20,
    separateSpotsNeeded: true,
    singleCoordinator: true,
    stayDurationType: "Long-term",
    primaryRv: rv(0),
    moreThanOneRv: true,
    additionalRvs: Array.from({ length: 10 }, (_, index) => rv(index + 1)),
    hookupsNeeded: "Full",
    budgetMax: 35000,
    budgetPeriod: "Month",
    rvDetails: "Eleven RVs, with individual site access and reliable utility capacity.",
    note: "The project may extend if the next phase is approved.",
  };
  await signIn(users.traveler);
  const save = httpsCallable(functions, "saveSpotRequestDraft");
  await save({ requestId: "complex-multi-rv-draft", draft });
  const first = await read("spotRequests/complex-multi-rv-draft");
  assert.equal(first.additionalRvs.length, 10);
  assert.equal(first.createdAt.toMillis() > 0, true);

  await assert.rejects(
    () => save({ requestId: "complex-multi-rv-draft", draft: { ...draft, state: 42 } }),
    (error) => error.code === "functions/invalid-argument"
  );
  await assert.rejects(
    () => save({
      requestId: "complex-multi-rv-draft",
      draft: { ...draft, additionalRvs: [...draft.additionalRvs, rv(20), rv(21)] },
    }),
    (error) => error.code === "functions/invalid-argument"
  );
  await assert.rejects(
    () => save({ requestId: "complex-multi-rv-draft", draft: { ...draft, contactEmail: users.traveler.email } }),
    (error) => error.code === "functions/invalid-argument"
  );
  assert.equal((await read("spotRequests/complex-multi-rv-draft")).state, "TX");

  await signIn(users.other);
  await assert.rejects(
    () => save({
      requestId: "complex-multi-rv-draft",
      draft: { ...draft, requesterId: users.other.uid },
    }),
    (error) => error.code === "functions/permission-denied"
  );

  await signIn(users.traveler);
  const raced = { ...draft, note: "Updated during finalization." };
  const results = await Promise.allSettled([
    save({ requestId: "complex-multi-rv-draft", draft: raced }),
    httpsCallable(functions, "finalizeSpotRequest")({
      requestId: "complex-multi-rv-draft",
      privateFields: privateFields(),
    }),
  ]);
  assert.equal(results[1].status, "fulfilled");
  const source = await read("spotRequests/complex-multi-rv-draft");
  const projection = await read("spotRequestPublic/complex-multi-rv-draft");
  assert.equal(source.status, "open");
  assert.equal(projection.status, "open");
  assert.equal(projection.note, source.note);
  assert.equal(source.additionalRvs.length, 10);
});

test("legacy Request a Spot drafts retain RV data through untouched, repeated, and selective trusted saves", async () => {
  const id = "legacy-rv-roundtrip";
  const legacy = {
    ...draftRequest(),
    city: "Midland",
    locationText: "",
    primaryRv: {
      rigType: "Class B",
      rigLength: 37,
      hookupsPreference: "30A, water and sewer",
      pullThroughPreference: "Back-in only",
      laundryNeed: "Coin laundry",
      petsTraveling: "Yes",
    },
    hookupsNeeded: "Legacy water and electric requirements",
    moreThanOneRv: false,
    additionalRvs: [
      { rigType: "Travel Trailer", rigLength: 29, hookupsPreference: "Water only" },
      { rigType: "Toy Hauler", rigLength: "40", laundryNeed: "Laundry provided" },
    ],
    rvDetails: "Legacy custom RV compatibility details.",
  };
  const legacyDraft = Object.fromEntries(
    Object.entries(legacy).filter(([field]) => field !== "createdAt" && field !== "updatedAt")
  );
  await seed(`spotRequests/${id}`, legacy);
  await signIn(users.traveler);
  const save = httpsCallable(functions, "saveSpotRequestDraft");

  const primaryRv = requestDraftHelpers.mergeUneditedRvProfile(
    legacy.primaryRv,
    {
      rigType: "Class B",
      rigLength: requestDraftHelpers.readDraftText(legacy.primaryRv.rigLength),
      hookupsPreference: legacy.primaryRv.hookupsPreference,
      pullThroughPreference: legacy.primaryRv.pullThroughPreference,
      laundryNeed: legacy.primaryRv.laundryNeed,
      petsTraveling: true,
    },
    new Set(),
  );
  const additionalRvs = legacy.additionalRvs.map((profile) =>
    requestDraftHelpers.mergeUneditedRvProfile(profile, {
      ...profile,
      rigLength: requestDraftHelpers.readDraftText(profile.rigLength),
    }, new Set())
  );
  const draft = {
    ...legacyDraft,
    locationText: legacy.locationText || legacy.city,
    city: "",
    primaryRv,
    moreThanOneRv: true,
    additionalRvs,
  };

  await save({ requestId: id, draft });
  await save({ requestId: id, draft });
  let stored = await read(`spotRequests/${id}`);
  assert.equal(stored.primaryRv.rigLength, 37);
  assert.equal(stored.primaryRv.hookupsPreference, "30A, water and sewer");
  assert.equal(stored.hookupsNeeded, "Legacy water and electric requirements");
  assert.equal(stored.locationText, "Midland");
  assert.equal(stored.city, "");
  assert.equal(stored.moreThanOneRv, true);
  assert.equal(stored.additionalRvs.length, 2);
  assert.equal(stored.additionalRvs[0].rigLength, 29);
  assert.equal(stored.additionalRvs[1].laundryNeed, "Laundry provided");
  assert.equal(stored.rvDetails, "Legacy custom RV compatibility details.");

  const editedPrimary = requestDraftHelpers.mergeUneditedRvProfile(
    stored.primaryRv,
    { ...stored.primaryRv, hookupsPreference: "Full Hookups" },
    new Set(["hookupsPreference"]),
  );
  const editedDraft = {
    ...draft,
    primaryRv: editedPrimary,
    hookupsNeeded: "Full",
    rvDetails: "Class B • 37 ft • Full Hookups",
  };
  await save({ requestId: id, draft: editedDraft });
  stored = await read(`spotRequests/${id}`);
  assert.equal(stored.primaryRv.hookupsPreference, "Full Hookups");
  assert.equal(stored.primaryRv.rigLength, 37);
  assert.equal(stored.primaryRv.pullThroughPreference, "Back-in only");
  assert.equal(stored.additionalRvs[0].rigLength, 29);
  assert.equal(stored.additionalRvs[1].laundryNeed, "Laundry provided");
});

test("booking inquiries snapshot immutable cancellation policy and create private recipient notifications", async () => {
  await seed("listings/notification-listing", {
    hostId: users.host.uid,
    title: "Demonstration listing",
    listingType: "rv_space",
    price: 100,
    pricingType: "Night",
  });
  const create = httpsCallable(functions, "createBookingInquiry");
  const inquiry = {
    bookingId: "notification-booking",
    listingId: "notification-listing",
    checkIn: "2099-06-01",
    checkOut: "2099-06-03",
    bookingType: "RV",
    listingType: "rv_space",
    note: "Arriving after work.",
  };
  await signIn(users.traveler);
  const recordVerified = httpsCallable(functions, "recordEmailVerified");
  await recordVerified({});
  await recordVerified({});
  const accountNotificationId = notificationIdFor(
    users.traveler.uid,
    `account-email-verified:${users.traveler.uid}`
  );
  assert.equal((await read(`notifications/${accountNotificationId}`)).type, "account_email_verified");
  const first = await create(inquiry);
  assert.equal(first.data.duplicate, false);
  assert.equal(first.data.bookingId, inquiry.bookingId);
  const booking = await read(`bookings/${inquiry.bookingId}`);
  assert.equal(booking.status, "pending");
  assert.equal(booking.cancellationPolicyVersion, "phase2-inquiry-v1");
  const policySnapshot = booking.cancellationPolicySnapshot;
  assert.equal(
    policySnapshot,
    "Phase 2 is an inquiry/reservation workflow with no online payment capture. " +
      "Approved stays may be cancelled before the property-local check-in date. " +
      "Pending requests may be cancelled or withdrawn; early departure, refunds, and live-money terms remain outside this interim policy."
  );
  const travelerDb = testEnv.authenticatedContext(users.traveler.uid, { email_verified: true }).firestore();
  await assert.rejects(
    () => updateDoc(doc(travelerDb, `bookings/${inquiry.bookingId}`), {
      cancellationPolicySnapshot: "Client replacement policy.",
    }),
    (error) => error.code === "permission-denied"
  );
  const pendingEvent = await read(`bookingEvents/${bookingEventId(inquiry.bookingId, "pending")}`);
  assert.equal(pendingEvent.previousStatus, null);
  assert.equal(pendingEvent.status, "pending");
  assert.equal(pendingEvent.actorId, users.traveler.uid);
  assert.equal(pendingEvent.actorRole, "traveler");
  assert.equal(pendingEvent.guestId, users.traveler.uid);
  assert.equal(pendingEvent.hostId, users.host.uid);
  assert.ok(pendingEvent.createdAt instanceof Timestamp);
  assert.equal(booking.estimatedTotal, 200);
  assert.equal(booking.estimatedTotalCents, 20000);
  assert.equal(booking.priceSnapshot.rate, 100);
  assert.equal(booking.priceSnapshot.unit, "Night");
  assert.equal(booking.priceSnapshot.currency, "USD");
  assert.ok(booking.priceSnapshot.quotedAt instanceof Timestamp);
  assert.equal(booking.pricingBreakdownCents.baseRent, 20000);
  const hostNotificationId = notificationIdFor(users.host.uid, `booking-requested:${inquiry.bookingId}`);
  assert.equal((await read(`notifications/${hostNotificationId}`)).type, "booking_requested");
  assert.equal((await create(inquiry)).data.duplicate, true);
  assert.equal(
    (await read(`bookingEvents/${bookingEventId(inquiry.bookingId, "pending")}`)).status,
    "pending"
  );
  assert.equal((await read(`notifications/${hostNotificationId}`)).readAt, null);

  await seed("listings/priced-listing", {
    hostId: users.host.uid,
    title: "Itemized pricing test",
    listingType: "rv_space",
    price: 90,
    pricingType: "Night",
    petsAllowed: true,
    pricing: {
      electricityMode: "capped",
      includedElectricityKwh: 15,
      electricityRatePerKwh: 0.4,
      refundableDeposit: 250,
      cleaningFee: 35,
      mandatoryFee: 12,
      mandatoryFeeLabel: "Site preparation",
      petFee: 20,
      additionalVehicleFee: 8,
    },
  });
  const pricedRequest = {
    ...inquiry,
    bookingId: "itemized-pricing-booking",
    listingId: "priced-listing",
    petCount: 1,
    additionalVehicleCount: 2,
  };
  await create(pricedRequest);
  const pricedBooking = await read(`bookings/${pricedRequest.bookingId}`);
  assert.equal(pricedBooking.estimatedTotal, 263);
  assert.equal(pricedBooking.estimatedTotalCents, 26300);
  assert.equal(pricedBooking.estimateStatus, "variable_charges_excluded");
  assert.equal(pricedBooking.pricingBreakdown.refundableDeposit, 250);
  assert.equal(pricedBooking.pricingBreakdownCents.refundableDeposit, 25000);
  assert.equal(pricedBooking.pricingBreakdown.petFee, 20);
  assert.equal(pricedBooking.pricingBreakdown.additionalVehicleFee, 16);
  assert.equal(pricedBooking.pricingBreakdown.electricityMode, "capped");
  for (const [period, price, checkOut] of [
    ["Weekly", 420, "2099-06-06"],
    ["Monthly", 1800, "2099-06-15"],
  ]) {
    const listingId = `partial-${period.toLowerCase()}-listing`;
    const bookingId = `partial-${period.toLowerCase()}-booking`;
    await seed(`listings/${listingId}`, {
      hostId: users.host.uid,
      title: `${period} confirmation test`,
      listingType: "rv_space",
      price,
      pricingType: period,
    });
    await create({
      ...inquiry,
      bookingId,
      listingId,
      checkOut,
    });
    const partialPeriodBooking = await read(`bookings/${bookingId}`);
    assert.equal(partialPeriodBooking.estimatedTotal, null);
    assert.equal(partialPeriodBooking.estimatedTotalCents, null);
    assert.equal(partialPeriodBooking.estimateStatus, "host_confirmation_required");
    assert.equal(partialPeriodBooking.priceSnapshot.rate, price);
    assert.equal(partialPeriodBooking.priceSnapshot.unit, period);
    assert.equal(partialPeriodBooking.priceSnapshot.currency, "USD");
  }
  await assert.rejects(
    () => create({ ...pricedRequest, bookingId: "invalid-pet-count", petCount: 11 }),
    (error) => error.code === "functions/invalid-argument"
  );
  await seed("listings/no-pets-listing", {
    hostId: users.host.uid,
    title: "No pets test",
    listingType: "rv_space",
    price: 90,
    pricingType: "Night",
    petsAllowed: false,
  });
  await assert.rejects(
    () => create({ ...pricedRequest, bookingId: "disallowed-pets-booking", listingId: "no-pets-listing" }),
    (error) => error.code === "functions/failed-precondition"
  );

  await signIn(users.host);
  const decline = httpsCallable(functions, "declineBooking");
  await decline({ bookingId: inquiry.bookingId });
  const declinedBooking = await read(`bookings/${inquiry.bookingId}`);
  assert.equal(declinedBooking.status, "declined");
  assert.equal(declinedBooking.cancellationPolicyVersion, booking.cancellationPolicyVersion);
  assert.equal(declinedBooking.cancellationPolicySnapshot, policySnapshot);
  const declinedEvent = await read(`bookingEvents/${bookingEventId(inquiry.bookingId, "declined")}`);
  assert.equal(declinedEvent.previousStatus, "pending");
  assert.equal(declinedEvent.status, "declined");
  assert.equal(declinedEvent.actorId, users.host.uid);
  assert.equal(declinedEvent.actorRole, "host");
  const travelerNotificationId = notificationIdFor(users.traveler.uid, `booking-declined:${inquiry.bookingId}`);
  assert.equal((await read(`notifications/${travelerNotificationId}`)).type, "booking_declined");
  await assert.rejects(
    () => decline({ bookingId: inquiry.bookingId }),
    (error) => error.code === "functions/failed-precondition"
  );
  await signIn(users.other);
  await assert.rejects(
    () => decline({ bookingId: inquiry.bookingId }),
    (error) => error.code === "functions/permission-denied"
  );
});

test("booking inquiry bursts are rate-limited without partial writes and retries stay idempotent", async () => {
  await seed("listings/inquiry-rate-limit", {
    hostId: users.host.uid,
    title: "Inquiry rate-limit test",
    listingType: "rv_space",
    price: 100,
    pricingType: "Night",
  });
  await signIn(users.traveler);
  const create = httpsCallable(functions, "createBookingInquiry");
  const input = (index) => ({
    bookingId: `rate-limited-inquiry-${index}`,
    listingId: "inquiry-rate-limit",
    checkIn: "2099-06-01",
    checkOut: "2099-06-02",
    bookingType: "RV",
    listingType: "rv_space",
    note: "",
  });
  for (let index = 0; index < 10; index += 1) {
    assert.equal((await create(input(index))).data.duplicate, false);
  }
  await assert.rejects(
    () => create(input(10)),
    (error) => error.code === "functions/resource-exhausted"
  );
  assert.equal(await read("bookings/rate-limited-inquiry-10"), undefined);
  assert.equal(
    await read(`notifications/${notificationIdFor(users.host.uid, "booking-requested:rate-limited-inquiry-10")}`),
    undefined
  );
  assert.equal((await create(input(0))).data.duplicate, true);
});

test("only the requester can finalize; invalid or unsynchronized RV child profiles block publication", async () => {
  await seed("spotRequests/owner-check", draftRequest());
  await signIn(users.other);
  const finalize = httpsCallable(functions, "finalizeSpotRequest");
  await assert.rejects(
    () => finalize({ requestId: "owner-check", privateFields: privateFields() }),
    (error) => error.code === "functions/failed-precondition" || error.code === "functions/permission-denied"
  );

  const invalid = draftRequest();
  await seed("spotRequests/bad-profile", invalid);
  const invalidChild = {
    requestId: "bad-profile",
    requesterId: users.traveler.uid,
    profile: { rigType: 8 },
  };
  await seed("spotRequests/bad-profile/additionalRvs/rv-2", invalidChild);
  await seed("spotRequestPublic/bad-profile/additionalRvs/rv-2", invalidChild);
  await signIn(users.traveler);
  await assert.rejects(
    () => finalize({ requestId: "bad-profile", privateFields: privateFields() }),
    (error) => error.code === "functions/invalid-argument"
  );
  assert.equal((await read("spotRequests/bad-profile")).status, "draft");
  assert.equal(await read("spotRequestPublic/bad-profile"), undefined);
});

test("request closure is owner-authorized and linked responses stop after closure", async () => {
  const now = Timestamp.now();
  await seed("spotRequests/close-1", {
    ...draftRequest(),
    status: "open",
    isFinalized: true,
    finalizedAt: now,
  });
  await seed("spotRequestPublic/close-1", {
    ...draftRequest(),
    requestId: "close-1",
    status: "open",
    isFinalized: true,
    finalizedAt: now,
  });
  await seed("listings/host-space", { hostId: users.host.uid });
  await signIn(users.other);
  const close = httpsCallable(functions, "closeSpotRequest");
  await assert.rejects(
    () => close({ requestId: "close-1" }),
    (error) => error.code === "functions/permission-denied"
  );

  await signIn(users.traveler);
  await close({ requestId: "close-1" });
  assert.equal((await read("spotRequests/close-1")).status, "closed");
  assert.equal((await read("spotRequestPublic/close-1")).status, "closed");
  await signIn(users.host);
  const submit = httpsCallable(functions, "submitLinkedSpotResponse");
  await assert.rejects(
    () => submit({ requestId: "close-1", response: linkedResponse() }),
    (error) => error.code === "functions/failed-precondition"
  );
});

test("linked responses enforce host role, requester separation, schema, and duplicate prevention", async () => {
  const now = Timestamp.now();
  await seed("spotRequestPublic/response-1", {
    requestId: "response-1",
    requesterId: users.traveler.uid,
    publicVersion: 2,
    status: "open",
    isFinalized: true,
    createdAt: now,
    updatedAt: now,
    finalizedAt: now,
    locationText: "Midland",
  });
  await seed("listings/host-space", { hostId: users.host.uid });
  const submit = httpsCallable(functions, "submitLinkedSpotResponse");

  await signIn(users.other);
  await assert.rejects(
    () => submit({ requestId: "response-1", response: linkedResponse() }),
    (error) => error.code === "functions/permission-denied"
  );
  await signIn(users.traveler);
  await assert.rejects(
    () => submit({ requestId: "response-1", response: linkedResponse() }),
    (error) => error.code === "functions/permission-denied"
  );
  await signIn(users.host);
  await assert.rejects(
    () => submit({ requestId: "response-1", response: linkedResponse({ unexpected: true }) }),
    (error) => error.code === "functions/invalid-argument"
  );
  const result = await submit({ requestId: "response-1", response: linkedResponse() });
  assert.equal(result.data.responseId, `response-1__${users.host.uid}`);
  const saved = await read(`hostOpportunities/${result.data.responseId}`);
  assert.equal(saved.requesterId, users.traveler.uid);
  assert.equal(saved.hostId, users.host.uid);
  const responseNotificationId = notificationIdFor(
    users.traveler.uid,
    `spot-response:${result.data.responseId}`
  );
  assert.equal((await read(`notifications/${responseNotificationId}`)).type, "spot_response");
  await assert.rejects(
    () => submit({ requestId: "response-1", response: linkedResponse() }),
    (error) => error.code === "functions/already-exists"
  );
});

test("accepted linked response atomically creates a pending booking inquiry and holds both projections for confirmation", async () => {
  const now = Timestamp.now();
  const request = {
    ...draftRequest(),
    status: "open",
    isFinalized: true,
    finalizedAt: now,
  };
  await seed("spotRequests/convert-1", request);
  await seed("spotRequestPublic/convert-1", {
    ...request,
    requestId: "convert-1",
    publicVersion: 2,
  });
  await seed("listings/host-space", {
    hostId: users.host.uid,
    listingType: "rv_space",
    price: 85,
    pricingType: "Night",
    petsAllowed: true,
    propertyTimeZone: "America/Chicago",
  });
  const responseId = `convert-1__${users.host.uid}`;
  await seed(`hostOpportunities/${responseId}`, {
    requestId: "convert-1",
    requesterId: users.traveler.uid,
    hostId: users.host.uid,
    listingId: "host-space",
    status: "new",
  });
  const accept = httpsCallable(functions, "acceptSpotResponse");
  const input = {
    requestId: "convert-1",
    responseId,
    checkIn: "2027-01-10",
    checkOut: "2027-01-12",
    guestCount: 2,
  };
  await signIn(users.other);
  await assert.rejects(() => accept(input), (error) => error.code === "functions/permission-denied");
  await signIn(users.traveler);
  await assert.rejects(
    () => accept({ ...input, checkOut: "2027-01-10" }),
    (error) => error.code === "functions/invalid-argument"
  );
  const [first, concurrent] = await Promise.all([accept(input), accept(input)]);
  assert.ok(first.data.bookingId);
  assert.equal(first.data.bookingId, concurrent.data.bookingId);
  assert.equal([first.data.duplicate, concurrent.data.duplicate].filter(Boolean).length, 1);
  const booking = await read(`bookings/${first.data.bookingId}`);
  assert.equal(booking.status, "pending");
  assert.equal(booking.listingId, "host-space");
  assert.equal(booking.guestId, users.traveler.uid);
  assert.equal(booking.hostId, users.host.uid);
  assert.equal(booking.checkIn, "2027-01-10");
  assert.equal(booking.checkOut, "2027-01-12");
  assert.equal(booking.inventoryReservation, undefined);
  assert.equal(booking.priceSnapshot.rate, 85);
  assert.equal(booking.priceSnapshot.unit, "Night");
  assert.equal(booking.priceSnapshot.currency, "USD");
  assert.ok(booking.priceSnapshot.quotedAt instanceof Timestamp);
  const pendingEvent = await read(`bookingEvents/${bookingEventId(first.data.bookingId, "pending")}`);
  assert.equal(pendingEvent.actorId, users.traveler.uid);
  assert.equal(pendingEvent.status, "pending");
  assert.equal((await read(`hostOpportunities/${responseId}`)).responseStatus, "accepted");
  assert.equal((await read("spotRequests/convert-1")).status, "pending_confirmation");
  assert.equal((await read("spotRequestPublic/convert-1")).status, "pending_confirmation");
  assert.equal((await read("spotRequests/convert-1")).bookingId, first.data.bookingId);
  assert.equal((await read("spotRequestPublic/convert-1")).acceptedResponseId, responseId);
  assert.equal((await read("spotRequestPublic/convert-1")).closedAt, undefined);
  await signIn(users.host);
  const bookingNotificationId = notificationIdFor(
    users.host.uid,
    `spot-booking-requested:${first.data.bookingId}`
  );
  assert.equal((await read(`notifications/${bookingNotificationId}`)).type, "booking_requested");
  assert.equal((await read(`notifications/${bookingNotificationId}`)).recipientRole, "host");
});

// FD-001 fixtures: one request, two linked host offers, both listings able to be approved.
async function seedConvertibleRequest(requestId, { startDate = "2099-01-10", endDate = "2099-01-12", status = "open" } = {}) {
  const now = Timestamp.now();
  const request = { ...draftRequest(), startDate, endDate, status, isFinalized: true, finalizedAt: now };
  await seed(`spotRequests/${requestId}`, request);
  await seed(`spotRequestPublic/${requestId}`, { ...request, requestId, publicVersion: 2 });
  const listings = [[`${requestId}-host-space`, users.host], [`${requestId}-other-space`, users.other]];
  for (const [listingId, host] of listings) {
    await seed(`listings/${listingId}`, {
      hostId: host.uid,
      title: "Convertible listing",
      listingType: "rv_space",
      price: 85,
      pricingType: "Night",
      petsAllowed: true,
      availabilityMode: "confirmed_inventory",
      propertyTimeZone: "America/Chicago",
    });
    await seed(`listingInventory/${listingId}-unit`, {
      listingId,
      hostId: host.uid,
      label: "Unit A",
      kind: "unit",
      capacity: 1,
      active: true,
      createdAt: now,
    });
    await seed(`listingPrivate/${listingId}`, { hostId: host.uid, accessInstructions: "Gate code 1234" });
    await seed(`hostOpportunities/${requestId}__${host.uid}`, {
      requestId,
      requesterId: users.traveler.uid,
      hostId: host.uid,
      listingId,
      submissionType: "respond_to_request",
      sourceType: "host_opportunity",
      status: "new",
    });
  }
  return {
    hostResponseId: `${requestId}__${users.host.uid}`,
    otherResponseId: `${requestId}__${users.other.uid}`,
    accept: (responseId, overrides = {}) => httpsCallable(functions, "acceptSpotResponse")({
      requestId,
      responseId,
      checkIn: startDate,
      checkOut: endDate,
      guestCount: 2,
      ...overrides,
    }),
  };
}

async function assertProjectionsMatch(requestId, expected) {
  const source = await read(`spotRequests/${requestId}`);
  const published = await read(`spotRequestPublic/${requestId}`);
  for (const [field, value] of Object.entries(expected)) {
    assert.equal(source[field], value, `source.${field}`);
    assert.equal(published[field], value, `public.${field}`);
  }
  assert.equal(source.acceptedResponseId, published.acceptedResponseId, "acceptedResponseId stays in sync");
  assert.equal(source.bookingId, published.bookingId, "bookingId stays in sync");
}

test("FD-001: an expired open request cannot accept an offer for future stay dates", async () => {
  const requestId = "fd1-expired-open";
  const { hostResponseId, accept } = await seedConvertibleRequest(requestId, {
    startDate: "2020-01-01",
    endDate: "2020-01-03",
  });
  await signIn(users.traveler);
  await assert.rejects(
    () => accept(hostResponseId, { checkIn: "2099-01-10", checkOut: "2099-01-12" }),
    (error) => error.code === "functions/failed-precondition" && /expired or undated/.test(error.message)
  );
  await assertProjectionsMatch(requestId, { status: "open" });
  assert.equal((await read(`hostOpportunities/${hostResponseId}`)).responseStatus, undefined);
  assert.equal(await read(`bookings/spot-${createHash("sha256").update(`${requestId}:${hostResponseId}`).digest("hex").slice(0, 40)}`), undefined);
});

test("FD-001: host approval closes the confirmed request and a competing acceptance cannot create a second booking", async () => {
  const requestId = "fd1-approve";
  const { hostResponseId, otherResponseId, accept } = await seedConvertibleRequest(requestId);
  await signIn(users.traveler);
  const [first, second] = await Promise.allSettled([accept(hostResponseId), accept(otherResponseId)]);
  const fulfilled = [first, second].filter((result) => result.status === "fulfilled");
  const rejected = [first, second].filter((result) => result.status === "rejected");
  assert.equal(fulfilled.length, 1, "exactly one competing acceptance wins");
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, "functions/failed-precondition");
  const bookingId = fulfilled[0].value.data.bookingId;
  const winner = (await read(`spotRequests/${requestId}`)).acceptedResponseId;
  const loser = winner === hostResponseId ? otherResponseId : hostResponseId;
  await assertProjectionsMatch(requestId, { status: "pending_confirmation", bookingId });
  assert.equal((await read(`hostOpportunities/${loser}`)).responseStatus, undefined, "the other offer is untouched");
  assert.equal(await read(`bookings/spot-${createHash("sha256").update(`${requestId}:${loser}`).digest("hex").slice(0, 40)}`), undefined);

  await assert.rejects(() => accept(loser), (error) => error.code === "functions/failed-precondition"
    && /awaiting confirmation/.test(error.message));
  assert.equal((await accept(winner)).data.duplicate, true, "retrying the winning acceptance is idempotent");

  const winningHost = winner === hostResponseId ? users.host : users.other;
  await signIn(winningHost);
  await httpsCallable(functions, "approveBooking")({ bookingId });
  const booking = await read(`bookings/${bookingId}`);
  assert.equal(booking.status, "approved");
  assert.equal(booking.requestId, requestId);
  assert.equal(booking.responseId, winner);
  await assertProjectionsMatch(requestId, {
    status: "closed",
    closureReason: "booking_approved",
    acceptedResponseId: winner,
    bookingId,
  });
  assert.ok((await read(`spotRequestPublic/${requestId}`)).closedAt instanceof Timestamp);
  assert.equal((await read(`hostOpportunities/${winner}`)).responseStatus, "accepted", "accepted response relationship is preserved");
  assert.equal((await read(`hostOpportunities/${loser}`)).responseStatus, undefined, "other response history is preserved");
  assert.ok(await read(`bookingPrivate/${bookingId}`), "approval still discloses arrival details");

  await signIn(users.traveler);
  await assert.rejects(() => accept(loser), (error) => error.code === "functions/failed-precondition"
    && /closed/.test(error.message), "a closed request cannot convert another offer");
});

test("FD-001: host decline reopens an eligible request, preserves other offers, and notifies the traveler", async () => {
  const requestId = "fd1-decline";
  const { hostResponseId, otherResponseId, accept } = await seedConvertibleRequest(requestId);
  await signIn(users.traveler);
  const { bookingId } = (await accept(hostResponseId)).data;
  await assertProjectionsMatch(requestId, { status: "pending_confirmation" });

  await signIn(users.host);
  const decline = await httpsCallable(functions, "declineBooking")({ bookingId });
  assert.equal(decline.data.requestOutcome, "reopened");
  await assertProjectionsMatch(requestId, { status: "open", acceptedResponseId: undefined, bookingId: undefined });
  assert.ok((await read(`spotRequestPublic/${requestId}`)).reopenedAt instanceof Timestamp);
  assert.equal((await read(`spotRequestPublic/${requestId}`)).closedAt, undefined);
  assert.equal((await read(`bookings/${bookingId}`)).status, "declined", "declined booking history is preserved");
  assert.equal((await read(`bookings/${bookingId}`)).requestId, requestId);
  assert.ok(await read(`bookingEvents/${bookingEventId(bookingId, "declined")}`));
  const declinedResponse = await read(`hostOpportunities/${hostResponseId}`);
  assert.equal(declinedResponse.responseStatus, "declined");
  assert.equal(declinedResponse.bookingId, bookingId, "declined response keeps its booking link");
  assert.equal((await read(`hostOpportunities/${otherResponseId}`)).responseStatus, undefined, "other offer stays eligible");
  const notification = await read(`notifications/${notificationIdFor(users.traveler.uid, `booking-declined:${bookingId}`)}`);
  assert.equal(notification.type, "booking_declined");
  assert.equal(notification.recipientRole, "traveler");
  assert.match(notification.body, /open to hosts again/);

  // Hosts can see the reopened request on the public board again.
  await testEnv.authenticatedContext(users.host.uid, { email_verified: true }).firestore()
    .collection("spotRequestPublic").doc(requestId).get();

  await signIn(users.traveler);
  await assert.rejects(() => accept(hostResponseId), (error) => error.code === "functions/failed-precondition"
    && /cannot be selected again/.test(error.message), "the declined offer is stale");
  const next = await accept(otherResponseId);
  assert.notEqual(next.data.bookingId, bookingId);
  assert.equal((await read(`bookings/${next.data.bookingId}`)).status, "pending");
  await assertProjectionsMatch(requestId, { status: "pending_confirmation", acceptedResponseId: otherResponseId, bookingId: next.data.bookingId });
  assert.equal((await read(`bookings/${bookingId}`)).status, "declined", "earlier booking is untouched by the new acceptance");
});

test("FD-001: a decline after the requested dates have passed closes the request instead of reopening it", async () => {
  const requestId = "fd1-expired";
  const { hostResponseId, accept } = await seedConvertibleRequest(requestId, { startDate: "2099-02-01", endDate: "2099-02-03" });
  await signIn(users.traveler);
  const { bookingId } = (await accept(hostResponseId)).data;
  await patch(`spotRequests/${requestId}`, { startDate: "2020-01-01", endDate: "2020-01-03" });
  await patch(`spotRequestPublic/${requestId}`, { startDate: "2020-01-01", endDate: "2020-01-03" });

  await signIn(users.host);
  const decline = await httpsCallable(functions, "declineBooking")({ bookingId });
  assert.equal(decline.data.requestOutcome, "closed_expired");
  await assertProjectionsMatch(requestId, { status: "closed", closureReason: "dates_expired", acceptedResponseId: hostResponseId, bookingId });
  assert.ok((await read(`spotRequests/${requestId}`)).closedAt instanceof Timestamp);
  const notification = await read(`notifications/${notificationIdFor(users.traveler.uid, `booking-declined:${bookingId}`)}`);
  assert.match(notification.body, /dates have passed/);
  assert.equal(inventoryCore.spotRequestDatesRemainValid({ endDate: "2020-01-03" }, "UTC", Date.now()), false);
  assert.equal(inventoryCore.spotRequestDatesRemainValid({ startDate: "2099-01-01" }, "UTC", Date.now()), true);
  assert.equal(inventoryCore.spotRequestDatesRemainValid({}, "UTC", Date.now()), false);
});

test("FD-001: undated requests close rather than reopen after decline or traveler cancellation", async () => {
  const declineRequestId = "fd1-undated-decline";
  const declineFixture = await seedConvertibleRequest(declineRequestId);
  await signIn(users.traveler);
  const { bookingId: declinedBookingId } = (await declineFixture.accept(declineFixture.hostResponseId)).data;
  await patch(`spotRequests/${declineRequestId}`, { startDate: null, endDate: null });
  await patch(`spotRequestPublic/${declineRequestId}`, { startDate: null, endDate: null });
  await signIn(users.host);
  const decline = await httpsCallable(functions, "declineBooking")({ bookingId: declinedBookingId });
  assert.equal(decline.data.requestOutcome, "closed_expired");
  await assertProjectionsMatch(declineRequestId, {
    status: "closed",
    closureReason: "dates_expired",
    acceptedResponseId: declineFixture.hostResponseId,
    bookingId: declinedBookingId,
  });

  const cancelRequestId = "fd1-undated-cancel";
  const cancelFixture = await seedConvertibleRequest(cancelRequestId);
  await signIn(users.traveler);
  const { bookingId: cancelledBookingId } = (await cancelFixture.accept(cancelFixture.hostResponseId)).data;
  await patch(`spotRequests/${cancelRequestId}`, { startDate: null, endDate: null });
  await patch(`spotRequestPublic/${cancelRequestId}`, { startDate: null, endDate: null });
  const cancel = await httpsCallable(functions, "cancelBooking")({
    bookingId: cancelledBookingId,
    reopenRequest: true,
  });
  assert.equal(cancel.data.requestOutcome, "closed_expired");
  await assertProjectionsMatch(cancelRequestId, {
    status: "closed",
    closureReason: "dates_expired",
    acceptedResponseId: cancelFixture.hostResponseId,
    bookingId: cancelledBookingId,
  });
});

test("FD-001: traveler cancellation honours an explicit reopen or close choice and never reopens silently", async () => {
  const requestId = "fd1-withdraw";
  const { hostResponseId, otherResponseId, accept } = await seedConvertibleRequest(requestId);
  await signIn(users.traveler);
  const cancel = httpsCallable(functions, "cancelBooking");
  let { bookingId } = (await accept(hostResponseId)).data;

  await assert.rejects(() => cancel({ bookingId }), (error) => error.code === "functions/failed-precondition"
    && /reopen/.test(error.message), "a converted inquiry requires an explicit choice");
  await assert.rejects(() => cancel({ bookingId, reopenRequest: "yes" }), (error) => error.code === "functions/invalid-argument");
  assert.equal((await read(`bookings/${bookingId}`)).status, "pending", "nothing changed while the choice was missing");
  await assertProjectionsMatch(requestId, { status: "pending_confirmation" });

  const reopened = await cancel({ bookingId, reopenRequest: true });
  assert.equal(reopened.data.requestOutcome, "reopened");
  assert.equal((await read(`bookings/${bookingId}`)).status, "cancelled");
  assert.equal((await read(`bookings/${bookingId}`)).cancelledBy, users.traveler.uid);
  assert.ok(await read(`bookingEvents/${bookingEventId(bookingId, "cancelled")}`), "cancellation history is preserved");
  assert.equal((await read(`hostOpportunities/${hostResponseId}`)).responseStatus, "withdrawn");
  await assertProjectionsMatch(requestId, { status: "open", acceptedResponseId: undefined, bookingId: undefined });
  const hostNotification = await read(`notifications/${notificationIdFor(users.host.uid, `booking-cancelled:${bookingId}`)}`);
  assert.equal(hostNotification.recipientRole, "host");

  ({ bookingId } = (await accept(otherResponseId)).data);
  const abandoned = await cancel({ bookingId, reopenRequest: false });
  assert.equal(abandoned.data.requestOutcome, "closed_abandoned");
  await assertProjectionsMatch(requestId, { status: "closed", closureReason: "requester_abandoned" });
  assert.equal((await read(`bookings/${bookingId}`)).status, "cancelled");
  assert.equal((await cancel({ bookingId, reopenRequest: false })).data.duplicate, true, "repeat cancellation is idempotent");

  const third = `${requestId}__third-host`;
  await seed(`listings/${requestId}-third`, { hostId: "third-host", listingType: "rv_space", price: 50, pricingType: "Night" });
  await seed(`hostOpportunities/${third}`, {
    requestId, requesterId: users.traveler.uid, hostId: "third-host", listingId: `${requestId}-third`,
    submissionType: "respond_to_request", sourceType: "host_opportunity", status: "new",
  });
  await assert.rejects(() => accept(third), (error) => error.code === "functions/failed-precondition"
    && /closed/.test(error.message), "an abandoned request cannot be converted");
});

test("FD-001: an explicitly closed request cannot be converted, and hosts cannot respond while confirmation is pending", async () => {
  const requestId = "fd1-closed";
  const { hostResponseId, otherResponseId, accept } = await seedConvertibleRequest(requestId);
  await signIn(users.traveler);
  await httpsCallable(functions, "closeSpotRequest")({ requestId });
  await assert.rejects(() => accept(hostResponseId), (error) => error.code === "functions/failed-precondition"
    && /closed/.test(error.message));
  assert.equal(await read(`bookings/spot-${createHash("sha256").update(`${requestId}:${hostResponseId}`).digest("hex").slice(0, 40)}`), undefined);

  const pendingId = "fd1-pending-visibility";
  const pending = await seedConvertibleRequest(pendingId);
  await pending.accept(pending.hostResponseId);
  await assert.rejects(() => httpsCallable(functions, "closeSpotRequest")({ requestId: pendingId }),
    (error) => error.code === "functions/failed-precondition", "a pending request is closed through the inquiry, not directly");
  const hostDb = testEnv.authenticatedContext(users.other.uid, { email_verified: true }).firestore();
  await seed(`users/${users.other.uid}`, { role: "host" });
  const openBoard = await hostDb.collection("spotRequestPublic")
    .where("publicVersion", "==", 2).where("status", "==", "open").where("isFinalized", "==", true).get();
  assert.ok(!openBoard.docs.some((entry) => entry.id === pendingId), "pending requests are not advertised as open");
  await assert.rejects(() => hostDb.collection("spotRequestPublic").doc(pendingId).get(), /permission|PERMISSION/i);
  await signIn(users.other);
  await assert.rejects(
    () => httpsCallable(functions, "submitLinkedSpotResponse")({ requestId: pendingId, response: linkedResponse({ listingId: `${pendingId}-other-space` }) }),
    (error) => error.code === "functions/failed-precondition",
  );
  const travelerDb = testEnv.authenticatedContext(users.traveler.uid, { email_verified: true }).firestore();
  const ownView = await travelerDb.collection("spotRequestPublic").doc(pendingId).get();
  assert.equal(ownView.data().status, "pending_confirmation", "the requester keeps full visibility of the pending projection");
  assert.equal((await read(`hostOpportunities/${otherResponseId}`)).responseStatus, undefined, "the second offer is preserved while confirmation is pending");
});

test("FD-002: missing or malformed listing and booking types fail closed", async () => {
  await seed("listings/fd2-malformed-listing", {
    hostId: users.host.uid,
    listingType: "rv_space",
  });
  await seed("bookings/fd2-missing-listing-type", {
    listingId: "fd2-malformed-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    status: "pending",
    checkIn: "2099-06-01",
    checkOut: "2099-06-03",
  });
  await assert.rejects(
    () => invokeAs(users.host, "approveBooking", { bookingId: "fd2-missing-listing-type" }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("bookings/fd2-missing-listing-type")).status, "pending");
  await seed("bookings/fd2-missing-booking-type", {
    listingId: "fd2-malformed-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    status: "pending",
    listingType: "rv_space",
    checkIn: "2099-06-01",
    checkOut: "2099-06-03",
  });
  await seed("listings/fd2-malformed-listing", {
    hostId: users.host.uid,
    listingType: "unsupported",
  });
  await assert.rejects(
    () => invokeAs(users.host, "approveBooking", { bookingId: "fd2-missing-booking-type" }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("bookings/fd2-missing-booking-type")).status, "pending");
  assert.equal(await read("inventoryDays/fd2-malformed-listing__2099-06-01"), undefined);
});

test("FD-002: approval is rejected when the listing type no longer matches the inquiry, without reserving or disclosing anything", async () => {
  const listingId = "fd2-listing";
  await configureInventory(listingId, [{ resourceId: "fd2-unit", kind: "unit", label: "Unit", capacity: 1 }]);
  await patch(`listings/${listingId}`, { listingType: "rv_space", price: 100, pricingType: "Night" });
  await seed(`listingPrivate/${listingId}`, { hostId: users.host.uid, accessInstructions: "Behind the barn", exactLat: 31.99, exactLng: -102.07 });
  const create = httpsCallable(functions, "createBookingInquiry");
  await signIn(users.traveler);
  const inquiry = (checkIn, checkOut, bookingId) => create({
    bookingId, listingId, checkIn, checkOut, bookingType: "RV", listingType: "rv_space",
  });
  await inquiry("2099-05-01", "2099-05-03", "fd2-stale");
  await inquiry("2099-05-10", "2099-05-12", "fd2-fresh");
  const snapshotBefore = (await read("bookings/fd2-stale")).priceSnapshot;

  // The host converts the pad into a cabin while the first inquiry is still pending.
  await patch(`listings/${listingId}`, {
    listingType: "cabin", price: 400,
    accommodation: { maxGuests: 4, bedrooms: 1, sleepingAreas: 1, beds: { single: 0, double: 1 } },
  });
  await signIn(users.host);
  const approve = httpsCallable(functions, "approveBooking");
  await assert.rejects(() => approve({ bookingId: "fd2-stale" }), (error) =>
    error.code === "functions/failed-precondition" && /RV space/.test(error.message) && /Cabin/.test(error.message));
  const stale = await read("bookings/fd2-stale");
  assert.equal(stale.status, "pending");
  assert.deepEqual(stale.priceSnapshot, snapshotBefore, "the original snapshot is preserved");
  assert.equal(stale.listingType, "rv_space");
  assert.equal(await read("inventoryDays/fd2-unit__2099-05-01"), undefined, "no inventory was reserved");
  assert.equal(await read("bookingPrivate/fd2-stale"), undefined, "no private arrival disclosure");
  assert.equal(await read(`bookingEvents/${bookingEventId("fd2-stale", "approved")}`), undefined);

  await assert.rejects(() => approve({ bookingId: "fd2-fresh" }), (error) => error.code === "functions/failed-precondition");
  await signIn(users.traveler);
  await assert.rejects(() => approve({ bookingId: "fd2-stale" }), (error) => error.code === "functions/permission-denied");

  await signIn(users.host);
  await httpsCallable(functions, "declineBooking")({ bookingId: "fd2-stale" });
  assert.equal((await read("bookings/fd2-stale")).status, "declined", "the host can still decline the outdated inquiry");

  // Restoring the original type lets the unchanged inquiry approve normally; a later price edit does not touch its snapshot.
  await patch(`listings/${listingId}`, { listingType: "rv_space", price: 150 });
  const approved = await approve({ bookingId: "fd2-fresh" });
  assert.equal(approved.data.resourceId, "fd2-unit");
  const fresh = await read("bookings/fd2-fresh");
  assert.equal(fresh.status, "approved");
  assert.equal(fresh.priceSnapshot.rate, 100, "approval keeps the price quoted at inquiry time");
  assert.equal((await read("inventoryDays/fd2-unit__2099-05-10")).reservedCount, 1);
  assert.ok(await read("bookingPrivate/fd2-fresh"));

  // Legacy inquiries that only recorded bookingType are also protected from a category change.
  await seedBooking("fd2-legacy", listingId, users.other.uid, "fd2-unit", "2099-06-01", "2099-06-02");
  await patch(`listings/${listingId}`, { listingType: "land_space" });
  await assert.rejects(() => approve({ bookingId: "fd2-legacy" }), (error) =>
    error.code === "functions/failed-precondition" && /Land space/.test(error.message));
});

test("FD-003B: Request a Spot threads opened before acceptance are closed by the booking's terminal state", async () => {
  const requestId = "fd3-thread";
  const { hostResponseId, otherResponseId, accept } = await seedConvertibleRequest(requestId);
  const open = httpsCallable(functions, "getOrCreateSpotConversation");
  const send = (conversationId, body) => httpsCallable(functions, "sendMessage")({ conversationId, messageId: randomUUID(), body });

  await signIn(users.traveler);
  await open({ responseId: hostResponseId });
  await open({ responseId: otherResponseId });
  await send(hostResponseId, "Opened before acceptance");
  assert.equal((await read(`conversations/${hostResponseId}`)).bookingId, "", "pre-acceptance thread has no booking yet");
  const { bookingId } = (await accept(hostResponseId)).data;
  await send(hostResponseId, "Still open while the host decides");
  assert.equal((await read(`conversations/${hostResponseId}`)).bookingId, "", "stale metadata is exactly what must not be trusted");

  await signIn(users.host);
  await httpsCallable(functions, "declineBooking")({ bookingId });
  await assert.rejects(() => send(hostResponseId, "After decline"), (error) =>
    error.code === "functions/failed-precondition" && /closed to new messages/.test(error.message));
  await signIn(users.traveler);
  await assert.rejects(() => send(hostResponseId, "After decline from traveler"), (error) => error.code === "functions/failed-precondition");
  const history = await testEnv.authenticatedContext(users.traveler.uid, { email_verified: true }).firestore()
    .collection("conversations").doc(hostResponseId).collection("messages").get();
  assert.equal(history.size, 2, "historical messages stay readable to participants");
  await assert.rejects(() => testEnv.authenticatedContext(users.owner.uid, { email_verified: true }).firestore()
    .collection("conversations").doc(hostResponseId).collection("messages").get(), /permission|PERMISSION/i);
  await send(otherResponseId, "The other host's thread keeps working after the request reopens");

  // A thread opened after acceptance, then withdrawn by the traveler, is also governed by the booking.
  const next = (await accept(otherResponseId)).data;
  await open({ responseId: otherResponseId });
  assert.equal((await read(`conversations/${otherResponseId}`)).bookingId, next.bookingId, "existing thread learns its booking");
  await send(otherResponseId, "Pending confirmation");
  await httpsCallable(functions, "cancelBooking")({ bookingId: next.bookingId, reopenRequest: true });
  await assert.rejects(() => send(otherResponseId, "After cancellation"), (error) => error.code === "functions/failed-precondition");
  await assert.rejects(() => open({ responseId: otherResponseId }).then(() => send(otherResponseId, "Reopen attempt")),
    (error) => error.code === "functions/failed-precondition", "reopening the thread does not reactivate it");

  // Unrelated active booking thread is unaffected.
  await seed("bookings/fd3-direct", {
    listingId: `${requestId}-host-space`, guestId: users.traveler.uid, hostId: users.host.uid,
    checkIn: "2099-03-01", checkOut: "2099-03-02", status: "pending",
  });
  await httpsCallable(functions, "getOrCreateConversation")({ bookingId: "fd3-direct" });
  await send("fd3-direct", "Direct inquiry thread still works");
  const notification = await read(`notifications/${notificationIdFor(users.host.uid, `message:fd3-direct:${(await testEnv.authenticatedContext(users.traveler.uid, { email_verified: true }).firestore().collection("conversations").doc("fd3-direct").collection("messages").get()).docs[0].id}`)}`);
  assert.equal(notification.type, "new_message");
  assert.equal(notification.recipientRole, "host");
});

test("FD-003C: a participant with more than fifty conversations still retrieves the newest one first", async () => {
  const hostDb = testEnv.authenticatedContext(users.host.uid, { email_verified: true }).firestore();
  for (let index = 0; index < 55; index += 1) {
    await seed(`conversations/fd3c-${String(index).padStart(2, "0")}`, {
      contextType: "booking",
      bookingId: `fd3c-${index}`,
      guestId: index % 2 === 0 ? users.traveler.uid : users.other.uid,
      hostId: users.host.uid,
      participantIds: [users.traveler.uid, users.host.uid],
      unreadCounts: {},
      lastMessageText: `message ${index}`,
      lastMessageAt: Timestamp.fromMillis(1_700_000_000_000 + index * 60_000),
    });
  }
  const ordered = await hostDb.collection("conversations")
    .where("hostId", "==", users.host.uid).orderBy("lastMessageAt", "desc").limit(50).get();
  assert.equal(ordered.size, 50);
  assert.equal(ordered.docs[0].id, "fd3c-54", "newest conversation is first");
  assert.equal(ordered.docs.at(-1).id, "fd3c-05", "only the oldest five fall off the first page");
  const travelerDb = testEnv.authenticatedContext(users.traveler.uid, { email_verified: true }).firestore();
  const guestOrdered = await travelerDb.collection("conversations")
    .where("guestId", "==", users.traveler.uid).orderBy("lastMessageAt", "desc").limit(50).get();
  assert.equal(guestOrdered.docs[0].id, "fd3c-54");
  await assert.rejects(() => testEnv.authenticatedContext(users.owner.uid, { email_verified: true }).firestore()
    .collection("conversations").where("guestId", "==", users.traveler.uid).orderBy("lastMessageAt", "desc").limit(50).get(),
  /permission|PERMISSION/i, "ordering does not widen conversation access");
  const indexes = JSON.parse(require("node:fs").readFileSync("firestore.indexes.json", "utf8")).indexes;
  for (const field of ["guestId", "hostId"]) {
    assert.ok(indexes.some((entry) => entry.collectionGroup === "conversations"
      && entry.fields.length === 2
      && entry.fields[0].fieldPath === field && entry.fields[0].order === "ASCENDING"
      && entry.fields[1].fieldPath === "lastMessageAt" && entry.fields[1].order === "DESCENDING"),
    `composite index for ${field} + lastMessageAt is declared`);
  }
});

test("marketplace messaging enforces booking participants, unread counts, duplicate delivery, and reports", async () => {
  await seed("bookings/message-booking", {
    listingId: "message-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    checkIn: "2027-01-10",
    checkOut: "2027-01-12",
    bookingType: "RV",
    status: "pending",
  });
  const messageId = "c42583ec-7aa4-4a2d-b987-839ac79f80f1";
  await signIn(users.other);
  const open = httpsCallable(functions, "getOrCreateConversation");
  await assert.rejects(
    () => open({ bookingId: "message-booking" }),
    (error) => error.code === "functions/permission-denied"
  );
  const send = httpsCallable(functions, "sendMessage");
  await assert.rejects(
    () => send({ conversationId: "message-booking", messageId, body: "Unauthorized" }),
    (error) => error.code === "functions/not-found"
  );

  await signIn(users.traveler);
  assert.equal((await open({ bookingId: "message-booking" })).data.conversationId, "message-booking");
  const first = await send({
    conversationId: "message-booking",
    messageId,
    body: "I expect to arrive around 5 pm.",
  });
  assert.equal(first.data.duplicate, false);
  const retry = await send({
    conversationId: "message-booking",
    messageId,
    body: "I expect to arrive around 5 pm.",
  });
  assert.equal(retry.data.duplicate, true);
  await assert.rejects(
    () => send({ conversationId: "message-booking", messageId: randomUUID(), body: "x".repeat(2001) }),
    (error) => error.code === "functions/invalid-argument"
  );

  const conversation = await read("conversations/message-booking");
  assert.equal(conversation.unreadCounts[users.host.uid], 1);
  assert.equal(conversation.unreadCounts[users.traveler.uid], 0);
  const notificationId = notificationIdFor(users.host.uid, `message:message-booking:${messageId}`);
  assert.equal((await read(`notifications/${notificationId}`)).type, "new_message");
  assert.equal((await read(`conversations/message-booking/messages/${messageId}`)).body, "I expect to arrive around 5 pm.");

  await signIn(users.other);
  await assert.rejects(
    () => open({ bookingId: "message-booking" }),
    (error) => error.code === "functions/permission-denied"
  );
  await assert.rejects(
    () => send({ conversationId: "message-booking", messageId: randomUUID(), body: "Unauthorized" }),
    (error) => error.code === "functions/permission-denied"
  );
  await assert.rejects(
    () => httpsCallable(functions, "reportMessage")({
      conversationId: "message-booking",
      messageId,
      reason: "other",
      details: "",
    }),
    (error) => error.code === "functions/permission-denied"
  );

  await signIn(users.host);
  await open({ bookingId: "message-booking" });
  await httpsCallable(functions, "markConversationRead")({ conversationId: "message-booking" });
  assert.equal((await read("conversations/message-booking")).unreadCounts[users.host.uid], 0);
  const report = httpsCallable(functions, "reportMessage");
  const submitted = await report({
    conversationId: "message-booking",
    messageId,
    reason: "other",
    details: "This content needs review.",
  });
  assert.equal(submitted.data.duplicate, false);
  const duplicateReport = await report({
    conversationId: "message-booking",
    messageId,
    reason: "other",
    details: "This content needs review.",
  });
  assert.equal(duplicateReport.data.duplicate, true);
  assert.equal((await read(`messageReports/${submitted.data.reportId}`)).status, "new");

  for (const status of ["declined", "cancelled"]) {
    const closedBookingId = `message-${status}-booking`;
    await seed(`bookings/${closedBookingId}`, {
      listingId: "message-listing",
      guestId: users.traveler.uid,
      hostId: users.host.uid,
      status,
    });
    await signIn(users.traveler);
    await open({ bookingId: closedBookingId });
    const closedMessageId = randomUUID();
    await assert.rejects(
      () => send({
        conversationId: closedBookingId,
        messageId: closedMessageId,
        body: "This thread should be read-only.",
      }),
      (error) => error.code === "functions/failed-precondition"
    );
    assert.equal(
      await read(`conversations/${closedBookingId}/messages/${closedMessageId}`),
      undefined
    );
  }
});

test("marketplace message bursts are rate-limited without partial writes", async () => {
  const traveler = await createVerifiedUser(`message-burst-${randomUUID()}@example.test`);
  const conversationId = "message-burst-booking";
  await seed(`bookings/${conversationId}`, {
    listingId: "message-listing",
    guestId: traveler.uid,
    hostId: users.host.uid,
    checkIn: "2027-01-10",
    checkOut: "2027-01-12",
    status: "pending",
  });
  await signIn(traveler);
  const open = httpsCallable(functions, "getOrCreateConversation");
  await open({ bookingId: conversationId });
  const send = httpsCallable(functions, "sendMessage");
  const results = [];
  for (let start = 0; start < 30; start += 5) {
    results.push(...await Promise.allSettled(Array.from({ length: 5 }, () => send({
      conversationId,
      messageId: randomUUID(),
      body: "Burst test message.",
    }))));
  }
  const accepted = results.filter((result) => result.status === "fulfilled");
  const rejected = results.filter((result) => result.status === "rejected");
  assert.equal(accepted.length, 20);
  assert.equal(rejected.length, 10);
  assert.ok(rejected.every((result) => result.reason.code === "functions/resource-exhausted"));
  const messages = await admin.firestore(adminApp)
    .collection("conversations").doc(conversationId).collection("messages").get();
  assert.equal(messages.size, 20);
  assert.equal((await read(`conversations/${conversationId}`)).unreadCounts[users.host.uid], 20);
});

test("Request a Spot response conversations are available only to the request participants before booking", async () => {
  const requestId = "prebooking-message-request";
  const responseId = `${requestId}__${users.host.uid}`;
  await seed(`spotRequests/${requestId}`, {
    requesterId: users.traveler.uid,
    status: "open",
    isFinalized: true,
  });
  await seed(`spotRequestPublic/${requestId}`, {
    requesterId: users.traveler.uid,
    status: "open",
    isFinalized: true,
  });
  await seed("listings/prebooking-message-listing", { hostId: users.host.uid });
  await seed(`hostOpportunities/${responseId}`, {
    requestId,
    requesterId: users.traveler.uid,
    hostId: users.host.uid,
    listingId: "prebooking-message-listing",
    submissionType: "respond_to_request",
    sourceType: "host_opportunity",
    status: "new",
  });
  const open = httpsCallable(functions, "getOrCreateSpotConversation");
  await signIn(users.other);
  await assert.rejects(
    () => open({ responseId }),
    (error) => error.code === "functions/permission-denied"
  );
  assert.equal(await read(`conversations/${responseId}`), undefined);

  await signIn(users.traveler);
  assert.equal((await open({ responseId })).data.conversationId, responseId);
  const messageId = "20c4b789-3a4d-40c4-8e55-08cafeef6a66";
  await httpsCallable(functions, "sendMessage")({
    conversationId: responseId,
    messageId,
    body: "Could you clarify the site access?",
  });
  assert.equal((await read(`conversations/${responseId}`)).contextType, "spot_response");
  assert.equal((await read(`conversations/${responseId}`)).unreadCounts[users.host.uid], 1);
  const messageNotificationId = notificationIdFor(users.host.uid, `message:${responseId}:${messageId}`);
  assert.equal((await read(`notifications/${messageNotificationId}`)).type, "new_message");

  await signIn(users.host);
  await open({ responseId });
  await httpsCallable(functions, "markConversationRead")({ conversationId: responseId });
  assert.equal((await read(`conversations/${responseId}`)).unreadCounts[users.host.uid], 0);
  await assert.rejects(
    () => httpsCallable(functions, "getOrCreateConversation")({ bookingId: responseId }),
    (error) => error.code === "functions/not-found"
  );
});

test("declined and withdrawn responses reopen only existing participant threads", async () => {
  for (const status of ["declined", "withdrawn"]) {
    const requestId = `terminal-request-${status}`;
    const responseId = `${requestId}__${users.host.uid}`;
    await seed(`spotRequests/${requestId}`, {
      requesterId: users.traveler.uid,
      status: "open",
      isFinalized: true,
    });
    await seed(`spotRequestPublic/${requestId}`, {
      requesterId: users.traveler.uid,
      status: "open",
      isFinalized: true,
    });
    await seed(`hostOpportunities/${responseId}`, {
      requestId,
      requesterId: users.traveler.uid,
      hostId: users.host.uid,
      listingId: "terminal-listing",
      submissionType: "respond_to_request",
      sourceType: "host_opportunity",
      responseStatus: status,
    });
    await seed(`conversations/${responseId}`, {
      contextType: "spot_response",
      responseId,
      requestId,
      guestId: users.traveler.uid,
      hostId: users.host.uid,
      participantIds: [users.traveler.uid, users.host.uid],
      unreadCounts: { [users.traveler.uid]: 0, [users.host.uid]: 0 },
      lastMessageText: "Historical thread",
      createdAt: Timestamp.now(),
    });

    const open = httpsCallable(functions, "getOrCreateSpotConversation");
    await signIn(users.traveler);
    assert.equal((await open({ responseId })).data.conversationId, responseId);
    await assert.rejects(
      () => httpsCallable(functions, "sendMessage")({
        conversationId: responseId,
        messageId: randomUUID(),
        body: "Terminal conversations remain read-only.",
      }),
      (error) => error.code === "functions/failed-precondition"
    );
    await signIn(users.other);
    await assert.rejects(
      () => open({ responseId }),
      (error) => error.code === "functions/permission-denied"
    );
    await signIn(users.host);
    assert.equal((await open({ responseId })).data.conversationId, responseId);

    const absentRequestId = `${requestId}-without-thread`;
    const absentResponseId = `${absentRequestId}__${users.host.uid}`;
    await seed(`spotRequests/${absentRequestId}`, {
      requesterId: users.traveler.uid,
      status: "open",
      isFinalized: true,
    });
    await seed(`spotRequestPublic/${absentRequestId}`, {
      requesterId: users.traveler.uid,
      status: "open",
      isFinalized: true,
    });
    await seed(`hostOpportunities/${absentResponseId}`, {
      requestId: absentRequestId,
      requesterId: users.traveler.uid,
      hostId: users.host.uid,
      listingId: "terminal-listing",
      submissionType: "respond_to_request",
      sourceType: "host_opportunity",
      responseStatus: status,
    });
    await assert.rejects(
      () => open({ responseId: absentResponseId }),
      (error) => error.code === "functions/failed-precondition"
    );
    assert.equal(await read(`conversations/${absentResponseId}`), undefined);
  }
});

test("only the verified owner can resolve message reports, with idempotent internal notes", async () => {
  await seed("messageReports/resolution-report", {
    conversationId: "conversation-1",
    messageId: "message-1",
    reporterId: users.traveler.uid,
    reason: "other",
    details: "",
    status: "new",
    createdAt: Timestamp.now(),
  });
  const resolve = (user, resolutionNote = "") => invokeAs(user, "resolveMessageReport", {
    reportId: "resolution-report",
    resolutionNote,
  });
  await assert.rejects(
    () => resolve(users.traveler, "Not authorized."),
    (error) => error.code === "functions/permission-denied"
  );
  await assert.rejects(
    () => resolve(users.owner, "x".repeat(501)),
    (error) => error.code === "functions/invalid-argument"
  );
  const first = await resolve(users.owner, "Reviewed; no content action taken.");
  assert.equal(first.data.duplicate, false);
  assert.equal(first.data.status, "resolved");
  const stored = await read("messageReports/resolution-report");
  assert.equal(stored.status, "resolved");
  assert.equal(stored.resolvedBy, users.owner.uid);
  assert.equal(stored.resolutionNote, "Reviewed; no content action taken.");
  assert.ok(stored.resolvedAt instanceof Timestamp);
  assert.equal((await resolve(users.owner, "Changed note.")).data.duplicate, true);
  assert.equal((await read("messageReports/resolution-report")).resolutionNote, "Reviewed; no content action taken.");
});

test("availability respects host blocks, checkout-exclusive stays, and cancellation releases", async () => {
  await configureInventory("availability-listing", [{
    resourceId: "space-a",
    kind: "unit",
    label: "Space A",
    capacity: 1,
  }]);
  const setDayMeta = httpsCallable(functions, "setListingDayMeta");
  await setDayMeta({
    listingId: "availability-listing",
    dates: ["2099-01-10"],
    patch: { blocked: true, blockReason: "Maintenance" },
  });
  const getAvailability = httpsCallable(functions, "getAvailability");
  let availability = await getAvailability({
    listingIds: ["availability-listing"],
    checkIn: "2099-01-10",
    checkOut: "2099-01-12",
  });
  assert.equal(availability.data.results[0].status, "unavailable");

  await setDayMeta({
    listingId: "availability-listing",
    dates: ["2099-01-10"],
    patch: { blocked: false },
  });
  availability = await getAvailability({
    listingIds: ["availability-listing"],
    checkIn: "2099-01-10",
    checkOut: "2099-01-12",
  });
  assert.equal(availability.data.results[0].availableCount, 1);
  assert.ok(availability.data.results[0].confirmedAt);
  assert.ok(availability.data.results[0].checkedAt);
  assert.equal(availability.data.results[0].resources[0].hostId, undefined);
  assert.equal(availability.data.results[0].resources[0].travelerId, undefined);
  await seedBooking(
    "checkout-exclusive",
    "availability-listing",
    users.traveler.uid,
    "space-a",
    "2099-01-10",
    "2099-01-12"
  );
  await seed("listingPrivate/availability-listing", {
    hostId: users.host.uid,
    accessInstructions: "Use gate code 4821.",
    exactLat: 30.2672,
    exactLng: -97.7431,
    updatedAt: Timestamp.now(),
  });
  await assert.rejects(
    () => httpsCallable(functions, "cancelBooking")({ bookingId: "checkout-exclusive" }),
    (error) => error.code === "functions/failed-precondition"
  );
  const approve = httpsCallable(functions, "approveBooking");
  assert.equal((await approve({ bookingId: "checkout-exclusive" })).data.duplicate, false);
  const approvedEvent = await read(`bookingEvents/${bookingEventId("checkout-exclusive", "approved")}`);
  assert.equal(approvedEvent.previousStatus, "pending");
  assert.equal(approvedEvent.status, "approved");
  assert.equal(approvedEvent.actorId, users.host.uid);
  assert.equal(
    (await read("bookingPrivate/checkout-exclusive")).accessInstructions,
    "Use gate code 4821."
  );
  assert.equal((await read("bookingPrivate/checkout-exclusive")).exactLat, 30.2672);
  assert.equal((await read("bookingPrivate/checkout-exclusive")).exactLng, -97.7431);
  const approvalNotificationId = notificationIdFor(
    users.traveler.uid,
    "booking-approved:checkout-exclusive"
  );
  assert.equal((await read(`notifications/${approvalNotificationId}`)).type, "booking_approved");
  assert.equal((await approve({ bookingId: "checkout-exclusive" })).data.duplicate, true);
  assert.equal((await read("inventoryDays/space-a__2099-01-10")).reservedCount, 1);

  await seed("listingPrivate/availability-listing", {
    hostId: users.host.uid,
    accessInstructions: "",
    exactLat: 30.2672,
    exactLng: -97.7431,
  });
  await seedBooking(
    "empty-instructions-approval",
    "availability-listing",
    users.traveler.uid,
    "space-a",
    "2099-01-13",
    "2099-01-15"
  );
  await approve({ bookingId: "empty-instructions-approval" });
  assert.equal((await read("bookingPrivate/empty-instructions-approval")).accessInstructions, "");

  await assert.rejects(
    () => setDayMeta({
      listingId: "availability-listing",
      dates: ["2099-01-10"],
      patch: { blocked: true },
    }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("dayMeta/availability-listing__2099-01-10")).blocked, false);

  availability = await getAvailability({
    listingIds: ["availability-listing"],
    checkIn: "2099-01-10",
    checkOut: "2099-01-12",
  });
  assert.equal(availability.data.results[0].availableCount, 0);
  availability = await getAvailability({
    listingIds: ["availability-listing"],
    checkIn: "2099-01-12",
    checkOut: "2099-01-13",
  });
  assert.equal(availability.data.results[0].availableCount, 1);

  await signIn(users.other);
  const cancel = httpsCallable(functions, "cancelBooking");
  await assert.rejects(
    () => cancel({ bookingId: "checkout-exclusive" }),
    (error) => error.code === "functions/permission-denied"
  );
  await admin.firestore(adminApp).doc("listings/availability-listing")
    .update({ propertyTimeZone: "America/Los_Angeles" });
  await signIn(users.traveler);
  assert.equal((await cancel({ bookingId: "checkout-exclusive", reason: "Plans changed" })).data.duplicate, false);
  const booking = await read("bookings/checkout-exclusive");
  const cancelledEvent = await read(`bookingEvents/${bookingEventId("checkout-exclusive", "cancelled")}`);
  assert.equal(cancelledEvent.previousStatus, "approved");
  assert.equal(cancelledEvent.status, "cancelled");
  assert.equal(cancelledEvent.actorId, users.traveler.uid);
  assert.equal(cancelledEvent.actorRole, "traveler");
  assert.equal(cancelledEvent.reasonCode, "cancelled_by_traveler");
  assert.equal(booking.status, "cancelled");
  assert.equal(await read("bookingPrivate/checkout-exclusive"), undefined);
  assert.equal(booking.cancellationTimeZone, "America/Chicago");
  assert.equal(booking.cancellationPolicyVersion, "phase2-inquiry-v1");
  const cancellationNotificationId = notificationIdFor(
    users.host.uid,
    "booking-cancelled:checkout-exclusive"
  );
  assert.equal((await read(`notifications/${cancellationNotificationId}`)).type, "booking_cancelled");
  assert.equal((await read("inventoryDays/space-a__2099-01-10")).reservedCount, 0);
  assert.equal((await cancel({ bookingId: "checkout-exclusive", reason: "Plans changed" })).data.duplicate, true);
  assert.equal((await read("inventoryDays/space-a__2099-01-10")).reservedCount, 0);
  availability = await getAvailability({
    listingIds: ["availability-listing"],
    checkIn: "2099-01-10",
    checkOut: "2099-01-12",
  });
  assert.equal(availability.data.results[0].availableCount, 1);
});

test("travelers can withdraw pending requests and hosts can cancel approved stays", async () => {
  await configureInventory("participant-cancel-listing", [{
    resourceId: "participant-cancel-space",
    kind: "unit",
    label: "Private space",
    capacity: 1,
  }]);
  await seedBooking(
    "traveler-pending-withdrawal",
    "participant-cancel-listing",
    users.traveler.uid,
    "participant-cancel-space",
    "2099-04-01",
    "2099-04-02"
  );
  await seedBooking(
    "host-approved-cancellation",
    "participant-cancel-listing",
    users.other.uid,
    "participant-cancel-space",
    "2099-04-03",
    "2099-04-05"
  );

  await signIn(users.host);
  const cancel = httpsCallable(functions, "cancelBooking");
  await assert.rejects(
    () => cancel({ bookingId: "traveler-pending-withdrawal" }),
    (error) => error.code === "functions/failed-precondition"
  );

  await signIn(users.traveler);
  await cancel({ bookingId: "traveler-pending-withdrawal" });
  assert.equal((await read("bookings/traveler-pending-withdrawal")).status, "cancelled");
  assert.equal((await read("inventoryDays/participant-cancel-space__2099-04-01")), undefined);

  await signIn(users.host);
  await httpsCallable(functions, "approveBooking")({ bookingId: "host-approved-cancellation" });
  await cancel({ bookingId: "host-approved-cancellation", reason: "Host schedule change" });
  assert.equal((await read("bookings/host-approved-cancellation")).status, "cancelled");
  assert.equal((await read("inventoryDays/participant-cancel-space__2099-04-03")).reservedCount, 0);
  assert.equal((await read("inventoryDays/participant-cancel-space__2099-04-04")).reservedCount, 0);
});

test("a listing cannot confirm availability without at least one valid inventory record", async () => {
  await seed("listings/empty-inventory-listing", {
    hostId: users.host.uid,
    title: "No declared inventory",
  });
  await signIn(users.host);
  const configure = httpsCallable(functions, "configureListingInventory");
  await assert.rejects(
    () => configure({
      listingId: "empty-inventory-listing",
      propertyTimeZone: "America/Chicago",
      confirmAccuracy: true,
      resources: [],
    }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("listings/empty-inventory-listing")).availabilityMode, undefined);
});

test("inventory reconfiguration cannot remove or change a resource that holds a reservation", async () => {
  const listingId = "reserved-inventory-listing";
  const resource = {
    resourceId: "reserved-capacity-group",
    kind: "capacity_group",
    label: "Interchangeable spaces",
    capacity: 2,
  };
  await configureInventory(listingId, [resource]);
  await seedBooking(
    "reserved-inventory-booking",
    listingId,
    users.traveler.uid,
    resource.resourceId,
    "2099-06-10",
    "2099-06-12"
  );
  await httpsCallable(functions, "approveBooking")({ bookingId: "reserved-inventory-booking" });

  const configure = httpsCallable(functions, "configureListingInventory");
  await configure({
    listingId,
    propertyTimeZone: "America/Chicago",
    confirmAccuracy: true,
    resources: [],
  });
  await assert.rejects(
    () => configure({
      listingId,
      propertyTimeZone: "America/Chicago",
      confirmAccuracy: true,
      resources: [{ ...resource, capacity: 1 }],
    }),
    (error) => error.code === "functions/already-exists"
  );

  const storedResource = await read(`listingInventory/${resource.resourceId}`);
  const storedBooking = await read("bookings/reserved-inventory-booking");
  assert.equal(storedResource.active, true);
  assert.equal(storedResource.capacity, 2);
  assert.equal(storedBooking.inventoryReservation.resourceId, resource.resourceId);
  assert.equal((await read("inventoryDays/reserved-capacity-group__2099-06-10")).reservedCount, 1);
});

test("concurrent approvals cannot exceed a one-space capacity group", async () => {
  await configureInventory("capacity-listing", [{
    resourceId: "group-a",
    kind: "capacity_group",
    label: "Interchangeable spaces",
    capacity: 1,
  }]);
  await seedBooking("capacity-a", "capacity-listing", users.traveler.uid, "group-a", "2099-02-01", "2099-02-03");
  await seedBooking("capacity-b", "capacity-listing", users.other.uid, "group-a", "2099-02-01", "2099-02-03");
  await signIn(users.host);
  const approve = httpsCallable(functions, "approveBooking");
  const results = await Promise.allSettled([
    approve({ bookingId: "capacity-a" }),
    approve({ bookingId: "capacity-b" }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const rejected = results.find((result) => result.status === "rejected");
  assert.equal(rejected.reason.code, "functions/failed-precondition");
  assert.equal((await read("inventoryDays/group-a__2099-02-01")).reservedCount, 1);

  const bookingA = await read("bookings/capacity-a");
  const bookingB = await read("bookings/capacity-b");
  const winner = bookingA.status === "approved" ? "capacity-a" : "capacity-b";
  const loser = winner === "capacity-a" ? "capacity-b" : "capacity-a";
  assert.equal(bookingA.status === "approved" || bookingB.status === "approved", true);

  const raceResults = await Promise.allSettled([
    invokeAs(winner === "capacity-a" ? users.traveler : users.other, "cancelBooking", { bookingId: winner }),
    invokeAs(users.host, "approveBooking", { bookingId: loser }),
  ]);
  assert.equal(raceResults[0].status, "fulfilled");
  if (raceResults[1].status === "rejected") {
    assert.equal(raceResults[1].reason.code, "functions/failed-precondition");
    await invokeAs(users.host, "approveBooking", { bookingId: loser });
  }
  assert.equal((await read("inventoryDays/group-a__2099-02-01")).reservedCount, 1);
  assert.equal((await read(`bookings/${loser}`)).status, "approved");
  assert.equal((await read(`bookings/${winner}`)).status, "cancelled");
});

test("capacity groups allow only their configured concurrent reservation count", async () => {
  await configureInventory("multi-capacity-listing", [{
    resourceId: "group-two",
    kind: "capacity_group",
    label: "Two interchangeable spaces",
    capacity: 2,
  }]);
  await seedBooking("group-booking-a", "multi-capacity-listing", users.traveler.uid, "group-two", "2099-03-01", "2099-03-02");
  await seedBooking("group-booking-b", "multi-capacity-listing", users.other.uid, "group-two", "2099-03-01", "2099-03-02");
  await seedBooking("group-booking-c", "multi-capacity-listing", "guest-three", "group-two", "2099-03-01", "2099-03-02");
  await signIn(users.host);
  const approve = httpsCallable(functions, "approveBooking");
  const results = await Promise.allSettled([
    approve({ bookingId: "group-booking-a" }),
    approve({ bookingId: "group-booking-b" }),
    approve({ bookingId: "group-booking-c" }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 2);
  assert.equal((await read("inventoryDays/group-two__2099-03-01")).reservedCount, 2);
});

test("a host block and approval cannot both reserve the same dates", async () => {
  await configureInventory("block-race-listing", [{
    resourceId: "block-race-space",
    kind: "unit",
    label: "One space",
    capacity: 1,
  }]);
  await seedBooking(
    "block-race-booking",
    "block-race-listing",
    users.traveler.uid,
    "block-race-space",
    "2099-04-15",
    "2099-04-17"
  );
  const [blockResult, approvalResult] = await Promise.allSettled([
    invokeAs(users.host, "setListingDayMeta", {
      listingId: "block-race-listing",
      dates: ["2099-04-15"],
      patch: { blocked: true },
    }),
    invokeAs(users.host, "approveBooking", { bookingId: "block-race-booking" }),
  ]);
  assert.ok(blockResult.status !== "fulfilled" || approvalResult.status !== "fulfilled");
  const booking = await read("bookings/block-race-booking");
  const dayMeta = await read("dayMeta/block-race-listing__2099-04-15");
  const inventoryDay = await read("inventoryDays/block-race-space__2099-04-15");
  if (blockResult.status === "fulfilled") {
    assert.equal(approvalResult.status, "rejected");
    assert.equal(approvalResult.reason.code, "functions/failed-precondition");
    assert.equal(booking.status, "pending");
    assert.equal(dayMeta.blocked, true);
    assert.equal(inventoryDay, undefined);
  } else if (approvalResult.status === "fulfilled") {
    assert.equal(blockResult.reason.code, "functions/failed-precondition");
    assert.equal(booking.status, "approved");
    assert.equal(dayMeta, undefined);
    assert.equal(inventoryDay.reservedCount, 1);
  } else {
    assert.ok([blockResult.reason.code, approvalResult.reason.code]
      .every((code) => ["functions/aborted", "functions/failed-precondition"].includes(code)));
  }
});

test("same-day cancellation is denied by the property's local calendar date", async () => {
  const timeZone = "America/Los_Angeles";
  const checkIn = inventoryCore.localDateAt(Date.now(), timeZone);
  const checkOut = new Date(Date.parse(`${checkIn}T00:00:00.000Z`) + 86400000)
    .toISOString().slice(0, 10);
  await configureInventory("same-day-listing", [{
    resourceId: "same-day-space",
    kind: "unit",
    label: "Same-day space",
    capacity: 1,
  }], timeZone);
  await seedBooking(
    "same-day-booking",
    "same-day-listing",
    users.traveler.uid,
    "same-day-space",
    checkIn,
    checkOut
  );
  await seed(`inventoryDays/same-day-space__${checkIn}`, {
    listingId: "same-day-listing",
    resourceId: "same-day-space",
    date: checkIn,
    capacity: 1,
    reservedCount: 1,
  });
  await seed("bookings/same-day-booking", {
    ...(await read("bookings/same-day-booking")),
    status: "approved",
    inventoryReservation: {
      resourceId: "same-day-space",
      resourceKind: "unit",
      count: 1,
      checkIn,
      checkOut,
    },
  });
  await assert.rejects(
    () => invokeAs(users.traveler, "cancelBooking", { bookingId: "same-day-booking" }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("bookings/same-day-booking")).status, "approved");
  assert.equal((await read(`inventoryDays/same-day-space__${checkIn}`)).reservedCount, 1);
});

test("legacy listings require host confirmation and legacy reservations remain conflicts", async () => {
  await seed("listings/legacy-listing", {
    hostId: users.host.uid,
    title: "Legacy listing",
  });
  await seedBooking(
    "legacy-approved",
    "legacy-listing",
    users.traveler.uid,
    "",
    "2099-05-01",
    "2099-05-04"
  );
  await seed("bookings/legacy-approved", {
    ...(await read("bookings/legacy-approved")),
    status: "approved",
  });
  const getAvailability = httpsCallable(functions, "getAvailability");
  let availability = await getAvailability({
    listingIds: ["legacy-listing"],
    checkIn: "2099-05-01",
    checkOut: "2099-05-03",
  });
  assert.equal(availability.data.results[0].status, "requires_host_confirmation");

  await signIn(users.host);
  await httpsCallable(functions, "configureListingInventory")({
    listingId: "legacy-listing",
    propertyTimeZone: "America/Chicago",
    confirmAccuracy: true,
    resources: [{
      resourceId: "legacy-capacity",
      kind: "capacity_group",
      label: "Confirmed spaces",
      capacity: 3,
    }],
  });
  availability = await getAvailability({
    listingIds: ["legacy-listing"],
    checkIn: "2099-05-01",
    checkOut: "2099-05-03",
  });
  assert.equal(availability.data.results[0].status, "unavailable");
  await seedBooking(
    "legacy-overlap-request",
    "legacy-listing",
    users.other.uid,
    "legacy-capacity",
    "2099-05-02",
    "2099-05-04"
  );
  await assert.rejects(
    () => httpsCallable(functions, "approveBooking")({ bookingId: "legacy-overlap-request" }),
    (error) => error.code === "functions/failed-precondition"
  );
});

test("historical approved bookings are date-filtered and do not limit new non-overlapping approvals", async () => {
  const listingId = "historical-volume-listing";
  await configureInventory(listingId, [{
    resourceId: "historical-volume-space",
    kind: "unit",
    label: "Historical volume space",
    capacity: 1,
  }]);

  const firestore = admin.firestore(adminApp);
  for (let start = 0; start < 600; start += 400) {
    const batch = firestore.batch();
    for (let index = start; index < Math.min(start + 400, 600); index += 1) {
      batch.set(firestore.doc(`bookings/historical-${String(index).padStart(4, "0")}`), {
        listingId,
        hostId: users.host.uid,
        guestId: users.traveler.uid,
        checkIn: "2000-01-01",
        checkOut: "2000-01-03",
        status: "approved",
      });
    }
    await batch.commit();
  }

  const before = await firestore.collection("bookings")
    .where("listingId", "==", listingId)
    .where("status", "in", ["approved", "confirmed"])
    .limit(501)
    .get();
  const after = await inventoryCore.legacyBookingQuery(
    firestore,
    listingId,
    "2099-01-10",
    "2099-01-12",
  ).get();
  assert.equal(before.size, 501);
  assert.equal(after.size, 0);

  await signOut(auth);
  const getAvailability = httpsCallable(functions, "getAvailability");
  const availability = await getAvailability({
    listingIds: [listingId],
    checkIn: "2099-01-10",
    checkOut: "2099-01-12",
  });
  assert.equal(availability.data.results[0].status, "available");

  await seedBooking(
    "historical-volume-new-booking",
    listingId,
    users.traveler.uid,
    "historical-volume-space",
    "2099-01-10",
    "2099-01-12",
  );
  await invokeAs(users.host, "approveBooking", { bookingId: "historical-volume-new-booking" });
  assert.equal((await read("bookings/historical-volume-new-booking")).status, "approved");
  assert.equal((await read("inventoryDays/historical-volume-space__2099-01-10")).reservedCount, 1);
});

test("cancelled legacy reservations do not conflict, while genuine active overlaps fail safely", async () => {
  const listingId = "legacy-overlap-listing";
  await configureInventory(listingId, [{
    resourceId: "legacy-overlap-space",
    kind: "unit",
    label: "Legacy overlap space",
    capacity: 1,
  }]);
  await seed("bookings/cancelled-legacy-stay", {
    listingId,
    hostId: users.host.uid,
    guestId: users.traveler.uid,
    checkIn: "2099-07-01",
    checkOut: "2099-07-03",
    status: "cancelled",
  });
  await seedBooking(
    "cancelled-legacy-replacement",
    listingId,
    users.other.uid,
    "legacy-overlap-space",
    "2099-07-01",
    "2099-07-03",
  );
  await invokeAs(users.host, "approveBooking", { bookingId: "cancelled-legacy-replacement" });
  assert.equal((await read("bookings/cancelled-legacy-replacement")).status, "approved");

  await seed("bookings/active-legacy-stay", {
    listingId,
    hostId: users.host.uid,
    guestId: users.traveler.uid,
    checkIn: "2099-07-10",
    checkOut: "2099-07-13",
    status: "confirmed",
  });
  await seedBooking(
    "active-legacy-conflict-request",
    listingId,
    users.other.uid,
    "legacy-overlap-space",
    "2099-07-11",
    "2099-07-12",
  );
  const getAvailability = httpsCallable(functions, "getAvailability");
  const availability = await getAvailability({
    listingIds: [listingId],
    checkIn: "2099-07-11",
    checkOut: "2099-07-12",
  });
  assert.equal(availability.data.results[0].availableCount, 0);
  await assert.rejects(
    () => invokeAs(users.host, "approveBooking", { bookingId: "active-legacy-conflict-request" }),
    (error) => error.code === "functions/failed-precondition",
  );
  assert.equal((await read("bookings/active-legacy-conflict-request")).status, "pending");
  assert.equal(await read("inventoryDays/legacy-overlap-space__2099-07-11"), undefined);
});

test("repeated concurrent approval stress runs at N=2, N=5, and N=10 reserve exactly once", async () => {
  for (const count of [2, 5, 10]) {
    for (let repetition = 0; repetition < 3; repetition += 1) {
      const listingId = `approval-stress-${count}-${repetition}`;
      const resourceId = `approval-stress-space-${count}-${repetition}`;
      await configureInventory(listingId, [{
        resourceId,
        kind: "capacity_group",
        label: "Stress test capacity",
        capacity: 1,
      }]);
      await seed(`listingPrivate/${listingId}`, {
        hostId: users.host.uid,
        accessInstructions: "Synthetic arrival instructions.",
        updatedAt: Timestamp.now(),
      });
      const bookingIds = Array.from({ length: count }, (_, index) =>
        `approval-stress-${count}-${repetition}-booking-${index}`);
      for (let index = 0; index < bookingIds.length; index += 1) {
        await seedBooking(
          bookingIds[index],
          listingId,
          index % 2 === 0 ? users.traveler.uid : users.other.uid,
          resourceId,
          "2099-08-01",
          "2099-08-03",
        );
      }

      const results = await Promise.allSettled(bookingIds.map((bookingId) =>
        invokeAs(users.host, "approveBooking", { bookingId })
      ));
      assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
      assert.equal(results.filter((result) => result.status === "rejected").length, count - 1);
      for (const result of results.filter((item) => item.status === "rejected")) {
        assert.ok(
          ["functions/aborted", "functions/failed-precondition"].includes(result.reason?.code),
          `losing approval must return a typed conflict, got ${result.reason?.code || result.reason}`
        );
      }
      const bookings = await Promise.all(bookingIds.map((bookingId) => read(`bookings/${bookingId}`)));
      assert.equal(bookings.filter((booking) => booking.status === "approved").length, 1);
      assert.equal(bookings.filter((booking) => booking.status === "pending").length, count - 1);
      assert.equal((await read(`inventoryDays/${resourceId}__2099-08-01`)).reservedCount, 1);
      for (let index = 0; index < bookingIds.length; index += 1) {
        const approved = bookings[index].status === "approved";
        assert.equal(Boolean(await read(`bookingPrivate/${bookingIds[index]}`)), approved);
        const transitionId = createHash("sha256")
          .update(`${bookingIds[index]}:approved`)
          .digest("hex");
        assert.equal(Boolean(await read(`bookingEvents/${transitionId}`)), approved);
      }
    }
  }
});

test("trusted host-role onboarding rejects unverified and signed-out actors and promotes only verified guests", async () => {
  const unverifiedCredential = await createUserWithEmailAndPassword(
    auth,
    "closure-guest-unverified@example.test",
    password
  );
  await seed(`users/${unverifiedCredential.user.uid}`, {
    email: "closure-guest-unverified@example.test",
    role: "guest",
    createdAt: new Date(),
  });
  await signOut(auth);
  const roleCallableSignedOut = httpsCallable(functions, "requestHostRole");
  await assert.rejects(
    () => roleCallableSignedOut({}),
    (error) => error.code === "functions/unauthenticated"
  );

  await signInWithEmailAndPassword(auth, "closure-guest-unverified@example.test", password);
  const unverifiedRoleCallable = httpsCallable(functions, "requestHostRole");
  await assert.rejects(
    () => unverifiedRoleCallable({}),
    (error) => error.code === "functions/failed-precondition"
  );

  await signOut(auth);
  const verifiedUser = await createVerifiedUser("closure-guest-verified@example.test");
  await admin.auth(adminApp).setCustomUserClaims(verifiedUser.uid, { futureFinanceAdmin: true });
  await seed(`users/${verifiedUser.uid}`, {
    email: "closure-guest-verified@example.test",
    role: "guest",
    createdAt: new Date(),
  });
  await signIn({ uid: verifiedUser.uid, email: verifiedUser.email, password });
  const roleCallable = httpsCallable(functions, "requestHostRole");
  const verifiedResult = await roleCallable({});
  assert.equal(verifiedResult.data.role, "host");
  assert.equal((await read(`users/${verifiedUser.uid}`)).role, "host");
  const refreshedHostClaims = (await getIdTokenResult(auth.currentUser, true)).claims;
  assert.equal(refreshedHostClaims.futureFinanceAdmin, true);
  assert.notEqual(refreshedHostClaims.host, true);
});

test("trusted host-role onboarding preserves owner claims and owner authorization", async () => {
  await admin.auth(adminApp).setCustomUserClaims(users.owner.uid, {
    owner: true,
    futureFinanceAdmin: true,
  });
  await signIn(users.owner);
  const ownerClaimsBefore = (await getIdTokenResult(auth.currentUser, true)).claims;
  assert.equal(ownerClaimsBefore.owner, true);
  assert.equal(ownerClaimsBefore.futureFinanceAdmin, true);

  const roleCallable = httpsCallable(functions, "requestHostRole");
  const result = await roleCallable({});
  assert.equal(result.data.role, "owner");
  assert.equal((await read(`users/${users.owner.uid}`)).role, "guest");

  const ownerClaimsAfter = (await getIdTokenResult(auth.currentUser, true)).claims;
  assert.equal(ownerClaimsAfter.owner, true);
  assert.equal(ownerClaimsAfter.futureFinanceAdmin, true);
});

test("closure numeric limits reject oversized counts, budgets, and additional RV profiles", async () => {
  await signIn(users.traveler);
  const save = httpsCallable(functions, "saveSpotRequestDraft");
  const base = {
    requesterId: users.traveler.uid,
    publicVersion: 2,
    status: "draft",
    isFinalized: false,
    locationText: "Austin",
    state: "TX",
    startDate: "2099-06-01",
    endDate: "2099-06-10",
    workersCount: 101,
    rigsCount: 11,
    spotsNeeded: 101,
    budgetMax: 100001,
    additionalRvs: Array.from({ length: 11 }, () => ({
      rigType: "Travel trailer",
      rigLength: "32",
      hookupsPreference: "50A",
      pullThroughPreference: "Any",
      laundryNeed: "None",
      petsTraveling: false,
    })),
  };
  await assert.rejects(
    () => save({ requestId: "closure-limit-invalid", draft: base }),
    (error) => error.code === "functions/invalid-argument"
  );
  await save({
    requestId: "closure-limit-valid",
    draft: {
      ...base,
      workersCount: 100,
      rigsCount: 11,
      spotsNeeded: 100,
      budgetMax: 100000,
      additionalRvs: base.additionalRvs.slice(0, 10),
    },
  });
  const stored = await read("spotRequests/closure-limit-valid");
  assert.equal(stored.workersCount, 100);
  assert.equal(stored.budgetMax, 100000);
  assert.equal(stored.additionalRvs.length, 10);
});

test("all affected callables reject reserved document identifiers without partial writes", async () => {
  await signIn(users.host);
  const invalidIds = [".", "..", "__reserved__", "bad/id"];
  const callableCases = [
    ["approveBooking", (id) => ({ bookingId: id })],
    ["cancelBooking", (id) => ({ bookingId: id, reopenRequest: false })],
    ["getOrCreateConversation", (id) => ({ bookingId: id })],
    ["getOrCreateSpotConversation", (id) => ({ responseId: id })],
    ["closeSpotRequest", (id) => ({ requestId: id })],
    ["updateListing", (id) => ({
      schemaVersion: 1,
      operationId: randomUUID(),
      listingId: id,
      expectedRevision: 0,
      publicPatch: {},
      privateFields: { accessInstructions: "", exactLocation: null },
    })],
  ];
  const protectedCollections = [
    "bookings", "conversations", "hostOpportunities", "spotRequests",
    "listingWriteReceipts",
  ];
  const countDocs = async (collectionName) =>
    (await admin.firestore(adminApp).collection(collectionName).get()).size;
  const before = Object.fromEntries(await Promise.all(
    protectedCollections.map(async (name) => [name, await countDocs(name)])
  ));
  for (const [callableName, payload] of callableCases) {
    for (const id of invalidIds) {
      await assert.rejects(
        () => httpsCallable(functions, callableName)(payload(id)),
        (error) => error.code === "functions/invalid-argument",
        `${callableName} must reject ${JSON.stringify(id)} as invalid-argument`
      );
    }
  }
  const after = Object.fromEntries(await Promise.all(
    protectedCollections.map(async (name) => [name, await countDocs(name)])
  ));
  assert.deepEqual(after, before, "invalid IDs must not create partial records");

  const missingId = "valid-but-nonexistent-document";
  for (const [callableName, payload] of callableCases) {
    await assert.rejects(
      () => httpsCallable(functions, callableName)(payload(missingId)),
      (error) => error.code === "functions/not-found",
      `${callableName} must preserve not-found for valid missing IDs`
    );
  }
});

test("fail-closed typeless bookings are rejected", async () => {
  await signIn(users.host);
  await seed("listings/typeless-listing", { hostId: users.host.uid, title: "Typeless" });
  await seed("bookings/typeless-booking", {
    listingId: "typeless-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    status: "pending",
    checkIn: "2099-09-01",
    checkOut: "2099-09-03",
  });
  await assert.rejects(
    () => httpsCallable(functions, "approveBooking")({ bookingId: "typeless-booking" }),
    (error) => error.code === "functions/failed-precondition"
  );
  assert.equal((await read("bookings/typeless-booking")).status, "pending");
});

test("closure spoofed senderId and forged ledger identity fields are ignored by trusted callables", async () => {
  await seed("conversations/closure-spoof-thread", {
    contextType: "booking",
    bookingId: "closure-spoof-thread",
    listingId: "closure-spoof-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    unreadCounts: {},
  });
  await seed("bookings/closure-spoof-thread", {
    listingId: "closure-spoof-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    status: "approved",
  });
  await signIn(users.traveler);
  const send = httpsCallable(functions, "sendMessage");
  const messageId = randomUUID();
  await send({
    conversationId: "closure-spoof-thread",
    messageId,
    senderId: users.host.uid,
    guestId: users.host.uid,
    body: "Closure spoof evidence.",
  });
  const stored = await read(`conversations/closure-spoof-thread/messages/${messageId}`);
  assert.equal(stored.senderId, users.traveler.uid);

  await seed("listings/closure-ledger-listing", {
    hostId: users.host.uid,
    listingType: "rv_space",
    availabilityMode: "confirmed_inventory",
    propertyTimeZone: "America/Chicago",
  });
  await seed("listingInventory/closure-ledger-resource", {
    listingId: "closure-ledger-listing",
    kind: "unit",
    label: "Closure unit",
    capacity: 1,
    active: true,
  });
  await seed("bookings/closure-forged-ledger", {
    listingId: "closure-ledger-listing",
    guestId: users.traveler.uid,
    hostId: users.host.uid,
    status: "pending",
    listingType: "rv_space",
    bookingType: "RV",
    checkIn: "2099-10-01",
    checkOut: "2099-10-03",
  });
  await invokeAs(users.host, "approveBooking", {
    bookingId: "closure-forged-ledger",
    guestId: users.other.uid,
    hostId: users.other.uid,
  });
  const approved = await read("bookings/closure-forged-ledger");
  assert.equal(approved.guestId, users.traveler.uid);
  assert.equal(approved.hostId, users.host.uid);
});

test("property-local cancellation uses calendar dates across DST transitions", () => {
  const zone = "America/Chicago";
  assert.equal(inventoryCore.localDateAt(Date.parse("2027-03-14T05:30:00Z"), zone), "2027-03-13");
  assert.equal(inventoryCore.isBeforeLocalCheckIn(
    "2027-03-14", zone, Date.parse("2027-03-14T05:30:00Z")
  ), true);
  assert.equal(inventoryCore.localDateAt(Date.parse("2027-03-14T08:30:00Z"), zone), "2027-03-14");
  assert.equal(inventoryCore.isBeforeLocalCheckIn(
    "2027-03-14", zone, Date.parse("2027-03-14T08:30:00Z")
  ), false);
  assert.deepEqual(inventoryCore.dateRange("2027-03-13", "2027-03-15", 400), [
    "2027-03-13", "2027-03-14",
  ]);
});

test("H1-H14 historical dry-run scans synthetic emulator records without changing them", async () => {
  const fixtures = [
    ["listings/h1-missing-type", { hostId: users.host.uid }],
    ["bookings/h2-missing-type", { status: "pending", listingId: "h1-missing-type" }],
    ["listingReservations/h4-cancelled", { status: "cancelled" }],
    ["conversations/h7-legacy", { guestId: users.traveler.uid, hostId: users.host.uid }],
    ["spotRequests/h8-missing-dates", { status: "open" }],
    ["bookings/h9-requested", { status: "requested" }],
    ["hostOpportunities/h10-ended", { responseStatus: "declined" }],
    ["bookings/h6-historical", {
      status: "approved",
      listingId: "h1-missing-type",
      listingType: "rv_space",
      bookingType: "RV",
      guestId: users.traveler.uid,
      hostId: users.host.uid,
      checkIn: "2098-01-01",
      checkOut: "2098-01-03",
      cancellationTimeZone: "UTC",
    }],
    ["inventoryDays/h13-missing-resource", { reservedCount: 1 }],
    ["spotRequests/h14-closed", { status: "closed", closureReason: "booking_approved" }],
  ];
  for (const [path, data] of fixtures) await seed(path, data);
  const before = await Promise.all(fixtures.map(async ([path]) => [path, await read(path)]));

  const report = await scanHistoricalRecords(
    admin.firestore(adminApp),
    new Date("2099-01-01T00:00:00.000Z"),
  );
  assert.equal(report.mode, "dry-run");
  assert.equal(report.mutationCount, 0);
  for (const marker of ["H1 ", "H2 ", "H3 ", "H4 ", "H5 ", "H6 ", "H7 ",
    "H8 ", "H9 ", "H10 ", "H11 ", "H12 ", "H13 ", "H14 "]) {
    assert.ok(report.h1_h14.some((condition) => condition.startsWith(marker)), marker);
  }
  assert.deepEqual(report.findings["H1 missing listingType"], ["h1-missing-type"]);
  assert.deepEqual(report.findings["H3 missing listingPrivate"], ["h1-missing-type"]);
  assert.equal(report.legacyBookingEligibilityById["h2-missing-type"].eligible, false);
  assert.deepEqual(report.findings["H14 legacy closed Request a Spot"], ["h14-closed"]);

  const after = await Promise.all(fixtures.map(async ([path]) => [path, await read(path)]));
  assert.deepEqual(after, before);
});
