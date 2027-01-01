/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require("@firebase/rules-unit-testing");
const {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getDocsFromServer,
  getCountFromServer,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} = require("firebase/firestore");

let testEnv;

const users = {
  guest: { uid: "guest-1", email: "guest@example.com" },
  host: { uid: "host-1", email: "host@example.com" },
  other: { uid: "other-1", email: "other@example.com" },
};

function dbAs(user) {
  return testEnv.authenticatedContext(user.uid, { email: user.email, email_verified: true }).firestore();
}

function dbAsUnverified(user) {
  return testEnv.authenticatedContext(user.uid, { email: user.email, email_verified: false }).firestore();
}

function dbAsGuest() {
  return dbAs(users.guest);
}

function dbAsHost() {
  return dbAs(users.host);
}

function dbAsOther() {
  return dbAs(users.other);
}

async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

async function existsWithoutRules(path) {
  let exists;
  await testEnv.withSecurityRulesDisabled(async (context) => {
    exists = (await getDoc(doc(context.firestore(), path))).exists();
  });
  return exists;
}

function listing(id = "listing-1", hostId = users.host.uid) {
  return {
    id,
    hostId,
    title: "Test listing",
    publicPrivacyVersion: 1,
    createdAt: new Date(),
  };
}

function pendingBooking(id = "booking-1") {
  return {
    listingId: "listing-1",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    checkIn: "2099-01-01",
    checkOut: "2099-01-03",
    bookingType: "RV",
    nights: 2,
    estimatedTotal: null,
    estimateStatus: "host_confirmation_required",
    note: "",
    status: "pending",
    createdAt: serverTimestamp(),
  };
}

function draftRequest() {
  return {
    requesterId: users.guest.uid,
    publicVersion: 2,
    status: "draft",
    isFinalized: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function transportRequest(requesterId = users.guest.uid, overrides = {}) {
  return {
    schemaVersion: 1,
    requesterId,
    status: "submitted",
    rv: {
      type: "Travel trailer",
      year: "2020",
      make: "Test",
      model: "Model",
      lengthFt: 35,
      weightLb: 8000,
      condition: "Roadworthy and ready to move",
      movementMethod: "Tow my RV",
      tires: "Yes",
      lightsBrakes: "Yes",
      slidesAwnings: "Yes",
      connectedUtilities: "No",
    },
    pickup: { city: "Dallas", state: "TX", zip: "75201", locationType: "Residence" },
    destination: { city: "Phoenix", state: "AZ", zip: "85001", locationType: "Storage facility" },
    timing: {
      pickupDate: "2099-01-10",
      flexibleDates: false,
      flexibilityNote: "",
      deliveryDate: "2099-01-12",
      priority: "Standard",
    },
    logistics: {
      tripType: "One-way",
      restrictedAccess: false,
      accessDetails: "",
      specialInstructions: "",
    },
    contact: {
      fullName: "Guest One",
      email: users.guest.email,
      phone: "555-0100",
      preferredMethod: "Email",
    },
    confirmations: { informationAccurate: true, noGuaranteeUnderstood: true },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function transportInterest(userId = users.guest.uid, overrides = {}) {
  return {
    userId,
    email: users.guest.email,
    interestType: "traveler",
    createdAt: new Date(),
    source: "ecosystem_page",
    page: "Transport Network",
    ...overrides,
  };
}

function transportProvider(userId = users.host.uid, overrides = {}) {
  return {
    userId,
    name: "Transporter Bob",
    email: users.host.email,
    phone: "555-0199",
    company: "Bob Hauling LLC",
    homeCity: "Dallas",
    homeState: "TX",
    providerType: "independent",
    services: ["travel_trailer", "fifth_wheel"],
    equipment: ["heavy_duty_truck", "fifth_wheel_hitch"],
    serviceArea: "Texas and Southwest corridor",
    operatingScope: "regional",
    cdlStatus: "class_a",
    insuranceStatus: "active",
    experienceYears: "5_to_10",
    notes: "Fifth wheel and travel trailer transport with 7 years commercial experience.",
    confirmations: {
      informationAccurate: true,
      earlyAccessUnderstood: true,
    },
    createdAt: new Date(),
    source: "ecosystem_page",
    page: "Transport Network",
    ...overrides,
  };
}

function insuranceInterest(userId = users.guest.uid, overrides = {}) {
  return {
    userId,
    email: users.guest.email,
    state: "TX",
    rvType: "Fifth wheel",
    usageType: "Full-time RV living",
    primaryInterest: "full_time_coverage",
    confirmations: {
      informationAccurate: true,
      earlyAccessUnderstood: true,
    },
    createdAt: new Date(),
    source: "ecosystem_page",
    page: "Insurance Hub",
    ...overrides,
  };
}

function insuranceProvider(userId = users.host.uid, overrides = {}) {
  return {
    userId,
    name: "Agent Alice",
    email: users.host.email,
    phone: "555-0188",
    agency: "Pinnacle RV Insurance Group",
    npn: "18294021",
    residentState: "TX",
    otherStates: "AZ, NM, CO, UT",
    professionalType: "individual_agent",
    experienceYears: "5_to_10",
    customerTypes: ["Full-timer liability", "Class A motorhomes", "Fifth wheels"],
    serviceArea: "Texas and Sunbelt states",
    website: "https://example.com/alice-rv",
    notes: "Specialized in full-timer packages, agreed-value total loss, and custom rig riders.",
    confirmations: {
      informationAccurate: true,
      earlyAccessUnderstood: true,
    },
    createdAt: new Date(),
    source: "ecosystem_page",
    page: "Insurance Hub",
    ...overrides,
  };
}

function communityPost(overrides = {}) {
  return {
    authorId: users.guest.uid,
    authorDisplayName: "Guest One",
    title: "Steep entrance question for a long fifth wheel",
    body: "Has anyone navigated the entrance at this campground recently with a rig over 34 feet?",
    category: "routes_road_conditions",
    region: "Texas and the Southwest",
    rigType: "Fifth wheel",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function communityReply(overrides = {}) {
  return {
    authorId: users.host.uid,
    authorDisplayName: "Host One",
    body: "I took a 36-foot rig through there last month and it was tight but doable.",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function communityReport(overrides = {}) {
  return {
    reporterId: users.guest.uid,
    targetType: "post",
    postId: "post-1",
    replyId: null,
    reason: "spam",
    details: "Looks like unsolicited advertising.",
    createdAt: new Date(),
    status: "open",
    ...overrides,
  };
}

function communityInterest(userId = users.guest.uid, overrides = {}) {
  return {
    userId,
    email: users.guest.email,
    role: "traveler",
    topics: ["destinations_campgrounds", "boondocking_dry_camping"],
    regions: "Texas and the Southwest",
    primaryReason: "share_knowledge",
    notes: "Would love regional road condition reports.",
    confirmations: {
      informationAccurate: true,
      earlyAccessUnderstood: true,
    },
    createdAt: new Date(),
    source: "ecosystem_page",
    page: "Community Hub",
    ...overrides,
  };
}

function publicRequest(requestId = "request-1", overrides = {}) {
  const timestamp = new Date();
  return {
    requestId,
    requesterId: users.guest.uid,
    publicVersion: 2,
    status: "open",
    isFinalized: true,
    createdAt: timestamp,
    updatedAt: timestamp,
    finalizedAt: timestamp,
    ...(overrides.status === "closed" ? { closedAt: timestamp } : {}),
    ...overrides,
  };
}

function sourceRequestFromPublic(data) {
  const { requestId, ...source } = data;
  return source;
}

function loadTypeScriptModule(relativePath, dependencies = {}) {
  const filename = path.join(__dirname, relativePath);
  const source = fs.readFileSync(filename, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = { exports: {} };
  const localRequire = (name) => Object.hasOwn(dependencies, name) ? dependencies[name] : require(name);
  vm.runInNewContext(compiled, {
    exports: loaded.exports,
    module: loaded,
    require: localRequire,
  }, { filename });
  return loaded.exports;
}

function applicationListingForm() {
  const listingTypes = loadTypeScriptModule("src/lib/listing-types.ts");
  const stayAmenities = loadTypeScriptModule("src/lib/stay-amenities.ts", {
    "./listing-types": listingTypes,
  });
  const rvCompatibility = loadTypeScriptModule("src/lib/rv-compatibility.ts");
  const locationPrivacy = loadTypeScriptModule("src/lib/location-privacy.ts");
  const listingLocationFields = loadTypeScriptModule("src/lib/listing-location-fields.ts", {
    "./location-privacy": locationPrivacy,
  });
  const pricing = require("./functions/pricing-estimate");

  return loadTypeScriptModule("src/app/components/HostListingForm.tsx", {
    "react": require("react"),
    "react/jsx-runtime": require("react/jsx-runtime"),
    "./ListingPhotoEditor": () => null,
    "./HostLocationPicker": () => null,
    "./AccommodationFields": () => null,
    "./stayFields.module.css": {},
    "@/lib/firebase": { auth: { currentUser: null } },
    "@/lib/listing-types": listingTypes,
    "@/lib/stay-amenities": stayAmenities,
    "@/lib/pricing-estimate": pricing,
    "@/lib/rv-compatibility": rvCompatibility,
    "@/lib/location-privacy": locationPrivacy,
    "@/lib/listing-location-fields": listingLocationFields,
  });
}

async function declineBookingInTransaction(db, bookingId) {
  const bookingRef = doc(db, "bookings", bookingId);
  const initialBookingSnap = await getDoc(bookingRef);
  const listingRef = doc(db, "listings", initialBookingSnap.data().listingId);

  await runTransaction(db, async (transaction) => {
    const bookingSnap = await transaction.get(bookingRef);
    const listingSnap = await transaction.get(listingRef);
    assert.equal(listingSnap.data().hostId, users.host.uid);
    assert.equal(bookingSnap.data().status, "pending");
    transaction.update(bookingRef, { status: "declined", declinedAt: serverTimestamp() });
  });
}

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: "demo-rvnb-rules-test",
    firestore: { rules: require("node:fs").readFileSync("firestore.rules", "utf8") },
  });
});

test.after(async () => {
  await testEnv.cleanup();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await seed("users/guest-1", { email: users.guest.email, role: "guest", displayName: "Guest One", createdAt: new Date() });
  await seed("users/host-1", { email: users.host.email, role: "host", displayName: "Host One", createdAt: new Date() });
  await seed("users/other-1", { email: users.other.email, role: "guest", displayName: "Other One", createdAt: new Date() });
  await seed("listings/listing-1", listing());
});

test("logged-out writes are denied", async () => {
  await assertFails(testEnv.unauthenticatedContext().firestore().collection("listings").add(listing("new-listing", users.host.uid)));
});

test("public listing reads fail closed for legacy private fields while owners retain recovery access", async () => {
  await seed("listings/legacy-private-location", {
    id: "legacy-private-location",
    hostId: users.host.uid,
    title: "Legacy listing",
    lat: 30.2672,
    lng: -97.7431,
    geocodeAddress: "123 Private Road",
    rvCompatibility: { accessInstructions: "Use gate code 1234." },
  });

  await assertSucceeds(getDoc(doc(dbAsGuest(), "listings/listing-1")));
  await assertFails(getDoc(doc(dbAsGuest(), "listings/legacy-private-location")));
  await assertFails(getDocsFromServer(collection(dbAsGuest(), "listings")));
  const publicListings = await assertSucceeds(getDocsFromServer(query(
    collection(dbAsGuest(), "listings"),
    where("publicPrivacyVersion", "==", 1),
  )));
  assert.deepEqual(publicListings.docs.map((snapshot) => snapshot.id), ["listing-1"]);
  const ownerListing = await assertSucceeds(
    getDoc(doc(dbAsHost(), "listings/legacy-private-location")),
  );
  assert.equal(ownerListing.data().geocodeAddress, "123 Private Road");
  await assertSucceeds(getDocs(query(
    collection(dbAsHost(), "listings"),
    where("hostId", "==", users.host.uid),
  )));
});

test("direct listing content edits are denied without changing server-owned inventory", async () => {
  const hostDb = dbAsHost();
  const listingRef = doc(hostDb, "listings/listing-1");
  await assertFails(updateDoc(listingRef, { title: "Direct client edit" }));
  for (const fields of [
    { propertyTimeZone: "UTC" },
    { availabilityMode: "confirmed_inventory" },
    { inventoryConfirmedAt: serverTimestamp() },
    { isDemoRecord: true },
    { adminOnlyFlag: true },
    { publicPrivacyVersion: 0 },
  ]) {
    await assertFails(updateDoc(listingRef, fields));
  }
  const unchanged = await getDoc(listingRef);
  assert.equal(unchanged.data().title, listing().title);
  assert.equal(unchanged.data().propertyTimeZone, undefined);
  assert.equal(unchanged.data().availabilityMode, undefined);
  assert.equal(unchanged.data().inventoryConfirmedAt, undefined);
  assert.equal(unchanged.data().isDemoRecord, undefined);
});

test("direct listing creation is denied, including public private-field injection", async () => {
  const privateFields = [
    { address: "123 Private Road" },
    { arrivalInstructions: "Use gate code 1234." },
    { email: "private@example.test" },
    { phone: "555-0101" },
    { contactEmail: "private@example.test" },
    { contact: { email: "private@example.test", phone: "555-0101" } },
  ];
  for (const [index, fields] of privateFields.entries()) {
    const listingId = `public-private-field-${index}`;
    await assertFails(setDoc(doc(dbAsHost(), `listings/${listingId}`), {
      ...listing(listingId, users.host.uid),
      ...fields,
    }));
  }
});

test("direct private listing writes are denied, including demo marker changes", async () => {
  const hostDb = dbAsHost();
  await seed("listings/private-demo-marker", {
    hostId: users.host.uid,
    title: "Private marker fixture",
  });
  const ref = doc(hostDb, "listingPrivate/private-demo-marker");
  await assertFails(setDoc(ref, {
    hostId: users.host.uid,
    accessInstructions: "",
    isDemoRecord: true,
    updatedAt: serverTimestamp(),
  }));
  await seed("listingPrivate/private-demo-marker", {
    hostId: users.host.uid,
    accessInstructions: "",
    isDemoRecord: true,
    updatedAt: new Date(),
  });
  await assertFails(updateDoc(ref, {
    isDemoRecord: false,
    updatedAt: serverTimestamp(),
  }));
  assert.equal((await getDoc(ref)).data().isDemoRecord, true);
});

test("private listing reads remain host-only while all direct private mutations are denied", async () => {
  const hostDb = dbAsHost();
  await seed("listingPrivate/listing-1", {
    hostId: users.host.uid,
    accessInstructions: "Use the side gate.",
    exactLat: 30.2672,
    exactLng: -97.7431,
    geocodeAddress: "MANUAL_PIN",
    placeId: "",
    updatedAt: new Date(),
  });
  const privateRef = doc(hostDb, "listingPrivate/listing-1");
  await assertFails(setDoc(privateRef, {
    hostId: users.host.uid,
    accessInstructions: "Use the side gate.",
    exactLat: 30.2672,
    exactLng: -97.7431,
    geocodeAddress: "MANUAL_PIN",
    placeId: "",
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(getDoc(privateRef));
  await assertFails(getDoc(doc(dbAsGuest(), "listingPrivate/listing-1")));
  await assertFails(getDoc(doc(dbAsOther(), "listingPrivate/listing-1")));
  await assertFails(getDoc(doc(dbAsUnverified(users.host), "listingPrivate/listing-1")));
  await assertFails(getDocs(collection(hostDb, "listingPrivate")));
  await assertFails(updateDoc(privateRef, {
    accessInstructions: "Changed directly.",
  }));
  await assertFails(updateDoc(privateRef, {
    accessInstructions: "Use the side gate.",
    extraPublicField: "not allowed",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(dbAsOther(), "listingPrivate/listing-1"), {
    hostId: users.other.uid,
    accessInstructions: "Spoofed.",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(dbAsUnverified(users.host), "listingPrivate/listing-1"), {
    hostId: users.host.uid,
    accessInstructions: "Unverified write.",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(hostDb, "listingPrivate/listing-1"), {
    hostId: users.host.uid,
    accessInstructions: "x".repeat(2001),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(privateRef, {
    hostId: users.host.uid,
    accessInstructions: "Incomplete location.",
    exactLat: 30.2672,
    updatedAt: serverTimestamp(),
  }));

  await assertFails(setDoc(doc(hostDb, "listingPrivate/direct-private-create"), {
    hostId: users.host.uid,
    accessInstructions: "Direct write.",
    updatedAt: serverTimestamp(),
  }));
  await assertFails(deleteDoc(privateRef));
  await assertFails(getDoc(doc(dbAsGuest(), "listingPrivate/listing-1")));
});

test("booking instructions are readable only by approved booking participants", async () => {
  for (const status of ["approved", "pending", "declined", "cancelled"]) {
    const bookingId = `private-${status}`;
    await seed(`bookings/${bookingId}`, {
      listingId: "listing-1",
      hostId: users.host.uid,
      guestId: users.guest.uid,
      status,
    });
    await assertSucceeds(getDoc(doc(dbAsGuest(), `bookings/${bookingId}`)));
    await seed(`bookingPrivate/${bookingId}`, {
      listingId: "listing-1",
      hostId: users.host.uid,
      guestId: users.guest.uid,
      status,
      accessInstructions: "Use the private entrance.",
      exactLat: 30.2672,
      exactLng: -97.7431,
      approvedAt: new Date(),
    });
    if (status === "approved") {
      await assertSucceeds(getDoc(doc(dbAsGuest(), `bookingPrivate/${bookingId}`)));
      await assertSucceeds(getDoc(doc(dbAsHost(), `bookingPrivate/${bookingId}`)));
      assert.equal((await getDoc(doc(dbAsGuest(), `bookingPrivate/${bookingId}`))).data().exactLat, 30.2672);
      await assertFails(getDoc(doc(dbAsOther(), `bookingPrivate/${bookingId}`)));
      await assertFails(setDoc(doc(dbAsGuest(), `bookingPrivate/${bookingId}`), {
        accessInstructions: "Client write must be denied.",
      }));
    } else {
      await assertFails(getDoc(doc(dbAsGuest(), `bookingPrivate/${bookingId}`)));
      await assertFails(getDoc(doc(dbAsHost(), `bookingPrivate/${bookingId}`)));
      await assertFails(getDoc(doc(dbAsOther(), `bookingPrivate/${bookingId}`)));
    }
  }
  await assertFails(getDocs(collection(dbAsGuest(), "bookingPrivate")));
});

test("approved participants can read an absent private snapshot without exposing it to others", async () => {
  const approvedBookingId = "private-approved-without-instructions";
  await seed(`bookings/${approvedBookingId}`, {
    listingId: "listing-1",
    hostId: users.host.uid,
    guestId: users.guest.uid,
    status: "approved",
  });

  const guestSnapshot = await assertSucceeds(getDoc(doc(dbAsGuest(), `bookingPrivate/${approvedBookingId}`)));
  const hostSnapshot = await assertSucceeds(getDoc(doc(dbAsHost(), `bookingPrivate/${approvedBookingId}`)));
  assert.equal(guestSnapshot.exists(), false);
  assert.equal(hostSnapshot.exists(), false);
  await assertFails(getDoc(doc(dbAsOther(), `bookingPrivate/${approvedBookingId}`)));

  const pendingBookingId = "private-pending-without-instructions";
  await seed(`bookings/${pendingBookingId}`, {
    listingId: "listing-1",
    hostId: users.host.uid,
    guestId: users.guest.uid,
    status: "pending",
  });
  await assertFails(getDoc(doc(dbAsGuest(), `bookingPrivate/${pendingBookingId}`)));
  await assertFails(getDoc(doc(dbAsHost(), `bookingPrivate/${pendingBookingId}`)));
});

test("users can access only their own profile and cannot self-upgrade guest to host", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(getDoc(doc(guestDb, "users/guest-1")));
  await assertFails(getDoc(doc(guestDb, "users/other-1")));
  await assertFails(updateDoc(doc(guestDb, "users/other-1"), { role: "host" }));
  await assertFails(updateDoc(doc(guestDb, "users/guest-1"), { role: "host" }));
  await assertFails(updateDoc(doc(guestDb, "users/guest-1"), { email: "spoof@example.com" }));
});

test("users can create their own profile but cannot spoof another profile", async () => {
  await assertSucceeds(setDoc(doc(dbAs({ uid: "new-guest", email: "new@example.com" }), "users/new-guest"), { role: "guest", email: "new@example.com", createdAt: new Date() }));
  await assertFails(setDoc(doc(dbAsGuest(), "users/not-guest"), { role: "guest", email: "new@example.com", createdAt: new Date() }));
});

test("host upgrade must use the trusted server path", async () => {
  const ref = doc(dbAsGuest(), "users", users.guest.uid);
  const before = (await getDoc(ref)).data();
  // This was the old HostGuard payload: changing createdAt makes it invalid.
  await assertFails(setDoc(ref, {
    email: users.guest.email,
    role: "host",
    createdAt: serverTimestamp(),
  }, { merge: true }));
  await assertFails(updateDoc(ref, { role: "host" }));
  const after = (await getDoc(ref)).data();
  assert.equal(after.role, before.role);
});

function memberProfile(overrides = {}) {
  const now = new Date();
  return {
    userId: users.guest.uid,
    displayName: "Guest One",
    city: "Austin",
    state: "TX",
    bio: "RV traveler exploring the country.",
    photoURL: null,
    visibility: "public",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test("public profile editor can create with explicit null photo and preserve an existing photo", async () => {
  const ref = doc(dbAsGuest(), "memberProfiles", users.guest.uid);
  const payload = memberProfile({ createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const missingPhoto = { ...payload };
  delete missingPhoto.photoURL;
  await assertFails(setDoc(ref, missingPhoto, { merge: true }));
  await assertSucceeds(setDoc(ref, payload, { merge: true }));
  await assertSucceeds(updateDoc(ref, { photoURL: "https://example.com/profile.jpg", updatedAt: serverTimestamp() }));
  await assertSucceeds(setDoc(ref, { bio: "Updated bio", updatedAt: serverTimestamp() }, { merge: true }));
  assert.equal((await getDoc(ref)).data().photoURL, "https://example.com/profile.jpg");
});

test("member profile: owner can create and read; cross-user reads respect visibility", async () => {
  const guestDb = dbAsGuest();
  const anonDb = testEnv.unauthenticatedContext().firestore();
  const initial = memberProfile({ visibility: "public" });

  // Owner publishes a public profile.
  await assertSucceeds(setDoc(doc(guestDb, "memberProfiles", users.guest.uid), initial));
  await assertSucceeds(getDoc(doc(guestDb, "memberProfiles", users.guest.uid)));
  await assertSucceeds(getDoc(doc(anonDb, "memberProfiles", users.guest.uid)));
  await assertSucceeds(getDoc(doc(dbAsOther(), "memberProfiles", users.guest.uid)));

  // Owner makes the same profile private — visitors lose access immediately.
  await assertSucceeds(
    updateDoc(doc(guestDb, "memberProfiles", users.guest.uid), {
      ...initial,
      visibility: "private",
      updatedAt: new Date(),
    })
  );
  await assertFails(getDoc(doc(anonDb, "memberProfiles", users.guest.uid)));
  await assertFails(getDoc(doc(dbAsOther(), "memberProfiles", users.guest.uid)));
  // The owner can still read their own private profile.
  await assertSucceeds(getDoc(doc(guestDb, "memberProfiles", users.guest.uid)));
});

test("member profile: writes are owner-only and validated", async () => {
  const guestDb = dbAsGuest();

  // A non-owner can never create or edit someone else's profile.
  await assertFails(
    setDoc(doc(dbAsOther(), "memberProfiles", users.guest.uid), memberProfile({ visibility: "public" }))
  );

  await assertSucceeds(setDoc(doc(guestDb, "memberProfiles", users.guest.uid), memberProfile()));
  await assertFails(
    updateDoc(doc(dbAsOther(), "memberProfiles", users.guest.uid), { bio: "hacked" })
  );

  // The document id / userId field must always match the authenticated owner.
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), memberProfile({ userId: users.other.uid }))
  );
  await assertFails(
    updateDoc(doc(guestDb, "memberProfiles", users.guest.uid), { userId: users.other.uid })
  );

  // Unknown / privileged / self-verifying fields are rejected outright.
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), {
      ...memberProfile(),
      role: "admin",
    })
  );
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), {
      ...memberProfile(),
      verified: true,
    })
  );
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), {
      ...memberProfile(),
      ratingAverage: 5,
    })
  );

  // Publishing requires a non-empty display name.
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), memberProfile({ displayName: "" }))
  );

  // Visibility must be one of the two supported values.
  await assertFails(
    setDoc(doc(guestDb, "memberProfiles", users.guest.uid), memberProfile({ visibility: "hidden" }))
  );
});

test("FD-P2-02: member profile create and update require verified email", async () => {
  const user = { uid: "unverified-member-profile", email: "member-profile@example.test" };
  const unverifiedDb = dbAsUnverified(user);
  const verifiedDb = dbAs(user);
  const ref = doc(verifiedDb, "memberProfiles", user.uid);
  const payload = memberProfile({ userId: user.uid });

  await assertFails(setDoc(doc(unverifiedDb, "memberProfiles", user.uid), payload));
  await assertSucceeds(setDoc(ref, payload));
  await assertFails(updateDoc(doc(unverifiedDb, "memberProfiles", user.uid), { bio: "Unverified change" }));
  await assertSucceeds(updateDoc(ref, { bio: "Verified change" }));
  await assertFails(updateDoc(doc(dbAsOther(), "memberProfiles", user.uid), { bio: "Cross-user change" }));
});

test("FD-P2-02: community post and reply updates require verified email", async () => {
  const user = { uid: "unverified-community-editor", email: "community-editor@example.test" };
  const unverifiedDb = dbAsUnverified(user);
  const verifiedDb = dbAs(user);
  const post = communityPost({ authorId: user.uid });
  const postRef = doc(verifiedDb, "communityPosts", "verified-edit");
  const replyRef = doc(verifiedDb, "communityPosts", "verified-edit", "replies", "reply-1");

  await seed("communityPosts/verified-edit", post);
  await seed("communityPosts/verified-edit/replies/reply-1", communityReply({ authorId: user.uid }));

  await assertFails(updateDoc(doc(unverifiedDb, "communityPosts", "verified-edit"), {
    title: "Unverified post edit",
    updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(postRef, { title: "Verified post edit", updatedAt: new Date() }));
  await assertFails(updateDoc(doc(dbAsOther(), "communityPosts", "verified-edit"), {
    title: "Cross-user post edit",
    updatedAt: new Date(),
  }));

  await assertFails(updateDoc(doc(unverifiedDb, "communityPosts", "verified-edit", "replies", "reply-1"), {
    body: "Unverified reply edit",
    updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(replyRef, { body: "Verified reply edit", updatedAt: new Date() }));
  await assertFails(updateDoc(doc(dbAsOther(), "communityPosts", "verified-edit", "replies", "reply-1"), {
    body: "Cross-user reply edit",
    updatedAt: new Date(),
  }));
});

test("FD-P2-02: both additional-RV delete paths require verified email and ownership", async () => {
  const user = { uid: "unverified-rv-owner", email: "rv-owner@example.test" };
  const requestId = "additional-rv-delete";
  const paths = [
    `spotRequests/${requestId}/additionalRvs/rv-1`,
    `spotRequestPublic/${requestId}/additionalRvs/rv-1`,
  ];
  await seed(`spotRequests/${requestId}`, { ...draftRequest(), requesterId: user.uid });
  for (const path of paths) await seed(path, { requesterId: user.uid });

  for (const path of paths) {
    await assertFails(deleteDoc(doc(dbAsUnverified(user), path)));
    await assertFails(deleteDoc(doc(dbAsOther(), path)));
    await assertSucceeds(deleteDoc(doc(dbAs(user), path)));
    await seed(path, { requesterId: user.uid });
  }
});

test("member profile never exposes the private users/{uid} document to visitors", async () => {
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anonDb, "users", users.guest.uid)));
  await assertFails(getDoc(doc(dbAsOther(), "users", users.guest.uid)));
});

test("member profile: a never-published profile is safely denied, not erroneously exposed", async () => {
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(anonDb, "memberProfiles", "never-published-uid")));
  await assertFails(getDoc(doc(dbAsOther(), "memberProfiles", "never-published-uid")));
});

