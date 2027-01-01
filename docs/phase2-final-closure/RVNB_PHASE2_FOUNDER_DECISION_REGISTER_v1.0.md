# RVNB — Phase 2 Founder Decision Register v1.0

- **Candidate SHA:** `83948d80084b56dcf96470dfeaa6f6f93ea27993` (branch `phase-2/core-marketplace`)
- **Author:** Sage (independent consolidation), incorporating Reviewer CP-02 proposal (`890aeb1a…`), Auditor amendments and matrix (`7d9a5314…`), and Developer file map (`c9434375…`).
- **Status:** **PROPOSAL ONLY.** Every entry below is a Recommendation awaiting Beto's written decision. Sage authorizes nothing and waives nothing.
- **Boundary:** Routine engineering fixes (such as wiring `loadConversationById`, refreshing `use-my-requests`, stripping RV amenity keys on type switch, mapping transaction `ABORTED` errors, or fixing `string()` slash rejection) are tracked in `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv` and do **not** require founder policy decisions. Only policy, scope, supersession, deferral, legal/credibility, and production/Phase 3 authorization decisions appear here.

---

## Summary Index

| ID | Related Acceptance / Finding IDs | Related Task IDs | Decision Needed | Affects Phase 3 | Legal / Prof. Review | Blocks Phase 2 |
|---|---|---|---|---|---|---|
| **FD-P2-01** | CPX-AC2, CPX-AC4, CPX-AC5, P2-REL-19 (expr-cost part) | CP-02-11, CP-02-12, CP-02-13 | Approve Reviewer+Auditor replacement criteria superseding listing-rule expression-cost <=950 | No (preserves security/budget guard) | No | **Yes** |
| **FD-P2-02** | P2-AUTH-01, P2-AUTH-02, P2-AUTH-03, P2-AUTH-13, P2-AUTH-19, GROK-002 | CP-02-01, CP-02-03, CP-02-15 | Approve role capability matrix & whether unverified users may write to community/intake/draft paths (16 of 17 active client-writable paths) | Yes (verified accounts before payments) | No | **Yes** |
| **FD-P2-03** | P2-AUTH-13, P2-AUTH-14, P2-AUTH-19, GROK-001 | CP-02-06, CP-02-15 | Decide whether self-service `guest`/`host` role choice at signup is permitted or must be server-authored | Yes (host payout onboarding) | No | No (blocks Prod) |
| **FD-P2-04** | PRC-AC1 | CP-03-01 | Approve written Phase 2 pricing policy (D-C1: integer cents, USD, proration, rounding) | **Yes** | No | No (blocks P3/Prod) |
| **FD-P2-05** | SAGE-G4 | CP-03-01 | Decide Phase 2 scope for non-electric long-stay utilities (free-text `utilityNotes` vs structured pricing) | **Yes** | No | No (blocks Prod) |
| **FD-P2-06** | SAGE-G3 | CP-03-03 | Approve written versioned cancellation policy text, pre-request disclosure & immutable booking snapshot | **Yes** (refunds/disputes) | **Yes (Legal)** | **Yes** |
| **FD-P2-07** | P2-REL-09, WT-D4 | CP-05-05, CP-01-07 | Approve numeric caps for Request a Spot counts, `budgetMax`, and extra RVs (10 vs 20) | No | No | **Yes** |
| **FD-P2-08** | GROK-103 / P2-S3 | CP-03-04 | Decide legacy/malformed typeless booking approval behavior (fail-closed vs legacy allowance) and whether it blocks Phase 2 | **Yes** (must fix before P3/payments) | No | Founder decides |
| **FD-P2-09** | SAGE-G5 | CP-03-05 | Approve superseding/clarifying SAGE-G5 (accept rate-only listing card + aggregate approved-only dashboard) | No | No | No (blocks Prod) |
| **FD-P2-10** | SAGE-G1 | CP-03-07 | Decide disposition of B6 RV/property compatibility (defer to post-Phase 2 vs add Phase 2 acceptance row) | No | No | **Yes** |
| **FD-P2-11** | DEMO-AC4 | CP-04-02 | Approve `isDemoRecord` + `demo-` ID prefix as equivalent to `isDemo: true` / `demoSeedVersion` | No | No | No |
| **FD-P2-12** | SAGE-G6 | CP-04-04 | Decide founder replacement booking in demo runbook (seed/script vs founder-only manual booking) | No | No | **Yes** |
| **FD-P2-13** | P2-REL-18, P2-REL-10, P2-REL-20, REL-C1, REL-C2, REL-C6 | CP-05-01, CP-05-02 | Approve ordered per-artifact deploy sequence, rollback risk acceptance (REL-C6), and production release window | No | No | **Yes** (plan) |
| **FD-P2-14** | P2-S5, H1–H14 | CP-01-09 | Decide post-approval cancellation request state (P2-S5) and legacy data normalization scope (H14 & H1–H14) | **Yes** | No | No (blocks P3/Prod) |
| **FD-P2-15** | P2-REL-14, SAGE-G7, DEV-C10, GROK-012 | CP-05-03 | Approve legal Terms/Privacy content and removal/revision of unsupported marketing claims | No | **Yes (Legal)** | No (blocks Prod) |
| **FD-P2-16** | P2-MSG-12 | CP-05-04 | Approve deferring notification preferences & unsubscribe UI until email/SMS notifications exist | No | No | No (blocks Prod) |
| **FD-P2-17** | DEV-B1, B3–B5, B7–B9, B13, DEMO-AC11 | CP-07-07 | Authorize scoped Google Maps/geocoding key + billing or approve deferring live Maps verification to pre-production window | No | No | No (blocks Prod) |

