# RVNB Phase 2 Final Local Verification Report

**Repository:** `Beto956/rvnb`
**Branch:** `phase-2/final-closure`
**Committed HEAD before this verification pass:** `3be5f494271deafd0e11269e183822b34d45275d`
**Phase 2 remediation baseline (ancestor):** `83948d80084b56dcf96470dfeaa6f6f93ea27993`
**Candidate state:** Uncommitted local worktree; no final candidate commit SHA exists.
**Runtime:** Node.js `v24.13.1` (Node 22.23.5 is not installed in this environment).
**Phase 2:** NOT ACCEPTED.
**Phase 3:** No implementation or sandbox work was started.

## Final regression evidence

`npm run test:regression` completed on the local candidate worktree:

| Suite | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| Unit | 143 | 140 | 0 | 3 |
| Emulator | 39 | 39 | 0 | 0 |
| Auth | 1 | 1 | 0 | 0 |
| Firestore Rules | 114 | 111 | 0 | 3 |
| Storage Rules | 8 | 8 | 0 | 0 |
| Functions | 61 | 61 | 0 | 0 |
| Demo + historical dry-run | 11 | 11 | 0 | 0 |
| **Total** | **377** | **371** | **0** | **6** |

The six skipped tests are explicit in the runner output; they are not counted
as passes:

- Unit: `demo-only rules: deployed gate denies submission; prospective contract
  enforces privacy, ownership and duplicates`.
- Unit: `demo emulator validates complete published listing queries and bounded
  anonymous card reads`.
- Unit: `demo emulator: canonical listing and inquiry contracts preserve
  legacy compatibility`.
- Firestore Rules: `typed listing validation is exercised through trusted
  callable tests, not Firestore Rules`.
- Firestore Rules: `MD-01 payload acceptance is exercised through trusted
  callable tests, not Firestore Rules`.
- Firestore Rules: `MD-01 accommodation acceptance is exercised through
  trusted callable tests, not Firestore Rules`.

The Functions stress test `repeated concurrent approval stress runs
at N=2, N=5, and N=10 reserve exactly once` completed in about 35 seconds in
this run, with one winner, typed conflict errors for losers, and no partial
reservation writes. A previously reported standalone stress timeout was not
reproduced in this complete run.

Additional checks on Node 24:

- `npx tsc --noEmit`: passed.
- `npm run lint`: 0 errors, 25 warnings.
- `npm run build`: passed; 41 routes generated.
- `git diff --check`: passed after final edits.
- `package.json`, root lockfile, Functions manifest, and Functions lockfile
  were not changed during this task.

These are local results, not Node 22.23.5 or independent SHA-bound evidence.

## Exact named test evidence

| Requirement | Test name(s) | Assertions exercised |
|---|---|---|
| Verified-email write restrictions | `unverified accounts retain profile access but cannot publish listings, host offers, or booking inquiries`; `FD-P2-02: member profile create and update require verified email`; `FD-P2-02: community post and reply updates require verified email`; `FD-P2-02: both additional-RV delete paths require verified email and ownership`; `closure: unverified users cannot publish community or intake submissions` | Unverified publish/update/delete requests fail; verified owner twins pass; cross-user writes fail; signed-in profile reads remain available. |
| Trusted host-role assignment | `trusted host-role onboarding rejects unverified and signed-out actors and promotes only verified guests`; `trusted host-role onboarding preserves owner claims and owner authorization` | Signed-out call returns `unauthenticated`; unverified call returns `failed-precondition`; verified guest is promoted to host; owner claims remain intact and owner is not demoted. |
| Client role-escalation prevention | `users can access only their own profile and cannot self-upgrade guest to host`; `host upgrade must use the trusted server path`; `users cannot self-promote to owner through profile writes or look-alike claims` | Client role/owner writes are denied; trusted callable remains the role-assignment path. |
| Legacy booking compatibility | `legacy listings require host confirmation and legacy reservations remain conflicts`; `historical approved bookings are date-filtered and do not limit new non-overlapping approvals`; `cancelled legacy reservations do not conflict, while genuine active overlaps fail safely`; `fail-closed typeless bookings are rejected` | Legacy stays block conflicting inventory; non-overlapping dates remain approvable; cancelled history does not reserve; missing booking/listing types fail closed without a reservation. |
| Expired and undated Request a Spot handling | `FD-001: an expired open request cannot accept an offer for future stay dates`; `FD-001: a decline after the requested dates have passed closes the request instead of reopening it`; `FD-001: undated requests close rather than reopen after decline or traveler cancellation` | Expired open request rejects future-stay acceptance with no booking/response write; expired/undated declines and explicit traveler reopen choices close both projections and preserve booking history. |
| Listing-type and amenity transitions | `trusted listing updates support all cross-type transitions without stale type fields`; `host-provided RV amenity removal survives the edit page, callable update, and persisted reload`; `AUD-TW-01 real edit-page patch builder clears stored power across RV and land transitions` | Cross-type fields are cleared or preserved by type; RV-only utility keys do not persist on cabin/mobile-home transitions; switching back to host RV retains valid amenities. |
| Numerical limits | `closure numeric limits reject oversized counts, budgets, and additional RV profiles`; `MD-A and MD-B reject invalid typed results and legacy nearbyAttractions boundaries fail closed` | Request limits accept workers/spots 100, budget USD 100,000, and 10 additional RVs; above-limit payloads reject; listing `maxLengthFt` 51 and `1e9` reject while the worst-case create fixture accepts 50. |
| Cancellation-policy snapshot | `booking inquiries snapshot immutable cancellation policy and create private recipient notifications` | Booking contains the fixed policy version/text; direct participant attempt to replace the snapshot is denied; retry remains idempotent and preserves the original event. |
| Reserved document identifiers | `all affected callables reject reserved document identifiers without partial writes` | `.`, `..`, `__reserved__`, and slash-containing IDs return `invalid-argument`; record counts stay unchanged; valid missing IDs retain `not-found`. |
| Typed transaction contention | `repeated concurrent approval stress runs at N=2, N=5, and N=10 reserve exactly once` | Each contention run has one winner, all losers return `functions/aborted` or `functions/failed-precondition`, one reserved unit, and no partial private/event writes. |
| Legacy conversation discovery and direct links | `closure: legacy conversations without lastMessageAt appear in participant lists and direct links resolve safely` | Ordered plus fallback role queries return a legacy conversation with no `lastMessageAt`; direct participant lookup resolves it; nonparticipant and slash-ID lookups fail closed without an unauthorized read. |

