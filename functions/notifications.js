/* eslint-disable @typescript-eslint/no-require-imports */
const { createHash } = require("node:crypto");
const { FieldValue } = require("firebase-admin/firestore");

function notificationIdFor(recipientId, eventId) {
  return createHash("sha256").update(`${recipientId}:${eventId}`).digest("hex");
}

async function createNotification(transaction, db, notification) {
  const notificationId = notificationIdFor(notification.recipientId, notification.eventId);
  const notificationRef = db.collection("notifications").doc(notificationId);
  const existing = await transaction.get(notificationRef);
  if (!existing.exists) {
    transaction.create(notificationRef, {
      recipientId: notification.recipientId,
      ...(notification.recipientRole ? { recipientRole: notification.recipientRole } : {}),
      actorId: notification.actorId,
      eventId: notification.eventId,
      type: notification.type,
      entityId: notification.entityId,
      title: notification.title,
      body: notification.body,
      readAt: null,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  return notificationId;
}

module.exports = { createNotification, notificationIdFor };