---

## Detailed Decision Entries

### FD-P2-01 — Supersede Listing-Rule Expression-Cost Criteria (CPX-AC2, CPX-AC4, CPX-AC5) with Reviewer + Auditor Replacement Criteria
- **Related Acceptance IDs:** `CPX-AC2` (PARTIAL), `CPX-AC4` (FAIL), `CPX-AC5` (NOT RUN), `P2-REL-19` (expression-cost portion). (`CPX-AC12` is **not** superseded; it is retained and amended as a Production Release Condition under `CP-02-14`.)
- **Related Tasks:** `CP-02-11`, `CP-02-12`, `CP-02-13`, `CP-02-14`.
- **Decision Needed:** Approve or reject replacing the numeric listing-rule expression-cost criteria (`cost <= 950` on listing client writes) with the Reviewer's proposed replacement criteria (`reviewer-cp02-cpx-replacement-proposal-v1.0.md`, sha `890aeb1a…`) as amended by the Auditor.
- **Recommended Option:** **Approve** the Reviewer + Auditor replacement criteria:
  - **CPX-AC2 replacement (Reviewer-accepted Auditor amendment, final wording):** (a) 30 worst-case creates + 33 MD-02 edits (including real edit-page normalized `stayAmenities` and type switches) pass via callables; (b) direct client writes to `listings`, `listingPrivate`, and receipts denied by `if false`; (c) each of the 16 remaining client-writable rule paths, plus the Storage photo path, accepts its largest valid payload with at least 50 extra expressions of padding, i.e. worst-case cost <= 950. A path landing at 951–999 needs a written waiver from the Reviewer and Beto; 1000 or more fails.
  - **CPX-AC4 replacement (final wording):** The cost guard runs inside `npm run test:regression` and cannot be skipped or omitted. It fails if any path's measured worst-case cost is over 950, or more than 25 above the cost recorded for that path. It also pins the lockdown, runs the callable create/edit matrix (incl. edit-page payloads), and pins the sha256 of `firestore.rules` and `functions/listings.js`.
  - **CPX-AC5 replacement (final wording):** Mutation proof that the guard fails and passes again once restored, for: (i) relaxing listings `if false`; (ii) adding enough expressions to a chosen path to push it past 950, or more than 25 above its recorded cost, whichever is lower — a mutation that leaves the path under both limits does not count; (iii) removing the `listingType`-typed check in `listings.js`; (iv) reintroducing RV amenity keys on an accommodation type switch.
