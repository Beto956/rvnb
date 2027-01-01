import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export type RequestSpotPrivateFields = {
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  bestContactMethod: "Email" | "Phone" | "Text";
  openToNearby: boolean;
  notifyMatches: boolean;
  finalNotes: string;
  priorityPreferences: string[];
};

export async function saveSpotRequestDraft(
  requestId: string,
  draft: Record<string, unknown>,
): Promise<void> {
  const callable = httpsCallable<
    { requestId: string; draft: Record<string, unknown> },
    { requestId: string; status: "draft" }
  >(functions, "saveSpotRequestDraft");
  await callable({ requestId, draft });
}

export async function finalizeSpotRequest(
  requestId: string,
  privateFields: RequestSpotPrivateFields,
): Promise<void> {
  const callable = httpsCallable<
    { requestId: string; privateFields: RequestSpotPrivateFields },
    { requestId: string; status: "open" }
  >(functions, "finalizeSpotRequest");
  await callable({ requestId, privateFields });
}

export async function closeSpotRequest(requestId: string): Promise<void> {
  const callable = httpsCallable<
    { requestId: string },
    { requestId: string; status: "closed" }
  >(functions, "closeSpotRequest");
  await callable({ requestId });
}

// The respond page shares one field set with the legacy generic-offer write; these keys are
// stamped by the trusted callable itself and are rejected by its strict allowlist if sent.
const SERVER_MANAGED_RESPONSE_KEYS = new Set([
  "submissionType", "sourceType", "sourcePage", "status", "reviewStage",
  "requestId", "hostId", "requesterId", "createdAt", "updatedAt",
]);

export function linkedResponsePayload(
  response: Record<string, string | number | boolean>,
): Record<string, string | number | boolean> {
  return Object.fromEntries(
    Object.entries(response).filter(([key]) => !SERVER_MANAGED_RESPONSE_KEYS.has(key)),
  );
}

export async function submitLinkedSpotResponse(
  requestId: string,
  response: Record<string, string | number | boolean>,
): Promise<string> {
  const callable = httpsCallable<
    { requestId: string; response: typeof response },
    { responseId: string }
  >(functions, "submitLinkedSpotResponse");
  return (await callable({ requestId, response: linkedResponsePayload(response) })).data.responseId;
}

export async function acceptSpotResponse(input: {
  requestId: string;
  responseId: string;
  checkIn: string;
  checkOut: string;
  guestCount?: number;
  petCount?: number;
  additionalVehicleCount?: number;
}): Promise<{ bookingId: string; duplicate: boolean }> {
  const callable = httpsCallable<typeof input, { bookingId: string; duplicate: boolean }>(
    functions,
    "acceptSpotResponse",
  );
  return (await callable(input)).data;
}
