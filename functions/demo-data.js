/* eslint-disable @typescript-eslint/no-require-imports */
const net = require("node:net");
const { randomBytes } = require("node:crypto");
const admin = require("firebase-admin");

const DEMO_PROJECT_ID = "demo-rvnb-local";
const DEMO_COUNTS = Object.freeze({ listings: 10, spotRequests: 10, prospectiveHostInquiries: 10 });
const CITIES = [
  { city: "Austin", state: "TX", timeZone: "America/Chicago", lat: 30.2672, lng: -97.7431 },
  { city: "Phoenix", state: "AZ", timeZone: "America/Phoenix", lat: 33.4484, lng: -112.074 },
  { city: "Denver", state: "CO", timeZone: "America/Denver", lat: 39.7392, lng: -104.9903 },
  { city: "Nashville", state: "TN", timeZone: "America/Chicago", lat: 36.1627, lng: -86.7816 },
  { city: "Orlando", state: "FL", timeZone: "America/New_York", lat: 28.5383, lng: -81.3792 },
  { city: "Portland", state: "OR", timeZone: "America/Los_Angeles", lat: 45.5152, lng: -122.6784 },
  { city: "Chicago", state: "IL", timeZone: "America/Chicago", lat: 41.8781, lng: -87.6298 },
  { city: "San Diego", state: "CA", timeZone: "America/Los_Angeles", lat: 32.7157, lng: -117.1611 },
  { city: "Atlanta", state: "GA", timeZone: "America/New_York", lat: 33.749, lng: -84.388 },
  { city: "Boise", state: "ID", timeZone: "America/Boise", lat: 43.615, lng: -116.2023 },
];

function parseLocalEndpoint(value, label) {
  const match = /^(localhost|127\.0\.0\.1):(\d{1,5})$/.exec(value || "");
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 65535) {
    throw new Error(`${label} must use a localhost or 127.0.0.1 emulator endpoint.`);
  }
  return { host: match[1], port: Number(match[2]), endpoint: value };
}

function validateDemoEnvironment(env = process.env) {
  const configuredProject = env.GCLOUD_PROJECT || env.GOOGLE_CLOUD_PROJECT;
  const projectId = env.RVNB_DEMO_PROJECT_ID || configuredProject || DEMO_PROJECT_ID;
  if (!/^demo-[a-z0-9][a-z0-9-]{0,48}$/.test(projectId)
    || (configuredProject && configuredProject !== projectId)
    || env.GOOGLE_APPLICATION_CREDENTIALS || env.FIREBASE_TOKEN || env.FIREBASE_CONFIG) {
    throw new Error("Demo seeding requires a matching demo-prefixed local project without Firebase credentials.");
  }
  const auth = parseLocalEndpoint(env.FIREBASE_AUTH_EMULATOR_HOST || "127.0.0.1:9099", "Auth Emulator");
  const firestore = parseLocalEndpoint(env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080", "Firestore Emulator");
  return { projectId, auth, firestore };
}

function generateDemoPassword() {
  return randomBytes(24).toString("base64url");
}

function emulatorAvailable(endpoint, label) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: endpoint.host, port: endpoint.port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`${label} is not responding at ${endpoint.endpoint}.`));
    }, 1500);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once("error", (error) => {
      clearTimeout(timer);
      reject(new Error(`${label} is not responding at ${endpoint.endpoint}: ${error.message}`));
    });
  });
}

function demoUid(role, index) {
  return index === 0 ? "rvnb-demo-owner" : `rvnb-demo-${role}-${String(index).padStart(2, "0")}`;
}

function demoEmail(role, index) {
  return `rvnb-demo-${role}-${String(index).padStart(2, "0")}@example.test`;
}

function demoListingId(index) {
  return `demo-listing-${String(index).padStart(2, "0")}`;
}

function demoRequestId(index) {
  return `demo-request-${String(index).padStart(2, "0")}`;
}

function demoInquiryId(index) {
  return `demo-host-inquiry-${String(index).padStart(2, "0")}`;
}

function coarseCoordinate(value, minimum, maximum) {
  let rounded = Math.round(value * 100) / 100;
  if (Math.abs(rounded - value) < 0.000001) {
    rounded = rounded + 0.01 <= maximum ? rounded + 0.01 : rounded - 0.01;
  }
  return Math.max(minimum, Math.min(maximum, Number(rounded.toFixed(2))));
}

