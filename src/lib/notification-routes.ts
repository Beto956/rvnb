export type NotificationRecipientRole = "host" | "traveler" | "account";

export type RoutableNotification = {
  type: string;
  entityId: string;
  recipientRole?: string | null;
};

// Every `type` written by functions/*.js must resolve here to a route that exists in src/app.
export const KNOWN_NOTIFICATION_TYPES = [
  "account_email_verified",
  "booking_requested",
  "booking_approved",
  "booking_declined",
  "booking_cancelled",
  "spot_response",
  "new_message",
] as const;

export const HOST_BOOKING_REQUESTS_PATH = "/host#booking-requests";
export const TRAVELER_TRIPS_PATH = "/account#my-trips";
export const ACCOUNT_PATH = "/account";
export const MY_REQUESTS_PATH = "/account/requests";
export const MESSAGES_PATH = "/account/messages";

function normalizedRole(value: unknown): NotificationRecipientRole | null {
  return value === "host" || value === "traveler" || value === "account" ? value : null;
}

function safeEntityId(value: unknown): string {
  return typeof value === "string" && value.trim() && !value.includes("/") ? value.trim() : "";
}

export function notificationHref(notification: RoutableNotification): string {
  const type = typeof notification.type === "string" ? notification.type : "";
  const entityId = safeEntityId(notification.entityId);
  const role = normalizedRole(notification.recipientRole);

  if (type === "new_message") {
    return entityId ? `${MESSAGES_PATH}?conversationId=${encodeURIComponent(entityId)}` : MESSAGES_PATH;
  }
  if (type === "spot_response") {
    return entityId ? `${MY_REQUESTS_PATH}?requestId=${encodeURIComponent(entityId)}` : MY_REQUESTS_PATH;
  }
  if (type === "booking_requested") return HOST_BOOKING_REQUESTS_PATH;
  if (type === "booking_approved" || type === "booking_declined") return TRAVELER_TRIPS_PATH;
  if (type === "booking_cancelled") {
    // Older records predate recipientRole; the traveler view is the safe default.
    return role === "host" ? HOST_BOOKING_REQUESTS_PATH : TRAVELER_TRIPS_PATH;
  }
  if (type.startsWith("account_")) return ACCOUNT_PATH;
  return ACCOUNT_PATH;
}