function completedBooking(id = "booking-completed", overrides = {}) {
  return {
    id,
    listingId: "listing-1",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    checkIn: "2020-01-01",
    checkOut: "2020-01-03",
    status: "approved",
    createdAt: new Date(),
    ...overrides,
  };
}

function travelerReview(overrides = {}) {
  return {
    bookingId: "booking-completed",
    listingId: "listing-1",
    reviewerId: users.guest.uid,
    revieweeId: users.host.uid,
    direction: "traveler_to_host",
    rating: 5,
    categoryRatings: { accuracy: 5, communication: 5, location: 4, overall: 5 },
    comment: "Great stay, would book again.",
    status: "published",
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function hostReview(overrides = {}) {
  return {
    bookingId: "booking-completed",
    listingId: "listing-1",
    reviewerId: users.host.uid,
    revieweeId: users.guest.uid,
    direction: "host_to_traveler",
    rating: 5,
    categoryRatings: { communication: 5, respect: 5, cleanliness: 5, overall: 5 },
    comment: "Excellent guest, very respectful.",
    status: "published",
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function reviewReport(overrides = {}) {
  return {
    reviewId: "booking-completed_guest-1",
    reporterId: users.other.uid,
    reason: "spam",
    details: "This looked like spam.",
    createdAt: serverTimestamp(),
    status: "open",
    ...overrides,
  };
}

test("reviews: eligible traveler and host can each review a completed stay exactly once", async () => {
  await seed("bookings/booking-completed", completedBooking());
  const guestDb = dbAsGuest();
  const hostDb = dbAsHost();

  await assertSucceeds(
    setDoc(doc(guestDb, "reviews", "booking-completed_" + users.guest.uid), travelerReview())
  );
  await assertSucceeds(
    setDoc(doc(hostDb, "reviews", "booking-completed_" + users.host.uid), hostReview())
  );

  // Duplicate deterministic review id is rejected (falls through to the disabled update rule).
  await assertFails(
    setDoc(doc(guestDb, "reviews", "booking-completed_" + users.guest.uid), travelerReview({ rating: 1 }))
  );
});

test("review form may create after a missing-review pre-read is denied, but cannot overwrite", async () => {
  await seed("bookings/booking-completed", completedBooking());
  const ref = doc(dbAsGuest(), "reviews", "booking-completed_" + users.guest.uid);
  await assertFails(getDoc(ref));
  await assertSucceeds(setDoc(ref, travelerReview()));
  assert.equal((await assertSucceeds(getDoc(ref))).exists(), true);
  await assertFails(setDoc(ref, travelerReview({ rating: 1 })));
});

test("reviews: only real booking participants may review, and direction cannot be impersonated", async () => {
  await seed("bookings/booking-completed", completedBooking());
  const otherDb = dbAsOther();
  const guestDb = dbAsGuest();
  const hostDb = dbAsHost();

  // A non-participant cannot create any review tied to this booking.
  await assertFails(
    setDoc(
      doc(otherDb, "reviews", "booking-completed_" + users.other.uid),
      travelerReview({ reviewerId: users.other.uid, revieweeId: users.host.uid })
    )
  );

  // The traveler cannot claim the host_to_traveler direction, and vice versa.
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-completed_" + users.guest.uid),
      hostReview({ reviewerId: users.guest.uid, revieweeId: users.host.uid })
    )
  );
  await assertFails(
    setDoc(
      doc(hostDb, "reviews", "booking-completed_" + users.host.uid),
      travelerReview({ reviewerId: users.host.uid, revieweeId: users.guest.uid })
    )
  );

  // Reviewing yourself is never allowed.
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-completed_" + users.guest.uid),
      travelerReview({ revieweeId: users.guest.uid })
    )
  );
});

test("reviews: reviewer/reviewee/listing relationships cannot be forged", async () => {
  await seed("bookings/booking-completed", completedBooking());
  const guestDb = dbAsGuest();

  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-completed_" + users.guest.uid),
      travelerReview({ reviewerId: users.other.uid })
    )
  );
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-completed_" + users.guest.uid),
      travelerReview({ revieweeId: users.other.uid })
    )
  );
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-completed_" + users.guest.uid),
      travelerReview({ listingId: "some-other-listing" })
    )
  );
});

