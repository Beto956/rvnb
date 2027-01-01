# RVNB - Phase 2 Final Closure Implementation Report

**Repository:** `Beto956/rvnb`
**Closure branch:** `phase-2/final-closure`
**Baseline candidate:** `83948d80084b56dcf96470dfeaa6f6f93ea27993`
**Committed branch HEAD before this evidence refresh:** `3be5f494271deafd0e11269e183822b34d45275d`
**Status:** The approved routine closure package is on the committed branch HEAD. This evidence refresh adds uncommitted changes; it created no commit, push, deployment, production access, migration, or Phase 3 implementation.

## Closure package verification

All seven package files matched `docs/phase2-final-closure/SHA256SUMS`. The errata takes precedence over the implementation sequence.

## Implemented server and security corrections

- Fail-closed booking listing/booking type compatibility.
- Expired and undated Request a Spot offers cannot be accepted.
- Undated requests do not reopen on decline/cancellation.
- Reserved document IDs return typed invalid-argument errors.
- Typed `ABORTED` transaction contention mapping.
- Immutable cancellation-policy version/text snapshot on booking creation.
- Maximum 10 additional RV profiles, 100 guests/workers/spaces, and USD $100,000 stay budget.
- Listing `maxLengthFt` maximum 50 with whole-number validation.
- Listing edit strips RV-only utility amenity keys on cabin/mobile-home switches.
- Legacy conversation list fallback and direct-conversation lookup.
- Terminal response conversations are not created for declined/withdrawn offers.
- My Requests refreshes immediately after offer acceptance.
- Generic unavailable response copy replaces unreachable host pending-confirmation copy.
- Blocked-night availability is returned to the traveler.
- Shared deterministic en-US USD format helper.
- `isHost()` now requires verified email.
- User profile updates cannot self-upgrade guest to host.
- Signup creates guests; host role onboarding uses `requestHostRole`.
- Verified-email write gates added to public/community/intake paths and Request a Spot drafts.
- Public `photoURL` must be null or HTTPS.
- Geocode IP rate-limit key no longer trusts `x-forwarded-for`.
- Global error, not-found, and loading boundaries added.
- CPX static/mutation guard added and included in `test:unit`.

## Added closure evidence

- Verified-email write restrictions are covered by Rules tests for listings, host offers, booking actions, community, and intake paths.
- Trusted `requestHostRole` callable behavior passed signed-out, unverified, and verified emulator cases.
- Missing, malformed, and unsupported listing/booking types fail closed.
- Expired/undated request, reserved-ID, numeric-cap, snapshot, sender-identity, ledger-identity, and state-transition assertions are present.
- Legacy conversation fallback and direct lookup are covered at unit level.
- H1-H14 emulator-only dry-run documentation and tests are present.

## CPX evidence limitation

The Rules emulator accepts a 51-expression padding fixture on one
`memberProfiles` path. The source guard rejects three executable mutations
(lockdown, typed listing validation, and amenity transitions). Neither result
provides an exact per-path Firestore expression count or completes the
numeric-threshold mutation; those remain independent Reviewer requirements.

## Remaining independent work

- CP-04-04: second-person fresh-clone verification.
- CP-05-01: founder-approved deployment/rollback decision and signed-out respond browser evidence.
- CP-01-12: remaining nonce CSP, shared geocode limiter, persisted idempotency, and orphan-photo cleanup evidence.
- CP-03-06: exhaustive `(from,to) x actor` matrix test.

## Browser and local evidence

A synthetic emulator browser smoke confirmed:

- Synthetic traveler login.
- My Requests loaded and showed Open/Closed states.
- The synthetic account messaging, host dashboard, and listing surfaces remained emulator-only.

The closure package's full browser walkthrough remains to be performed under independent QA.

## Outstanding items

- Exact Firestore expression-count measurement remains unavailable; no exact cost claims are made.
- Composite Firestore indexes remain undeployed.
- Live Maps/geocoding remains blocked.
- Fresh-clone second-person verification remains to be independently recorded.
- Production legal copy and deployment remain outside scope.
- Independent Grok verification remains pending.

## Final evidence reconciliation — 2027-01-01

The final local `npm run test:regression` run on Node 24.13.1 completed
377 tests: 371 passed, 0 failed, and 6 skipped. The Functions contention
stress test at N=2, 5, and 10 completed in that run; a previously reported
standalone timeout was not reproduced. TypeScript, the 41-route production
build, and lint passed on Node 24 (0 errors, 25 warnings). Node 22.23.5
verification on the final candidate and independent SHA-bound review remain
open.

The CPX guard now pins the current `firestore.rules` and
`functions/listings.js` SHA-256 values. The emulator's 51-expression padding
probe still covers only one member-profile path, not all required client-write
paths plus Storage, and no path-cost baseline is available. The static guard
rejects three source mutations (lockdown, typed listing validation, and
amenity-transition behavior); the numeric-threshold padding mutation remains
unexecuted. Earlier references to four completed mutation checks should not be
read as completion of the approved four-mutation requirement.

Named emulator assertions now cover acceptance on an expired open request,
undated decline/cancel behavior, and the 50-foot `maxLengthFt` boundary.
Legacy-conversation coverage now exercises fallback list loading and
participant-authorized direct lookup; no signed-in legacy-thread browser
walkthrough was done.

The isolated signed-out respond browser check passed, including reload and a
zero-document `hostOpportunities` check. The demo runbook and ordered
deployment/rollback plan are updated. The second-person fresh-clone walkthrough
and founder approval of the deployment plan remain outstanding.

CP-01-12 still lacks task-specific read-amplification, shared rate-limit,
refresh-persistent idempotency, nonce-CSP, and orphan-upload cleanup evidence.
CP-03-06 still lacks the exhaustive `(from,to) × actor` emulator matrix. Phase
2 remains NOT ACCEPTED; isolated Phase 3 sandbox entry is a separate gate and
does not require production deployment or live-money authorization, but no
Phase 3 work was authorized here.
