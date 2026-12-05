/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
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
const { doc, getDoc, setDoc, Timestamp } = require("firebase/firestore");
const { connectFunctionsEmulator, getFunctions, httpsCallable } = require("firebase/functions");
const inventoryCore = require("./inventory");
const { notificationIdFor } = require("./notifications");

const requestDraftHelpers = (() => {
  const loaded = {};
  const compiled = ts.transpileModule(
    readFileSync("src/lib/request-spot-draft.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
  ).outputText;
  vm.runInNewContext(compiled, { exports: loaded });
  return loaded;
})();

const projectId = "demo-rvnb-functions-test";
const password = randomUUID();
const authEmulatorUrl = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099"}`;
const functionsEmulatorHost = process.env.RVNB_FUNCTIONS_EMULATOR_HOST || "127.0.0.1:5001";
const [functionsEmulatorAddress, functionsEmulatorPort] = functionsEmulatorHost.split(":");
let app;
let adminApp;
let auth;
let functions;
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
    { apiKey: "fake-api-key", authDomain: "localhost", projectId },
    `functions-emulator-${randomUUID()}`
  );
  auth = getAuth(app);
  connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  functions = getFunctions(app, "us-central1");
  connectFunctionsEmulator(functions, functionsEmulatorAddress, Number(functionsEmulatorPort));
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules: require("node:fs").readFileSync("firestore.rules", "utf8") },
  });
  adminApp = admin.initializeApp({ projectId }, `functions-admin-${randomUUID()}`);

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
    rigsCount: 20,
    spotsNeeded: 20,
    separateSpotsNeeded: true,
    singleCoordinator: true,
    stayDurationType: "Long-term",
    primaryRv: rv(0),
    moreThanOneRv: true,
    additionalRvs: Array.from({ length: 19 }, (_, index) => rv(index + 1)),
    hookupsNeeded: "Full",
    budgetMax: 35000,
    budgetPeriod: "Month",
    rvDetails: "Twenty RVs, with individual site access and reliable utility capacity.",
    note: "The project may extend if the next phase is approved.",
  };
  await signIn(users.traveler);
  const save = httpsCallable(functions, "saveSpotRequestDraft");
  await save({ requestId: "complex-multi-rv-draft", draft });
  const first = await read("spotRequests/complex-multi-rv-draft");
  assert.equal(first.additionalRvs.length, 19);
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
  assert.equal(source.additionalRvs.length, 19);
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

test("booking inquiries and declines create private, idempotent recipient notifications", async () => {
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
  assert.equal((await read(`bookings/${inquiry.bookingId}`)).status, "declined");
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

test("accepted linked response atomically creates a pending booking inquiry and closes both projections", async () => {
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
  assert.equal((await read("spotRequests/convert-1")).status, "closed");
  assert.equal((await read("spotRequestPublic/convert-1")).status, "closed");
  assert.equal((await read("spotRequests/convert-1")).bookingId, first.data.bookingId);
  await signIn(users.host);
  const bookingNotificationId = notificationIdFor(
    users.host.uid,
    `spot-booking-requested:${first.data.bookingId}`
  );
  assert.equal((await read(`notifications/${bookingNotificationId}`)).type, "booking_requested");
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
  assert.equal(booking.cancellationPolicyVersion, 1);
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
      const bookings = await Promise.all(bookingIds.map((bookingId) => read(`bookings/${bookingId}`)));
      assert.equal(bookings.filter((booking) => booking.status === "approved").length, 1);
      assert.equal(bookings.filter((booking) => booking.status === "pending").length, count - 1);
      assert.equal((await read(`inventoryDays/${resourceId}__2099-08-01`)).reservedCount, 1);
    }
  }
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