- **Reasoning:** At `83948d80`, `firestore.rules:1017-1018` denies all client create/update on `listings`, `listingPrivate`, and receipts; writes go through Cloud Functions callables, and the emulator does not expose per-rule expression counts. The replacement preserves the security and budget objective and closes the blind spot that allowed the AUD-TW-01 variant regression.
- **Alternatives:** (B) Reject supersession and attempt to re-enable client listing writes or build an external rules expression profiler.
- **Consequences:** Approving unblocks `CPX-AC2/4/5` without lowering security; rejecting keeps `CPX-AC2/4/5` permanently blocked or forces architectural reversal of trusted-writer lockdown.
- **Affects Phase 3:** No (guard protects future Phase 3 rules additions).
- **Legal / Professional Review Needed:** No.

### FD-P2-02 — Role Capability Matrix & Unverified-Email Client Writes (GROK-002)
- **Related Acceptance IDs:** `P2-AUTH-01` (FAIL), `P2-AUTH-02`, `P2-AUTH-03`, `P2-AUTH-13`, `P2-AUTH-19`, `GROK-002` (High).
- **Related Tasks:** `CP-02-01`, `CP-02-03`., `CP-02-15`
- **Reconciled GROK-002 Count:** Independent derivation from `firestore.rules` at `83948d80` finds **18** client-writable match blocks total: 1 (`hostOpportunities`, L1285) requires `emailVerified()`; **16 active paths** require only `signedIn()` (`users`, `memberProfiles`, `notifications` readAt, `spotRequests/{id}/additionalRvs`, `spotRequestPublic/{id}/additionalRvs`, `reviews`, `reviewReports`, `transportRequests`, `transportInterest`, `transportProviders`, `insuranceInterest`, `insuranceProviders`, `communityInterest`, `communityPosts`, `communityPosts/{id}/replies`, `communityReports`); plus 1 gated path (`hostGrowthRegistrations`, L55, guarded by `hostGrowthIntakeEnabled()`, which also checks `signedIn()` only). Draft callables also skip verification at `functions/request-spot.js:269,384`. Sage's earlier count of 13 excluded subcollections and gated/intake splits; the Reviewer's count of 16/17 active paths (17/18 including `hostGrowthRegistrations`) is reconciled and authoritative.
- **Decision Needed:** Approve the Reviewer's 8-role capability matrix (`reviewer-cp02-user-role-capability-matrix-v1.0.csv`) and decide whether unverified signed-in users may write to community, review, intake, and draft paths, or whether `emailVerified()` must be enforced on all non-profile writes.
- **Recommended Option:** Require `emailVerified()` on all public/community/review/intake/draft writes, leaving only `users/{uid}` initial profile setup and `notifications` `readAt` available to unverified accounts.
- **Reasoning:** Prevents spam, fake reviews, and unverified abuse across 16 client-writable paths while allowing new users to sign up and verify their email.
- **Alternatives:** (B) Allow unverified writes on low-risk intake/draft paths and document each exception explicitly in the approved `P2-AUTH-01` matrix.
- **Consequences:** Option A requires a scoped rules/callable update (Complexity L per Developer map) + retest; Option B avoids code churn now but accepts spam/abuse exposure until production rate limits are added.
- **Affects Phase 3:** Yes (all financial actors must have verified email).
- **Legal / Professional Review Needed:** No.

### FD-P2-03 — Self-Service Host Role Assignment at Signup
- **Related Acceptance IDs:** `P2-AUTH-13` (FAIL), `P2-AUTH-14` (FAIL), `P2-AUTH-19` (FAIL), `GROK-001`.
- **Related Tasks:** `CP-02-06`., `CP-02-15`
- **Decision Needed:** Decide whether new users may self-select `host` at signup / self-upgrade `guest -> host` on `users/{uid}` (note: `owner`/`admin` are already blocked by rules), or whether host role assignment must be server-authored via callable/onboarding.
- **Recommended Option:** **Option A (Server-authored host role via callable)** for production/Phase 3 readiness, OR **Option B (Explicitly approve self-service `guest`/`host` for Phase 2)** while keeping `owner`/`admin` strictly server-only and requiring `emailVerified()` in `isHost()` (`CP-02-05`).
- **Reasoning:** Self-service host signup is common for marketplaces if elevated roles (`owner`/`admin`) are locked and host listing creation requires verified email, but moving role writes to a callable removes client-authored role drift before Phase 3 payout onboarding.
- **Alternatives:** Retain client-writable `guest`/`host` with documented owner approval in `P2-AUTH-01`.
- **Consequences:** Option A requires M-sized callable + signup refactor; Option B closes `P2-AUTH-13/14/19` via policy alignment for Phase 2 and defers server-authored onboarding to Phase 3 M5.
- **Affects Phase 3:** Yes (Phase 3 M5 host payout onboarding requires server-verified host status).
- **Legal / Professional Review Needed:** No.

