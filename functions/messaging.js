/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto");
const { FieldValue } = require("firebase-admin/firestore");
const { createNotification } = require("./notifications");
const { validateDocumentId } = require("./document-id");

const MESSAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MESSAGE_RATE_LIMIT_COUNT = 20;
const MESSAGE_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const REPORT_REASONS = new Set(["harassment", "spam", "scam", "private_information", "other"]);

class MessagingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "MessagingError";
    this.code = code;
  }
}

function fail(code, message) {
  throw new MessagingError(code, message);
}

function actorId(auth) {
  if (!auth || typeof auth.uid !== "string" || !auth.uid) {
    fail("unauthenticated", "Sign in before using marketplace messages.");
  }
  if (auth.token?.email_verified !== true) {
    fail("failed-precondition", "Verify your email before using marketplace messages.");
  }
  return auth.uid;
}

function documentId(value, field) {
  return validateDocumentId(value, field, fail);
}

function bookingParticipants(booking) {
  const guestId = booking.guestId || booking.userId || booking.renterId || booking.travelerId || booking.uid;
  const hostId = booking.hostId;
  if (typeof guestId !== "string" || !guestId || typeof hostId !== "string" || !hostId || guestId === hostId) {
    fail("failed-precondition", "This booking does not have two verified participants.");
  }
  return { guestId, hostId };
}

async function verifiedBookingParticipants(db, transaction, booking) {
  const participants = bookingParticipants(booking);
  if (typeof booking.listingId === "string" && booking.listingId) {
    const listingSnap = await transaction.get(db.collection("listings").doc(booking.listingId));
    if (listingSnap.exists && listingSnap.data().hostId !== participants.hostId) {
      fail("failed-precondition", "The booking host does not match the listing owner.");
    }
  }
  return participants;
}

async function verifiedSpotResponseParticipants(db, transaction, responseId, knownResponseSnap) {
  const responseSnap = knownResponseSnap || await transaction.get(db.collection("hostOpportunities").doc(responseId));
  if (!responseSnap.exists) fail("not-found", "This host response could not be found.");
  const response = responseSnap.data();
  const requestId = response.requestId;
  const hostId = response.hostId;
  const guestId = response.requesterId;
  if (typeof requestId !== "string" || !requestId
    || typeof hostId !== "string" || !hostId
    || typeof guestId !== "string" || !guestId || guestId === hostId
    || responseId !== `${requestId}__${hostId}`
    || response.submissionType !== "respond_to_request"
    || response.sourceType !== "host_opportunity"
    || (response.responseStatus !== undefined
      && !["new", "accepted", "declined", "withdrawn"].includes(response.responseStatus))) {
    fail("failed-precondition", "This host response is not eligible for a private conversation.");
  }
  const requestRef = db.collection("spotRequests").doc(requestId);
  const publicRef = db.collection("spotRequestPublic").doc(requestId);
  const listingId = typeof response.listingId === "string" ? response.listingId : "";
  const listingRef = listingId ? db.collection("listings").doc(listingId) : null;
  const [requestSnap, publicSnap, listingSnap] = await Promise.all([
    transaction.get(requestRef),
    transaction.get(publicRef),
    listingRef ? transaction.get(listingRef) : Promise.resolve(null),
  ]);
  if (!requestSnap.exists || !publicSnap.exists) {
    fail("not-found", "The Request a Spot record could not be found.");
  }
  const request = requestSnap.data();
  const published = publicSnap.data();
  if (request.requesterId !== guestId || published.requesterId !== guestId
    || request.isFinalized !== true || published.isFinalized !== true
    || request.status !== published.status
    || !["open", "pending_confirmation", "closed"].includes(request.status)
    || (request.acceptedResponseId && request.acceptedResponseId !== responseId)) {
    fail("failed-precondition", "This host response is no longer available for conversation.");
  }
  // A response that has been converted keeps its booking ID through decline/withdrawal so the
  // thread stays governed by that booking's terminal state (FD-003 Part B).
  let bookingId = "";
  if (["accepted", "declined", "withdrawn"].includes(response.responseStatus)
    && typeof response.bookingId === "string" && response.bookingId) {
    bookingId = documentId(response.bookingId, "Booking ID");
    const bookingSnap = await transaction.get(db.collection("bookings").doc(bookingId));
    if (!bookingSnap.exists) fail("failed-precondition", "The accepted response has no matching booking.");
    const booking = bookingSnap.data();
    if (booking.requestId !== requestId || booking.responseId !== responseId
      || booking.guestId !== guestId || booking.hostId !== hostId) {
      fail("failed-precondition", "The accepted response does not match its booking participants.");
    }
  } else if (response.responseStatus === "accepted") {
    fail("failed-precondition", "The accepted response has no matching booking.");
  }
  if (listingSnap?.exists && listingSnap.data().hostId !== hostId) {
    fail("failed-precondition", "The response host does not manage its linked listing.");
  }
  return {
    participants: { guestId, hostId },
    requestId,
    listingId,
    bookingId,
    responseStatus: response.responseStatus || "new",
  };
}