function approximateCoordinates(lat, lng) {
  return {
    lat: coarseCoordinate(lat, -90, 90),
    lng: coarseCoordinate(lng, -180, 180),
  };
}

async function setDemoDocument(ref, data, collectionName, marked = true) {
  const existing = await ref.get();
  const existingData = existing.exists ? existing.data() : {};
  const ownedDemoRecord = marked
    ? existingData.isDemoRecord === true
    : existingData.requestId === ref.id
      && existingData.requesterId === data.requesterId
      && existingData.publicVersion === 2;
  if (existing.exists && !ownedDemoRecord) {
    throw new Error(`Refusing to overwrite non-demo data at ${collectionName}/${ref.id}.`);
  }
  await ref.set(marked ? { ...data, isDemoRecord: true } : data);
}

async function setDemoListingPrivate(ref, data) {
  const existing = await ref.get();
  if (existing.exists && existing.data().isDemoRecord !== true) {
    if (existing.data().hostId !== data.hostId) {
      throw new Error(`Refusing to overwrite an unrelated private listing at ${ref.path}.`);
    }
    await ref.set({
      exactLat: data.exactLat,
      exactLng: data.exactLng,
      geocodeAddress: data.geocodeAddress,
      placeId: data.placeId,
      updatedAt: data.updatedAt,
    }, { merge: true });
    return;
  }
  await ref.set({ ...data, isDemoRecord: true });
}

async function ensureDemoUser(auth, db, role, index, label, owner, password) {
  const uid = demoUid(role, index);
  const email = demoEmail(role, index);
  const displayName = `RVNB Demo ${label}`;
  let user;
  try {
    user = await auth.getUser(uid);
    if (user.email !== email || user.displayName !== displayName) {
      throw new Error(`Refusing to overwrite a non-demo Auth account at ${uid}.`);
    }
    await auth.updateUser(uid, { password, emailVerified: true });
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
    user = await auth.createUser({ uid, email, password, emailVerified: true, displayName });
  }
  if (owner) await auth.setCustomUserClaims(uid, { owner: true });
  const userRef = db.collection("users").doc(uid);
  const existing = await userRef.get();
  if (existing.exists && existing.data().isDemoAccount !== true) {
    throw new Error(`Refusing to overwrite a non-demo profile at users/${uid}.`);
  }
  await userRef.set({
    uid,
    email,
    displayName,
    role: owner ? "guest" : role,
    createdAt: admin.firestore.Timestamp.fromDate(new Date("2026-01-01T00:00:00.000Z")),
    isDemoAccount: true,
  });
  return { uid, email, role, displayName };
}

function buildDemoListing(index, hostId, city, now) {
  const pricingType = index === 2 ? "Weekly" : index === 3 ? "Monthly" : "Night";
  const pricing = {
    electricityMode: index === 1 ? "metered" : index === 2 ? "capped" : "included",
    includedElectricityKwh: index === 2 ? 10 : 0,
    electricityRatePerKwh: index === 1 ? 0.18 : index === 2 ? 0.21 : 0,
    refundableDeposit: index === 1 ? 150 : index === 2 ? 200 : index === 3 ? 300 : 0,
    cleaningFee: index === 1 ? 25 : 0,
    mandatoryFee: 0,
    mandatoryFeeLabel: "",
    petFee: 0,
    additionalVehicleFee: 0,
  };
  const rvTypesAllowed = ["Travel trailer", "5th wheel", "Class A"];
  const approximateLocation = approximateCoordinates(city.lat, city.lng);
  return {
    hostId,
    publicPrivacyVersion: 1,
    title: `Fictional RV space ${String(index).padStart(2, "0")}`,
    listingType: "rv_space",
    city: city.city,
    state: city.state,
    description: "Synthetic RVNB demonstration listing. This does not represent a real property.",
    price: pricingType === "Weekly" ? 420 : pricingType === "Monthly" ? 1800 : 65 + index * 5,
    pricingType,
    pricing,
    maxLengthFt: 42,
    hookups: "Full",
    power: "50A",
    water: "Yes",
    sewer: "Yes",
    petsAllowed: index % 2 === 0,
    wifi: true,
    pullThrough: index % 2 === 0,
    lat: approximateLocation.lat,
    lng: approximateLocation.lng,
    locationPrecision: "coarse",
    availabilityMode: "confirmed_inventory",
    propertyTimeZone: city.timeZone,
    inventoryConfirmedAt: now,
    inventoryUpdatedAt: now,
    createdAt: now,
    updatedAt: now,
    rvCompatibility: {
      rvTypesAllowed,
      maxHeightFt: 13,
      maxWidthFt: 8.5,
      entranceClearanceFt: 14,
      roadSurface: "gravel",
      siteAccess: "both",
      stepFreeEntrance: "unknown",
      additionalParkingSpaces: 1,
      accessInstructions: "",
      turningLimitations: "",
      restrictions: "",
    },
  };
}