### FD-P2-04 — Written Phase 2 Pricing Policy (D-C1)
- **Related Acceptance IDs:** `PRC-AC1` (FAIL).
- **Related Tasks:** `CP-03-01`.
- **Decision Needed:** Approve a written Phase 2 pricing policy codifying integer-cent USD math, nightly/weekly/monthly rate selection, proration, and rounding rules currently implemented in code.
- **Recommended Option:** Adopt the current integer-cent USD pricing logic as written Policy D-C1 v1.0, explicitly noting Phase 2 produces non-binding estimates (no taxes or platform fees charged yet).
- **Reasoning:** Code already passes integer-cent snapshot checks (`PRC-AC8`); Phase 3 M2 requires a written baseline policy before adding fee and tax lines.
- **Alternatives:** Modify proration or rounding rules now before documenting.
- **Consequences:** Option A closes `PRC-AC1` quickly (S); Option B adds implementation and retest scope.
- **Affects Phase 3:** **Yes** (foundation for M2 pricing/ledger).
- **Legal / Professional Review Needed:** No (tax/fee legal review belongs to Phase 3).

### FD-P2-05 — Long-Stay Non-Electric Utilities Scope
- **Related Acceptance IDs:** `SAGE-G4` (FAIL).
- **Related Tasks:** `CP-03-01`.
- **Decision Needed:** Decide whether non-electric utilities for long stays remain host-disclosed free text (`utilityNotes`) in Phase 2 or require structured itemized pricing fields.
- **Recommended Option:** Keep `utilityNotes` free-text disclosure for Phase 2 and defer structured utility billing to Phase 3/post-MVP.
- **Reasoning:** No payments or utility metering exist in Phase 2; adding structured utility billing now adds schema and UI risk without payment collection.
- **Alternatives:** Add structured utility fee fields in Phase 2.
- **Consequences:** Option A closes `SAGE-G4` via policy (S); Option B adds M-sized schema/UI/callable work.
- **Affects Phase 3:** Yes (informs Phase 3 M9/M10 monthly billing).
- **Legal / Professional Review Needed:** No.

### FD-P2-06 — Cancellation Policy Text, Version & Pre-Request Snapshot (SAGE-G3)
- **Related Acceptance IDs:** `SAGE-G3` (FAIL).
- **Related Tasks:** `CP-03-03`.
- **Decision Needed:** Approve written Phase 2 cancellation policy text (with version ID) to display before booking request submission and store as an immutable snapshot at booking creation.
- **Recommended Option:** Adopt a clear, counsel-reviewed Phase 2 cancellation policy v1 (explicitly stating Phase 2 bookings are inquiry/reservation requests with no online payment capture yet) and snapshot version + summary text at `createBookingInquiry`.
- **Reasoning:** `SAGE-G3` blocks both Phase 2 and Phase 3; Phase 3 refunds/disputes cannot be built without immutable policy snapshots captured before commitment.
- **Alternatives:** Defer counsel review until Phase 3 and use owner-approved interim Phase 2 inquiry-only terms now (must still be reviewed by counsel before production/Phase 3).
- **Consequences:** Required before Phase 2 closure and Phase 3 M8 refund work.
- **Affects Phase 3:** **Yes** (M8 refunds & disputes).
- **Legal / Professional Review Needed:** **Yes (Legal review required before production/payments).**