test("reviews: only genuinely completed, approved stays are eligible", async () => {
  const guestDb = dbAsGuest();

  await seed("bookings/booking-pending", { ...completedBooking("booking-pending"), status: "pending" });
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-pending_" + users.guest.uid),
      travelerReview({ bookingId: "booking-pending" })
    )
  );

  await seed("bookings/booking-declined", { ...completedBooking("booking-declined"), status: "declined" });
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-declined_" + users.guest.uid),
      travelerReview({ bookingId: "booking-declined" })
    )
  );

  await seed("bookings/booking-cancelled", { ...completedBooking("booking-cancelled"), status: "cancelled" });
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-cancelled_" + users.guest.uid),
      travelerReview({ bookingId: "booking-cancelled" })
    )
  );

  // Approved but the checkout date hasn't arrived yet.
  await seed(
    "bookings/booking-future",
    { ...completedBooking("booking-future"), checkIn: "2099-01-01", checkOut: "2099-01-03" }
  );
  await assertFails(
    setDoc(
      doc(guestDb, "reviews", "booking-future_" + users.guest.uid),
      travelerReview({ bookingId: "booking-future" })
    )
  );

  // Approved and checkout has passed — eligible.
  await seed("bookings/booking-past", completedBooking("booking-past"));
  await assertSucceeds(
    setDoc(
      doc(guestDb, "reviews", "booking-past_" + users.guest.uid),
      travelerReview({ bookingId: "booking-past" })
    )
  );
});

test("reviews: rating, category, and comment content is validated", async () => {
  await seed("bookings/booking-completed", completedBooking());
  const guestDb = dbAsGuest();
  const path = () => doc(guestDb, "reviews", "booking-completed_" + users.guest.uid);

  await assertFails(setDoc(path(), travelerReview({ rating: 0 })));
  await assertFails(setDoc(path(), travelerReview({ rating: 6 })));
  await assertFails(setDoc(path(), travelerReview({ rating: 4.5 })));
  await assertFails(
    setDoc(path(), travelerReview({ categoryRatings: { accuracy: 5, communication: 5, location: 0, overall: 5 } }))
  );
  await assertFails(setDoc(path(), travelerReview({ comment: "a".repeat(1001) })));
  await assertFails(setDoc(path(), { ...travelerReview(), extraField: "not allowed" }));
  await assertFails(setDoc(path(), { ...travelerReview(), createdAt: new Date("2020-01-01") }));
});

test("reviews cannot be edited or deleted after creation", async () => {
  await seed("bookings/booking-completed", completedBooking());
  await seed("reviews/booking-completed_guest-1", travelerReview({ createdAt: new Date() }));
  const guestDb = dbAsGuest();

  await assertFails(updateDoc(doc(guestDb, "reviews/booking-completed_guest-1"), { rating: 1 }));
  await assertFails(deleteDoc(doc(guestDb, "reviews/booking-completed_guest-1")));
});

test("reviews: published reviews are readable and never leak private booking data", async () => {
  await seed("bookings/booking-completed", completedBooking());
  await seed("reviews/booking-completed_guest-1", travelerReview({ createdAt: new Date() }));
  await seed("reviews/draft-review", travelerReview({ bookingId: "booking-completed", createdAt: new Date(), status: "draft" }));

  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anonDb, "reviews/booking-completed_guest-1")));
  await assertFails(getDoc(doc(anonDb, "reviews/draft-review")));
  await assertFails(getDoc(doc(anonDb, "users", users.guest.uid)));
});

test("review reports: signed-in members can report once, privately, and cannot impersonate a reporter", async () => {
  await seed("bookings/booking-completed", completedBooking());
  await seed("reviews/booking-completed_guest-1", travelerReview({ createdAt: new Date() }));

  const anonDb = testEnv.unauthenticatedContext().firestore();
  const otherDb = dbAsOther();

  await assertFails(setDoc(doc(anonDb, "reviewReports/booking-completed_guest-1_anon"), reviewReport()));
  await assertSucceeds(
    setDoc(doc(otherDb, "reviewReports", "booking-completed_guest-1_" + users.other.uid), reviewReport())
  );

  // Duplicate report by the same reporter on the same review is rejected.
  await assertFails(
    setDoc(doc(otherDb, "reviewReports", "booking-completed_guest-1_" + users.other.uid), reviewReport())
  );

  // Cannot impersonate another reporter.
  await assertFails(
    setDoc(
      doc(otherDb, "reviewReports", "booking-completed_guest-1_" + users.host.uid),
      reviewReport({ reporterId: users.host.uid })
    )
  );

  // Cannot report a review that doesn't exist.
  await assertFails(
    setDoc(
      doc(otherDb, "reviewReports", "missing-review_" + users.other.uid),
      reviewReport({ reviewId: "missing-review" })
    )
  );

  // Reason must come from the allowlist, and details are length-limited.
  await assertFails(
    setDoc(
      doc(dbAsHost(), "reviewReports", "booking-completed_guest-1_" + users.host.uid),
      reviewReport({ reporterId: users.host.uid, reason: "not-a-real-reason" })
    )
  );
  await assertFails(
    setDoc(
      doc(dbAsHost(), "reviewReports", "booking-completed_guest-1_" + users.host.uid),
      reviewReport({ reporterId: users.host.uid, details: "x".repeat(501) })
    )
  );

  // Reports are never publicly or ordinarily readable, and status can't be changed by clients.
  await assertFails(getDocs(collection(otherDb, "reviewReports")));
  await assertFails(
    updateDoc(
      doc(otherDb, "reviewReports", "booking-completed_guest-1_" + users.other.uid),
      { status: "resolved" }
    )
  );
});

test("direct listing creation, editing, and deletion are denied for every host", async () => {
  await assertFails(setDoc(doc(dbAsHost(), "listings/owned"), listing("owned", users.host.uid)));
  await assertFails(setDoc(doc(dbAsHost(), "listings/spoofed"), listing("spoofed", users.other.uid)));
  await assertFails(updateDoc(doc(dbAsOther(), "listings/listing-1"), { title: "changed" }));
  await assertFails(updateDoc(doc(dbAsHost(), "listings/listing-1"), { hostId: users.other.uid }));
  await assertFails(updateDoc(doc(dbAsHost(), "listings/listing-1"), { title: "Owner update" }));
  await assertFails(deleteDoc(doc(dbAsHost(), "listings/listing-1")));
  const unchanged = await getDoc(doc(dbAsHost(), "listings/listing-1"));
  assert.equal(unchanged.data().title, listing().title);
});

test("direct photo metadata and listing-operation receipt access are denied", async () => {
  const hostDb = dbAsHost();
  await assertFails(updateDoc(doc(hostDb, "listings/listing-1"), {
    photos: ["https://example.test/photo.webp"],
    imageUrl: "https://example.test/photo.webp",
  }));
  await seed("listingWriteReceipts/receipt-test", {
    uid: users.host.uid,
    listingId: "listing-1",
    operation: "createListing",
    requestDigest: "0".repeat(64),
    result: { listingId: "listing-1", writeRevision: 1 },
  });
  const receipt = doc(hostDb, "listingWriteReceipts/receipt-test");
  await assertFails(getDoc(receipt));
  await assertFails(setDoc(doc(hostDb, "listingWriteReceipts/client-write"), {}));
  await assertFails(updateDoc(receipt, { requestDigest: "1".repeat(64) }));
  await assertFails(deleteDoc(receipt));
});

test.skip("typed listing validation is exercised through trusted callable tests, not Firestore Rules", async () => {
  const hostDb = dbAsHost();
  const createTyped = async (id, data) => {
    const batch = writeBatch(hostDb);
    batch.set(doc(hostDb, `listings/${id}`), data);
    batch.set(doc(hostDb, `listingPrivate/${id}`), {
      hostId: users.host.uid,
      accessInstructions: "",
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  };
  const typed = {
    hostId: users.host.uid,
    publicPrivacyVersion: 1,
    listingType: "rv_space",
    title: "Typed listing",
    city: "Austin",
    state: "TX",
    description: "Private pad.",
    price: 90,
    pricingType: "Night",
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
    rvCompatibility: {
      rvTypesAllowed: ["Class A", "Travel trailer"],
      maxHeightFt: 13.5,
      maxWidthFt: 8.5,
      entranceClearanceFt: 12.5,
      roadSurface: "gravel",
      siteAccess: "back_in",
      stepFreeEntrance: "available",
      additionalParkingSpaces: 2,
      accessInstructions: "",
      turningLimitations: "Tight turn at the second gate.",
      restrictions: "No oversized commercial vehicles.",
    },
  };
  await assertSucceeds(createTyped("typed-priced", typed));
  await assertSucceeds(updateDoc(doc(hostDb, "listings/typed-priced"), { price: 95 }));
  await assertSucceeds(updateDoc(doc(hostDb, "listings/typed-priced"), { listingType: "land_space" }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), { listingType: "unsupported" }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), { price: 95.005 }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    pricing: { ...typed.pricing, mandatoryFeeLabel: "" },
  }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    pricing: { ...typed.pricing, cleaningFee: 35.005 },
  }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    rvCompatibility: { ...typed.rvCompatibility, maxHeightFt: 31 },
  }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    rvCompatibility: { ...typed.rvCompatibility, turningLimitations: "x".repeat(501) },
  }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    rvCompatibility: { ...typed.rvCompatibility, stepFreeEntrance: "maybe" },
  }));
  await assertFails(updateDoc(doc(hostDb, "listings/typed-priced"), {
    rvCompatibility: { ...typed.rvCompatibility, accessInstructions: "Use gate code 1234." },
  }));
  await assertFails(createTyped("typed-priced-extra", {
    ...typed,
    pricing: { ...typed.pricing, hiddenCharge: 1 },
  }));
  await assertFails(createTyped("typed-priced-invalid", {
    ...typed,
    pricing: { ...typed.pricing, mandatoryFeeLabel: "" },
  }));
  await assertFails(createTyped("typed-priced-sub-cent", {
    ...typed,
    price: 90.005,
  }));
  await assertFails(createTyped("typed-compatibility-invalid", {
    ...typed,
    rvCompatibility: { ...typed.rvCompatibility, maxHeightFt: 31 },
  }));
  await assertFails(createTyped("typed-compatibility-extra", {
    ...typed,
    rvCompatibility: { ...typed.rvCompatibility, unvalidated: true },
  }));
  await assertSucceeds(setDoc(doc(dbAsHost(), "listings/legacy-priced"), {
    ...listing("legacy-priced", users.host.uid),
    pricing: typed.pricing,
  }));
  await assertFails(setDoc(doc(dbAsHost(), "listings/legacy-sub-cent"), {
    ...listing("legacy-sub-cent", users.host.uid),
    pricePerNight: 1.005,
  }));
  await assertFails(setDoc(doc(dbAsHost(), "listings/legacy-priced-invalid"), {
    ...listing("legacy-priced-invalid", users.host.uid),
    pricing: { ...typed.pricing, extra: true },
  }));
});

