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

async function scan(db) {
  const findings = {};
  for (const id of H) findings[id] = [];

  const [bookings, listings, reservations, conversations, requests, responses, inventory] =
    await Promise.all([
      db.collection("bookings").get(),
      db.collection("listings").get(),
      db.collection("listingReservations").get(),
      db.collection("conversations").get(),
      db.collection("spotRequests").get(),
      db.collection("hostOpportunities").get(),
      db.collection("inventoryDays").get(),
    ]);

  bookings.forEach((snapshot) => {
    const data = snapshot.data();
    if (typeof data.listingType !== "string" && typeof data.bookingType !== "string") {
      findings["H1 missing listingType"].push(snapshot.id);
      findings["H2 missing bookingType"].push(snapshot.id);
    }
    if (!data.cancellationPolicySnapshot || !data.cancellationPolicyVersion) {
      findings["H12 missing cancellation policy snapshot"].push(snapshot.id);
    }
    if (data.status === "pending" && !data.inventoryReservation) {
      findings["H9 pending legacy inquiry"].push(snapshot.id);
    }
  });
  listings.forEach((snapshot) => {
    const data = snapshot.data();
    if (typeof data.listingType !== "string") findings["H1 missing listingType"].push(snapshot.id);
    if (!data.propertyTimeZone) findings["H11 legacy UTC cancellationTimeZone"].push(snapshot.id);
  });
  reservations.forEach((snapshot) => findings["H4 legacy listingReservations"].push(snapshot.id));
  conversations.forEach((snapshot) => {
    if (!snapshot.data().lastMessageAt) findings["H7 legacy conversation missing lastMessageAt"].push(snapshot.id);
  });
  requests.forEach((snapshot) => {
    const data = snapshot.data();
    if (!data.startDate && !data.endDate) findings["H8 legacy request missing date fields"].push(snapshot.id);
    if (data.status === "closed") findings["H14 legacy closed Request a Spot"].push(snapshot.id);
  });
  responses.forEach((snapshot) => {
    if (["declined", "withdrawn"].includes(snapshot.data().responseStatus)) {
      findings["H10 declined/withdrawn response"].push(snapshot.id);
    }
  });
  inventory.forEach((snapshot) => {
    const data = snapshot.data();
    if (!snapshot.id || !data.resourceId) findings["H13 missing inventory resource"].push(snapshot.id);
  });

  return {
    mode: "dry-run",
    mutationCount: 0,
    h1_h14: H,
    findings,
  };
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
          const response = await fetch(`${base}/${encodeURIComponent(name)}?pageSize=1000`, {
            signal: AbortSignal.timeout(10000),
          });
          if (!response.ok) throw new Error(`Firestore emulator read failed: ${response.status}`);
          const body = await response.json();
          const entries = (body.documents || []).map((document) => {
            const id = document.name.split("/").at(-1);
            const data = {};
            for (const [key, value] of Object.entries(document.fields || {})) {
              if ("stringValue" in value) data[key] = value.stringValue;
              else if ("integerValue" in value) data[key] = Number(value.integerValue);
              else if ("booleanValue" in value) data[key] = value.booleanValue;
              else if ("nullValue" in value) data[key] = null;
              else data[key] = value;
            }
            return { id, data: () => data };
          });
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

module.exports = { H, assertSafeMode, scan };