### FD-P2-07 — Request a Spot Numeric Caps (P2-REL-09, WT-D4)
- **Related Acceptance IDs:** `P2-REL-09` (FAIL), `WT-D4` (FAIL).
- **Related Tasks:** `CP-05-05`, `CP-01-07`.
- **Decision Needed:** Set explicit owner-approved caps for Request a Spot guest/RV counts (currently 0..10000), `budgetMax` (currently 1e9), and extra RVs (10 vs 20).
- **Recommended Option:** Cap extra RVs at **10** (or confirm **20** if employer fleets require it), cap guest/worker counts at a realistic upper bound (e.g., 100), and cap `budgetMax` at a realistic monthly/stay ceiling (e.g., $100,000 / 10,000,000 cents), enforced identically on UI and server.
- **Reasoning:** Eliminates absurd values (10,000 guests / $1B budget) and resolves the raw server error in `WT-D4`.
- **Alternatives:** Formally accept current server limits and add matching UI caps.
- **Consequences:** Small implementation change (`CP-01-07`) once Beto picks the numbers.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.

### FD-P2-08 — Legacy / Malformed Typeless Booking Approval (GROK-103 / P2-S3)
- **Related Acceptance IDs:** `GROK-103` = `P2-S3` (Medium, emulator-confirmed).
- **Related Tasks:** `CP-03-04`.
- **Decision Needed:** Decide (a) whether `approveBooking` must fail-closed when `listingType` is missing/malformed on either booking or listing, and (b) whether fixing this blocks Phase 2 acceptance (it definitely blocks Phase 3 and production).
- **Recommended Option:** **Fail-closed** in `assertBookingTypeCompatible` (reject approval when either type is missing/malformed, requiring listing normalization first) and include the S-sized fix in this Phase 2 closure cycle.
- **Reasoning:** Reviewer probes confirmed 5/8 malformed/legacy bookings reserved inventory and sent `booking_approved`. The fix is small (S) and eliminates a Medium data-integrity bug before Phase 3.
- **Alternatives:** Allow legacy typeless records through with a warning flag and defer fail-closed enforcement to Phase 3 entry.
- **Consequences:** Failing closed guarantees clean inventory and booking records; deferring risks corrupt bookings entering Phase 3.
- **Affects Phase 3:** **Yes** (mandatory before Phase 3 / payments).
- **Legal / Professional Review Needed:** No.

### FD-P2-09 — Booking-Total Display Consistency Across Surfaces (SAGE-G5)
- **Related Acceptance IDs:** `SAGE-G5` (FAIL).
- **Related Tasks:** `CP-03-05`.
- **Decision Needed:** Decide whether to supersede/clarify `SAGE-G5` to accept rate-only listing cards (when no dates are selected) and approved-only aggregate revenue on the host dashboard, or require per-booking totals on every named surface.
- **Recommended Option:** **Approve supersession/clarification** accepting rate-only listing cards (when undated) and aggregate approved-only dashboard revenue, while requiring identical totals wherever a dated stay is quoted (listing page, request summary, trip detail).
- **Reasoning:** A listing card without selected dates cannot display a stay total; aggregate approved-only dashboard revenue already passed `INV-AC16`.
- **Alternatives:** Add per-booking total breakdowns to the host dashboard and date-aware totals to search cards (Complexity M).
- **Consequences:** Option A closes `SAGE-G5` cleanly without unnecessary UI clutter; Option B adds M-sized UI work.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.

### FD-P2-10 — B6 RV / Property Compatibility Disposition (SAGE-G1)
- **Related Acceptance IDs:** `SAGE-G1` (FAIL).
- **Related Tasks:** `CP-03-07`.
- **Current status:** SAGE-G1 remains a Phase 2 blocker unless Beto approves deferral FD-P2-10.
- **Decision Needed:** Decide whether to formally defer B6 RV/property compatibility matching/filtering to post-Phase 2 or add a scoped Phase 2 acceptance row and implement/verify it now.
- **Recommended Option:** **Formally defer B6** to post-Phase 2 (recorded in the closure register; not a silent waiver), keeping existing `listingType` and `maxLengthFt` validation in Phase 2.
- **Reasoning:** Core listing-type compatibility (`FD-002`) and length bounds (`P2-S2`) already cover safety; full B6 compatibility matching was never specified as a Phase 2 acceptance row.
- **Alternatives:** Write a new Phase 2 B6 acceptance row, implement matching rules, and verify before Phase 2 closure.
- **Consequences:** Deferring unblocks `SAGE-G1` cleanly; implementing adds unscheduled scope.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.

