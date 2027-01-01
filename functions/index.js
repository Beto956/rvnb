/* eslint-disable @typescript-eslint/no-require-imports */
const admin = require("firebase-admin");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { FieldValue } = require("firebase-admin/firestore");
const inventory = require("./inventory");
const requestSpot = require("./request-spot");
const notifications = require("./notifications");
const messaging = require("./messaging");
const prospectiveHostInquiries = require("./prospective-host-inquiries");
const listings = require("./listings");

if (admin.apps.length === 0) admin.initializeApp();
const db = admin.firestore();

function callable(operation) {
  return async (request) => {
    try {
      return await operation(request);
    } catch (error) {
      if (error?.code === 10 || error?.code === "aborted" || error?.code === "ABORTED") {
        throw new HttpsError("aborted", "The operation changed while it was being submitted. Please review the latest state and retry.");
      }
      if (error instanceof inventory.InventoryError) {
        throw new HttpsError(error.code, error.message);
      }
      if (error instanceof requestSpot.RequestSpotError) {
        throw new HttpsError(error.code, error.message);
      }
      if (error instanceof messaging.MessagingError) {
        throw new HttpsError(error.code, error.message);
      }
      if (error instanceof prospectiveHostInquiries.ProspectiveHostInquiryError) {
        throw new HttpsError(error.code, error.message);
      }
      if (error instanceof listings.ListingError) {
        throw new HttpsError(error.code, error.message);
      }
      console.error("[RVNB] Callable failed", error);
      throw new HttpsError("internal", "The requested operation could not be completed.");
    }
  };
}

exports.getAvailability = onCall(callable((request) =>
  inventory.getAvailability(db, request.data)
));

exports.recordEmailVerified = onCall(callable(async (request) => {
  if (!request.auth) {
    throw new requestSpot.RequestSpotError("unauthenticated", "Sign in before updating account activity.");
  }
  if (request.auth.token?.email_verified !== true) {
    throw new requestSpot.RequestSpotError("failed-precondition", "Verify your email before recording this activity.");
  }
  await db.runTransaction(async (transaction) => {
    await notifications.createNotification(transaction, db, {
      recipientId: request.auth.uid,
      recipientRole: "account",
      actorId: request.auth.uid,
      eventId: `account-email-verified:${request.auth.uid}`,
      type: "account_email_verified",
      entityId: request.auth.uid,
      title: "Email address verified",
      body: "Your verified account can use marketplace request features.",
    });
  });
  return { recorded: true };
}));

exports.createBookingInquiry = onCall(callable((request) =>
  inventory.createBookingInquiry(db, request.auth, request.data)
));

exports.acceptSpotResponse = onCall(callable((request) =>
  inventory.acceptSpotResponse(db, request.auth, request.data)
));

exports.getHostInventory = onCall(callable((request) =>
  inventory.getHostInventory(db, request.auth, request.data)
));

exports.configureListingInventory = onCall(callable((request) =>
  inventory.configureListingInventory(db, request.auth, request.data)
));

exports.setListingDayMeta = onCall(callable((request) =>
  inventory.setListingDayMeta(db, request.auth, request.data)
));

exports.approveBooking = onCall(callable((request) =>
  inventory.approveBooking(db, request.auth, request.data)
));

exports.declineBooking = onCall(callable((request) =>
  inventory.declineBooking(db, request.auth, request.data)
));

exports.cancelBooking = onCall(callable((request) =>
  inventory.cancelBooking(db, request.auth, request.data)
));

exports.finalizeSpotRequest = onCall(callable((request) =>
  requestSpot.finalizeRequest(db, request.auth, request.data)
));

exports.closeSpotRequest = onCall(callable((request) =>
  requestSpot.closeRequest(db, request.auth, request.data)
));

exports.requestHostRole = onCall(callable(async (request) => {
  if (!request.auth) {
    throw new requestSpot.RequestSpotError("unauthenticated", "Sign in before requesting host access.");
  }
  if (request.auth.token?.email_verified !== true) {
    throw new requestSpot.RequestSpotError("failed-precondition", "Verify your email before requesting host access.");
  }
  if (request.auth.token?.owner === true) {
    return { role: "owner", hostOnboardingRequested: false };
  }
  const uid = request.auth.uid;
  const userRef = db.collection("users").doc(uid);
  const role = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(userRef);
    if (!snap.exists) {
      throw new requestSpot.RequestSpotError("not-found", "Complete initial profile setup before requesting host access.");
    }
    if (snap.data().role === "owner") {
      return "owner";
    }
    transaction.update(userRef, {
      role: "host",
      hostOnboardingRequestedAt: FieldValue.serverTimestamp(),
    });
    return "host";
  });
  if (role === "owner") {
    return { role: "owner", hostOnboardingRequested: false };
  }
  return { role: "host", hostOnboardingRequested: true };
}));

exports.saveSpotRequestDraft = onCall(callable((request) =>
  requestSpot.saveDraft(db, request.auth, request.data)
));

exports.submitLinkedSpotResponse = onCall(callable((request) =>
  requestSpot.createLinkedResponse(db, request.auth, request.data)
));

exports.getOrCreateConversation = onCall(callable((request) =>
  messaging.getOrCreateConversation(db, request.auth, request.data)
));

exports.getOrCreateSpotConversation = onCall(callable((request) =>
  messaging.getOrCreateSpotConversation(db, request.auth, request.data)
));

exports.sendMessage = onCall(callable((request) =>
  messaging.sendMessage(db, request.auth, request.data)
));

exports.markConversationRead = onCall(callable((request) =>
  messaging.markConversationRead(db, request.auth, request.data)
));

exports.reportMessage = onCall(callable((request) =>
  messaging.reportMessage(db, request.auth, request.data)
));

exports.resolveMessageReport = onCall(callable((request) =>
  messaging.resolveMessageReport(db, request.auth, request.data)
));

exports.createProspectiveHostInquiry = onCall(callable((request) =>
  prospectiveHostInquiries.createProspectiveHostInquiry(db, request.auth, request.data)
));

exports.createListing = onCall(callable((request) =>
  listings.createListing(db, request.auth, request.data)
));

exports.updateListing = onCall(callable((request) =>
  listings.updateListing(db, request.auth, request.data)
));

exports.updateListingPhotos = onCall(callable((request) =>
  listings.updateListingPhotos(db, admin.storage(), request.auth, request.data)
));