The legacy-conversation unit test exercises the loader and direct-document
helper. No signed-in traveler/host browser walkthrough of a legacy message
thread was executed.

## CP-02-11/12/13 and FD-P2-01 replacement criteria

The static guard is **not** complete numerical expression-cost verification.

- MD-01's 30 worst-case callable creates and MD-02's 33 callable edit cases
  pass in the Functions suite. Rules tests deny direct client writes to
  `listings`, `listingPrivate`, and listing write receipts.
- The emulator padding probe adds 51 `true` expressions to one
  `memberProfiles` create path and confirms that synthetic valid write passes.
  It does **not** test the required largest-valid payload on all 16 remaining
  client-writable Firestore paths plus Storage.
- `closure-cpx-guard.test.js` runs within `test:unit` and pins the exact
  `firestore.rules` and `functions/listings.js` SHA-256 values recorded in the
  deployment plan. It guards source invariants and is not a cost profiler.
- Three executable source mutations fail the guard: (i) relaxing the listing
  write lockdown, (iii) removing the typed listing check, and (iv) reintroducing
  RV amenity keys on an accommodation transition.
- Mutation (ii), which must push a chosen path above 950 or more than 25 over
  that path's measured baseline, was not executed: this environment and
  emulator expose no per-path expression-cost or recorded-baseline measurement.
  The existing 51-expression acceptance test is not a substitute for that
  threshold mutation.

**Disposition:** CP-02-11, CP-02-12, and CP-02-13 remain open. The independent
Reviewer must resolve the missing per-path padding and numeric threshold
evidence; do not infer a PASS or grant a waiver.

Current local hash pins:

| File | SHA-256 |
|---|---|
| `firestore.rules` | `19c146b0687192106015ed88a1aee7cbee6881163dc4c712a0b4353e4afd9eec` |
| `functions/listings.js` | `518eed4344fec3f98caaf4c6a61b8b5a27c9e144dbad857b0b334ec1b9a8d870` |

## Historical-data readiness

`docs/HISTORICAL_DATA_DRY_RUN_READINESS.md` documents H1–H14 dispositions and
normalization boundaries. `scripts/closure-historical-dry-run.cjs` is
demo-project-only and read-only; the named test
`H1-H14 historical dry-run scans synthetic emulator records without changing
them` verifies preservation of seeded source records and the
`legacy booking eligibility fails closed when listing or dates are incomplete`
test denies incomplete booking eligibility. No production query, migration,
write, or normalization ran. Production execution remains separately
prohibited.

## Dependency advisory

Current `npm audit --omit=dev --json` reports one vulnerable package,
`protobufjs@7.6.5`, with:

- `GHSA-vr58-973w-rrxh`: unbounded recursion in `Any.fromObject` conversion.
- `GHSA-85hq-9rm8-3w8q`: malformed protobuf data may decode across field and
  message boundaries.