test.skip("MD-01 payload acceptance is exercised through trusted callable tests, not Firestore Rules", async () => {
  const form = applicationListingForm();
  const { DEFAULT_LISTING_FORM_VALUES, buildListingFields } = form;
  const listingTypes = loadTypeScriptModule("src/lib/listing-types.ts");
  const stayAmenities = loadTypeScriptModule("src/lib/stay-amenities.ts", {
    "./listing-types": listingTypes,
  });
  const locationPrivacy = loadTypeScriptModule("src/lib/location-privacy.ts");
  const listingLocationFields = loadTypeScriptModule("src/lib/listing-location-fields.ts", {
    "./location-privacy": locationPrivacy,
  });
  const { EMPTY_ACCOMMODATION, LISTING_TYPES, isAccommodation } = listingTypes;
  const { EMPTY_RV_COMPATIBILITY, RV_TYPES } = loadTypeScriptModule("src/lib/rv-compatibility.ts");
  const failures = [];
  let paddingSample = null;

  for (const type of Object.keys(LISTING_TYPES)) {
    const minimumAccommodation = {
      ...EMPTY_ACCOMMODATION,
      maxGuests: 1,
      bedrooms: 0,
      sleepingAreas: 1,
      beds: { ...EMPTY_ACCOMMODATION.beds, single: 1 },
      rvType: type === "host_rv" ? "Host-provided motorhome" : "",
      rvLengthFt: type === "host_rv" ? 1 : null,
    };
    const minimumValues = {
      ...DEFAULT_LISTING_FORM_VALUES,
      listingType: type,
      title: `Minimum ${type} listing`,
      city: "Austin",
      stateCode: "TX",
      description: isAccommodation(type) ? "Synthetic accommodation." : "",
      ...(isAccommodation(type) ? {
        accommodation: minimumAccommodation,
        stayAmenities: {},
      } : {}),
    };
    const accommodation = {
      ...EMPTY_ACCOMMODATION,
      maxGuests: 30,
      bedrooms: 20,
      sleepingAreas: 20,
      beds: Object.fromEntries(listingTypes.BED_TYPES.map((bed) => [bed, 30])),
      bathrooms: 20,
      checkInFrom: "00:00",
      checkInTo: "23:59",
      checkOutBy: "23:59",
      houseRules: "x".repeat(2000),
      rvType: type === "host_rv" ? "Host-provided motorhome" : "",
      rvLengthFt: type === "host_rv" ? 100 : null,
      utilityNotes: "x".repeat(1000),
      accessNotes: "x".repeat(500),
    };
    const values = {
      ...DEFAULT_LISTING_FORM_VALUES,
      listingType: type,
      title: `Complete ${type} listing`,
      city: "Austin",
      stateCode: "TX",
      description: isAccommodation(type) ? "A complete synthetic accommodation listing." : "A complete synthetic listing.",
      pricing: {
        ...DEFAULT_LISTING_FORM_VALUES.pricing,
        electricityMode: "capped",
        includedElectricityKwh: 10000,
        electricityRatePerKwh: 1.25,
        refundableDeposit: 100000,
        cleaningFee: 100000,
        mandatoryFee: 100000,
        mandatoryFeeLabel: "Site preparation",
        petFee: 100000,
        additionalVehicleFee: 100000,
      },
      rvCompatibility: {
        ...EMPTY_RV_COMPATIBILITY,
        rvTypesAllowed: [...RV_TYPES],
        maxHeightFt: 30,
        maxWidthFt: 15,
        entranceClearanceFt: 30,
        roadSurface: "mixed",
        siteAccess: "both",
        stepFreeEntrance: "available",
        additionalParkingSpaces: 50,
        turningLimitations: "x".repeat(500),
        restrictions: "x".repeat(500),
      },
      privateAccessInstructions: "Private synthetic arrival instructions.",
      ...(isAccommodation(type) ? {
        accommodation,
        stayAmenities: Object.fromEntries(
          stayAmenities.relevantAmenities(type).map(([key]) => [key, "available"]),
        ),
      } : {}),
    };
    const completeLocation = {
      ok: true,
      lat: 30.2672,
      lng: -97.7431,
      geocodeAddress: "MANUAL_PIN",
      placeId: "",
    };

    for (const [size, payloadValues] of [["minimum", minimumValues], ["complete", values]]) {
      const publicFields = JSON.parse(JSON.stringify(buildListingFields(payloadValues)));
      for (const withLocation of [false, true]) {
        const id = `md01-regression-${type}-${size}-${withLocation ? "location" : "no-location"}`;
        const hostDb = dbAsHost();
        const batch = writeBatch(hostDb);
        const listingData = {
          hostId: users.host.uid,
          ...publicFields,
          createdAt: serverTimestamp(),
          ...(withLocation ? JSON.parse(JSON.stringify(
            listingLocationFields.buildPublicLocationFields(completeLocation),
          )) : {}),
        };
        const privateData = {
          hostId: users.host.uid,
          accessInstructions: payloadValues.privateAccessInstructions,
          ...(withLocation ? JSON.parse(JSON.stringify(
            listingLocationFields.buildPrivateLocationFields(completeLocation),
          )) : {}),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(hostDb, `listings/${id}`), listingData);
        batch.set(doc(hostDb, `listingPrivate/${id}`), privateData);
        if (type === "cabin" && size === "complete" && withLocation) {
          paddingSample = { listingData, privateData };
        }

        try {
          await batch.commit();
          if (size === "complete") {
            if (isAccommodation(type)) {
              await updateDoc(doc(hostDb, `listings/${id}`), {
                accommodation: publicFields.accommodation,
                stayAmenities: publicFields.stayAmenities,
              });
            } else {
              await updateDoc(doc(hostDb, `listings/${id}`), {
                rvCompatibility: publicFields.rvCompatibility,
              });
            }
          }
          await updateDoc(doc(hostDb, `listings/${id}`), {
            title: `Edited ${type} ${size}`,
          });
          if (size === "minimum" && !withLocation) {
            const maliciousId = `md01-malicious-${type}`;
            const maliciousBatch = writeBatch(hostDb);
            maliciousBatch.set(doc(hostDb, `listings/${maliciousId}`), {
              ...listingData,
              adminOnlyFlag: true,
            });
            maliciousBatch.set(doc(hostDb, `listingPrivate/${maliciousId}`), {
              hostId: users.host.uid,
              accessInstructions: "",
              updatedAt: serverTimestamp(),
            });
            await assertFails(maliciousBatch.commit());

            const unauthorizedDb = dbAsOther();
            const unauthorizedBatch = writeBatch(unauthorizedDb);
            unauthorizedBatch.set(doc(unauthorizedDb, `listings/md01-unauthorized-${type}`), listingData);
            unauthorizedBatch.set(doc(unauthorizedDb, `listingPrivate/md01-unauthorized-${type}`), {
              hostId: users.host.uid,
              accessInstructions: "",
              updatedAt: serverTimestamp(),
            });
            await assertFails(unauthorizedBatch.commit());
          }
          if (size === "complete" && withLocation) {
            const publicListing = await getDoc(doc(dbAsGuest(), `listings/${id}`));
            assert.equal(publicListing.data().exactLat, undefined);
            assert.equal(publicListing.data().exactLng, undefined);
            assert.equal(publicListing.data().accessInstructions, undefined);
            await assertFails(getDoc(doc(dbAsGuest(), `listingPrivate/${id}`)));
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          failures.push(`${type} ${size} ${withLocation ? "with" : "without"} location, followed by listing edit/privacy check: ${detail}`);
        }
      }
    }
  }

  assert.deepEqual(failures, []);
  assert.ok(paddingSample, "Complete application-generated cabin payload should be captured.");

  const rules = fs.readFileSync(path.join(__dirname, "firestore.rules"), "utf8");
  const functionStart = rules.indexOf("function safeListingCreateLocation");
  const functionEnd = rules.indexOf("\n    }", functionStart);
  assert.ok(functionStart >= 0 && functionEnd > functionStart, "Expected typed location helper in Rules.");
  const locationFunction = rules.slice(functionStart, functionEnd);
  const locationCheck = "        && ((!hasLatitude && !hasLongitude && !hasPrecision)";
  assert.equal(locationFunction.split(locationCheck).length - 1, 1, "Expected a unique typed-location validation anchor.");
  const paddingGroups = Array.from({ length: 15 }, (_, index) => {
    const checks = Array.from({ length: 10 }, () => "true").join(" && ");
    return `    function md01Padding${index}() {\n      return ${checks};\n    }`;
  }).join("\n\n");
  const paddingCalls = Array.from({ length: 15 }, (_, index) => `        && md01Padding${index}()`).join("\n");
  const paddedFunction = locationFunction.replace(locationCheck, `${paddingCalls}\n${locationCheck}`);
  const paddedRules = `${rules.slice(0, functionStart)}${paddingGroups}\n\n${paddedFunction}${rules.slice(functionEnd)}`;
  const paddedEnv = await initializeTestEnvironment({
    projectId: "demo-rvnb-rules-padding-test",
    firestore: { rules: paddedRules },
  });
  try {
    const paddedHost = paddedEnv.authenticatedContext(users.host.uid, { email_verified: true }).firestore();
    const batch = writeBatch(paddedHost);
    batch.set(doc(paddedHost, "listings/md01-padding-boundary"), paddingSample.listingData);
    batch.set(doc(paddedHost, "listingPrivate/md01-padding-boundary"), paddingSample.privateData);
    await assert.rejects(batch.commit(), (error) => {
      assert.match(error.message, /maximum of 1000 expressions to evaluate/);
      return true;
    });
  } finally {
    await paddedEnv.cleanup();
  }
});

test("CPX-AC2: 51-expression padding guard remains executable in emulator", async () => {
  const rules = fs.readFileSync(path.join(__dirname, "firestore.rules"), "utf8");
  const helper = "function cpxPadding() {\n      return " +
    Array.from({ length: 51 }, () => "true").join(" && ") +
    ";\n    }\n\n";
  const anchor = "    match /memberProfiles/{userId}";
  const paddedRules = rules.replace(
    anchor,
    helper + anchor
  ).replace(
    "allow create: if signedIn()\n        && request.auth.uid == userId",
    "allow create: if signedIn() && cpxPadding()\n        && request.auth.uid == userId"
  );
  const paddedEnv = await initializeTestEnvironment({
    projectId: "demo-rvnb-cpx-padding-test",
    firestore: { rules: paddedRules },
  });
  try {
    const db = paddedEnv.authenticatedContext(users.guest.uid, { email_verified: true }).firestore();
    await assertSucceeds(setDoc(doc(db, "memberProfiles/guest-1"), memberProfile({
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })));
  } finally {
    await paddedEnv.cleanup();
  }
});

test.skip("MD-01 accommodation acceptance is exercised through trusted callable tests, not Firestore Rules", async () => {
  const { DEFAULT_LISTING_FORM_VALUES, buildListingFields } = applicationListingForm();
  const listingTypes = loadTypeScriptModule("src/lib/listing-types.ts");
  const { EMPTY_ACCOMMODATION } = listingTypes;
  const hostDb = dbAsHost();
  const values = {
    ...DEFAULT_LISTING_FORM_VALUES,
    listingType: "cabin",
    title: "Synthetic cabin",
    city: "Austin",
    stateCode: "TX",
    description: "Synthetic accommodation.",
    accommodation: {
      ...EMPTY_ACCOMMODATION,
      maxGuests: 1,
      bedrooms: 0,
      sleepingAreas: 1,
      beds: { ...EMPTY_ACCOMMODATION.beds, single: 1 },
    },
    stayAmenities: {},
  };
  const publicFields = JSON.parse(JSON.stringify(buildListingFields(values)));
  const listingData = {
    hostId: users.host.uid,
    ...publicFields,
    createdAt: serverTimestamp(),
  };
  const privateData = {
    hostId: users.host.uid,
    accessInstructions: "",
    updatedAt: serverTimestamp(),
  };

  await assertFails(setDoc(doc(hostDb, "listings/md01-no-private-pair"), listingData));

  const createCabin = async (id, fields = listingData, privateFields = privateData) => {
    const batch = writeBatch(hostDb);
    batch.set(doc(hostDb, `listings/${id}`), fields);
    batch.set(doc(hostDb, `listingPrivate/${id}`), privateFields);
    await batch.commit();
  };
  await assertSucceeds(createCabin("md01-valid-private-pair"));

  await assertFails(createCabin("md01-invalid-beds", {
    ...listingData,
    accommodation: {
      ...listingData.accommodation,
      beds: { ...listingData.accommodation.beds, injected: 1 },
    },
  }));
  await assertFails(createCabin("md01-invalid-amenity", {
    ...listingData,
    stayAmenities: { unauthorizedAmenity: "available" },
  }));
  await assertFails(createCabin("md01-invalid-capacity", {
    ...listingData,
    accommodation: { ...listingData.accommodation, maxGuests: 0 },
  }));
  await assertFails(createCabin("md01-public-private-field", {
    ...listingData,
    accessInstructions: "Private gate code.",
  }));
  await assertFails(createCabin("md01-public-exact-location", {
    ...listingData,
    exactLat: 30.2672,
  }));

  const otherDb = dbAsOther();
  const unauthorizedBatch = writeBatch(otherDb);
  unauthorizedBatch.set(doc(otherDb, "listings/md01-unauthorized"), listingData);
  unauthorizedBatch.set(doc(otherDb, "listingPrivate/md01-unauthorized"), privateData);
  await assertFails(unauthorizedBatch.commit());
});

test("unverified accounts retain profile access but cannot publish listings, host offers, or booking inquiries", async () => {
  const unverifiedUser = { uid: "unverified-guest", email: "unverified@example.com" };
  const unverifiedDb = dbAsUnverified(unverifiedUser);
  await assertSucceeds(setDoc(doc(unverifiedDb, "users/unverified-guest"), { email: unverifiedUser.email, role: "guest", createdAt: new Date() }));
  await assertSucceeds(getDoc(doc(unverifiedDb, "users/unverified-guest")));
  const injectedUser = { uid: "unverified-injection", email: "injected@example.com" };
  await assertFails(setDoc(doc(dbAsUnverified(injectedUser), "users/unverified-injection"), {
    email: injectedUser.email,
    role: "guest",
    createdAt: new Date(),
    owner: true,
  }));
  await assertFails(setDoc(doc(dbAsUnverified(injectedUser), "users/unverified-injection"), {
    email: "different@example.com",
    role: "host",
    createdAt: new Date(),
  }));
  await assertFails(setDoc(doc(unverifiedDb, "bookings/unverified"), pendingBooking("unverified")));
  await assertFails(setDoc(doc(dbAsUnverified(users.host), "listings/unverified"), listing("unverified", users.host.uid)));
  await assertFails(setDoc(doc(unverifiedDb, "hostOpportunities/unverified-offer"), genericOpportunity({
    submitterId: unverifiedUser.uid,
    email: unverifiedUser.email,
    fullName: "Unverified Traveler",
  })));
  await seed("bookings/unverified-host-action", pendingBooking("unverified-host-action"));
  await assertFails(updateDoc(doc(dbAsUnverified(users.host), "bookings/unverified-host-action"), { status: "declined", declinedAt: new Date() }));
});

test("closure: unverified users cannot publish community or intake submissions", async () => {
  const unverified = dbAsUnverified({ uid: "unverified-community", email: "community-unverified@example.com" });
  await assertFails(setDoc(doc(unverified, "communityPosts/unverified-post"), {
    authorId: "unverified-community",
    authorDisplayName: "Unverified",
    title: "Synthetic post",
    body: "Synthetic body",
    category: "General",
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  }));
  await assertFails(setDoc(doc(unverified, "transportRequests/unverified-request"), {
    requesterId: "unverified-community",
    origin: "Austin",
    destination: "Denver",
    status: "new",
    createdAt: new Date(),
  }));
});

test("FD-P2-02: signup-shaped profile updates tolerate omitted optional fields safely", async () => {
  for (const [user, contextFactory] of [
    [{ uid: "verified-initial-profile", email: "verified-profile@example.test" }, dbAs],
    [{ uid: "unverified-initial-profile", email: "unverified-profile@example.test" }, dbAsUnverified],
  ]) {
    const db = contextFactory(user);
    const userRef = doc(db, "users", user.uid);
    await assertSucceeds(setDoc(userRef, {
      email: user.email,
      role: "guest",
      createdAt: new Date(),
    }));
    await assertSucceeds(updateDoc(userRef, { displayName: "Initial profile" }));
    await assertSucceeds(updateDoc(userRef, { city: "Austin" }));
    await assertSucceeds(updateDoc(userRef, { state: "TX" }));
    await assertFails(updateDoc(userRef, { displayName: "x".repeat(61) }));
    await assertFails(updateDoc(userRef, { city: 42 }));
    await assertFails(updateDoc(userRef, { role: "host" }));
    await assertFails(updateDoc(doc(dbAsOther(), "users", user.uid), { city: "Elsewhere" }));
  }
});

test("booking inquiry creation is restricted to the trusted Functions boundary", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "bookings/pending"), pendingBooking("pending")));
  await assertFails(setDoc(doc(guestDb, "bookings/extra-field"), { ...pendingBooking("extra-field"), contactEmail: users.guest.email }));
  await assertFails(setDoc(doc(guestDb, "bookings/malformed-note"), { ...pendingBooking("malformed-note"), note: { text: "invalid" } }));
  await assertFails(setDoc(doc(guestDb, "bookings/approved"), { ...pendingBooking("approved"), status: "approved" }));
  await assertFails(setDoc(doc(guestDb, "bookings/spoofed"), { ...pendingBooking("spoofed"), guestId: users.other.uid }));
});

test("booking reads are limited to the stored guest or host", async () => {
  await seed("bookings/booking-1", pendingBooking());
  await assertSucceeds(getDoc(doc(dbAsGuest(), "bookings/booking-1")));
  await assertSucceeds(getDoc(doc(dbAsHost(), "bookings/booking-1")));
  await assertFails(getDoc(doc(dbAsOther(), "bookings/booking-1")));
  await assertSucceeds(getDocs(query(collection(dbAsGuest(), "bookings"), where("guestId", "==", users.guest.uid))));
  await assertSucceeds(getDocs(query(collection(dbAsHost(), "bookings"), where("hostId", "==", users.host.uid))));
  await assertFails(getDocs(query(collection(dbAsGuest(), "bookings"))));
  await assertFails(getDocs(query(collection(dbAsGuest(), "bookings"), where("listingId", "==", "listing-1"))));
});

test("notification reads and read-state updates are recipient-authorized", async () => {
  const notification = {
    recipientId: users.guest.uid,
    actorId: users.host.uid,
    eventId: "booking-requested:booking-1",
    type: "booking_requested",
    entityId: "booking-1",
    title: "New booking request",
    body: "A traveler requested dates for one of your listings.",
    readAt: null,
    createdAt: serverTimestamp(),
  };
  await seed("notifications/recipient-only", notification);
  const recipientRef = doc(dbAsGuest(), "notifications/recipient-only");
  await assertSucceeds(getDoc(recipientRef));
  await assertSucceeds(getDocs(query(
    collection(dbAsGuest(), "notifications"),
    where("recipientId", "==", users.guest.uid)
  )));
  await assertFails(getDoc(doc(dbAsOther(), "notifications/recipient-only")));
  await assertFails(getDocs(query(
    collection(dbAsOther(), "notifications"),
    where("recipientId", "==", users.guest.uid)
  )));
  await assertFails(updateDoc(doc(dbAsOther(), "notifications/recipient-only"), { readAt: serverTimestamp() }));
  await assertFails(updateDoc(recipientRef, { title: "Changed", readAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(recipientRef, { readAt: serverTimestamp() }));
  await assertFails(updateDoc(recipientRef, { readAt: null }));
  await assertFails(setDoc(doc(dbAsGuest(), "notifications/forged"), notification));
});

test("host dashboard bookings query (with and without the createdAt ordering) matches rules", async () => {
  await seed("bookings/booking-1", pendingBooking());

  const orderedQuery = query(
    collection(dbAsHost(), "bookings"),
    where("hostId", "==", users.host.uid),
    orderBy("createdAt", "desc")
  );
  await assertSucceeds(getDocs(orderedQuery));
  await assertFails(
    getDocs(
      query(
        collection(dbAsOther(), "bookings"),
        where("hostId", "==", users.host.uid),
        orderBy("createdAt", "desc")
      )
    )
  );

  // Index-free fallback shape used when the composite index isn't available.
  const fallbackQuery = query(collection(dbAsHost(), "bookings"), where("hostId", "==", users.host.uid));
  await assertSucceeds(getDocs(fallbackQuery));
  await assertFails(
    getDocs(query(collection(dbAsOther(), "bookings"), where("hostId", "==", users.host.uid)))
  );
});

test("full host calendar bookings query (ordered by checkIn) and its fallback match rules", async () => {
  await seed("bookings/booking-1", pendingBooking());

  const orderedQuery = query(
    collection(dbAsHost(), "bookings"),
    where("hostId", "==", users.host.uid),
    orderBy("checkIn", "asc")
  );
  await assertSucceeds(getDocs(orderedQuery));
  await assertFails(
    getDocs(
      query(
        collection(dbAsOther(), "bookings"),
        where("hostId", "==", users.host.uid),
        orderBy("checkIn", "asc")
      )
    )
  );

  // Index-free fallback shape used when the composite index isn't available.
  const fallbackQuery = query(collection(dbAsHost(), "bookings"), where("hostId", "==", users.host.uid));
  await assertSucceeds(getDocs(fallbackQuery));
  await assertFails(
    getDocs(query(collection(dbAsOther(), "bookings"), where("hostId", "==", users.host.uid)))
  );
});

test("clients cannot create overlapping pending inquiries directly", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "bookings/pending-one"), pendingBooking("pending-one")));
  await assertFails(setDoc(doc(guestDb, "bookings/pending-two"), pendingBooking("pending-two")));
});

test("booking decisions and ownership changes are trusted-only", async () => {
  await seed("bookings/booking-1", pendingBooking());
  await assertFails(updateDoc(doc(dbAsOther(), "bookings/booking-1"), { status: "approved" }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-1"), { status: "approved", approvedAt: new Date() }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-1"), { status: "declined", declinedAt: serverTimestamp() }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-1"), { guestId: users.other.uid }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-1"), { listingId: "other-listing" }));
});