### FD-P2-11 — Demo Marker Naming Convention (DEMO-AC4)
- **Related Acceptance IDs:** `DEMO-AC4` (FAIL).
- **Related Tasks:** `CP-04-02`.
- **Decision Needed:** Accept existing `isDemoRecord: true` + `demo-` ID prefix as equivalent to `DEMO-AC4`'s literal `isDemo: true` / `demoSeedVersion`, or rename markers across seed/clean scripts.
- **Recommended Option:** **Approve equivalence** (`PROPOSED SUPERSEDED REQUIREMENT`) keeping `isDemoRecord` + `demo-` prefix (optionally adding `demoSeedVersion` in `CP-04-01`).
- **Reasoning:** Deterministic 10/10/10 counts and isolation already work; renaming `isDemoRecord` adds churn with no safety gain.
- **Alternatives:** Rename all references to `isDemo` and `demoSeedVersion`.
- **Consequences:** Zero functional risk either way.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.

### FD-P2-12 — Founder Replacement Booking in Demo Runbook (SAGE-G6)
- **Related Acceptance IDs:** `SAGE-G6` (FAIL).
- **Related Tasks:** `CP-04-04`.
- **Decision Needed:** Decide whether the demo seed script should pre-seed a founder replacement booking scenario or whether the runbook should document manual founder-only booking steps.
- **Recommended Option:** Document manual founder-only booking steps in the demo runbook and verify with a recorded second-person fresh-clone run.
- **Reasoning:** Meets `SAGE-G6` with minimal script complexity while proving fresh-clone reproducibility.
- **Alternatives:** Add an automated founder-booking seed fixture.
- **Consequences:** Both are S-sized; Option A avoids extra seed coupling.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.

### FD-P2-13 — Ordered Deploy Sequence, Rollback Acceptance & Production Window (P2-REL-18, REL-C1, REL-C6)
- **Related Acceptance IDs:** `P2-REL-18` (FAIL), `P2-REL-10`, `P2-REL-20`, `REL-C1`, `REL-C2`, `REL-C6` (BLOCKED).
- **Related Tasks:** `CP-05-01`, `CP-05-02`.
- **Decision Needed:** Approve the per-artifact deploy sequence (composite indexes -> Cloud Functions -> app -> Firestore/Storage rules, superseding legacy app-then-rules wording per `REL-C1`), accept the `REL-C6` rollback trade-off, and separately authorize any future production deployment window.
- **Recommended Option:** Approve the ordered per-artifact deploy & rollback plan now (closing `P2-REL-18` for Phase 2 technical acceptance) while keeping actual production deployment gated until pre-production conditions (`CP-05-02`, `CP-05-03`, `CP-04-01`) are satisfied.
- **Reasoning:** Indexes must be active before queries run, and Functions must be live before rules lock down client writes.
- **Alternatives:** Keep production unscheduled until Phase 3 sandbox is also validated.
- **Consequences:** Unblocks Phase 2 technical acceptance without touching production prematurely.
- **Affects Phase 3:** No (same deploy discipline applies to Phase 3).
- **Legal / Professional Review Needed:** No.

### FD-P2-14 — Historical Data Policy: Post-Approval Cancel State (P2-S5) & Legacy Normalization (H1–H14)
- **Related Acceptance IDs:** `P2-S5` (Info), Historical conditions `H1–H14` (incl. `H14` legacy closed requests).
- **Related Tasks:** `CP-01-09`.
- **Decision Needed:** Decide (a) whether cancelling an already-approved Request a Spot booking should keep the request closed as `booking_approved` (`P2-S5`, current behavior) or reopen it, and (b) approve the legacy data inspection/normalization plan for `H1–H14` before production/Phase 3.
- **Recommended Option:** Keep `P2-S5` as-is (cancelling a confirmed stay does **not** automatically reopen an old Request a Spot; traveler creates a new request if needed) and approve dry-runnable normalization scripts for `H1–H14` ahead of production/Phase 3.
- **Reasoning:** Reopening an old request after a confirmed stay cancellation creates stale-date and notification confusion; legacy data normalization prevents production/Phase 3 errors.
- **Alternatives:** Add an explicit reopen option on approved-booking cancellation.
- **Consequences:** Option A avoids new state-machine complexity.
- **Affects Phase 3:** **Yes** (clean historical records required before financial activation).
- **Legal / Professional Review Needed:** No.