- Affected range: `<=7.6.5`; `7.6.6` is available, and npm reports a fix.
- Root dependency paths include `firebase -> @firebase/firestore ->
  @grpc/proto-loader -> protobufjs` and the Firebase CLI path through
  `firebase-tools -> @google-cloud/pubsub -> google-gax -> gRPC/proto-loader ->
  protobufjs`. `npm explain protobufjs` lists both proto-loader 0.7.15 and
  0.8.1 consumers.
- The separate Functions lockfile resolves `protobufjs@7.6.6`.
- The advisories concern protobuf decoding paths; no application call site
  invoking the vulnerable conversion/decoder was identified in this review.
  The root audit still classifies the package as part of the production
  dependency tree.

**Recommendation:** Founder review a scoped root dependency resolution to at
least 7.6.6, followed by lockfile review and regression testing. No dependency
upgrade or `npm audit fix` was run.

## CP-01-12 and CP-03-06 disposition

CP-01-12 remains partially implemented/unverified. Individual outstanding
requirements are:

1. `approveBooking` read amplification has no measured read-count or
   worst-case emulator evidence.
2. The geocode rate limiter is process/instance-local, not shared across
   server instances.
3. Idempotency state is not demonstrated to survive a browser refresh for the
   same submitted payload.
4. Production CSP has not been verified as nonce-based; current policy still
   uses inline allowances.
5. Uploaded Storage objects that never become committed listing references
   have no verified cleanup path.

CP-03-06 has targeted lifecycle coverage, not the required exhaustive
`(from,to) × actor` emulator transition matrix. Current tests cover pending
approval, host decline, traveler cancellation with reopen/close, host
cancellation, expired/undated close behavior, duplicate retries, and typed
contention. They do not enumerate every status-pair for traveler, host,
owner, and unauthorized actor with an expected allow/deny and no-partial-write
assertion. Both CP-01-12 and CP-03-06 remain material closure blockers.

The engineering-selected listing `maxLengthFt` limit is 50 feet. The
worst-case create fixture accepts 50 and the new update assertions reject 51
and `1e9`. RVs longer than 50 feet are intentionally excluded by this
engineering limit; compatibility requires founder/reviewer confirmation.

## CP-04-04 and CP-05-01

- CP-04-04's demo runbook now covers isolated setup, seed/reset/export, and
  replacement-booking steps. The required second-person fresh-clone walkthrough
  was not performed.
- CP-05-01's ordered indexes → Firestore/Storage Rules → Functions → app plan,
  artifact rollback steps, smoke matrix, release record, and local hash pins
  are documented. Founder approval of the deployment plan remains a gate.
- On the isolated `demo-rvnb-closure-final` emulator, the signed-out browser
  opened `/request-spot/respond?requestId=demo-request-01`, redirected to
  `/login?next=%2Frequest-spot%2Frespond%3FrequestId%3Ddemo-request-01`, and
  remained there after tab reload. The emulator's `hostOpportunities`
  collection contained zero documents. The browser screenshot was captured in
  the session. No live Firebase or Google Maps access occurred.

## Phase 3 transition classification

1. **Phase 2 technical acceptance:** still pending independent retest and
   founder sign-off.
2. **Isolated Phase 3 sandbox entry:** does not require production deployment
   or live payment authorization. It does require Phase 2 technical acceptance
   and separate written Phase 3 scope/backend and test-mode decisions. This
   assignment did not authorize or start Phase 3 work.
3. **Production release:** requires the separate Gate 2 production approvals,
   production readiness conditions, and explicitly authorized deployment.
4. **Live-money activation:** requires the separate Gate 3 provider,
   financial, security, legal/tax, and explicit go-live conditions.

## Final recommendation

**NOT READY FOR INDEPENDENT RETEST.** Material blockers are the missing
CPX per-path/numeric cost evidence, incomplete CP-01-12 reliability evidence,
and absent exhaustive CP-03-06 actor/state matrix. The Node 22.23.5
final-candidate verification and second-person fresh-clone walkthrough also
remain outstanding. Independent review is required to resolve the CPX
measurement issue and verify every named assertion against a committed
candidate; this report does not declare Phase 2 accepted.

## Final Git status

Branch `phase-2/final-closure` remains at committed HEAD
`3be5f494271deafd0e11269e183822b34d45275d`. The worktree has 25 modified
tracked files and 3 untracked files, with no staged changes. The untracked
acceptance ZIP was present before this verification pass and was preserved.
No commit or push was created. `git diff --check` passes; dependency manifests
and lockfiles are unchanged. The demo emulator export and its debug log were
removed after verification.

No commit, push, deployment, production Firebase access, production
migration, live Maps request, Phase 3 implementation, or live-money activation
occurred.