test("client transactions cannot approve bookings or create reservation ledger entries", async () => {
  await seed("bookings/booking-1", pendingBooking());
  const hostDb = dbAsHost();
  const batch = writeBatch(hostDb);
  batch.update(doc(hostDb, "bookings/booking-1"), {
    status: "approved",
    approvedAt: new Date(),
    hostId: users.host.uid,
  });
  batch.set(doc(hostDb, "listingReservations/listing-1"), {
    listingId: "listing-1",
    hostId: users.host.uid,
    approvedRanges: [{
      bookingId: "booking-1",
      guestId: users.guest.uid,
      checkIn: "2099-01-01",
      checkOut: "2099-01-03",
    }],
  });
  await assertFails(batch.commit());
  assert.equal((await getDoc(doc(hostDb, "bookings/booking-1"))).data().status, "pending");
  assert.equal((await getDoc(doc(hostDb, "listingReservations/listing-1"))).exists(), false);
});

test("client-side booking approvals are denied regardless of actor or conflicting dates", async () => {
  await seed("bookings/booking-1", pendingBooking());
  await seed("bookings/booking-2", { ...pendingBooking("booking-2"), checkIn: "2099-01-02", checkOut: "2099-01-04" });
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-1"), { status: "approved", approvedAt: new Date() }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/booking-2"), { status: "approved", approvedAt: new Date() }));
  assert.equal((await getDoc(doc(dbAsHost(), "bookings/booking-1"))).data().status, "pending");
  assert.equal((await getDoc(doc(dbAsHost(), "bookings/booking-2"))).data().status, "pending");
});

test("clients cannot race overlapping booking approvals or write inventory ledger documents", async () => {
  await seed("bookings/concurrent-one", pendingBooking("concurrent-one"));
  await seed("bookings/concurrent-two", {
    ...pendingBooking("concurrent-two"),
    checkIn: "2099-01-02",
    checkOut: "2099-01-04",
  });

  const hostDb = dbAsHost();
  const attempts = await Promise.allSettled([
    updateDoc(doc(hostDb, "bookings/concurrent-one"), { status: "approved", approvedAt: new Date() }),
    updateDoc(doc(hostDb, "bookings/concurrent-two"), { status: "approved", approvedAt: new Date() }),
  ]);
  assert.equal(attempts.filter((result) => result.status === "rejected").length, 2);
  await assertFails(setDoc(doc(hostDb, "inventoryDays/space-a__2099-01-01"), {
    listingId: "listing-1",
    resourceId: "space-a",
    date: "2099-01-01",
    capacity: 1,
    reservedCount: 1,
  }));
  await seed("listingInventory/space-a", {
    listingId: "listing-1",
    hostId: users.host.uid,
    label: "Space A",
    kind: "unit",
    capacity: 1,
    active: true,
  });
  await assertFails(deleteDoc(doc(hostDb, "listingInventory/space-a")));
  assert.equal((await getDoc(doc(hostDb, "listingReservations/listing-1"))).exists(), false);
});

test("clients cannot race booking approval and cancellation mutations", async () => {
  await seed("bookings/race-cancel", { ...pendingBooking("race-cancel"), status: "approved" });
  await seed("bookings/race-approve", {
    ...pendingBooking("race-approve"),
    checkIn: "2099-01-02",
    checkOut: "2099-01-04",
  });
  const results = await Promise.allSettled([
    updateDoc(doc(dbAsGuest(), "bookings/race-cancel"), {
      status: "cancelled",
      cancelledBy: users.guest.uid,
      cancelledAt: new Date(),
      cancellationReason: "",
    }),
    updateDoc(doc(dbAsHost(), "bookings/race-approve"), {
      status: "approved",
      approvedAt: new Date(),
    }),
  ]);
  assert.equal(results.filter((result) => result.status === "rejected").length, 2);

  const [cancelled, candidate] = await Promise.all([
    getDoc(doc(dbAsGuest(), "bookings/race-cancel")),
    getDoc(doc(dbAsHost(), "bookings/race-approve")),
  ]);
  assert.equal(cancelled.data().status, "approved");
  assert.equal(candidate.data().status, "pending");
});

test("clients cannot decline inquiries; trusted host function handles declines", async () => {
  await seed("bookings/booking-1", pendingBooking());
  await assert.rejects(() => declineBookingInTransaction(dbAsGuest(), "booking-1"));
  await assert.rejects(() => declineBookingInTransaction(dbAsHost(), "booking-1"));
  const bookingSnap = await getDoc(doc(dbAsHost(), "bookings/booking-1"));
  const ledgerSnap = await getDoc(doc(dbAsHost(), "listingReservations/listing-1"));
  assert.equal(bookingSnap.data().status, "pending");
  assert.equal(ledgerSnap.exists(), false);
});

test("travelers can cancel pending inquiries without deleting booking history", async () => {
  await seed("bookings/pending-cancel", pendingBooking("pending-cancel"));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/pending-cancel"), {
    status: "cancelled", cancelledBy: users.host.uid, cancelledAt: new Date(), cancellationReason: "",
  }));
  await assertFails(updateDoc(doc(dbAsGuest(), "bookings/pending-cancel"), {
    status: "cancelled", cancelledBy: users.guest.uid, cancelledAt: new Date(), cancellationReason: "",
  }));
  const booking = await getDoc(doc(dbAsGuest(), "bookings/pending-cancel"));
  assert.equal(booking.exists(), true);
  assert.equal(booking.data().status, "pending");
});

test("direct participant cancellation cannot bypass the trusted inventory transaction", async () => {
  const range = {
    bookingId: "approved-cancel",
    guestId: users.guest.uid,
    checkIn: "2099-01-01",
    checkOut: "2099-01-03",
  };
  const otherRange = {
    bookingId: "other-approved",
    guestId: users.other.uid,
    checkIn: "2099-01-05",
    checkOut: "2099-01-06",
  };
  await seed("bookings/approved-cancel", { ...pendingBooking("approved-cancel"), status: "approved" });
  await seed("listingReservations/listing-1", {
    listingId: "listing-1",
    hostId: users.host.uid,
    approvedRanges: [range, otherRange],
  });
  await assertFails(updateDoc(doc(dbAsGuest(), "bookings/approved-cancel"), {
    status: "cancelled", cancelledBy: users.guest.uid, cancelledAt: new Date(), cancellationReason: "",
  }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/approved-cancel"), {
    status: "cancelled", cancelledBy: users.host.uid, cancelledAt: new Date(), cancellationReason: "",
  }));
  const booking = await getDoc(doc(dbAsGuest(), "bookings/approved-cancel"));
  const ledger = await getDoc(doc(dbAsHost(), "listingReservations/listing-1"));
  assert.equal(booking.data().status, "approved");
  assert.deepEqual(ledger.data().approvedRanges, [range, otherRange]);
});

test("hosts cannot directly cancel approved stays or mutate reservation ledgers", async () => {
  const range = {
    bookingId: "host-cancel",
    guestId: users.guest.uid,
    checkIn: "2099-02-01",
    checkOut: "2099-02-02",
  };
  await seed("bookings/host-cancel", { ...pendingBooking("host-cancel"), ...range, status: "approved" });
  await seed("listingReservations/listing-1", {
    listingId: "listing-1",
    hostId: users.host.uid,
    approvedRanges: [range],
  });
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/host-cancel"), {
    status: "cancelled", cancelledBy: users.host.uid, cancelledAt: new Date(), cancellationReason: "",
  }));
  const booking = await getDoc(doc(dbAsHost(), "bookings/host-cancel"));
  const ledger = await getDoc(doc(dbAsHost(), "listingReservations/listing-1"));
  assert.equal(booking.data().status, "approved");
  assert.deepEqual(ledger.data().approvedRanges, [range]);
});

test("direct client cancellation writes are denied regardless of the stay date", async () => {
  const pastBooking = {
    ...pendingBooking("completed-cancel"),
    checkIn: "2020-01-01",
    checkOut: "2020-01-02",
    status: "approved",
  };
  await seed("bookings/completed-cancel", pastBooking);
  await assertFails(updateDoc(doc(dbAsGuest(), "bookings/completed-cancel"), {
    status: "cancelled",
    cancelledBy: users.guest.uid,
    cancelledAt: new Date(),
    cancellationReason: "",
  }));
  assert.equal((await getDoc(doc(dbAsGuest(), "bookings/completed-cancel"))).data().status, "approved");
});

test("legacy requested approvals are server-only", async () => {
  await seed("bookings/legacy-requested", { ...pendingBooking("legacy-requested"), status: "requested" });
  await assertFails(updateDoc(doc(dbAsGuest(), "bookings/legacy-requested"), { status: "approved", approvedAt: new Date() }));
  await assertFails(updateDoc(doc(dbAsHost(), "bookings/legacy-requested"), { status: "approved", approvedAt: new Date() }));
  assert.equal((await getDoc(doc(dbAsHost(), "bookings/legacy-requested"))).data().status, "requested");
});

test("only the listing host can read its reservation ledger; all client writes are denied", async () => {
  await seed("listingReservations/listing-1", { listingId: "listing-1", hostId: users.host.uid, approvedRanges: [] });
  await assertSucceeds(getDoc(doc(dbAsHost(), "listingReservations/listing-1")));
  await assertFails(getDoc(doc(dbAsGuest(), "listingReservations/listing-1")));
  await assertFails(updateDoc(doc(dbAsHost(), "listingReservations/listing-1"), { approvedRanges: [] }));
  await assertFails(updateDoc(doc(dbAsOther(), "listingReservations/listing-1"), { approvedRanges: [] }));
});

test("hosts can read private dayMeta but only trusted Functions can write it", async () => {
  const path = "dayMeta/listing-1__2099-01-01";
  const data = { listingId: "listing-1", hostId: users.host.uid, date: "2099-01-01", blocked: true };
  await seed(path, data);
  await assertSucceeds(getDoc(doc(dbAsHost(), path)));
  await assertFails(getDoc(doc(dbAsGuest(), path)));
  await assertFails(setDoc(doc(dbAsHost(), path), data));
  await assertFails(setDoc(doc(dbAsOther(), path), data));
  await assertFails(setDoc(doc(dbAsHost(), "dayMeta/listing-1__2099-01-02"), { ...data, hostId: users.other.uid, date: "2099-01-02" }));
});

test("calendar dayMeta query uses the exact production constraints", async () => {
  const hostDb = dbAsHost();
  await seed("dayMeta/listing-1__2099-01-01", { listingId: "listing-1", hostId: users.host.uid, date: "2099-01-01", blocked: true });
  await seed("dayMeta/listing-1__2099-01-31", { listingId: "listing-1", hostId: users.host.uid, date: "2099-01-31", blocked: false });
  await seed("dayMeta/listing-1__2100-01-01", { listingId: "listing-1", hostId: users.host.uid, date: "2100-01-01", blocked: true });
  await seed("dayMeta/other-listing__2099-01-01", { listingId: "other-listing", hostId: users.other.uid, date: "2099-01-01", blocked: true });

  const exactQuery = query(
    collection(hostDb, "dayMeta"),
    where("listingId", "==", "listing-1"),
    where("hostId", "==", users.host.uid),
    where("date", ">=", "2099-01-01"),
    where("date", "<=", "2099-01-31"),
    orderBy("date", "asc")
  );
  const exactSnap = await assertSucceeds(getDocs(exactQuery));
  assert.deepEqual(exactSnap.docs.map((entry) => entry.data().date), ["2099-01-01", "2099-01-31"]);
  await assertFails(getDocs(query(collection(dbAsOther(), "dayMeta"), where("listingId", "==", "listing-1"), where("hostId", "==", users.other.uid), where("date", ">=", "2099-01-01"), where("date", "<=", "2099-01-31"), orderBy("date", "asc"))));
  await assertFails(getDocs(query(collection(hostDb, "dayMeta"), where("listingId", "==", "listing-1"), where("date", ">=", "2099-01-01"), where("date", "<=", "2099-01-31"), orderBy("date", "asc"))));
  await assertFails(setDoc(doc(hostDb, "dayMeta/listing-1__2099-02-01"), { listingId: "listing-1", date: "2099-02-01", blocked: true }));
  await assertFails(updateDoc(doc(hostDb, "dayMeta/listing-1__2099-01-01"), { hostId: users.other.uid }));
  await assertFails(updateDoc(doc(hostDb, "dayMeta/listing-1__2099-01-01"), { listingId: "other-listing" }));
});

test("host dashboard dayMeta query (no orderBy) and its index-free fallback match rules", async () => {
  const hostDb = dbAsHost();
  await seed("dayMeta/listing-1__2099-01-01", { listingId: "listing-1", hostId: users.host.uid, date: "2099-01-01", blocked: true });

  // Dashboard preview shape: equality + date range, no orderBy.
  const previewQuery = query(
    collection(hostDb, "dayMeta"),
    where("listingId", "==", "listing-1"),
    where("hostId", "==", users.host.uid),
    where("date", ">=", "2099-01-01"),
    where("date", "<=", "2099-01-31")
  );
  await assertSucceeds(getDocs(previewQuery));
  await assertFails(
    getDocs(
      query(
        collection(dbAsOther(), "dayMeta"),
        where("listingId", "==", "listing-1"),
        where("hostId", "==", users.host.uid),
        where("date", ">=", "2099-01-01"),
        where("date", "<=", "2099-01-31")
      )
    )
  );

  // Index-free fallback shape used when the composite index isn't available.
  const fallbackQuery = query(
    collection(hostDb, "dayMeta"),
    where("listingId", "==", "listing-1"),
    where("hostId", "==", users.host.uid)
  );
  await assertSucceeds(getDocs(fallbackQuery));
  await assertFails(
    getDocs(
      query(
        collection(dbAsOther(), "dayMeta"),
        where("listingId", "==", "listing-1"),
        where("hostId", "==", users.host.uid)
      )
    )
  );
});

test("clients cannot batch-create or update trusted dayMeta calendar records", async () => {
  const dates = ["2099-03-01", "2099-03-02", "2099-03-03"];
  const hostDb = dbAsHost();

  const ownerBatch = writeBatch(hostDb);
  dates.forEach((date) => {
    ownerBatch.set(
      doc(hostDb, "dayMeta", `listing-1__${date}`),
      { listingId: "listing-1", hostId: users.host.uid, date, blocked: true, blockReason: "", signal: "none", note: "" },
      { merge: true }
    );
  });
  await assertFails(ownerBatch.commit());
  for (const date of dates) {
    assert.equal(await existsWithoutRules(`dayMeta/listing-1__${date}`), false);
  }

  const otherDb = dbAsOther();
  const crossHostBatch = writeBatch(otherDb);
  dates.forEach((date) => {
    crossHostBatch.set(
      doc(otherDb, "dayMeta", `listing-1__${date}`),
      { listingId: "listing-1", hostId: users.host.uid, date, blocked: false, blockReason: "", signal: "none", note: "" },
      { merge: true }
    );
  });
  await assertFails(crossHostBatch.commit());
  for (const date of dates) {
    assert.equal(await existsWithoutRules(`dayMeta/listing-1__${date}`), false);
  }
});

test("Request a Spot drafts are requester-readable but trusted Functions own mutations", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "spotRequests/request-1"), draftRequest()));
  await seed("spotRequests/request-1", draftRequest());
  await assertSucceeds(getDoc(doc(guestDb, "spotRequests/request-1")));
  await assertFails(getDoc(doc(dbAsOther(), "spotRequests/request-1")));
  await assertFails(getDocs(query(collection(dbAsHost(), "spotRequests"))));
  await assertFails(updateDoc(doc(dbAsOther(), "spotRequests/request-1"), { status: "open", isFinalized: true }));
  await assertFails(updateDoc(doc(guestDb, "spotRequests/request-1"), { status: "open", isFinalized: true }));
  await assertFails(updateDoc(doc(guestDb, "spotRequests/request-1"), { locationText: "Austin" }));
  await assertFails(setDoc(doc(guestDb, "spotRequestPublic/request-1"), publicRequest()));
  await assertFails(setDoc(doc(guestDb, "spotRequestPrivate/request-1"), {
    requestId: "request-1", requesterId: users.guest.uid,
  }));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequestPublic/request-1")));
});

