# RVNB - Phase 2 Final Independent Retest Handoff

**Committed branch HEAD before current local additions:** `3be5f494271deafd0e11269e183822b34d45275d`
**Phase 2 remediation baseline:** `83948d80084b56dcf96470dfeaa6f6f93ea27993`
**Implementation branch:** `phase-2/final-closure`
**Final local candidate SHA:** none; current evidence/test/document changes are uncommitted.

## Independent verification scope

Independent Reviewer, Auditor, and Grok-equivalent verification must cover:

- Legacy conversation discovery and direct links.
- Immediate My Requests refresh.
- Listing edit amenity/type transitions.
- Host pending-confirmation feedback.
- Numeric caps and `budgetMax`.
- Fail-closed booking/listing compatibility.
- Expired/undated request handling.
- Transaction contention typed errors.
- Blocked-night booking UI.
- Deterministic monetary formatting.
- Trusted host-role assignment and unverified-email restrictions.
- MD-01/SEC-23 expression/mutation guard evidence.
- Existing listing creation/editing and 53-task closure scope.

No local PASS is an independent acceptance PASS.

## Handoff boundary

- Phase 2 remains NOT ACCEPTED.
- No Phase 3 implementation is authorized by this assignment. Isolated sandbox
  work does not require production deployment or live-money authorization, but
  it does require accepted Phase 2 evidence and separate written Phase 3 scope
  and backend authorization.
- Production release conditions remain open.

## Final local evidence and required retest — 2027-01-01

The local candidate's committed parent is
`3be5f494271deafd0e11269e183822b34d45275d`, which descends from
`83948d80084b56dcf96470dfeaa6f6f93ea27993`; no final candidate SHA exists.
The latest full regression on Node 24.13.1 completed 377 tests (371 passed,
0 failed, 6 skipped). It does not replace the required Node 22.23.5 run or
independent verification.

Reviewer/Grok retest scope must include:

1. Reproduce the named assertions in
   `PHASE2_FINAL_LOCAL_VERIFICATION_REPORT.md`, including verified-email
   writes, trusted host-role assignment, role-escalation denial, legacy
   booking fail-closed behavior, expired/undated request transitions,
   listing-type/amenity transitions, numerical boundaries, cancellation
   snapshot immutability, reserved IDs, typed contention, and legacy
   conversation list/direct lookup.
2. Resolve CPX-AC2/4/5 against FD-P2-01: verify the 30-create and 33-edit
   suites, test maximum valid payloads with the approved padding on all
   required Firestore and Storage paths, produce reproducible per-path cost
   baselines, and run all four mutations. The current local evidence covers
   one padded rule path and three static mutations; mutation (ii) is
   unexecuted because no numeric cost baseline is available.
3. Review the CP-02 role/path matrix cell by cell. The local matrix does not
   claim every role × operation cell has an allow/deny assertion or approved
   waiver.
4. Resolve CP-01-12 individually: `approveBooking` read amplification,
   cross-instance geocode rate limiting, refresh-persistent idempotency,
   nonce-based production CSP, and orphaned uploaded-photo cleanup.
5. Require the complete CP-03-06 `(from,to) × actor` state-transition matrix;
   current targeted lifecycle tests are not exhaustive.
6. Re-run the Node 22.23.5 verification on a clean fresh clone and capture the
   second-person CP-04-04 walkthrough. Recheck the signed-out redirect/reload
   and historical conversation access in browsers where those identities are
   available.
7. Review the `protobufjs@7.6.5` advisories and the scoped `7.6.6` remediation
   recommendation. No dependency change is included.

Isolated Phase 3 sandbox entry does not require production deployment or
live-money authorization, but it does require accepted Phase 2 evidence and
separate written Phase 3 authorization. Production release and live-money
activation remain separate later gates. No Phase 3 work was started.

**Current recommendation:** NOT READY FOR INDEPENDENT RETEST until the
material CPX, CP-01-12, and CP-03-06 evidence gaps are resolved or explicitly
accepted by the independent Reviewer and founder. Phase 2 remains NOT
ACCEPTED.