### FD-P2-15 — Legal Pages (Terms & Privacy) and Marketing Claims (P2-REL-14, SAGE-G7, GROK-012)
- **Related Acceptance IDs:** `P2-REL-14` (FAIL), `SAGE-G7` (FAIL), `DEV-C10` (FAIL), `GROK-012`.
- **Related Tasks:** `CP-05-03`.
- **Decision Needed:** Approve counsel-reviewed `/terms` and `/privacy` copy and approve removing or substantiating unsupported marketing claims ('Nationwide', 'trusted', 'turn your land into income', 'Earn more', 'demand insights curated').
- **Recommended Option:** Remove or soften unsupported claims immediately during closure, and gate public production launch on counsel-reviewed Terms and Privacy pages.
- **Reasoning:** Placeholder legal pages and unsubstantiated income/coverage claims create legal and credibility risk at public launch.
- **Alternatives:** Keep staging/demo-only until counsel completes review.
- **Consequences:** Does not block Phase 2 technical acceptance on emulator, but strictly blocks public production launch.
- **Affects Phase 3:** No (Phase 3 will add payment/escrow/tax addenda to Terms).
- **Legal / Professional Review Needed:** **Yes (Legal review required).**

### FD-P2-16 — Notification Preferences & Unsubscribe Scope (P2-MSG-12)
- **Related Acceptance IDs:** `P2-MSG-12` (FAIL).
- **Related Tasks:** `CP-05-04`.
- **Decision Needed:** Formally defer notification preferences and unsubscribe UI until email/SMS notifications are introduced, or build in-app notification preferences in Phase 2.
- **Recommended Option:** **Formally defer** (`PROPOSED DEFERRED REQUIREMENT`) until email/SMS notifications are implemented.
- **Reasoning:** Phase 2 has zero email or SMS notifications; building an unsubscribe UI with nothing to unsubscribe from is premature.
- **Alternatives:** Build in-app notification mute toggles now (M).
- **Consequences:** Deferring cleanly resolves `P2-MSG-12` without silent waiver.
- **Affects Phase 3:** No (revisit when transactional email/SMS launches).
- **Legal / Professional Review Needed:** No (CAN-SPAM/SMS compliance review needed when email/SMS is added).

### FD-P2-17 — Scoped Google Maps & Geocoding Key Authorization (DEV-B1..B13, DEMO-AC11)
- **Related Acceptance IDs:** `DEV-B1`, `DEV-B3`, `DEV-B4`, `DEV-B5` (PARTIAL), `DEV-B7`, `DEV-B8`, `DEV-B9`, `DEV-B13`, `DEMO-AC11` (BLOCKED).
- **Related Tasks:** `CP-07-07`.
- **Decision Needed:** Authorize a scoped, referrer-restricted Google Maps browser key and geocoding key (with billing/quota cap) for final browser verification, OR formally defer live Maps/manual-pin verification to the pre-production launch window.
- **Recommended Option:** Authorize a tightly restricted, quota-capped test Maps key for pre-production verification (allowing Phase 2 technical acceptance on non-Maps flows to proceed if Beto prefers to defer Maps billing until launch prep).
- **Reasoning:** Without a live Maps key, 7 rows stay BLOCKED and `DEV-B5` stays PARTIAL.
- **Alternatives:** Keep Maps disabled until production launch prep.
- **Consequences:** Deferring allows Phase 2 technical acceptance of core marketplace logic without spending, while gating production release on `CP-07-07`.
- **Affects Phase 3:** No.
- **Legal / Professional Review Needed:** No.