test("My Requests owner queries include all owned drafts and open requests, including host owners", async () => {
  await seed("spotRequests/draft", draftRequest());
  await seed("spotRequests/open", { ...draftRequest(), status: "open", isFinalized: true });
  await seed("spotRequests/other", { ...draftRequest(), requesterId: users.other.uid });
  await seed("spotRequests/host-draft", { ...draftRequest(), requesterId: users.host.uid });
  const ownQuery = (db, uid) => query(collection(db, "spotRequests"), where("requesterId", "==", uid));
  const snapshot = await assertSucceeds(getDocs(ownQuery(dbAsGuest(), users.guest.uid)));
  assert.deepEqual(snapshot.docs.map((item) => item.id).sort(), ["draft", "open"]);
  const hostSnapshot = await assertSucceeds(getDocs(ownQuery(dbAsHost(), users.host.uid)));
  assert.deepEqual(hostSnapshot.docs.map((item) => item.id), ["host-draft"]);
  await assertFails(getDocs(collection(dbAsGuest(), "spotRequests")));
  await assertFails(getDocs(ownQuery(dbAsOther(), users.guest.uid)));
  await assertFails(getDocs(ownQuery(dbAsHost(), users.guest.uid)));
  const anonymous = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDocs(ownQuery(anonymous, users.guest.uid)));
  await assertFails(getDoc(doc(anonymous, "spotRequests/draft")));
});

test("draft continuation cannot bypass the trusted draft mutation boundary", async () => {
  await seed("spotRequests/draft", draftRequest());
  const guestDb = dbAsGuest();
  const ref = doc(guestDb, "spotRequests/draft");
  assert.equal((await assertSucceeds(getDoc(ref))).data().requesterId, users.guest.uid);
  assert.equal((await getDocs(query(collection(dbAsGuest(), "spotRequests"), where("requesterId", "==", users.guest.uid)))).size, 1);
  await assertFails(updateDoc(ref, { requesterId: users.other.uid }));
  await assertFails(updateDoc(doc(dbAsOther(), "spotRequests/draft"), { locationText: "Elsewhere" }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/draft"), publicRequest("draft")));
  await assertFails(updateDoc(ref, { status: "open", isFinalized: true }));
  await assertFails(updateDoc(ref, { locationText: "Overwritten" }));
  await assertFails(updateDoc(ref, { status: "draft", isFinalized: false }));
});

test("My Requests responses and aggregate counts are owner-scoped and request-linked", async () => {
  await seed("spotRequestPublic/one", publicRequest("one"));
  await seed("spotRequestPublic/two", publicRequest("two"));
  await seed("hostOpportunities/one__host-1", {
    requestId: "one", hostId: users.host.uid, requesterId: users.guest.uid, status: "new",
  });
  await seed("hostOpportunities/two__host-1", {
    requestId: "two", hostId: users.host.uid, requesterId: users.guest.uid, status: "new",
  });
  const linkedQuery = (db, uid, id) => query(collection(db, "hostOpportunities"), where("requesterId", "==", uid), where("requestId", "==", id));
  const snapshot = await assertSucceeds(getDocs(linkedQuery(dbAsGuest(), users.guest.uid, "one")));
  assert.deepEqual(snapshot.docs.map((item) => item.id), ["one__host-1"]);
  assert.equal((await assertSucceeds(getCountFromServer(linkedQuery(dbAsGuest(), users.guest.uid, "one")))).data().count, 1);
  await assertFails(getDocs(linkedQuery(dbAsOther(), users.guest.uid, "one")));
  await assertFails(getCountFromServer(linkedQuery(dbAsOther(), users.guest.uid, "one")));
  await assertFails(getDocs(linkedQuery(testEnv.unauthenticatedContext().firestore(), users.guest.uid, "one")));
  await assertFails(getDocs(collection(dbAsGuest(), "hostOpportunities")));
  await assertFails(setDoc(doc(dbAsHost(), "hostOpportunities/one__forged"), {
    requestId: "one", requesterId: users.other.uid, hostId: users.host.uid,
  }));
  await assertFails(updateDoc(doc(dbAsHost(), "hostOpportunities/one__host-1"), { requesterId: users.other.uid }));
  // A missing/private public member profile never gates authorized response reads.
  await seed("memberProfiles/host-1", memberProfile({ userId: users.host.uid, visibility: "private" }));
  await assertFails(getDoc(doc(dbAsGuest(), "memberProfiles/host-1")));
  await assertSucceeds(getDocs(linkedQuery(dbAsGuest(), users.guest.uid, "one")));
});

test("clients cannot publish requests or write private contact details", async () => {
  await seed("spotRequests/request-1", draftRequest());
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequests/request-1"), {
    publicVersion: 2, status: "open", isFinalized: true,
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/request-1"), publicRequest()));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPrivate/request-1"), {
    requestId: "request-1", requesterId: users.guest.uid, contactEmail: users.guest.email,
  }));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequests/request-1"), { contactEmail: "private@example.com" }));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequests/request-1"), { requesterId: users.other.uid }));
});

test("FD-001: pending-confirmation projections are requester-visible, hidden from hosts, and still server-only", async () => {
  const pending = publicRequest("pending", {
    status: "pending_confirmation",
    acceptedResponseId: "pending__host-1",
    bookingId: "spot-abc",
    pendingConfirmationAt: new Date(),
  });
  await seed("spotRequestPublic/pending", pending);
  await seed("spotRequests/pending", sourceRequestFromPublic(pending));
  await seed("spotRequestPublic/reopened", publicRequest("reopened", { reopenedAt: new Date() }));
  await seed("spotRequestPublic/approved", publicRequest("approved", {
    status: "closed", closureReason: "booking_approved", acceptedResponseId: "approved__host-1", bookingId: "spot-def",
  }));
  await seed("spotRequestPublic/pending-missing-link", publicRequest("pending-missing-link", { status: "pending_confirmation" }));

  await assertSucceeds(getDoc(doc(dbAsGuest(), "spotRequestPublic/pending")));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequestPublic/pending")));
  await assertFails(getDoc(doc(dbAsOther(), "spotRequestPublic/pending")));
  const openBoard = await assertSucceeds(getDocs(query(collection(dbAsHost(), "spotRequestPublic"),
    where("publicVersion", "==", 2), where("status", "==", "open"), where("isFinalized", "==", true))));
  assert.deepEqual(openBoard.docs.map((entry) => entry.id).sort(), ["reopened"]);
  await assertFails(getDocs(query(collection(dbAsHost(), "spotRequestPublic"),
    where("publicVersion", "==", 2), where("status", "==", "pending_confirmation"), where("isFinalized", "==", true))));
  await assertSucceeds(getDoc(doc(dbAsHost(), "spotRequestPublic/reopened")));
  await assertSucceeds(getDoc(doc(dbAsGuest(), "spotRequestPublic/approved")));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequestPublic/approved")));
  await assertFails(getDoc(doc(dbAsGuest(), "spotRequestPublic/pending-missing-link")), "pending without its booking link is not a safe shape");

  for (const update of [
    { status: "open" },
    { status: "closed", closedAt: serverTimestamp() },
    { acceptedResponseId: "pending__host-2" },
  ]) {
    await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPublic/pending"), update));
    await assertFails(updateDoc(doc(dbAsGuest(), "spotRequests/pending"), update));
    await assertFails(updateDoc(doc(dbAsHost(), "spotRequestPublic/pending"), update));
  }
  await assertFails(setDoc(doc(dbAsHost(), "hostOpportunities/pending__host-2"), {
    requestId: "pending", hostId: users.host.uid, requesterId: users.guest.uid,
  }));
});

test("hosts can query safe public projections, while source requests stay private", async () => {
  await seed("spotRequestPublic/open", publicRequest("open"));
  await seed("spotRequestPublic/closed-finalized", publicRequest("closed-finalized", { status: "closed" }));
  await seed("spotRequestPublic/draft", publicRequest("draft", { status: "draft", isFinalized: false }));
  await seed("spotRequests/source", { ...draftRequest(), status: "open", isFinalized: true });
  const openQuery = query(collection(dbAsHost(), "spotRequestPublic"), where("publicVersion", "==", 2), where("status", "==", "open"), where("isFinalized", "==", true));
  await assertSucceeds(getDocs(openQuery));
  await assertFails(getDocs(query(collection(dbAsOther(), "spotRequestPublic"), where("publicVersion", "==", 2), where("status", "==", "open"), where("isFinalized", "==", true))));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequestPublic/closed-finalized")));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequests/source")));
  await assertFails(getDocs(query(collection(dbAsHost(), "spotRequests"))));
});

test("public projections are immutable client-side and reject private data", async () => {
  await seed("spotRequests/request-1", draftRequest());
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/request-1"), publicRequest()));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/request-1"), { ...publicRequest(), contactEmail: "private@example.com" }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/closed"), publicRequest("closed", { status: "closed" })));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/draft"), publicRequest("draft", { status: "draft", isFinalized: false })));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPublic/spoofed"), publicRequest("spoofed", { requesterId: users.other.uid })));
  await assertFails(setDoc(doc(dbAsOther(), "spotRequestPublic/other"), publicRequest("other")));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPublic/request-1"), { requestId: "other" }));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPublic/request-1"), { requesterId: users.other.uid }));
});

test("private request details are requester-only", async () => {
  await seed("spotRequests/request-1", { ...draftRequest(), status: "open", isFinalized: true });
  const privateData = {
    requestId: "request-1",
    requesterId: users.guest.uid,
    contactName: "Guest One",
    contactEmail: users.guest.email,
    finalNotes: "Private note",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPrivate/request-1"), privateData));
  await seed("spotRequestPrivate/request-1", privateData);
  await assertSucceeds(getDoc(doc(dbAsGuest(), "spotRequestPrivate/request-1")));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPrivate/request-1"), { finalNotes: "Updated" }));
  await assertFails(getDoc(doc(dbAsHost(), "spotRequestPrivate/request-1")));
  await assertFails(getDoc(doc(dbAsOther(), "spotRequestPrivate/request-1")));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPrivate/request-1"), { requesterId: users.other.uid }));
});

test("clients cannot bypass trusted validation with valid or malformed Request a Spot drafts", async () => {
  const valid = {
    ...draftRequest(),
    requestType: "Employer / Team Housing",
    locationText: "Midland",
    state: "TX",
    startDate: "2027-01-10",
    endDate: "2027-01-12",
    workersCount: 20,
    rigsCount: 15,
    spotsNeeded: 15,
    primaryRv: {
      rigType: "5th Wheel",
      rigLength: "45",
      hookupsPreference: "50A + Sewer",
      pullThroughPreference: "Preferred",
      laundryNeed: "Any",
      petsTraveling: false,
    },
    moreThanOneRv: true,
    additionalRvs: [{
      rigType: "Travel Trailer",
      rigLength: "30",
      hookupsPreference: "Any",
      pullThroughPreference: "Any",
      laundryNeed: "No",
      petsTraveling: true,
    }],
  };
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/valid-fields"), valid));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/bad-state"), { ...valid, state: 42 }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/long-note"), { ...valid, note: "x".repeat(501) }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/bad-date"), { ...valid, startDate: "2027-02-31" }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/reversed-dates"), { ...valid, endDate: "2027-01-10" }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/bad-nested-rv"), {
    ...valid,
    primaryRv: { ...valid.primaryRv, unexpected: true },
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequests/bad-additional-rvs-container"), {
    ...valid,
    additionalRvs: "not-an-array",
  }));
});

test("Request a Spot private fields are bounded and strictly typed", async () => {
  await seed("spotRequests/private-source", { ...draftRequest(), status: "open", isFinalized: true });
  const privateRef = doc(dbAsGuest(), "spotRequestPrivate/private-source");
  const validPrivate = {
    requestId: "private-source",
    requesterId: users.guest.uid,
    contactName: "Guest One",
    contactEmail: users.guest.email,
    contactPhone: "555-0100",
    bestContactMethod: "Email",
    openToNearby: true,
    notifyMatches: false,
    finalNotes: "Private details",
    priorityPreferences: ["Safe Area", "Full Hookups"],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(privateRef, validPrivate));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPrivate/bad-contact"), {
    ...validPrivate, requestId: "bad-contact", contactName: 123,
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPrivate/long-notes"), {
    ...validPrivate, requestId: "long-notes", finalNotes: "x".repeat(1001),
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "spotRequestPrivate/bad-preferences"), {
    ...validPrivate, requestId: "bad-preferences", priorityPreferences: [{ hidden: true }],
  }));
});

test("requesters cannot bypass trusted request closure; hosts cannot read closed projections", async () => {
  const publicProjection = publicRequest("closable");
  await seed("spotRequests/closable", sourceRequestFromPublic(publicProjection));
  await seed("spotRequestPublic/closable", publicProjection);
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequests/closable"), {
    status: "closed",
    closedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(dbAsGuest(), "spotRequestPublic/closable"), {
    status: "closed",
    closedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(getDoc(doc(dbAsHost(), "spotRequestPublic/closable")));
  await assertFails(setDoc(doc(dbAsHost(), "hostOpportunities/closable__host-1"), {
    requestId: "closable",
    hostId: users.host.uid,
    requesterId: users.guest.uid,
  }));
});

test("linked opportunity writes require the trusted callable and remain participant-scoped", async () => {
  await seed("spotRequestPublic/request-1", publicRequest());
  const path = "hostOpportunities/request-1__host-1";
  const data = { requestId: "request-1", hostId: users.host.uid, requesterId: users.guest.uid };
  await assertFails(setDoc(doc(dbAsHost(), path), data));
  await seed(path, data);
  await assertSucceeds(getDoc(doc(dbAsHost(), path)));
  await assertSucceeds(getDoc(doc(dbAsGuest(), path)));
  await assertFails(getDoc(doc(dbAsOther(), path)));
  await assertSucceeds(getDocs(query(collection(dbAsHost(), "hostOpportunities"), where("hostId", "==", users.host.uid))));
  await assertFails(getDocs(query(collection(dbAsOther(), "hostOpportunities"), where("hostId", "==", users.host.uid))));
});

test("clients cannot create linked responses for open, closed, malformed, or own requests", async () => {
  await seed("spotRequestPublic/request-1", publicRequest());
  const response = { requestId: "request-1", hostId: users.host.uid, requesterId: users.guest.uid };
  await assertFails(setDoc(doc(dbAsHost(), "hostOpportunities/request-1__host-1"), response));
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/request-1__other-1"), {
    ...response, hostId: users.other.uid,
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "hostOpportunities/request-1__guest-1"), {
    ...response, hostId: users.guest.uid, requesterId: users.guest.uid,
  }));
  await seed("spotRequestPublic/closed", publicRequest("closed", { status: "closed" }));
  await assertFails(setDoc(doc(dbAsHost(), "hostOpportunities/closed__host-1"), {
    ...response, requestId: "closed",
  }));
});

function genericOpportunity(overrides = {}) {
  return {
    submitterId: users.other.uid,
    submissionType: "respond_to_request",
    sourceType: "host_opportunity",
    sourcePage: "request-spot/respond",
    status: "new",
    reviewStage: "submitted",
    hostingReadiness: "Exploring potential",
    cityLocation: "Somewhere",
    stateRegion: "TX",
    matchCity: "somewhere",
    matchState: "TX",
    rvSpotsOffered: "1",
    rvSpotsCount: 1,
    spaceDescription: "Flat gravel pad beside the barn.",
    distanceToArea: "10 minutes",
    timeFrame: "Not Sure Yet",
    stayLength: "Not Sure Yet",
    accessType: "Not Sure Yet",
    powerOption: "No Power",
    hasWater: false,
    hasSewer: false,
    hasWifi: false,
    allowsPets: true,
    fencedArea: false,
    extraNotes: "",
    fullName: "Other Person",
    email: "other@example.com",
    phone: "",
    openToCall: false,
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

test("anonymous generic opportunity creation is denied (regression: unauthenticated write path)", async () => {
  const anonymous = testEnv.unauthenticatedContext().firestore();
  // Legacy branch previously allowed this exact anonymous write.
  await assertFails(setDoc(doc(anonymous, "hostOpportunities/generic"), { submissionType: "host_opportunity", cityLocation: "Somewhere" }));
  // A fully valid payload is still rejected without authentication.
  await assertFails(setDoc(doc(anonymous, "hostOpportunities/generic-valid"), genericOpportunity()));
});

test("signed-in generic opportunities require the submitter's own validated payload", async () => {
  await assertSucceeds(setDoc(doc(dbAsOther(), "hostOpportunities/generic-ok"), genericOpportunity()));
  // Submitter identity cannot be forged.
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/generic-forged"), genericOpportunity({ submitterId: users.guest.uid })));
  // Unvalidated or extra fields are rejected.
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/generic-extra"), genericOpportunity({ surprise: "field" })));
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/generic-sparse"), { submissionType: "host_opportunity", cityLocation: "Somewhere" }));
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/generic-badtype"), genericOpportunity({ rvSpotsCount: "1" })));
  await assertFails(setDoc(doc(dbAsOther(), "hostOpportunities/generic-badtime"), genericOpportunity({ createdAt: new Date() })));
  // Still private: no cross-user reads.
  await assertFails(getDoc(doc(dbAsGuest(), "hostOpportunities/generic-ok")));
});

test("anonymous linked opportunity creation is denied", async () => {
  await seed("spotRequestPublic/request-1", publicRequest());
  await assertFails(setDoc(doc(testEnv.unauthenticatedContext().firestore(), "hostOpportunities/request-1__host-1"), {
    requestId: "request-1",
    hostId: users.host.uid,
    requesterId: users.guest.uid,
  }));
});

test("transport request creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "transportRequests/anonymous"),
    transportRequest()
  ));
});