async function seedDemoData(auth, db) {
  const password = generateDemoPassword();
  const owner = await ensureDemoUser(auth, db, "owner", 0, "Owner", true, password);
  const hosts = [];
  const travelers = [];
  const prospects = [];
  for (let index = 1; index <= DEMO_COUNTS.listings; index += 1) {
    hosts.push(await ensureDemoUser(auth, db, "host", index, `Host ${index}`, false, password));
    travelers.push(await ensureDemoUser(auth, db, "traveler", index, `Traveler ${index}`, false, password));
    prospects.push(await ensureDemoUser(auth, db, "prospect", index, `Prospective Host ${index}`, false, password));
  }

  const now = admin.firestore.Timestamp.now();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() + 30);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 3);
  const startDate = start.toISOString().slice(0, 10);
  const endDate = end.toISOString().slice(0, 10);

  for (let index = 1; index <= DEMO_COUNTS.listings; index += 1) {
    const city = CITIES[index - 1];
    const listingId = demoListingId(index);
    const listingCreated = buildDemoListing(index, hosts[index - 1].uid, city, now);
    await setDemoDocument(db.collection("listings").doc(listingId), listingCreated, "listings");
    await setDemoDocument(db.collection("listingInventory").doc(`${listingId}-space`), {
      listingId,
      hostId: hosts[index - 1].uid,
      label: "Demo space",
      kind: "unit",
      capacity: 1,
      active: true,
      createdAt: now,
    }, "listingInventory");
    await setDemoListingPrivate(db.collection("listingPrivate").doc(listingId), {
      hostId: hosts[index - 1].uid,
      accessInstructions: "",
      exactLat: city.lat,
      exactLng: city.lng,
      geocodeAddress: "",
      placeId: "",
      updatedAt: now,
    });

    const requestId = demoRequestId(index);
    const request = {
      requesterId: travelers[index - 1].uid,
      publicVersion: 2,
      status: "open",
      isFinalized: true,
      createdAt: now,
      updatedAt: now,
      finalizedAt: now,
      requestType: index % 2 === 0 ? "Work Stay" : "Personal Stay",
      locationText: city.city,
      city: city.city,
      state: city.state,
      startDate,
      endDate,
      flexibleDates: false,
      employerName: index % 2 === 0 ? `Fictional Employer ${index}` : "",
      teamName: index % 2 === 0 ? `Demo Crew ${index}` : "",
      teamLocation: index % 2 === 0 ? city.city : "",
      representativeRole: index % 2 === 0 ? "Crew coordinator" : "",
      workersCount: index % 2 === 0 ? 2 : 1,
      rigsCount: 1,
      spotsNeeded: 1,
      separateSpotsNeeded: false,
      singleCoordinator: true,
      stayDurationType: "Short-term",
      primaryRv: {
        rigType: "Travel Trailer",
        rigLength: "34",
        hookupsPreference: "50A + Sewer",
        pullThroughPreference: "Preferred",
        laundryNeed: "Any",
        petsTraveling: false,
      },
      moreThanOneRv: false,
      additionalRvs: [],
      hookupsNeeded: "50A + Sewer",
      budgetMax: 150,
      budgetPeriod: "Night",
      rvDetails: "",
      note: "Fictional demo request for local testing only.",
      isDemoRecord: true,
    };
    await setDemoDocument(db.collection("spotRequests").doc(requestId), request, "spotRequests");
    const publicRequest = { requestId, ...request };
    delete publicRequest.isDemoRecord;
    await setDemoDocument(db.collection("spotRequestPublic").doc(requestId), publicRequest, "spotRequestPublic", false);

    await setDemoDocument(db.collection("prospectiveHostInquiries").doc(demoInquiryId(index)), {
      ownerId: prospects[index - 1].uid,
      contactEmail: prospects[index - 1].email,
      displayName: prospects[index - 1].displayName,
      city: city.city,
      region: city.state,
      propertyType: index % 2 === 0 ? "rv_park" : "rv_space",
      message: `Fictional local demo inquiry ${index}: I may have a space for visiting RVs.`,
      status: "new",
      createdAt: now,
    }, "prospectiveHostInquiries");
  }

  return { owner, password };
}