function assertParticipant(uid, participants) {
  if (uid !== participants.guestId && uid !== participants.hostId) {
    fail("permission-denied", "Only the traveler and listing host can access this conversation.");
  }
  return participants.guestId === uid ? participants.hostId : participants.guestId;
}

async function getOrCreateConversation(db, auth, data) {
  const uid = actorId(auth);
  const bookingId = documentId(data?.bookingId, "Booking ID");
  const bookingRef = db.collection("bookings").doc(bookingId);
  const conversationRef = db.collection("conversations").doc(bookingId);
  await db.runTransaction(async (transaction) => {
    const [bookingSnap, conversationSnap] = await Promise.all([
      transaction.get(bookingRef),
      transaction.get(conversationRef),
    ]);
    if (!bookingSnap.exists) fail("not-found", "This booking could not be found.");
    const booking = bookingSnap.data();
    const participants = await verifiedBookingParticipants(db, transaction, booking);
    assertParticipant(uid, participants);
    if (conversationSnap.exists) {
      const current = conversationSnap.data();
      if (current.bookingId !== bookingId
        || current.guestId !== participants.guestId
        || current.hostId !== participants.hostId) {
        fail("data-loss", "The conversation participant record needs review.");
      }
      return;
    }

    transaction.create(conversationRef, {
      contextType: "booking",
      bookingId,
      listingId: typeof booking.listingId === "string" ? booking.listingId : "",
      guestId: participants.guestId,
      hostId: participants.hostId,
      participantIds: [participants.guestId, participants.hostId],
      unreadCounts: { [participants.guestId]: 0, [participants.hostId]: 0 },
      lastMessageText: "",
      lastMessageAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { conversationId: bookingId };
}

async function getOrCreateSpotConversation(db, auth, data) {
  const uid = actorId(auth);
  const responseId = documentId(data?.responseId, "Host response ID");
  const responseRef = db.collection("hostOpportunities").doc(responseId);
  const conversationRef = db.collection("conversations").doc(responseId);
  await db.runTransaction(async (transaction) => {
    const [responseSnap, conversationSnap] = await Promise.all([
      transaction.get(responseRef),
      transaction.get(conversationRef),
    ]);
    const context = await verifiedSpotResponseParticipants(db, transaction, responseId, responseSnap);
    assertParticipant(uid, context.participants);
    if (conversationSnap.exists) {
      const current = conversationSnap.data();
      if (current.contextType !== "spot_response"
        || current.responseId !== responseId
        || current.requestId !== context.requestId
        || current.guestId !== context.participants.guestId
        || current.hostId !== context.participants.hostId) {
        fail("data-loss", "The Request a Spot conversation participant record needs review.");
      }
      // Threads opened before acceptance learn their booking once the offer converts.
      if (context.bookingId
        && current.bookingId !== context.bookingId
        && !["declined", "withdrawn"].includes(responseSnap.data().responseStatus)) {
        transaction.update(conversationRef, {
          bookingId: context.bookingId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      return;
    }
    if (["declined", "withdrawn"].includes(responseSnap.data().responseStatus)) {
      fail("failed-precondition", "A declined or withdrawn offer has no eligible conversation.");
    }
    transaction.create(conversationRef, {
      contextType: "spot_response",
      responseId,
      requestId: context.requestId,
      bookingId: context.bookingId,
      listingId: context.listingId,
      guestId: context.participants.guestId,
      hostId: context.participants.hostId,
      participantIds: [context.participants.guestId, context.participants.hostId],
      unreadCounts: { [context.participants.guestId]: 0, [context.participants.hostId]: 0 },
      lastMessageText: "",
      lastMessageAt: FieldValue.serverTimestamp(),
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { conversationId: responseId };
}

async function verifiedConversationParticipants(db, transaction, conversationId, conversation, bookingSnap) {
  if (conversation.contextType === "spot_response") {
    if (conversation.responseId !== conversationId) {
      fail("permission-denied", "Request a Spot conversation membership could not be verified.");
    }
    const context = await verifiedSpotResponseParticipants(db, transaction, conversationId);
    if (conversation.requestId !== context.requestId
      || conversation.guestId !== context.participants.guestId
      || conversation.hostId !== context.participants.hostId) {
      fail("permission-denied", "Request a Spot conversation membership could not be verified.");
    }
    return {
      ...context.participants,
      governingBookingId: context.bookingId,
      governingResponseStatus: context.responseStatus,
    };
  }
  if (!bookingSnap.exists) fail("not-found", "This conversation is unavailable.");
  const participants = await verifiedBookingParticipants(db, transaction, bookingSnap.data());
  if (conversation.bookingId !== conversationId
    || conversation.guestId !== participants.guestId
    || conversation.hostId !== participants.hostId) {
    fail("permission-denied", "Conversation membership could not be verified.");
  }
  return { ...participants, governingBookingId: conversationId };
}

// The booking that governs a thread is resolved from the trusted response record, never from
// the conversation's cached bookingId, so pre-acceptance threads cannot bypass terminal states.
async function assertMessageThreadWritable(
  db,
  transaction,
  conversation,
  bookingSnap,
  governingBookingId,
  governingResponseStatus,
) {
  if (conversation.contextType === "spot_response"
    && ["declined", "withdrawn"].includes(governingResponseStatus)) {
    fail("failed-precondition", "This conversation is closed to new messages after the response ends.");
  }
  let booking = bookingSnap.exists ? bookingSnap.data() : null;
  if (conversation.contextType === "spot_response") {
    booking = null;
    if (typeof governingBookingId === "string" && governingBookingId) {
      const linkedBooking = await transaction.get(
        db.collection("bookings").doc(documentId(governingBookingId, "Booking ID"))
      );
      booking = linkedBooking.exists ? linkedBooking.data() : null;
    }
  }
  if (booking && ["declined", "cancelled"].includes(booking.status)) {
    fail("failed-precondition", "This conversation is closed to new messages after the booking ends.");
  }
}

async function sendMessage(db, auth, data) {
  const uid = actorId(auth);
  const conversationId = documentId(data?.conversationId, "Conversation ID");
  const messageId = documentId(data?.messageId, "Message ID");
  if (!MESSAGE_ID_PATTERN.test(messageId)) fail("invalid-argument", "Message ID must be a UUID.");
  if (typeof data?.body !== "string" || data.body.trim().length < 1 || data.body.trim().length > 2000) {
    fail("invalid-argument", "Messages must contain between 1 and 2,000 characters.");
  }
  const body = data.body.trim();
  const conversationRef = db.collection("conversations").doc(conversationId);
  const bookingRef = db.collection("bookings").doc(conversationId);
  const messageRef = conversationRef.collection("messages").doc(messageId);
  const rateLimitId = createHash("sha256").update(uid).digest("hex");
  const rateLimitRef = db.collection("messageRateLimits").doc(rateLimitId);
  const requestAtMillis = Date.now();
  let duplicate = false;

  await db.runTransaction(async (transaction) => {
    const [conversationSnap, bookingSnap, messageSnap, rateLimitSnap] = await Promise.all([
      transaction.get(conversationRef),
      transaction.get(bookingRef),
      transaction.get(messageRef),
      transaction.get(rateLimitRef),
    ]);
    if (!conversationSnap.exists) {
      fail("not-found", "This conversation is unavailable.");
    }
    const participants = await verifiedConversationParticipants(
      db, transaction, conversationId, conversationSnap.data(), bookingSnap
    );
    const recipientId = assertParticipant(uid, participants);
    const conversation = conversationSnap.data();
    if (messageSnap.exists) {
      const existing = messageSnap.data();
      if (existing.senderId === uid && existing.body === body) {
        duplicate = true;
        return;
      }
      fail("already-exists", "This message ID has already been used.");
    }

    await assertMessageThreadWritable(
      db,
      transaction,
      conversation,
      bookingSnap,
      participants.governingBookingId,
      participants.governingResponseStatus,
    );

    const rateLimit = rateLimitSnap.exists ? rateLimitSnap.data() : {};
    const withinWindow = Number.isSafeInteger(rateLimit.windowStartMillis)
      && requestAtMillis >= rateLimit.windowStartMillis
      && requestAtMillis - rateLimit.windowStartMillis < MESSAGE_RATE_LIMIT_WINDOW_MS;
    const messageCount = withinWindow
      && Number.isInteger(rateLimit.messageCount)
      && rateLimit.messageCount >= 0
      ? rateLimit.messageCount : 0;
    if (messageCount >= MESSAGE_RATE_LIMIT_COUNT) {
      fail("resource-exhausted", "Message limit reached. Wait a minute before sending more messages.");
    }

    const unreadCounts = conversation.unreadCounts && typeof conversation.unreadCounts === "object"
      ? conversation.unreadCounts : {};
    const currentUnread = Number.isInteger(unreadCounts[recipientId]) && unreadCounts[recipientId] >= 0
      ? unreadCounts[recipientId] : 0;
    await createNotification(transaction, db, {
      recipientId,
      recipientRole: recipientId === participants.hostId ? "host" : "traveler",
      actorId: uid,
      eventId: `message:${conversationId}:${messageId}`,
      type: "new_message",
      entityId: conversationId,
      title: "New marketplace message",
      body: body.slice(0, 120),
    });
    transaction.create(messageRef, {
      senderId: uid,
      body,
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.update(conversationRef, {
      lastMessageText: body.slice(0, 120),
      lastMessageAt: FieldValue.serverTimestamp(),
      unreadCounts: { ...unreadCounts, [recipientId]: currentUnread + 1 },
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(rateLimitRef, {
      windowStartMillis: withinWindow ? rateLimit.windowStartMillis : requestAtMillis,
      messageCount: messageCount + 1,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { messageId, duplicate };
}

async function markConversationRead(db, auth, data) {
  const uid = actorId(auth);
  const conversationId = documentId(data?.conversationId, "Conversation ID");
  const conversationRef = db.collection("conversations").doc(conversationId);
  const bookingRef = db.collection("bookings").doc(conversationId);
  await db.runTransaction(async (transaction) => {
    const [conversationSnap, bookingSnap] = await Promise.all([
      transaction.get(conversationRef),
      transaction.get(bookingRef),
    ]);
    if (!conversationSnap.exists) {
      fail("not-found", "This conversation is unavailable.");
    }
    const participants = await verifiedConversationParticipants(
      db, transaction, conversationId, conversationSnap.data(), bookingSnap
    );
    assertParticipant(uid, participants);
    const conversation = conversationSnap.data();
    const unreadCounts = conversation.unreadCounts && typeof conversation.unreadCounts === "object"
      ? conversation.unreadCounts : {};
    transaction.update(conversationRef, {
      unreadCounts: { ...unreadCounts, [uid]: 0 },
      updatedAt: FieldValue.serverTimestamp(),
    });
  });
  return { conversationId, read: true };
}

async function reportMessage(db, auth, data) {
  const uid = actorId(auth);
  const conversationId = documentId(data?.conversationId, "Conversation ID");
  const messageId = documentId(data?.messageId, "Message ID");
  if (!REPORT_REASONS.has(data?.reason)) fail("invalid-argument", "Choose a supported report reason.");
  const details = data.details === undefined ? "" : data.details;
  if (typeof details !== "string" || details.length > 500) {
    fail("invalid-argument", "Report details may not exceed 500 characters.");
  }
  const conversationRef = db.collection("conversations").doc(conversationId);
  const bookingRef = db.collection("bookings").doc(conversationId);
  const messageRef = conversationRef.collection("messages").doc(messageId);
  const reportId = createHash("sha256")
    .update(`${conversationId}:${messageId}:${uid}`)
    .digest("hex");
  const reportRef = db.collection("messageReports").doc(reportId);
  let duplicate = false;
  await db.runTransaction(async (transaction) => {
    const [conversationSnap, bookingSnap, messageSnap, reportSnap] = await Promise.all([
      transaction.get(conversationRef),
      transaction.get(bookingRef),
      transaction.get(messageRef),
      transaction.get(reportRef),
    ]);
    if (!conversationSnap.exists || !messageSnap.exists) {
      fail("not-found", "The message to report could not be found.");
    }
    const participants = await verifiedConversationParticipants(
      db, transaction, conversationId, conversationSnap.data(), bookingSnap
    );
    assertParticipant(uid, participants);
    if (reportSnap.exists) {
      duplicate = true;
      return;
    }
    transaction.create(reportRef, {
      conversationId,
      bookingId: conversationId,
      messageId,
      reporterId: uid,
      reason: data.reason,
      details: details.trim(),
      status: "new",
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { reportId, duplicate };
}

async function resolveMessageReport(db, auth, data) {
  const uid = actorId(auth);
  if (auth.token?.owner !== true) {
    fail("permission-denied", "Only an authorized owner can resolve message reports.");
  }
  const reportId = documentId(data?.reportId, "Report ID");
  const resolutionNote = data?.resolutionNote === undefined ? "" : data.resolutionNote;
  if (typeof resolutionNote !== "string" || resolutionNote.trim().length > 500) {
    fail("invalid-argument", "Resolution notes may not exceed 500 characters.");
  }
  const reportRef = db.collection("messageReports").doc(reportId);
  let duplicate = false;
  await db.runTransaction(async (transaction) => {
    const reportSnap = await transaction.get(reportRef);
    if (!reportSnap.exists) fail("not-found", "This message report could not be found.");
    if (reportSnap.data().status === "resolved") {
      duplicate = true;
      return;
    }
    if (reportSnap.data().status !== "new") {
      fail("failed-precondition", "This message report cannot be resolved from its current status.");
    }
    transaction.update(reportRef, {
      status: "resolved",
      resolvedBy: uid,
      resolvedAt: FieldValue.serverTimestamp(),
      resolutionNote: resolutionNote.trim(),
    });
  });
  return { reportId, duplicate, status: "resolved" };
}

module.exports = {
  MessagingError,
  getOrCreateConversation,
  getOrCreateSpotConversation,
  markConversationRead,
  reportMessage,
  resolveMessageReport,
  sendMessage,
};