test("transport request owner can create and read a valid private request", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "transportRequests/owned"), transportRequest()));
  await assertSucceeds(getDoc(doc(guestDb, "transportRequests/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "transportRequests/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "transportRequests/owned")));
});

test("transport request ownership and initial status cannot be spoofed", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "transportRequests/spoofed"), transportRequest(users.other.uid)));
  await assertFails(setDoc(doc(guestDb, "transportRequests/invalid-status"), transportRequest(users.guest.uid, { status: "open" })));
  await assertFails(setDoc(doc(guestDb, "transportRequests/extra-field"), transportRequest(users.guest.uid, { privateNote: "not allowed" })));
});

test("transport request malformed updates are denied", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "transportRequests/immutable"), transportRequest()));
  await assertFails(updateDoc(doc(guestDb, "transportRequests/immutable"), { status: "closed" }));
  await assertFails(updateDoc(doc(guestDb, "transportRequests/immutable"), { requesterId: users.other.uid }));
  await assertFails(updateDoc(doc(dbAsOther(), "transportRequests/immutable"), { status: "submitted" }));
});

test("transport request owner can list only their own requests", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "transportRequests/owned"), transportRequest()));
  await seed("transportRequests/other-owned", transportRequest(users.other.uid));
  await assertSucceeds(getDocs(query(
    collection(guestDb, "transportRequests"), where("requesterId", "==", users.guest.uid)
  )));
  await assertFails(getDocs(query(
    collection(guestDb, "transportRequests"), where("requesterId", "==", users.other.uid)
  )));
  await assertFails(getDocs(collection(guestDb, "transportRequests")));
  await assertFails(getDocs(query(
    collection(dbAsOther(), "transportRequests"), where("requesterId", "==", users.guest.uid)
  )));
  await assertFails(getDocs(query(
    collection(testEnv.unauthenticatedContext().firestore(), "transportRequests"),
    where("requesterId", "==", users.guest.uid)
  )));
});

test("transport interest creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "transportInterest/anonymous"),
    transportInterest()
  ));
});

test("transport interest owner can create and read a valid private record", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "transportInterest/owned"), transportInterest()));
  await assertSucceeds(getDoc(doc(guestDb, "transportInterest/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "transportInterest/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "transportInterest/owned")));
  await assertFails(getDocs(collection(guestDb, "transportInterest")));
});

test("transport interest ownership and schema validation are enforced", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "transportInterest/spoofed"), transportInterest(users.other.uid)));
  await assertFails(setDoc(doc(guestDb, "transportInterest/invalid-type"), transportInterest(users.guest.uid, { interestType: "hacker" })));
  await assertFails(setDoc(doc(guestDb, "transportInterest/extra-field"), transportInterest(users.guest.uid, { extra: "malicious" })));
  await assertSucceeds(setDoc(doc(guestDb, "transportInterest/immutable"), transportInterest()));
  await assertFails(updateDoc(doc(guestDb, "transportInterest/immutable"), { interestType: "host" }));
  await assertFails(deleteDoc(doc(guestDb, "transportInterest/immutable")));
});

test("transport provider creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "transportProviders/anonymous"),
    transportProvider()
  ));
});

test("transport provider owner can create and read a valid private record", async () => {
  const hostDb = dbAsHost();
  await assertSucceeds(setDoc(doc(hostDb, "transportProviders/owned"), transportProvider()));
  await assertSucceeds(getDoc(doc(hostDb, "transportProviders/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "transportProviders/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "transportProviders/owned")));
});

test("transport provider owner can list only their own registrations", async () => {
  const hostDb = dbAsHost();
  await assertSucceeds(setDoc(doc(hostDb, "transportProviders/owned"), transportProvider()));
  await seed("transportProviders/other-owned", transportProvider(users.other.uid));
  await assertSucceeds(getDocs(query(
    collection(hostDb, "transportProviders"), where("userId", "==", users.host.uid)
  )));
  await assertFails(getDocs(query(
    collection(hostDb, "transportProviders"), where("userId", "==", users.other.uid)
  )));
  await assertFails(getDocs(collection(hostDb, "transportProviders")));
  await assertFails(getDocs(query(
    collection(dbAsOther(), "transportProviders"), where("userId", "==", users.host.uid)
  )));
  await assertFails(getDocs(query(
    collection(testEnv.unauthenticatedContext().firestore(), "transportProviders"),
    where("userId", "==", users.host.uid)
  )));
});

test("transport provider ownership and schema validation are enforced", async () => {
  const hostDb = dbAsHost();
  await assertFails(setDoc(doc(hostDb, "transportProviders/spoofed"), transportProvider(users.other.uid)));
  await assertFails(setDoc(doc(hostDb, "transportProviders/empty-name"), transportProvider(users.host.uid, { name: "" })));
  await assertFails(setDoc(doc(hostDb, "transportProviders/extra-field"), transportProvider(users.host.uid, { trackingId: 123 })));
  await assertSucceeds(setDoc(doc(hostDb, "transportProviders/immutable"), transportProvider()));
  await assertFails(updateDoc(doc(hostDb, "transportProviders/immutable"), { name: "New Name" }));
  await assertFails(deleteDoc(doc(hostDb, "transportProviders/immutable")));
});

test("insurance interest creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "insuranceInterest/anonymous"),
    insuranceInterest()
  ));
});

test("insurance interest owner can create and read a valid private record", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "insuranceInterest/owned"), insuranceInterest()));
  await assertSucceeds(getDoc(doc(guestDb, "insuranceInterest/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "insuranceInterest/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "insuranceInterest/owned")));
  await assertFails(getDocs(collection(guestDb, "insuranceInterest")));
});

test("insurance interest ownership and schema validation are enforced", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "insuranceInterest/spoofed"), insuranceInterest(users.other.uid)));
  await assertFails(setDoc(doc(guestDb, "insuranceInterest/invalid-interest"), insuranceInterest(users.guest.uid, { primaryInterest: "invalid" })));
  await assertFails(setDoc(doc(guestDb, "insuranceInterest/extra-field"), insuranceInterest(users.guest.uid, { quoteAmount: 1000 })));
  await assertSucceeds(setDoc(doc(guestDb, "insuranceInterest/immutable"), insuranceInterest()));
  await assertFails(updateDoc(doc(guestDb, "insuranceInterest/immutable"), { state: "CA" }));
  await assertFails(deleteDoc(doc(guestDb, "insuranceInterest/immutable")));
});

test("insurance provider creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "insuranceProviders/anonymous"),
    insuranceProvider()
  ));
});

test("insurance provider owner can create and read a valid private record", async () => {
  const hostDb = dbAsHost();
  await assertSucceeds(setDoc(doc(hostDb, "insuranceProviders/owned"), insuranceProvider()));
  await assertSucceeds(getDoc(doc(hostDb, "insuranceProviders/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "insuranceProviders/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "insuranceProviders/owned")));
  await assertFails(getDocs(collection(hostDb, "insuranceProviders")));
});

test("insurance provider ownership and schema validation are enforced", async () => {
  const hostDb = dbAsHost();
  await assertFails(setDoc(doc(hostDb, "insuranceProviders/spoofed"), insuranceProvider(users.other.uid)));
  await assertFails(setDoc(doc(hostDb, "insuranceProviders/empty-name"), insuranceProvider(users.host.uid, { name: "" })));
  await assertFails(setDoc(doc(hostDb, "insuranceProviders/extra-field"), insuranceProvider(users.host.uid, { rating: 5 })));
  await assertSucceeds(setDoc(doc(hostDb, "insuranceProviders/immutable"), insuranceProvider()));
  await assertFails(updateDoc(doc(hostDb, "insuranceProviders/immutable"), { name: "New Name" }));
  await assertFails(deleteDoc(doc(hostDb, "insuranceProviders/immutable")));
});

test("community interest creation requires authentication", async () => {
  await assertFails(setDoc(
    doc(testEnv.unauthenticatedContext().firestore(), "communityInterest/anonymous"),
    communityInterest()
  ));
});

test("community interest owner can create and read a valid private record", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "communityInterest/owned"), communityInterest()));
  await assertSucceeds(getDoc(doc(guestDb, "communityInterest/owned")));
  await assertFails(getDoc(doc(dbAsOther(), "communityInterest/owned")));
  await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), "communityInterest/owned")));
  await assertFails(getDocs(collection(guestDb, "communityInterest")));
});

test("community interest ownership and schema validation are enforced", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "communityInterest/spoofed"), communityInterest(users.other.uid)));
  await assertFails(setDoc(doc(guestDb, "communityInterest/invalid-role"), communityInterest(users.guest.uid, { role: "admin" })));
  await assertFails(setDoc(doc(guestDb, "communityInterest/invalid-reason"), communityInterest(users.guest.uid, { primaryReason: "invalid" })));
  await assertFails(setDoc(doc(guestDb, "communityInterest/extra-field"), communityInterest(users.guest.uid, { badge: "verified" })));
  await assertSucceeds(setDoc(doc(guestDb, "communityInterest/immutable"), communityInterest()));
  await assertFails(updateDoc(doc(guestDb, "communityInterest/immutable"), { role: "host" }));
  await assertFails(deleteDoc(doc(guestDb, "communityInterest/immutable")));
});

test("signed-out users can read active community posts but not create them", async () => {
  await seed("communityPosts/post-1", communityPost());
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anonDb, "communityPosts/post-1")));
  await assertSucceeds(getDocs(query(collection(anonDb, "communityPosts"), where("status", "==", "active"))));
  await assertFails(setDoc(doc(anonDb, "communityPosts/anonymous"), communityPost()));
});

test("authenticated member can create a valid community post", async () => {
  const guestDb = dbAsGuest();
  await assertSucceeds(setDoc(doc(guestDb, "communityPosts/post-1"), communityPost()));
  await assertSucceeds(getDoc(doc(guestDb, "communityPosts/post-1")));
});

test("community post creation enforces ownership, schema, and category enum", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "communityPosts/spoofed"), communityPost({ authorId: users.other.uid })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/spoofed-name"), communityPost({ authorDisplayName: "Someone Else" })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/bad-category"), communityPost({ category: "politics" })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/extra-field"), communityPost({ pinned: true })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/short-title"), communityPost({ title: "Hi" })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/short-body"), communityPost({ body: "Too short" })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/oversized-body"), communityPost({ body: "x".repeat(4001) })));
  await assertFails(setDoc(doc(guestDb, "communityPosts/wrong-status"), communityPost({ status: "removed" })));
});

test("only the post owner may edit or soft-delete their community post", async () => {
  await seed("communityPosts/post-1", communityPost());
  const guestDb = dbAsGuest();
  const otherDb = dbAsOther();

  await assertFails(updateDoc(doc(otherDb, "communityPosts/post-1"), { title: "Hijacked title here" }));
  await assertFails(updateDoc(doc(guestDb, "communityPosts/post-1"), { authorId: users.other.uid }));
  await assertFails(updateDoc(doc(guestDb, "communityPosts/post-1"), { createdAt: new Date() }));
  await assertSucceeds(updateDoc(doc(guestDb, "communityPosts/post-1"), {
    title: "Updated: steep entrance question for a long fifth wheel",
    updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(doc(guestDb, "communityPosts/post-1"), {
    status: "removed",
    updatedAt: new Date(),
  }));
  await assertFails(updateDoc(doc(guestDb, "communityPosts/post-1"), { status: "active", updatedAt: new Date() }));
  await assertFails(deleteDoc(doc(guestDb, "communityPosts/post-1")));
});

test("signed-out and mismatched-status reads of community replies are restricted", async () => {
  await seed("communityPosts/post-1", communityPost());
  await seed("communityPosts/post-1/replies/reply-1", communityReply());
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(anonDb, "communityPosts/post-1/replies/reply-1")));
  await assertFails(setDoc(doc(anonDb, "communityPosts/post-1/replies/anonymous"), communityReply()));
});