function assertSafeDemoListingForPrivacyMigration(index, listing, privateListing) {
  const city = CITIES[index - 1];
  const hostId = demoUid("host", index);
  const forbiddenFields = [
    "exactLat", "exactLng", "geocodeAddress", "formattedAddress", "placeId",
    "address", "streetAddress", "exactAddress", "privateAddress",
    "accessInstructions", "arrivalInstructions", "gateCode",
  ];
  if (!city
    || listing.isDemoRecord !== true
    || listing.hostId !== hostId
    || (listing.publicPrivacyVersion !== undefined && listing.publicPrivacyVersion !== 1)
    || forbiddenFields.some((field) => Object.prototype.hasOwnProperty.call(listing, field))
    || listing.locationPrecision !== "coarse"
    || listing.lat !== approximateCoordinates(city.lat, city.lng).lat
    || listing.lng !== approximateCoordinates(city.lat, city.lng).lng
    || (listing.rvCompatibility?.accessInstructions !== undefined
      && listing.rvCompatibility.accessInstructions !== "")) {
    throw new Error(`Refusing to mark unverified public listing ${demoListingId(index)} as privacy-safe.`);
  }
  if (!privateListing
    || privateListing.hostId !== hostId
    || privateListing.exactLat !== city.lat
    || privateListing.exactLng !== city.lng) {
    throw new Error(`Refusing to mark ${demoListingId(index)} without its verified private location.`);
  }
}

async function migrateDemoListingPrivacy(db) {
  const listingSnapshot = await db.collection("listings").get();
  const expectedIds = CITIES.map((_, index) => demoListingId(index + 1)).sort();
  const actualIds = listingSnapshot.docs.map((snapshot) => snapshot.id).sort();
  if (actualIds.length !== expectedIds.length
    || actualIds.some((id, index) => id !== expectedIds[index])) {
    throw new Error("Refusing privacy migration unless the demo contains exactly the 10 expected listings.");
  }

  const verified = [];
  for (let index = 1; index <= DEMO_COUNTS.listings; index += 1) {
    const listingRef = db.collection("listings").doc(demoListingId(index));
    const privateRef = db.collection("listingPrivate").doc(demoListingId(index));
    const [listingSnapshot, privateSnapshot] = await Promise.all([listingRef.get(), privateRef.get()]);
    if (!listingSnapshot.exists || !privateSnapshot.exists) {
      throw new Error(`Refusing privacy migration for incomplete listing ${demoListingId(index)}.`);
    }
    const listing = listingSnapshot.data();
    assertSafeDemoListingForPrivacyMigration(index, listing, privateSnapshot.data());
    verified.push({ ref: listingRef, version: listing.publicPrivacyVersion });
  }

  const batch = db.batch();
  let updated = 0;
  for (const item of verified) {
    if (item.version !== 1) {
      batch.update(item.ref, { publicPrivacyVersion: 1 });
      updated += 1;
    }
  }
  if (updated > 0) await batch.commit();
  return updated;
}

