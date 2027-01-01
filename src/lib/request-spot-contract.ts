export type SpotRequestStatus = "draft" | "open" | "pending_confirmation" | "closed" | "unknown";

export type SpotRequestOwnership = {
  requesterId?: string;
  status?: string;
  isFinalized?: boolean;
};

export function normalizeSpotRequestStatus(
  rawStatus?: unknown,
  isFinalized?: unknown
): SpotRequestStatus {
  const value = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";

  if (value === "draft") return "draft";
  if (value === "open") return "open";
  if (value === "pending_confirmation") return "pending_confirmation";
  if (value === "closed") return "closed";
  if (!value && isFinalized === true) return "open";
  return "unknown";
}

export function spotRequestStatusLabel(status: SpotRequestStatus): string {
  if (status === "draft") return "Draft";
  if (status === "open") return "Open to hosts";
  if (status === "pending_confirmation") return "Awaiting host confirmation";
  if (status === "closed") return "Closed";
  return "Status unknown";
}

export type SpotRequestClosureReason =
  | "booking_approved"
  | "dates_expired"
  | "requester_abandoned"
  | "requester_closed"
  | "";

export function spotRequestClosureLabel(reason: SpotRequestClosureReason): string {
  if (reason === "booking_approved") return "Closed because a host approved your booking inquiry.";
  if (reason === "dates_expired") return "Closed because the requested dates passed before a host confirmed.";
  if (reason === "requester_abandoned") return "Closed when you cancelled the pending booking inquiry.";
  return "This request is closed. Hosts cannot submit new responses; existing responses remain available here.";
}

export function isFinalizedOpenRequest(request: SpotRequestOwnership): boolean {
  const status = normalizeSpotRequestStatus(request.status, request.isFinalized);
  return status === "open" && request.isFinalized !== false;
}

export function createLinkedResponseId(requestId: unknown, hostId: unknown): string | null {
  const safeRequestId = typeof requestId === "string" ? requestId.trim() : "";
  const safeHostId = typeof hostId === "string" ? hostId.trim() : "";
  if (!safeRequestId || !safeHostId) return null;

  return `${encodeURIComponent(safeRequestId)}__${encodeURIComponent(safeHostId)}`;
}

export function readNonEmptyString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}
