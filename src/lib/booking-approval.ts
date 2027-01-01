import { httpsCallable } from "firebase/functions";
import { auth, functions } from "@/lib/firebase";

type OperationCode =
  | "unauthenticated"
  | "not-found"
  | "unauthorized"
  | "invalid-data"
  | "conflict"
  | "invalid-state"
  | "unknown";

export type SpotRequestOutcome = "reopened" | "closed_expired" | "closed_abandoned" | null;

export type BookingOperationResult =
  | { ok: true; bookingId: string; requestOutcome: SpotRequestOutcome }
  | { ok: false; code: OperationCode; message: string };

export class BookingOperationError extends Error {
  constructor(public readonly code: Exclude<OperationCode, "unknown">, message: string) {
    super(message);
    this.name = "BookingOperationError";
  }
}

export async function approveBooking(bookingId: string): Promise<BookingOperationResult> {
  return callBookingFunction("approveBooking", bookingId);
}

export async function declineBooking(bookingId: string): Promise<BookingOperationResult> {
  return callBookingFunction("declineBooking", bookingId);
}

export type CancelBookingOptions = {
  reason?: string;
  // FD-001: required when cancelling a pending inquiry created from a Request a Spot offer.
  reopenRequest?: boolean;
};

export async function cancelBooking(
  bookingId: string,
  options: string | CancelBookingOptions = "",
): Promise<BookingOperationResult> {
  const normalized = typeof options === "string" ? { reason: options } : options;
  const reason = (normalized.reason ?? "").trim();
  if (reason.length > 500) {
    return { ok: false, code: "invalid-data", message: "The cancellation note must be 500 characters or fewer." };
  }
  return callBookingFunction("cancelBooking", bookingId, {
    reason,
    ...(typeof normalized.reopenRequest === "boolean" ? { reopenRequest: normalized.reopenRequest } : {}),
  });
}

async function callBookingFunction(
  name: "approveBooking" | "declineBooking" | "cancelBooking",
  bookingId: string,
  extra: { reason?: string; reopenRequest?: boolean } = {},
): Promise<BookingOperationResult> {
  if (!auth.currentUser) {
    return { ok: false, code: "unauthenticated", message: "Please sign in again." };
  }
  if (!bookingId.trim()) {
    return { ok: false, code: "invalid-data", message: "This booking has no valid ID." };
  }
  try {
    const callable = httpsCallable<
      { bookingId: string; reason?: string; reopenRequest?: boolean },
      { bookingId: string; requestOutcome?: unknown }
    >(functions, name);
    const response = await callable({ bookingId: bookingId.trim(), ...extra });
    const outcome = response.data?.requestOutcome;
    return {
      ok: true,
      bookingId: bookingId.trim(),
      requestOutcome: outcome === "reopened" || outcome === "closed_expired" || outcome === "closed_abandoned"
        ? outcome : null,
    };
  } catch (error) {
    return toOperationFailure(error);
  }
}

function toOperationFailure(error: unknown): BookingOperationResult {
  if (error instanceof BookingOperationError) {
    return { ok: false, code: error.code, message: error.message };
  }

  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "").replace(/^functions\//, "");
    const message = error instanceof Error ? error.message : "The booking operation could not be completed.";
    const mapped: OperationCode =
      code === "unauthenticated" ? "unauthenticated"
        : code === "permission-denied" ? "unauthorized"
          : code === "invalid-argument" ? "invalid-data"
            : code === "not-found" ? "not-found"
              : code === "failed-precondition" || code === "aborted" ? "conflict"
                : "unknown";
    return { ok: false, code: mapped, message };
  }
  console.error(error);
  return { ok: false, code: "unknown", message: "The booking operation could not be completed." };
}