async function cleanupDemoData(auth, db) {
  for (let index = 1; index <= DEMO_COUNTS.listings; index += 1) {
    const listingId = demoListingId(index);
    const resourceRef = db.collection("listingInventory").doc(`${listingId}-space`);
    const listingRef = db.collection("listings").doc(listingId);
    const listingPrivateRef = db.collection("listingPrivate").doc(listingId);
    const requestId = demoRequestId(index);
    const sourceRequestRef = db.collection("spotRequests").doc(requestId);
    const publicRequestRef = db.collection("spotRequestPublic").doc(requestId);
    const inquiryRef = db.collection("prospectiveHostInquiries").doc(demoInquiryId(index));
    for (const [ref, collectionName] of [
      [resourceRef, "listingInventory"],
      [listingRef, "listings"],
      [listingPrivateRef, "listingPrivate"],
      [sourceRequestRef, "spotRequests"],
      [inquiryRef, "prospectiveHostInquiries"],
    ]) {
      const snapshot = await ref.get();
      if (snapshot.exists) {
        if (snapshot.data().isDemoRecord !== true) {
          if (collectionName === "listingPrivate"
            && snapshot.data().hostId === demoUid("host", index)) {
            continue;
          }
          throw new Error(`Refusing to delete non-demo data at ${collectionName}/${ref.id}.`);
        }
        await ref.delete();
      }
    }
    const publicRequest = await publicRequestRef.get();
    if (publicRequest.exists) {
      const data = publicRequest.data();
      if (data.requestId !== requestId
        || data.requesterId !== demoUid("traveler", index)
        || data.publicVersion !== 2) {
        throw new Error(`Refusing to delete an unexpected public request at ${publicRequestRef.path}.`);
      }
      await publicRequestRef.delete();
    }
  }

  for (const [role, count] of [["owner", 0], ["host", 10], ["traveler", 10], ["prospect", 10]]) {
    const index = count === 0 ? 0 : 1;
    const end = count === 0 ? 0 : count;
    for (let current = index; current <= end; current += 1) {
      const uid = demoUid(role, current);
      const userRef = db.collection("users").doc(uid);
      const profile = await userRef.get();
      if (profile.exists) {
        if (profile.data().isDemoAccount !== true) {
          throw new Error(`Refusing to delete a non-demo profile at users/${uid}.`);
        }
        await userRef.delete();
      }
      try {
        const account = await auth.getUser(uid);
        if (account.email !== demoEmail(role, current) || account.displayName?.startsWith("RVNB Demo ") !== true) {
          throw new Error(`Refusing to delete an unexpected Auth account at ${uid}.`);
        }
        await auth.deleteUser(uid);
      } catch (error) {
        if (error.code !== "auth/user-not-found") throw error;
      }
    }
  }
}

async function run(command) {
  if (!["seed", "clean", "migrate-privacy"].includes(command)) {
    throw new Error("Use `seed`, `clean`, or `migrate-privacy` with this demo-only script.");
  }
  const endpoints = validateDemoEnvironment();
  process.env.FIREBASE_AUTH_EMULATOR_HOST = endpoints.auth.endpoint;
  await Promise.all([
    emulatorAvailable(endpoints.auth, "Auth Emulator"),
    emulatorAvailable(endpoints.firestore, "Firestore Emulator"),
  ]);
  const app = admin.initializeApp({ projectId: endpoints.projectId }, `rvnb-demo-${command}`);
  const db = admin.firestore(app);
  db.settings({ host: endpoints.firestore.endpoint, ssl: false });
  const auth = admin.auth(app);
  try {
    if (command === "seed") {
      const result = await seedDemoData(auth, db);
      console.log("Seeded 10 listings, 10 Request a Spot submissions, and 10 private prospective-host inquiries in the local demo emulator.");
      console.log(`Owner: ${result.owner.email}`);
      console.log("Traveler accounts: rvnb-demo-traveler-01@example.test through rvnb-demo-traveler-10@example.test");
      console.log("Host accounts: rvnb-demo-host-01@example.test through rvnb-demo-host-10@example.test");
      console.log("Prospective-host accounts: rvnb-demo-prospect-01@example.test through rvnb-demo-prospect-10@example.test");
      console.log(`Shared local-only password: ${result.password}`);
    } else if (command === "migrate-privacy") {
      const updated = await migrateDemoListingPrivacy(db);
      console.log(`Verified all 10 demo listings; updated ${updated} public privacy markers.`);
    } else {
      await cleanupDemoData(auth, db);
      console.log("Removed only the seeded local demo records and synthetic accounts.");
    }
  } finally {
    await app.delete();
  }
}

if (require.main === module) {
  run(process.argv[2]).catch((error) => {
    console.error(`[RVNB] Demo data operation failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  buildDemoListing,
  DEMO_COUNTS,
  DEMO_PROJECT_ID,
  generateDemoPassword,
  assertSafeDemoListingForPrivacyMigration,
  migrateDemoListingPrivacy,
  validateDemoEnvironment,
};