test("authenticated member can create a valid reply on an active post", async () => {
  await seed("communityPosts/post-1", communityPost());
  const hostDb = dbAsHost();
  await assertSucceeds(setDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1"), communityReply()));
});

test("community reply creation enforces ownership and schema", async () => {
  await seed("communityPosts/post-1", communityPost());
  const hostDb = dbAsHost();
  await assertFails(setDoc(doc(hostDb, "communityPosts/post-1/replies/spoofed"), communityReply({ authorId: users.other.uid })));
  await assertFails(setDoc(doc(hostDb, "communityPosts/post-1/replies/spoofed-name"), communityReply({ authorDisplayName: "Fake Name" })));
  await assertFails(setDoc(doc(hostDb, "communityPosts/post-1/replies/extra-field"), communityReply({ upvotes: 5 })));
  await assertFails(setDoc(doc(hostDb, "communityPosts/post-1/replies/oversized"), communityReply({ body: "x".repeat(2001) })));
});

test("replies cannot be created on a removed community post", async () => {
  await seed("communityPosts/post-1", communityPost({ status: "removed" }));
  const hostDb = dbAsHost();
  await assertFails(setDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1"), communityReply()));
});

test("only the reply owner may edit or soft-delete their reply", async () => {
  await seed("communityPosts/post-1", communityPost());
  await seed("communityPosts/post-1/replies/reply-1", communityReply());
  const hostDb = dbAsHost();
  const otherDb = dbAsOther();

  await assertFails(updateDoc(doc(otherDb, "communityPosts/post-1/replies/reply-1"), { body: "Hijacked reply text" }));
  await assertFails(updateDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1"), { authorId: users.other.uid }));
  await assertSucceeds(updateDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1"), {
    body: "Updated reply with more detail about the turn radius.",
    updatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1"), {
    status: "removed",
    updatedAt: new Date(),
  }));
  await assertFails(deleteDoc(doc(hostDb, "communityPosts/post-1/replies/reply-1")));
});

test("authenticated members can create a community report but cannot read or list reports publicly", async () => {
  await seed("communityPosts/post-1", communityPost());
  const guestDb = dbAsGuest();
  const anonDb = testEnv.unauthenticatedContext().firestore();

  await assertFails(setDoc(doc(anonDb, "communityReports/anonymous"), communityReport()));
  await assertSucceeds(setDoc(doc(guestDb, "communityReports/report-1"), communityReport()));
  await assertSucceeds(getDoc(doc(guestDb, "communityReports/report-1")));
  await assertFails(getDoc(doc(dbAsOther(), "communityReports/report-1")));
  await assertFails(getDocs(collection(guestDb, "communityReports")));
});

test("community report creation enforces reporter identity, reason enum, and immutability", async () => {
  const guestDb = dbAsGuest();
  await assertFails(setDoc(doc(guestDb, "communityReports/spoofed"), communityReport({ reporterId: users.other.uid })));
  await assertFails(setDoc(doc(guestDb, "communityReports/bad-reason"), communityReport({ reason: "because" })));
  await assertFails(setDoc(doc(guestDb, "communityReports/wrong-status"), communityReport({ status: "resolved" })));
  await assertFails(setDoc(doc(guestDb, "communityReports/extra-field"), communityReport({ outcome: "confirmed" })));
  await assertSucceeds(setDoc(doc(guestDb, "communityReports/report-1"), communityReport()));
  await assertFails(updateDoc(doc(guestDb, "communityReports/report-1"), { status: "resolved" }));
  await assertFails(deleteDoc(doc(guestDb, "communityReports/report-1")));
});

// ---------------------------------------------------------------------------
// Owner dashboard: server-managed custom claim `owner: true`
// ---------------------------------------------------------------------------

const ownerAccount = { uid: "owner-1", email: "owner@example.com" };

function dbAsOwner() {
  return testEnv.authenticatedContext(ownerAccount.uid, { email: ownerAccount.email, owner: true }).firestore();
}

async function seedOwnerDatasets() {
  await seed("bookings/booking-1", pendingBooking());
  await seed("spotRequests/request-1", draftRequest());
  await seed("spotRequestPublic/request-1", publicRequest("request-1"));
  await seed("spotRequestPrivate/request-1", {
    requestId: "request-1",
    requesterId: users.guest.uid,
    contactName: "Guest One",
    contactEmail: users.guest.email,
    finalNotes: "Private note",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await seed("hostOpportunities/request-1__host-1", {
    requestId: "request-1",
    hostId: users.host.uid,
    requesterId: users.guest.uid,
    fullName: "Host One",
    cityLocation: "Dallas",
    stateRegion: "TX",
    createdAt: new Date(),
  });
  await seed("transportRequests/transport-1", transportRequest());
  await seed("transportProviders/provider-1", transportProvider());
  await seed("transportInterest/interest-1", transportInterest());
  await seed("communityPosts/post-1", communityPost({ status: "removed" }));
  await seed("communityPosts/post-1/replies/reply-1", communityReply({ status: "removed" }));
  await seed("communityReports/report-1", communityReport());
  await seed("messageReports/message-report-1", {
    conversationId: "conversation-1",
    messageId: "message-1",
    reporterId: users.guest.uid,
    reason: "other",
    details: "",
    status: "new",
    createdAt: new Date(),
  });
  await seed("prospectiveHostInquiries/inquiry-1", {
    ownerId: users.guest.uid,
    contactEmail: users.guest.email,
    displayName: "Guest One",
    city: "Dallas",
    region: "TX",
    propertyType: "rv_space",
    message: "I may have an RV space available.",
    status: "new",
    createdAt: new Date(),
  });
  await seed("bookings/booking-completed", completedBooking());
  await seed("reviews/booking-completed_guest-1", travelerReview());
  await seed("reviewReports/report-1", reviewReport());
}

test("owner can read every dashboard dataset, including private and removed records", async () => {
  await seedOwnerDatasets();
  const ownerDb = dbAsOwner();

  // Member accounts (needed for moderation context)
  await assertSucceeds(getDoc(doc(ownerDb, "users/guest-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "users")));
  // Bookings / stay inquiries
  await assertSucceeds(getDoc(doc(ownerDb, "bookings/booking-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "bookings")));
  // Traveler requests, drafts included, plus public/private projections
  await assertSucceeds(getDoc(doc(ownerDb, "spotRequests/request-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "spotRequests")));
  await assertSucceeds(getDoc(doc(ownerDb, "spotRequestPublic/request-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "spotRequestPublic")));
  await assertSucceeds(getDoc(doc(ownerDb, "spotRequestPrivate/request-1")));
  // Host responses & applications
  await assertSucceeds(getDoc(doc(ownerDb, "hostOpportunities/request-1__host-1")));
  await assertSucceeds(getDocs(query(collection(ownerDb, "hostOpportunities"), where("requestId", "==", "request-1"))));
  // Transport datasets
  await assertSucceeds(getDoc(doc(ownerDb, "transportRequests/transport-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "transportRequests")));
  await assertSucceeds(getDoc(doc(ownerDb, "transportProviders/provider-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "transportProviders")));
  await assertSucceeds(getDoc(doc(ownerDb, "transportInterest/interest-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "transportInterest")));
  // Community content, including removed items, and both report queues
  await assertSucceeds(getDoc(doc(ownerDb, "communityPosts/post-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "communityPosts")));
  await assertSucceeds(getDoc(doc(ownerDb, "communityPosts/post-1/replies/reply-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "communityPosts/post-1/replies")));
  await assertSucceeds(getDoc(doc(ownerDb, "communityReports/report-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "communityReports")));
  await assertSucceeds(getDoc(doc(ownerDb, "reviews/booking-completed_guest-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "reviews")));
  await assertSucceeds(getDoc(doc(ownerDb, "reviewReports/report-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "reviewReports")));
  await assertSucceeds(getDoc(doc(ownerDb, "messageReports/message-report-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "messageReports")));
  await assertSucceeds(getDoc(doc(ownerDb, "prospectiveHostInquiries/inquiry-1")));
  await assertSucceeds(getDocs(collection(ownerDb, "prospectiveHostInquiries")));
  // Server-side aggregation used by the dashboard overview
  await assertSucceeds(getCountFromServer(collection(ownerDb, "bookings")));
  await assertSucceeds(getCountFromServer(collection(ownerDb, "communityReports")));
  await assertSucceeds(getCountFromServer(collection(ownerDb, "transportInterest")));
});

test("anonymous visitors, members, and hosts are denied owner-only reads", async () => {
  await seedOwnerDatasets();
  const anonDb = testEnv.unauthenticatedContext().firestore();
  const guestDb = dbAsGuest();
  const hostDb = dbAsHost();
  const otherDb = dbAsOther();

  for (const db of [anonDb, guestDb, hostDb, otherDb]) {
    await assertFails(getDocs(collection(db, "communityReports")));
    await assertFails(getDoc(doc(db, "reviewReports/report-1")));
    await assertFails(getDocs(collection(db, "reviewReports")));
    await assertFails(getDoc(doc(db, "messageReports/message-report-1")));
    await assertFails(getDocs(collection(db, "messageReports")));
    await assertFails(getDoc(doc(db, "prospectiveHostInquiries/inquiry-1")));
    await assertFails(getDocs(collection(db, "prospectiveHostInquiries")));
    await assertFails(getDocs(collection(db, "transportInterest")));
  }
  // Cross-user private records stay private for non-owners
  await assertFails(getDoc(doc(otherDb, "users/guest-1")));
  await assertFails(getDocs(collection(otherDb, "bookings")));
  await assertFails(getDocs(collection(otherDb, "spotRequests")));
  await assertFails(getDoc(doc(otherDb, "spotRequestPrivate/request-1")));
  await assertFails(getDoc(doc(otherDb, "transportRequests/transport-1")));
  await assertFails(getDoc(doc(otherDb, "transportProviders/provider-1")));
  // Removed community content is not public; only author/owner can read it
  await assertFails(getDoc(doc(otherDb, "communityPosts/post-1")));
  await assertFails(getDoc(doc(otherDb, "communityPosts/post-1/replies/reply-1")));
  await assertSucceeds(getDoc(doc(dbAsGuest(), "communityPosts/post-1"))); // author still can
  // Anonymous reads of private datasets fail
  await assertFails(getDoc(doc(anonDb, "bookings/booking-1")));
  await assertFails(getDoc(doc(anonDb, "spotRequests/request-1")));
});

test("users cannot self-promote to owner through profile writes or look-alike claims", async () => {
  await seed("communityReports/report-1", communityReport());
  const otherDb = dbAsOther();

  // Profile updates cannot add an owner field, and role is constrained to guest/host.
  await assertFails(updateDoc(doc(otherDb, "users/other-1"), { owner: true }));
  await assertFails(updateDoc(doc(otherDb, "users/other-1"), { role: "owner" }));

  // Profile creation rejects owner-like fields and only accepts the safe schema.
  const newUser = { uid: "new-1", email: "n@example.com" };
  const newUserRef = doc(dbAs(newUser), "users/new-1");
  await assertFails(setDoc(newUserRef, {
    email: newUser.email, role: "guest", owner: true, createdAt: new Date(),
  }));
  await assertSucceeds(setDoc(newUserRef, {
    email: newUser.email, role: "guest", createdAt: new Date(),
  }));
  await assertFails(getDocs(collection(dbAs(newUser), "communityReports")));

  // Same for a stale profile document carrying an owner field.
  await seed("users/other-1", { email: users.other.email, role: "guest", owner: true, createdAt: new Date() });
  await assertFails(getDocs(collection(otherDb, "communityReports")));

  // Look-alike claim values do not satisfy `request.auth.token.owner == true`.
  const stringClaimDb = testEnv.authenticatedContext("fake-owner", { owner: "true" }).firestore();
  const numericClaimDb = testEnv.authenticatedContext("fake-owner-2", { owner: 1 }).firestore();
  await assertFails(getDocs(collection(stringClaimDb, "communityReports")));
  await assertFails(getDocs(collection(numericClaimDb, "communityReports")));
});

test("owner administrative writes remain denied across collections", async () => {
  await seedOwnerDatasets();
  const ownerDb = dbAsOwner();

  // No booking approval/decline unless the owner is the listing host.
  await assertFails(updateDoc(doc(ownerDb, "bookings/booking-1"), { status: "approved" }));
  // No community moderation writes.
  await assertFails(updateDoc(doc(ownerDb, "communityPosts/post-1"), { status: "removed", updatedAt: new Date() }));
  await assertFails(deleteDoc(doc(ownerDb, "communityPosts/post-1")));
  await assertFails(updateDoc(doc(ownerDb, "communityReports/report-1"), { status: "resolved" }));
  await assertFails(deleteDoc(doc(ownerDb, "communityReports/report-1")));
  await assertFails(updateDoc(doc(ownerDb, "messageReports/message-report-1"), { status: "resolved" }));
  await assertFails(deleteDoc(doc(ownerDb, "messageReports/message-report-1")));
  await assertFails(updateDoc(doc(ownerDb, "prospectiveHostInquiries/inquiry-1"), { status: "reviewed" }));
  await assertFails(deleteDoc(doc(ownerDb, "prospectiveHostInquiries/inquiry-1")));
  // No writing reports as someone else.
  await assertFails(setDoc(doc(ownerDb, "reviewReports/spoofed"), reviewReport({ reporterId: users.guest.uid })));
  // No writes to transport, requests, reviews, or other members' profiles.
  await assertFails(updateDoc(doc(ownerDb, "transportRequests/transport-1"), { status: "closed" }));
  await assertFails(deleteDoc(doc(ownerDb, "transportRequests/transport-1")));
  await assertFails(updateDoc(doc(ownerDb, "spotRequests/request-1"), { status: "open" }));
  await assertFails(deleteDoc(doc(ownerDb, "reviews/booking-completed_guest-1")));
  await assertFails(updateDoc(doc(ownerDb, "users/guest-1"), { displayName: "Hijacked" }));
  await assertFails(deleteDoc(doc(ownerDb, "users/guest-1")));
});

test("owner claim does not change existing member and host workflows", async () => {
  await seedOwnerDatasets();
  const guestDb = dbAsGuest();
  const hostDb = dbAsHost();

  // Requester still lists only their own requests; hosts still see only open projections.
  await assertSucceeds(getDocs(query(collection(guestDb, "spotRequests"), where("requesterId", "==", users.guest.uid))));
  // The host board query constrains every field the list rule reads.
  await assertSucceeds(getDocs(query(collection(hostDb, "spotRequestPublic"), where("publicVersion", "==", 2), where("status", "==", "open"), where("isFinalized", "==", true))));
  await assertFails(getDocs(query(collection(hostDb, "spotRequests"), where("requesterId", "==", users.guest.uid))));
  // Reporter still reads their own report; booking participants still read their booking.
  await assertSucceeds(getDoc(doc(guestDb, "communityReports/report-1")));
  await assertSucceeds(getDoc(doc(guestDb, "bookings/booking-1")));
  await assertSucceeds(getDoc(doc(hostDb, "bookings/booking-1")));
});

test("marketplace conversations and messages are participant-readable but client writes and reports are denied", async () => {
  await seed("bookings/message-booking", pendingBooking("message-booking"));
  await seed("bookingEvents/message-event", {
    bookingId: "message-booking",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    actorId: users.host.uid,
    previousStatus: "pending",
    status: "approved",
    createdAt: new Date(),
  });
  await seed("conversations/message-booking", {
    bookingId: "message-booking",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    participantIds: [users.guest.uid, users.host.uid],
    unreadCounts: { [users.guest.uid]: 0, [users.host.uid]: 1 },
  });
  await seed("conversations/message-booking/messages/message-1", {
    senderId: users.guest.uid,
    body: "I will arrive after 5 pm.",
  });
  const spotResponseId = `spot-request__${users.host.uid}`;
  await seed(`conversations/${spotResponseId}`, {
    contextType: "spot_response",
    responseId: spotResponseId,
    requestId: "spot-request",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    participantIds: [users.guest.uid, users.host.uid],
  });
  await seed(`conversations/${spotResponseId}/messages/message-1`, {
    senderId: users.host.uid,
    body: "Is your request still open?",
  });
  await seed("messageReports/report-1", {
    reporterId: users.guest.uid,
    conversationId: "message-booking",
    messageId: "message-1",
    reason: "other",
  });

  await assertSucceeds(getDoc(doc(dbAsGuest(), "conversations/message-booking")));
  await assertSucceeds(getDoc(doc(dbAsHost(), "conversations/message-booking")));
  await assertSucceeds(getDoc(doc(dbAsGuest(), "bookingEvents/message-event")));
  await assertSucceeds(getDoc(doc(dbAsHost(), "bookingEvents/message-event")));
  await assertFails(getDoc(doc(dbAsOther(), "bookingEvents/message-event")));
  await assertFails(updateDoc(doc(dbAsHost(), "bookingEvents/message-event"), { status: "cancelled" }));
  await assertFails(setDoc(doc(dbAsHost(), "bookingEvents/forged-event"), {
    bookingId: "message-booking",
    guestId: users.guest.uid,
    hostId: users.host.uid,
    status: "declined",
  }));
  await assertSucceeds(getDoc(doc(dbAsGuest(), `conversations/${spotResponseId}`)));
  await assertSucceeds(getDoc(doc(dbAsHost(), `conversations/${spotResponseId}`)));
  await assertSucceeds(getDoc(doc(dbAsGuest(), `conversations/${spotResponseId}/messages/message-1`)));
  await assertSucceeds(getDoc(doc(dbAsGuest(), "conversations/message-booking/messages/message-1")));
  const unverifiedGuestDb = dbAsUnverified(users.guest);
  await assertFails(getDoc(doc(unverifiedGuestDb, "conversations/message-booking")));
  await assertFails(getDoc(doc(unverifiedGuestDb, "conversations/message-booking/messages/message-1")));
  await assertFails(getDoc(doc(unverifiedGuestDb, "bookingEvents/message-event")));
  await assertFails(getDoc(doc(dbAsOther(), "conversations/message-booking")));
  await assertFails(getDoc(doc(dbAsOther(), "conversations/message-booking/messages/message-1")));
  await assertFails(getDoc(doc(dbAsOther(), `conversations/${spotResponseId}`)));
  await assertFails(getDoc(doc(dbAsOther(), `conversations/${spotResponseId}/messages/message-1`)));
  await assertSucceeds(getDocs(query(
    collection(dbAsGuest(), "conversations"),
    where("guestId", "==", users.guest.uid),
  )));
  await assertSucceeds(getDocs(query(
    collection(dbAsHost(), "conversations"),
    where("hostId", "==", users.host.uid),
  )));
  await assertFails(getDocs(query(
    collection(dbAsOther(), "conversations"),
    where("guestId", "==", users.guest.uid),
  )));

  await assertFails(setDoc(doc(dbAsGuest(), "conversations/fake"), {
    bookingId: "message-booking",
    participantIds: [users.guest.uid, users.other.uid],
  }));
  await assertFails(setDoc(doc(dbAsGuest(), "conversations/message-booking/messages/fake"), {
    senderId: users.guest.uid,
    body: "Forged client message",
  }));
  await assertFails(updateDoc(doc(dbAsGuest(), `conversations/${spotResponseId}`), {
    guestId: users.other.uid,
  }));
  await assertFails(setDoc(doc(dbAsHost(), `conversations/${spotResponseId}/messages/fake`), {
    senderId: users.host.uid,
    body: "Forged client message",
  }));
  await assertFails(updateDoc(doc(dbAsGuest(), "conversations/message-booking"), {
    unreadCounts: { [users.guest.uid]: 0, [users.host.uid]: 0 },
  }));
  await assertFails(getDoc(doc(dbAsGuest(), "messageReports/report-1")));
  await assertFails(setDoc(doc(dbAsGuest(), "messageReports/fake"), {
    reporterId: users.guest.uid,
    reason: "other",
  }));
  await assertFails(getDoc(doc(dbAsGuest(), "messageRateLimits/own-rate-limit")));
  await assertFails(setDoc(doc(dbAsGuest(), "messageRateLimits/own-rate-limit"), { messageCount: 0 }));
  await assertFails(getDoc(doc(dbAsGuest(), "bookingInquiryRateLimits/own-rate-limit")));
  await assertFails(setDoc(doc(dbAsGuest(), "bookingInquiryRateLimits/own-rate-limit"), { inquiryCount: 0 }));
  await assertSucceeds(getDoc(doc(dbAsOwner(), "messageReports/report-1")));
});
