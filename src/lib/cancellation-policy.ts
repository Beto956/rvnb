export const CANCELLATION_POLICY_VERSION = "phase2-inquiry-v1";

export const CANCELLATION_POLICY_SUMMARY =
  "Phase 2 is an inquiry/reservation workflow with no online payment capture. " +
  "Approved stays may be cancelled before the property-local check-in date. " +
  "Pending requests may be cancelled or withdrawn; early departure, refunds, and live-money terms remain outside this interim policy.";

export function cancellationPolicySnapshot() {
  return {
    cancellationPolicyVersion: CANCELLATION_POLICY_VERSION,
    cancellationPolicyText: CANCELLATION_POLICY_SUMMARY,
  };
}
