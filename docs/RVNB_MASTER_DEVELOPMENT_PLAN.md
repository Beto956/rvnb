# RVNB Master Development Plan v3.1

**Document status:** Authoritative master plan. Future development sessions must reference and update this document.
**Created:** 2026-12-03 (Phase 1 session)
**Last updated:** 2027-01-01 (Phase 2 final closure evidence checkpoint; see final closure section)
**Supersedes:** `docs/RVNB_COMPREHENSIVE_E2E_VERIFICATION.md` and `docs/RVNB_LOGIC_AUDIT_VERIFIED.md` (both dated 2026-08-15; preserved as historical records — see "Historical documentation" below).

---

## 1. Project mission and objectives

RVNB (Recreational Vehicle Nationwide Booking) is a nationwide RV marketplace and
service ecosystem connecting RV travelers, property owners, RV parks, employers,
transportation providers, insurance professionals, and the broader RV community.

Objective: deliver a secure, reliable, scalable, and commercially viable platform —
not merely a finished set of pages.

**Infrastructure**

- GitHub: https://github.com/Beto956/rvnb
- Live site: https://rvnb-omega.vercel.app (Vercel)
- Framework: Next.js (App Router) + TypeScript + React
- Backend: Firebase Authentication, Firestore, Firebase Storage
- Maps: Google Maps (client SDK) + server-side Geocoding proxy (`/api/geocode`)

Two parallel workstreams: **technical development** (this document) and **business
development** (founding partners, dealerships, affiliates, workforce housing,
transport/insurance partnerships, marketing, revenue models — tracked by ownership,
outside this document).

## 2. Current architecture

- **43 App Router pages plus 1 API route**; `next build` also lists the
  framework's `/_not-found` route. Most pages are `"use client"` with
  client-side Firebase reads.
- **Backend:** Firebase Authentication, Firestore, Firebase Storage, and local
  Firebase Functions v2 callable handlers in `functions/` (not deployed).
- **Firestore collections:** `users`, `memberProfiles`, `listings`,
  `bookings`, `listingReservations` (legacy), `listingInventory`,
  `inventoryDays`, `dayMeta`, `spotRequests`,
  `spotRequestPublic`, `spotRequestPrivate`, `hostOpportunities`,
  `hostGrowthRegistrations`, `prospectiveHostInquiries`, `listingPrivate`,
  `bookingPrivate`, `reviews`,
  `reviewReports`, `transportRequests`,
  `transportProviders`, `transportInterest`, `insuranceInterest`,
  `insuranceProviders`, `communityInterest`, `communityPosts` (+ `replies`
  subcollection),   `communityReports`, `notifications`, `conversations` (+ `messages`
  subcollection), and `messageReports`. Request a Spot also has
  `additionalRvs` subcollections on its source and public projection.
- **Storage:** `listingPhotos/{uid}/{listingId}/{fileName}` (public get; host-owned
  WebP uploads ≤ 5 MB; deletes blocked while referenced by `photoPaths`).
- **Roles:** `guest`/`host` stored on `users/{uid}` (client-side self-upgrade
  guest→host permitted by rules); **owner** is a server-managed Firebase custom
  claim provisioned by `scripts/owner-claim.cjs` (see `docs/owner-dashboard.md`).
- **Security rules:** `firestore.rules` + `storage.rules`, both covered by emulator
  test suites (`npm run test:rules`, `npm run test:rules:storage`).
- **CI:** `.github/workflows/ci.yml` — typecheck + build, lint (baseline-aware
  full-repo report + strict changed-files gate), node unit tests, Firestore rules
  tests, Storage rules tests. CI never deploys and uses no credentials.

## 3. December 3, 2026 audit baseline (pre-Phase 1)

Verified on commit `536ea79` (`main` == local `fix/launch-checks`):

| Check | Result |
|---|---|
| Routes | 36 |
| `npx tsc --noEmit` | 0 errors |
| `npm run build` | Pass (Next 16.1.6) |
| Node unit tests | 92 pass / 0 fail / 3 emulator skips |
| Firestore rules tests | 83/83 |
| Storage rules tests | 7/7 |
| ESLint | 8 errors / 24 warnings |
| `npm audit` | 53 vulnerabilities (4 critical / 24 high); production chain: 8 (2 critical / 5 high / 1 moderate) |
| Navigation | No broken links found |
| Working tree | 2 uncommitted files (account owner-shortcut layout fix + regression test) |

Platform posture at baseline: **unpaid inquiry / contact-handoff marketplace**, not
yet a transactional booking platform. Local verification does **not** imply
production verification (deployed rules/indexes/env must be checked separately).

## 4. Development roadmap (owner-approved direction)

- **Phase 1 — Security and stabilization** *(executed 2026-12-03; see progress history)*
  Close unauthorized Firestore write paths; resolve critical dependency
  vulnerabilities; protect API endpoints; extend CI; resolve code errors;
  establish a clean verified baseline.
- **Phase 2 — Core marketplace completion**
  Email verification; date-aware availability and search; booking cancellation and
  reservation-ledger release; booking notifications; in-app messaging; Request a
  Spot conversion into confirmed bookings; account management improvements; host
  and traveler trust mechanisms.
- **Phase 3 — Financial infrastructure**
  Payment processing; marketplace checkout; host payouts; RVNB service
  fees/commissions; refunds and cancellation policies; transaction history;
  financial security and webhook verification.
- **Phase 4 — Partnership and growth infrastructure**
  Founding Partner Program; evaluate `/partners` page; park/host recruitment;
  dealership partnerships; salesperson and content-creator affiliates; referral
  links/attribution; affiliate dashboards; commission tracking/payouts; workforce
  and employer partnerships. Evaluate the existing Host Growth program first to
  avoid duplication; do **not** activate paused Host Growth intake without the
  required privacy approval.
- **Phase 5 — Complete the ecosystem**
  Transport matching/quotes/scheduling; insurance provider matching; workforce
  housing management; community improvements; administrative/moderation actions;
  search scalability and pagination; SEO; accessibility.
- **Phase 6 — Production readiness and launch**
  Comprehensive E2E testing; production security verification; mobile/desktop
  verification; legal and privacy requirements; private beta; founding partner
  onboarding; monitoring; public launch.

The roadmap sets direction; it does not authorize simultaneous implementation of
all phases. Each phase requires a separate owner-authorized assignment.

### Phase dependencies

- Phase 2 (availability, cancellation, ledger) is a prerequisite for Phase 3
  checkout (cannot charge for dates that are not atomically reserved).
- Phase 3 payouts are a prerequisite for Phase 4 affiliate commission payouts.
- Phase 2 notifications are a prerequisite for Phase 5 transport/insurance
  matching workflows (participants must be notified of matches).
- Phase 5 admin/moderation actions build on the Phase 1-secured rules model and
  the read-only owner dashboard.
- Phase 6 depends on all preceding phases for its scope.

## 5. Feature completion matrix

Classifications: **Complete and verified** · **Implemented but unverified** (in
production) · **Partially implemented** · **Placeholder only** · **Not
implemented** · **Broken or blocked** · **Deferred**.

| Feature | Status (2026-12-04, Phase 2 local continuation) | Evidence / notes |
|---|---|---|
| Email/password auth + password reset | Implemented but unverified | `src/app/login/page.tsx`, `src/app/signup/page.tsx`; reset and login messages no longer disclose whether an account exists |
| Email verification | Implemented but unverified | Auth Emulator verifies signup, resend, action-code application, forced token refresh, and existing-user sign-in; UI, production email delivery/configuration remain unverified |
| Social sign-in | Not implemented | Deferred (Phase 2+, owner decision) |
| Account management | Implemented but unverified | `/account`, `/account/edit` (save errors silent — Phase 2), `/account/public-profile`, `/members/[userId]` |
| Avatar/profile photos | Not implemented | `photoURL: null` by design |
| Roles guest/host/owner | Implemented but unverified | Owner custom claim verified by rules tests; host self-upgrade is by design |
| Listings CRUD + photos | Implemented but unverified | 5 listing types; photo pipeline tested by Storage rules suite; email verification required by Firestore rules for listing writes |
| Listing ratings display | Implemented but unverified | Bounded batching (30 listings / 501 reviews per batch) |
| Search & filtering | Partially implemented | Date search calls trusted availability for configured inventory; client-side fetch-all/filter and no pagination remain (Phase 5) |
| Maps & geocoding | Partially implemented | `/api/geocode` is hardened; public coordinates are coarse and exact coordinates are private for new/edited records. Live Maps/manual-pin browser verification and legacy production migration remain blocked. |
| Host dashboard | Implemented but unverified | Client-side KPI computation; scale concerns (Phase 5) |
| Availability calendar | Implemented but unverified | Trusted Functions manage confirmed IANA timezone, explicit units/capacity groups, private blocks and availability snapshots. Local emulator tests cover host blocks, legacy fallback, capacity and races. Production Functions/index deployment and real inventory confirmation remain outstanding. |
| Booking inquiry + approve/decline | Partially implemented | Inquiries remain client-created and unpaid; host approval runs in a trusted transaction and reserves checkout-exclusive inventory. Decline remains a host-only client update. Production contention/deployment are unverified. |
| Booking cancellation | Implemented locally; legacy limits remain | Trusted cancellation enforces property-local pre-check-in for configured listings, preserves history, and atomically releases inventory; emulator tests include DST, same-day denial, concurrency and authorization. Legacy listings without a timezone retain UTC fallback; early departure/refunds are deferred. |
| Private arrival instructions and exact locations | Implemented locally; production unverified | Host-only `listingPrivate/{listingId}` stores exact coordinates and sensitive instructions separately from public listings. Public records carry coarse-grid coordinates only; trusted approval snapshots exact coordinates/instructions to participant-gated `bookingPrivate/{bookingId}`. Local browser verification confirmed approved-traveler access; Rules and Functions emulators cover empty/legacy instructions, exact-location denial, and pending/declined/cancelled/unrelated access. Existing production records/approved bookings are not migrated; owner-authorized audit/migration remains a release blocker. |
| Payments / refunds / payouts | Not implemented | Bookings are unpaid estimates (Phase 3) |
| Reviews & ratings | Implemented but unverified | Bidirectional, completed-stay gated, immutable, rules-tested; no pre-publication moderation |
| Messaging | Implemented locally; production unverified | Participant-scoped booking and Request a Spot conversations, unread counts, duplicate-send protection, message reports, and owner resolution pass the Functions Emulator suite; prior browser evidence covers a host-to-traveler message. |
| Notifications | Implemented locally; production unverified | Trusted booking, Request a Spot, and message events create recipient-scoped in-app notifications; the local host cancellation walkthrough also updated the unread count. Deployment and email/SMS delivery remain unverified/not implemented. |
| Request a Spot / workforce housing | Partially implemented | Personal/work/employer flows remain. Finalization, closure, linked responses, and validated additional-RV child projections use trusted Functions; scalar/contact/private boundaries and authorization have emulator coverage. Accepting a linked response creates a pending booking inquiry, not an approved reservation. Embedded legacy RV arrays remain accepted only within a bounded server validation path; migration/reconciliation is outstanding. |
| Transport | Partially implemented | Intake only (`transportRequests`/`transportProviders`); no matching/quotes/scheduling (Phase 5) |
| Insurance | Placeholder only | Intake forms; submissions visible only to submitter + owner (Phase 5) |
| Community | Implemented but unverified | Posts/replies/edits/reports; no likes; no moderation actions (Phase 5) |
| Owner dashboard | Partially implemented | Read-only oversight by design; no admin write actions (Phase 5) |
| Host Growth program | Deferred | Intake intentionally disabled pending privacy approval (`hostGrowthIntakeEnabled()` = false) |
| Prospective-host inquiry / credibility pages | Partially implemented | Private inquiry submission and owner review queue are locally implemented; Functions Emulator verifies privacy, validation, and idempotency. Public informational pages exist, but business/legal credibility claims still require owner/legal review. This does not activate paused Host Growth intake. |
| Demo marketplace seed/cleanup | Implemented and emulator-verified | Fixed-project, loopback-only synthetic dataset; seed counts and isolated cleanup are verified. See README. |
| Firestore/Storage rules | Implemented and locally verified | Firestore Rules 100/100 and Storage Rules 7/7 pass in isolated demo projects; Functions 21/21 and Auth 1/1 also pass. Production deployment/parity is not verified. |
| SEO | Partially implemented | Root metadata only; no robots.txt/sitemap/OG; client-rendered content invisible to crawlers (Phase 5) |
| Accessibility / responsive | Implemented but unverified | Breakpoints, aria labels, reduced motion in sampled areas; no formal WCAG pass (Phase 5/6) |

## 6. Known security concerns

**Resolved in Phase 1 (2026-12-03; committed and pushed, production rollout pending):**

- ✅ Unauthenticated `hostOpportunities` create path closed (was
  `firestore.rules` legacy branch allowing anonymous, unvalidated writes).
  Regression tests added; generic submissions now require sign-in, a strict field
  whitelist, and a `submitterId` matching the authenticated uid.
- ✅ Next.js critical advisories resolved (16.1.6 → 16.5.0).
- ✅ `/api/geocode` now requires a verified Firebase ID token, rate limits per
  user/IP (best-effort per serverless instance), validates/caps inputs, and no
  longer echoes internal error details.
- ✅ Production `@grpc/grpc-js` advisories resolved without upgrading Firebase:
  the Firebase Firestore dependency declares `~1.9.0`, but its patched
  same-major `1.14.7` is explicitly overridden. All 4 production audit
  advisories disappear; emulator and app verification are required after this
  override. The override is local code, not a Firebase project setting.

**Open:**

- 🟠 Phase 1 release blockers: the branch is committed and pushed, but no PR was created, hosted CI was not run, and the Phase 1 rules/app were not deployed or approved for release.
- 🟠 `@grpc/grpc-js@1.14.7` is outside Firestore's declared `~1.9.0` range. Local tests and the production audit pass, but upstream/vendor support for this override remains unconfirmed.
- 🟠 Dev dependencies: 16 vulnerabilities (1 high, 15 moderate) in the
  `firebase-tools` transitive chain; excluded by `npm audit --omit=dev` and not
  shipped to the app runtime. Fixes currently proposed by npm require a major
  Firebase Tools downgrade, not authorized.
- 🟠 Legacy listing documents still bypass `safeTypedListing` field constraints
  (`firestore.rules`); a compatibility-aware schema/validation pass remains.
- 🟠 Existing public listing documents may contain exact coordinates or geocoding
  metadata. New writes require a coarse public coordinate pair and keep exact
  coordinates in `listingPrivate`; Firestore Rules cannot redact legacy fields
  from public reads. A separately owner-authorized production audit/migration
  and independent verification remain release blockers. No production data was
  accessed or changed.
- 🟠 Request a Spot's old inline `additionalRvs` field remains for legacy
  compatibility. New profiles use validated child documents and matching public
  projections; existing embedded arrays need a reviewed migration/reconciliation
  path. Some deliberately malformed draft mutations are denied at Firestore's
  1,000-expression ceiling; finalization additionally validates data server-side.
- 🟠 No host identity verification. Email verification is now required for listing writes and booking writes/actions, but actual Firebase email delivery remains unverified.
- 🟡 Configured listings use property-local cancellation eligibility. Legacy
  listings without a timezone still use the UTC compatibility fallback until
  owners confirm an IANA timezone; no production records have been migrated.
- 🟡 New inventory and booking writes are trusted-Function-only, but rollout
  compatibility, deployed indexes/rules parity, Cloud Functions deployment
  permissions, and production contention remain unverified. Inventory labels and
  capacity groups must describe non-overlapping physical spaces accurately.
- 🟡 Availability reads fan out by listing × resource × night (bounded per call
  but still potentially expensive); production load/cost testing and a scaling
  strategy are required before large-volume use.
- 🟡 Public listing reads expose all stored listing fields (by design — never
  store private fields on listing docs).
- 🟠 Legacy `rvCompatibility.accessInstructions` values may remain in publicly
  readable listing documents. Rules cannot redact individual fields; production
  data was neither accessed nor changed. This is a release blocker until the
  owner separately authorizes a read-only audit and approves a migration to
  copy host-verified values into private records, remove them from public
  documents, and verify the resulting access policy. Do not audit or migrate
  production data under this authorization.
- 🟡 Rate limiting on `/api/geocode` is per-instance; Google-side API key
  restrictions and quotas remain the authoritative backstop (external
  configuration — owner action, see below).

**External configuration required (owner action, not performed by sessions):**

- Restrict `GOOGLE_GEOCODING_API_KEY` (server key) to the Geocoding API only and
  set daily quota caps in Google Cloud Console.
- Restrict `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` (browser key) by HTTP referrer to
  the production domain(s) and localhost.
- Confirm the Vercel production environment has `NEXT_PUBLIC_FIREBASE_API_KEY`
  configured for the correct Firebase project and that its Google API key
  restrictions permit Identity Toolkit `accounts:lookup` from the server-side
  geocoding route. No production environment values were inspected.
- Deploy updated rules and indexes only after the owner-approved coordinated
  application/Functions rollout; this Phase 2 ruleset denies legacy client-side
  booking approval/cancellation, calendar blocks, and reservation writes.

### Controlled rollout sequence (no deployment performed)

1. Verify the exact Firebase project ID against the owner-approved production
   project; do not rely on `.firebaserc`'s default alias alone.
2. Verify and deploy required Firestore indexes, rules, and trusted Functions
   for the exact project; confirm Functions APIs, runtime service account
   permissions, secrets/configuration, quotas, and billing requirements first.
3. Coordinate deployment with the matching Vercel client. The current Phase 2
   rules deny client-side booking/calendar/inventory writes; deploying rules
   without the corresponding Functions and app will block those workflows.
4. Verify geocoding succeeds for an authenticated host and rejects unauthenticated
   requests; verify inventory lookup, approval, cancellation, and host blocking
   using designated non-production fixtures.
5. Apply Google Cloud API key restrictions/quotas with owner approval, then
   perform smoke tests using an approved test account and non-production data
   or a designated production fixture. Do not create real requests/listings
   just to test.
6. Confirm the live app commit, deployed rules version, Vercel environment
   configuration, and logs with the owner. Local tests do not establish this.

**Rollback:** Roll back Vercel and Functions together only to a compatible
application/rules/functions set. Do not restore client approval, cancellation,
calendar, or inventory writes while trusted enforcement is required; do not
restore the vulnerable anonymous-write rule. If a Phase 2 release is not
compatible, deploy a reviewed forward fix and keep inventory-dependent bookings
disabled until consistency is re-established.

## 7. Production launch blockers

1. Deploy the fixed `firestore.rules` (unauthenticated write path exists in
   production until deployed).
2. Decision: launch posture — contact-handoff marketplace (near-term viable) vs.
   paid bookings (requires Phase 3).
3. Complete production rollout verification for B3/B2. Locally, configured listings enforce property-local pre-check-in cancellation; legacy listings without a timezone retain the UTC compatibility fallback.
4. Verify account UI and production Firebase email delivery/configuration; Auth Emulator signup/resend/token refresh passed locally.
5. Keep B4 deferred until B3 local verification is complete; production Functions, indexes, inventory confirmation, and deployment compatibility remain to be verified before release.
6. Hosted CI and Phase 1 PR/release review are outstanding.
7. Firebase production dependency audit must remain clean; obtain a supported resolution or explicit owner acceptance for the `@grpc/grpc-js@1.14.7` override outside Firestore's declared range.
8. Legal/privacy requirements (Phase 6; includes Host Growth privacy approval if that program launches).
9. Production security verification: deployed rules/indexes parity with repo.

## 8. Deferred features

- Host Growth intake (paused until privacy approval — do not enable).
- Social login, avatar uploads, likes/reactions.
- Transport marketplace operations; insurance agent matching (Phase 5).
- Per-listing rating rollups at scale (replace bounded client batching).
- `/partners` page (Phase 4 evaluation).
- Lint tooling upgrade: eslint-config-next 16.5.x pulls eslint-plugin-react-hooks
  7.1.x, which flags ~15 pre-existing setState-in-effect patterns in 9 files
  (community pages, host calendar/dashboard, HostBookingCalendar,
  ListingPhotoEditor, login, request-spot pages). Upgrade the pin and fix those
  patterns together in a dedicated pass.

## 9. Owner-approved decisions

- 2026-12-03: Phase 1 (security and stabilization) authorized and executed.
- 2026-12-03: Six-phase roadmap adopted as development direction.
- 2026-12-03: Phase 2 core marketplace work authorized on a separate development branch; no deployment, merge, commit, or push authorized.
- Owner dashboard remains read-only in current release (per `docs/owner-dashboard.md`).
- Host Growth intake remains disabled pending privacy approval.
- Logo/branding assets are locked (do not alter).
- 2026-12-03: Owner approved and local implementation now follows a hybrid B3 inventory model (explicit units for
  differentiated spaces, capacity groups for uniform park inventory), a trusted
  Cloud Function transaction, and an explicit property IANA timezone. Owner
  selected validated child documents for Request a Spot additional RV profiles.

## 10. Decisions awaiting owner approval

- Launch posture decision (contact-handoff vs. transactional).
- Payment provider selection for Phase 3 (e.g., Stripe Connect) — financial/business
  commitment.
- Whether anonymous (signed-out) hosting-interest capture should return in some
  form (Phase 1 intentionally requires sign-in; a separate validated lead-capture
  design would need a separate owner-authorized security design).
- Google Cloud API key restriction changes (external configuration).
- The patched `@grpc/grpc-js@1.14.7` override intentionally falls outside
  Firestore's declared `~1.9.0` range. Keep it only if full regression tests pass
  and Firebase support confirms this override is acceptable; otherwise seek an
  upstream fix or obtain approval for another supported remediation. Firebase 13
  alone does not clear these advisories because its Firestore package also
  declares `~1.9.0`.
- Cancellation records status/history and releases inventory without financial effects. Confirm a formal host-specific cancellation policy before transactional payments or public launch; early departure remains a distinct future workflow.
- Owner approval is still required before deploying Cloud Functions, indexes, rules, or app changes. Confirm project services, runtime permissions, quotas, billing requirements, and legacy booking/inventory migration strategy first.
- The Request a Spot child-document model is implemented locally. Review migration/reconciliation of existing inline `additionalRvs` data before production; no production records were changed.
- Owner/legal review is required before publishing About/FAQ/Contact business statements or Privacy/Terms policy content. No business contact details may be inferred.

## 11. Verification requirements

Every development session must run and report before completion:

1. `npx tsc --noEmit`
2. `npm run lint` (changed files must be error-free; report full-repo warnings)
3. `npm run build`
4. `npm run test:unit`
5. `npm run test:auth` (Auth Emulator; demo project only)
6. `npm run test:rules` (Firestore Emulator; demo project only)
7. `npm run test:rules:storage` (emulators; demo project only; run separately from Firestore tests)
8. `npm run test:functions` (Auth, Firestore, and Functions Emulators; demo project only)
9. `npm audit --omit=dev` (document deltas)
10. `git diff --check` and review `git diff` (no unintended changes; preserve owner edits)

Never point emulator tests at a production project. Never mark a feature
complete without supporting evidence. Local verification ≠ production
verification.

## 12. Dated progress history

### 2026-12-03 — Comprehensive repository audit (baseline)

Read-only audit of commit `536ea79`; results in §3. Key findings: unauthenticated
`hostOpportunities` write path; Next.js critical advisories; unprotected geocode
endpoint; 8 ESLint errors; CI missing unit + storage-rules suites; platform is an
unpaid contact-handoff marketplace.

### 2026-12-03 — Phase 1: security and stabilization (this session, local only)

- **Firestore:** closed anonymous `hostOpportunities` create branch; added
  `safeGenericOpportunity()` whitelist validation + `submitterId` stamp; client
  (`/request-spot/respond`) now requires sign-in for generic submissions and
  writes `submitterId`. Regression tests added (suite: 83 → 84 tests after
  replacing the test that codified the old behavior).
- **Dependencies:** next 16.1.6 → 16.5.0; firebase 12.9.0 → 12.19.0;
  firebase-tools 15.27.0 → 15.38.1; `npm audit fix` (no --force).
  eslint-config-next intentionally stays pinned at 16.1.6 with
  `eslint-plugin-react-hooks` overridden to 7.0.1: the 16.5.0 config pulls
  react-hooks 7.1.x, whose stricter rules flag ~15 pre-existing
  setState-in-effect patterns across 9 files (lint-only tooling, no runtime or
  security impact; upgrading it + fixing those patterns is a follow-up task).
  Then overrode `@grpc/grpc-js` to patched 1.14.7 (same major, although outside
  Firestore's declared `~1.9.0` range); production audit now reports 0 findings.
  Total audit: 53 → 16 (0 critical; 1 high, 15 moderate, all dev-tool chain).
  Firebase 13 is not required for the reported production advisories.
- **API:** `/api/geocode` — Firebase ID token verification (Identity Toolkit
  REST, no new dependencies), per-user/per-IP rate limiting, input
  sanitization/caps, upstream timeouts, no internal error leakage. Client sends
  ID token from the host listing form.
- **Code quality:** ESLint 8 errors → 0 (typed `any` removals; replaced
  setState-in-effect with render-time adjustments in `HostLocationPicker` and
  `ListingsMap`). Warnings: 24 → 23 (remaining: `<img>` migration ×17 and unused
  vars — deferred; `next/image` migration has visual/billing implications).
- **CI:** added `unit-tests` and `storage-rules-tests` jobs; added `test:unit`
  script; storage job guards the demo project ID like the Firestore job;
  full-repo lint baseline updated to 0 errors / 23 warnings.
- **Docs:** created this master plan (v3.0).
- Not done / out of scope: deploy; Firebase 13 upgrade; Google-side
  key restrictions; all Phase 2+ features.

### 2026-12-03 — Phase 1 final review and release preparation

- Read-only security review found no actionable vulnerabilities in the reviewed
  Phase 1 changes. The review recommends Firestore rules deployment before or
  alongside the application; the legacy client will have its unlinked generic
  submission rejected during the brief rules-first rollout window.
- Dependency investigation confirmed Firebase 12.19.0's Firestore package
  depends on `@grpc/grpc-js ~1.9.0`, and Firebase 13.0.0's Firestore package
  still has that same dependency range. Firebase 13 alone is therefore not a
  fix. The patched 1.14.7 override eliminated all production findings in
  `npm audit --omit=dev`; full audit now reports 16 dev-chain findings
  (1 high, 15 moderate).
- Owner's current business direction recorded in §13. No new business or
  marketplace features implemented.
- Release worktree remains uncommitted pending verification and authorized
  branch/PR preparation. This was superseded by the release-preparation entry below.
- Final verification after the dependency override: TypeScript pass; ESLint 0
  errors / 23 warnings; build pass; unit 92 pass / 3 skips; Firestore rules
  84/84; Storage rules 7/7; production dependency audit 0 findings. One
  Firestore emulator run initially failed to start due to parallel emulator port
  contention with Storage; rerun sequentially passed.

### 2026-12-03 — Phase 1 release preparation and Phase 2 start

- Phase 1 commit `80f5e62180718857edb92f5632efaec113d8ad53` is pushed to
  `origin/fix/launch-checks`. No PR exists; the authenticated GitHub UI required
  sign-in and the available GitHub integration was read-only. Hosted CI was not
  run. Production rules/app deployment and release approval remain outstanding.
- Phase 1 release blockers: confirm support/compatibility for the gRPC override;
  create a PR and verify hosted CI; confirm Firebase project and deployed rules
  parity; configure/verify Google API key restrictions and quotas; obtain
  explicit deployment approval.
- Firestore test-count reconciliation: the original audit baseline was 83/83.
  Phase 1 replaced the former anonymous-write test with the authenticated-write
  regression, resulting in 84/84. Phase 2 added five security/cancellation tests;
  the current suite is 89/89. This is additive test coverage, not a lost test.
- Created local branch `phase-2/core-marketplace` from the Phase 1 commit. The
  pre-existing owner edits in `src/app/account/account.module.css` and
  `navigation-entrypoints.test.js` remain unstaged and untouched. No Phase 2
  commit or push has been made.
- **B1 implemented locally:** signup sends Firebase email verification; Account
  shows resend/status refresh; sensitive listing and booking writes/actions
  require the verified-email claim; login/signup/reset messages avoid disclosing
  account existence. Firebase Auth email delivery has not been exercised.
- **B2 security/lifecycle work in progress:** booking inquiries now have a strict
  common field allowlist for legacy and typed listings; direct host approval is
  denied unless the matching reservation range is written atomically. Traveler
  pending-inquiry and participant approved-stay cancellation update booking
  history and release matching ledger entries atomically. Firestore rules tests
  cover unauthorized cancellation, ledger preservation, and completed-stay
  protection. Browser/Auth emulator smoke tests remain outstanding.
- **Local verification after these changes:** TypeScript passed; full ESLint
  passed with 0 errors and 24 warnings; production build passed with 36 routes;
  Node unit tests had 92 passes, 0 failures, and 3 emulator-only skips;
  Firestore rules passed 89/89; Storage rules passed 7/7;
  `npm audit --omit=dev` reported 0 vulnerabilities; `git diff --check` passed.
  ESLint warnings are not presented as fixed. An initial run exposed a
  misplaced host cancellation callback and test fixtures without verified-email
  claims; both were corrected, then the affected and full suites passed.
- No new Firestore collections or indexes were added. The existing private
  `listingReservations` ledger carries `lastCancelledBookingId` as atomic
  cancellation metadata.
- Remaining Phase 2 work: public availability integration and timestamps;
  notification system; pricing transparency and listing compatibility fields;
  stricter Request a Spot field validators and closure/conversion workflow;
  messaging; public information/legal page infrastructure. Do not expose private
  calendar details or publish unapproved legal/business content.

## Historical documentation

Preserved, not deleted. Read with their dates in mind:

- `docs/RVNB_COMPREHENSIVE_E2E_VERIFICATION.md` (2026-08-15): defects D1–D3, D5,
  D6 are **fixed** since; D4 (price field duality) partially fixed; "no rules in
  repo" claim obsolete.
- `docs/RVNB_LOGIC_AUDIT_VERIFIED.md` (2026-08-15): community/insurance/transport
  "stub" statuses obsolete; lint baseline obsolete; security-rules gap obsolete.
- `docs/owner-dashboard.md`, `docs/unique-stays.md`, `docs/host-growth-program.md`,
  `docs/listing-photo-uploads.md`: current feature contracts; still authoritative
  for their features.
- `README.md`: feature-level contracts for transport intake, My Requests, listing
  ratings/maps, Unique Stays, emulator usage, and rules-test safety.

## 13. Business development direction (owner-provided, 2026-12-03)

- Business workstream, managed by Alfred, has completed the **RVNB Master
  Business & Launch Plan v1.1**, **Founding Partner Program and Outreach Kit**,
  and a prospect register with **68 evidence-backed prospects** plus **17
  candidates pending verification**. Preliminary marketing, affiliate,
  dealership, and workforce partnership strategies are also complete. These
  are business-workstream deliverables and are not represented as audited here.
- Four partnership categories: **Founding Hosts**, **Founding Affiliates**,
  **Workforce Partners**, and **Service Partners**.
- **Midland–Odessa** is the proposed initial commercial market only; it does not
  limit RVNB's nationwide identity or long-term market.
- Direct-to-park referrals may be used as temporary market validation; this is
  not the permanent transaction model.
- Secure public partnership-interest intake is a **future requirement**, not
  authorized for implementation in this phase.
- Integrated payments, host payouts, and affiliate commissions remain the
  permanent marketplace objective (Phase 3 plus dependent Phase 4 work).
- No external commercial commitments or implementation authorization are
  implied by recording this direction.

## 14. Phase 2 progress checkpoint — pre-B3/B7 implementation (2026-12-03)

This section preserves the earlier internal checkpoint. Its statuses are
superseded by the current implementation report in §15.

**Branch:** `phase-2/core-marketplace`, based on committed Phase 1
`80f5e62180718857edb92f5632efaec113d8ad53`.
**State:** local implementation in progress. No Phase 2 commit, push, merge, or
deployment. The pre-existing owner edits in `src/app/account/account.module.css`
and `navigation-entrypoints.test.js` remain preserved and uncommitted.

| Workstream | Status | Evidence / remaining work |
|---|---|---|
| B1 Account verification and trust | Implemented but unverified | Auth Emulator passed signup, verification resend, action-code application, forced token refresh, and existing-user sign-in (1/1). Verification banner/resend UI and verified-email Firestore gates are implemented and typechecked; browser UI, real email delivery, and production configuration remain unverified. Host identity checks are deferred. |
| B2 Booking lifecycle | Partially implemented | Pending withdrawal and approved cancellation retain booking history and release matching ledger entries atomically. Firestore tests cover unauthorized actors and concurrent approval/cancellation; traveler/host controls pass component harness tests. The current cancellation boundary uses UTC checkout midnight, not property-local time before check-in. No IANA timezone is stored, so this policy is not complete. Early departure, fees, refunds, and payments remain out of scope. |
| B3 Availability management | Partially implemented; approved design pending implementation | Host blocks remain private in `dayMeta`; traveler date search/approval does not enforce them. Ledger is one document per listing with no unit/capacity identifier. No property timezone or safe availability confirmation projection exists. The hybrid inventory, Cloud Function transaction, and explicit IANA timezone design is approved; no B3 code was implemented. |
| B4 Notifications | Deferred | Not started because the user requires successful B3 verification first. No notification collection, unread/read state, recipient rules, or UI has been added. |
| B5 Pricing transparency | Partially implemented | Existing listing price fields remain. Multiple rate bands, utility billing, deposits, pet fees, mandatory charges, and estimated totals are outstanding. |
| B6 RV/property compatibility | Partially implemented | Existing RV length, hookups, and pull-through fields remain. Amp-specific hookups, utility connections, clearance, parking, work vehicles, and structured accessibility data are outstanding. |
| B7 Request a Spot | Partially implemented | Existing personal/work/employer draft, finalize, and response flows are retained. Scalar/date limits, primary-RV validation, private-field validation, requester-only closure, and source/public projection atomicity are covered by Firestore regressions. `additionalRvs` is only checked as a list; strict per-item validation exceeded the Firestore 1,000-expression evaluation limit with an inline-array implementation. No arbitrary profile cap was imposed. Conversion to a booking inquiry remains unimplemented. |
| B8 Host–traveler messaging | Not implemented | Contact handoff remains; no participant-authorized conversations, reporting, or message rules. |
| B9 Credibility and launch pages | Not implemented | About, Contact, FAQ, Privacy, and Terms infrastructure/content are outstanding. Owner/legal review is required; no policy or contact details have been invented. Existing ecosystem routes remain. |

### B3 architecture (owner-approved; implementation pending)

The current model cannot safely be treated as one bookable space per listing:
`listingReservations/{listingId}` has no unit/capacity key, listings do not declare
multi-space inventory, and `dayMeta` is host-private. A privacy-safe public result
alone would not solve concurrent approval: the client transaction performs an
overlap check, but Firestore rules do not independently prove that arbitrary
host-written ledger ranges are conflict-free.

Owner-approved design:

1. Add an explicit property IANA timezone and explicit inventory mode/capacity.
   Never infer that a legacy listing is one space. Legacy listings should default
   to `requires_host_confirmation` until inventory and timezone are confirmed.
2. Represent commercial inventory by explicit space/unit records or a declared
   capacity group; tie every approved reservation to the selected unit/group and
   retain checkout-exclusive date ranges.
3. Move approval, cancellation, blocked-date checks, and capacity reservation to
   a trusted server transaction (Cloud Function or a Vercel server endpoint with
   verified Firebase identity and Admin SDK). Choose the execution platform,
   credential model, and any cost implications before implementation.
4. Return only a public availability result and `confirmedAt` timestamp. Keep
   block reasons, traveler identifiers, and reservation details private. Distinguish
   host-confirmed availability from availability that still requires host review.
5. Add race tests against the trusted transaction, plus tests for blocked dates,
   checkout-exclusive boundaries, cancellation release, and stale confirmations.

This design affects schema, server authority, credentials, and deployment. The
owner approved this direction on 2026-12-03, but no collections, indexes,
dependencies, cloud configuration, or data migrations have been added. Work
remains local and requires its own implementation/verification assignment.

### B7 nested profile schema (owner-approved; implementation pending)

Firestore Rules cannot iterate arbitrary map entries in `additionalRvs`. Explicit
index-by-index validation of a larger inline list exceeded the evaluator's 1,000
expression limit. Current rules reject a non-list container and validate
`primaryRv`, but do not validate each additional profile's map keys, types, or
lengths. The owner selected normalized, requester-owned child documents with strict
per-document validation and a public projection separate from private contact
data on 2026-12-03.

Do not treat B7 validation as complete until this decision is implemented and
tested. No migration or product cap has been made.

### Recommended Request a Spot response-to-booking handoff

The existing linked host response is a contact-handoff offer, not an inventory
reservation: the response payload has no `listingId`, and a positive host reply
does not identify a confirmed unit or reserve dates. Keep it non-binding. The
recommended future flow is:

1. A host explicitly associates the offer with a listing they own; a requester
   then chooses the response and supplies exact dates/party details.
2. Verify requester ownership of the Request a Spot request, host ownership of
   the active listing, response/request linkage, and date/compatibility fields in
   one trusted transaction.
3. Create a normal **pending booking inquiry** (with request/response attribution
   and duplicate prevention), not an approved reservation. Host approval must
   then use the same trusted availability/capacity transaction as other bookings.
4. Do not copy private requester contact data into public projections or mark an
   accepted response as a reservation. The request remains a lead until a
   separate booking inquiry is created and approved.

The current host response cannot be converted directly because it does not
identify a listing, and B3's inventory enforcement is not yet available. No
conversion behavior has been implemented.

### Phase 2 schema, tests, and blockers

- **Schema/indexes:** no new Firestore collections, indexes, or migrations.
  Booking records continue to carry `cancelledBy`, `cancelledAt`, and
  `cancellationReason`; the existing listing-level ledger releases matching
  ranges atomically. Request a Spot close writes the source and an existing
  public projection in the same transaction.
- **Firestore rules:** verified email remains required for listing and booking
  writes/actions. Request a Spot public/private fields now have bounded scalar
  types/lengths and date-shape/validity checks; primary and private nested fields
  have allowlists. Additional RV array elements remain a documented gap pending
  schema/cap approval.
- **Local verification:** TypeScript passed; ESLint has 0 errors and 24 warnings;
  production build passed with 36 routes; Node unit tests 94 passed / 0 failed /
  3 skipped; Auth Emulator 1/1; Firestore rules 94/94; Storage rules 7/7;
  `npm audit --omit=dev` reported 0 vulnerabilities. The three skipped unit cases
  require emulator integration and are not represented as passed. `git diff
  --check` must be rerun after this documentation update.
- **Not verified:** verification banner/browser interactions, production email
  delivery, production Firebase rules/index parity, property-local cancellation
  decisions, date-aware availability, cross-session production contention, live
  Vercel configuration, and legal content.
- **Remaining security/compatibility risks:** cancellation uses a UTC checkout
  boundary; availability remains client-driven and has no capacity model or
  trusted enforcement; `additionalRvs` profile contents are not individually
  rules-validated; legacy listing writes still need a compatibility-aware strict
  schema; gRPC override support remains unconfirmed.
- **Approved, not yet implemented:** hybrid B3 inventory, trusted Cloud Function
  transaction, explicit property IANA timezone, and child documents for
  additional Request a Spot RV profiles. The next assignment must implement and
  verify these choices locally before release. Owner/legal approval of public
  business and legal content remains outstanding. No production data,
  Firebase/Google settings, or deployment resources were changed.

### 2026-12-03 — Phase 2 continuation: B1/B2 verification and B7 hardening

- Auth Emulator passed registration, verification email resend, action-code
  application, forced token refresh exposing `email_verified`, and existing-user
  sign-in (1/1). This verifies emulator behavior, not production email delivery
  or a browser-rendered flow.
- Added two booking concurrency regressions; Firestore rules suite now passes
  94/94. Cancellation UI harness tests pass for traveler pending/upcoming trips
  and host approved stays. Current local cancellation behavior still does not
  meet the requested property-local pre-check-in boundary.
- Hardened Request a Spot scalar/date fields and private contact/preferences;
  validated primary RV nested fields; added requester closure UI and rules that
  require an existing public projection to close atomically with the source.
  Tests cover invalid fields, unauthorized closure, one-sided closure rejection,
  host access to closed projections, and response creation after closure.
- Attempting per-index validation of an unbounded `additionalRvs` array exceeded
  Firestore Rules' expression evaluation limit. The current rules enforce only
  the list container type; a schema/cap decision is explicitly open, and no
  unsupported product limit was imposed.
- B3 implementation and B4 notifications were not started. The owner selected
  hybrid inventory, a trusted Cloud Function transaction, explicit IANA
  timezones, and child-document profiles; implementation is pending the next
  assignment. B4 still waits for B3 verification.
- Full local check results: TypeScript pass; ESLint 0 errors / 24 warnings;
  production build pass (36 routes); unit 94 pass / 3 skipped; Auth Emulator
  1/1; Firestore rules 94/94; Storage rules 7/7; production dependency audit
  0 findings. No commits, pushes, merges, deployments, or production data
  changes were made.

## 15. Current Phase 2 implementation status — B2/B3/B7 (2026-12-03)

**Branch:** `phase-2/core-marketplace`, based on committed Phase 1
`80f5e62180718857edb92f5632efaec113d8ad53`.
**State:** local-only work. No Phase 2 commit, push, merge, deployment, production
data change, Firebase/Google configuration change, billing change, or external
business contact. Preserve the pre-existing owner edits in
`src/app/account/account.module.css` and `navigation-entrypoints.test.js`.

| Workstream | Current status | Verified behavior and remaining work |
|---|---|---|
| B1 Account verification and trust | Implemented locally; production unverified | Auth Emulator covers registration, verification email resend/action code, forced token refresh, and sign-in of an existing account. Account UI/browser behavior and real Firebase email delivery/configuration remain unverified. |
| B2 Booking lifecycle/timezone | Implemented locally with legacy caveat | Traveler withdrawal of pending requests; host/traveler cancellation of approved bookings before property-local check-in; status/history preservation; inventory release; unauthorized-user denial; approval/cancellation and ledger races tested. Same-local-day cancellation is denied. Legacy listings without a timezone use the prior UTC compatibility boundary until the property IANA timezone is confirmed. No early-departure workflow, fees, refunds, or payments. |
| B3 Availability and hybrid inventory | Implemented and verified in local emulators | Explicit `unit` and `capacity_group` inventory; confirmed property IANA timezone; checkout-exclusive ranges; private host blocks; public availability snapshots; transactional approval/capacity reservation and cancellation release. Tests cover legacy confirmation fallback, legacy conflicts, blocked dates, capacity 1 and 2, concurrent approval, block/approval race, checkout date, same-day cancellation, and DST. Production Functions/index/rules deployment, real inventory accuracy, cost/load behavior, and production contention remain unverified. |
| B4 Notifications | Deferred | No notification records/UI. Wait for owner review of B3. Future events must use trusted booking/request operations and deterministic recipient/event identifiers for duplicate prevention. |
| B5 Pricing transparency | Outstanding | Weekly/monthly rates, utilities, deposits, pet fees, mandatory charges, and estimated totals remain. No commission or payments added. |
| B6 RV/property compatibility | Outstanding | Structured dimensions, clearances, hookups, parking/work-truck/trailer, and accessibility details/search remain. |
| B7 Request a Spot security | Implemented locally; migration/remaining workflow outstanding | Drafts retain personal, work, employer, group, and multi-space flows. Trusted Functions validate/atomically finalize public/private projections, close requests as requester, validate child RV profiles and linked host responses; self-response and duplicate response are denied. Existing inline `additionalRvs` data remains readable for compatibility and needs a reviewed migration/reconciliation path. Response-to-booking conversion remains deferred. Firestore evaluator-limit errors occur on some malformed draft mutations; those writes are denied, and finalization applies strict server validation, but rule complexity should be reduced before production rollout. |
| B8 Host–traveler messaging | Not implemented | Contact handoff remains. |
| B9 Credibility pages | Not implemented | About, Contact, FAQ, Privacy, and Terms are not yet added; owner/legal review is required. |

### B3 data model and authority

- `listings` gains `availabilityMode`, `propertyTimeZone`,
  `inventoryConfirmedAt`, and `inventoryUpdatedAt`. Legacy listings are never
  inferred to have one or unlimited spaces; until confirmed, availability is
  `requires_host_confirmation`.
- `listingInventory/{resourceId}` records `listingId`, `hostId`, label, `unit` or
  `capacity_group`, capacity, active state, and creation time. A unit has
  capacity 1. Capacity groups represent interchangeable physical spaces, up to
  100,000 per group. Host setup is append-only; correcting a confirmed time zone,
  reducing capacity, deactivating inventory, or editing existing labels requires
  a reviewed data operation so reservations are not orphaned.
- `inventoryDays/{resourceId}__{YYYY-MM-DD}` stores capacity and reserved count.
  `dayMeta/{listingId}__{YYYY-MM-DD}` remains private to the host and Functions.
  Hosts must declare each physical space exactly once; overlapping units and
  groups would overstate availability, so inventory accuracy is an explicit host
  confirmation and a production onboarding risk.
- Approved `bookings` record `inventoryReservation` with resource identity,
  quantity 1, check-in, and checkout. Each calendar date in `[checkIn, checkOut)`
  is atomically reserved/released. Legacy approved bookings without this field
  conservatively block overlapping dates until their historical inventory is
  reviewed.
- Public `getAvailability` returns status, available resource labels/counts,
  `confirmedAt`, property timezone, `localToday`, and checked timestamp only.
  It does not return traveler identity, reservation IDs, block reason, or private
  host notes. Booking approval rechecks availability transactionally; a search
  result is not a reservation or guarantee.
- `approveBooking`, `cancelBooking`, `configureListingInventory`,
  `setListingDayMeta`, `getHostInventory`, and `getAvailability` are Functions
  v2 callable handlers. Firestore rules deny client writes to inventory,
  inventory-day, and day-meta documents, deny client reservation-ledger writes,
  and deny direct client booking approval/cancellation. Host decline remains
  host-only with server timestamp in the Rules path.
- `firestore.indexes.json` adds composite indexes for active listing inventory
  and legacy approved-booking checks. Inventory-day reads use deterministic
  document IDs and need no added composite index. Local emulator tests do not
  prove that production indexes are deployed.

### B7 child-profile and response rules

Additional RVs now use `additionalRvs/{profileId}` child documents on the source
request and a matching public child projection. Finalization checks requester,
request linkage, bounded profile count, field allowlist/types/lengths, matching
IDs/counts, and exact source/projection contents inside a transaction. The old
inline array is still accepted within a server-side bounded validation path for
compatibility; production migration must preserve its contents and avoid
publishing malformed legacy profiles. Linked host responses validate strict
fields/types/lengths, require a verified host role, reject self-responses and
duplicate response IDs, and are no longer client-writable. Contact fields remain
in the private projection only. Functions use server timestamps for trusted
publication/closure events.

### B4 notification dependencies (deferred)

Potential notification events are: new booking inquiry; booking approval;
booking decline; booking cancellation; Request a Spot host response; and relevant
request closure/account verification events. Approval, cancellation, Request a
Spot finalization/closure, and linked responses now have trusted server
boundaries suitable for atomic notification creation. Booking inquiry creation
and host decline still use client Firestore writes; before adding notifications,
move them behind a trusted operation or use a server trigger with deterministic
notification IDs, recipient validation, and idempotent retry behavior. No
notification service or email/SMS provider is configured.

### Functions services, permissions, and cost gates

The local Functions package targets Node.js 22, Firebase Functions v2, and the
default `us-central1` region. Deployment will require the owner to verify the
correct Firebase project and service enablement (Cloud Functions, Cloud Build,
Artifact Registry/Cloud Run and any required Eventarc dependencies), runtime
service-account permissions for the exact Firestore operations, callable
invocation policy, quotas, secrets/configuration, and rollback compatibility.
Admin SDK calls use the Functions runtime identity; no service-account key or
new secret was created. Functions deployment and production inventory writes
may require a billable Firebase/Google Cloud plan and consume Cloud Functions,
Firestore read/write, build, and artifact resources. Verify current project
requirements and estimated cost with the owner before deployment; no billing
plan or API was changed.

Availability reads are bounded to 10 listings, 90 nights, and 50 resource
records per listing, but worst-case reads still scale with listings × nights ×
resources. Approval/cancellation transactions are bounded to 400 nights and up
to 50 resources. Load/cost tests, monitoring/quotas, and a more aggregated
availability projection may be needed before high-volume park/operator use.
Large capacity groups support many interchangeable spaces without one record per
space; multiple differentiated units increase read/write volume.

### Phase 1 release readiness — separate from Phase 2

Phase 1 production deployment, PR/hosted CI, and release approval remain
outstanding and must not be coupled to unfinished Phase 2 rollout. The Phase 1
`@grpc/grpc-js@1.14.7` override still sits outside Firestore's declared
`~1.9.0` range; local audit/tests do not establish Firebase/vendor support.
Investigate the separate deployment compatibility concern reported by Grok and
confirm current deployed rules/indexes before any release. The Phase 2 rules
deny legacy client-side approval/cancellation/calendar writes, so rules must not
be deployed ahead of matching Functions and app compatibility. The historical
Firestore count discrepancy is reconciled as follows: baseline 83; Phase 1
replaced one anonymous-write test, yielding 84; Phase 2 revisions added coverage
to 94. The latest emulator suite run passed all 94.

### Latest verification and limitations

Local verification on 2026-12-03:

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Passed; 0 TypeScript errors. |
| `npm run lint` | Passed; 0 errors and 25 warnings. Warnings include existing `<img>` optimization notices and unused values in unrelated code/tests. |
| `npm run build` | Passed; production build generated 36 routes (35 pages + `/api/geocode`). |
| `npm run test:unit` | 94 passed, 0 failed, 3 skipped (97 total). The three skips are demo-only emulator cases. |
| `npm run test:auth` | Passed; Auth Emulator test covers registration, verification email resend/action code, forced token refresh, and existing-user sign-in. |
| `npm run test:rules` | Passed; 94/94. Some malformed Request a Spot mutations log Firestore's 1,000-expression evaluation limit before denial. They remain denied, but rule complexity should be reduced and retested before production deployment. |
| `npm run test:rules:storage` | Passed; 7/7. |
| `npm run test:functions` | Passed; 13/13, including trusted inventory capacity/concurrency, block/approval races, checkout-exclusive ranges, cancellation release, traveler pending withdrawal, host approved cancellation, unauthorized actor rejection, property-local dates, and DST. |
| `npm audit --omit=dev --audit-level=low` | Passed; 0 production dependency vulnerabilities reported. |
| `git diff --check` | Passed; no whitespace errors. |

No suite failed. Unit-test skips are expected demo-only checks; production Auth email delivery, browser interaction, deployed Functions/rules/indexes, production concurrency/cost behavior, and live inventory accuracy remain unverified. Emulator expression-limit log entries did not allow unauthorized writes, but they are a production-readiness concern rather than a passing functional validation. No production data, billing, external configuration, commits, pushes, merges, or deployments are authorized.

## 16. Final Phase 2 continuation checkpoint — notification foundation (2026-12-03)

The latest work remains local on `phase-2/core-marketplace`. It preserves the
pre-existing owner edits in `src/app/account/account.module.css` and
`navigation-entrypoints.test.js`. No commit, push, merge, deployment, production
write, billing change, account creation, or external communication was made.
This is not a Phase 2 completion or Phase 3 authorization.

### Current B1–B9 status

| Workstream | Status in this checkpoint | Remaining verification or implementation |
|---|---|---|
| B1 Account verification and trust | Implemented locally; emulator coverage exists | Re-run Auth Emulator in the final check batch; real email delivery and deployed configuration remain unverified. |
| B2 Booking lifecycle/timezone | Implemented locally; Functions emulator coverage exists | Re-run Functions Emulator; deployed behavior and production contention remain unverified. |
| B3 Availability and hybrid inventory | Implemented locally; rules/Functions test coverage exists | Re-run full emulator suites; production functions, indexes, data accuracy, load/cost, and browser behavior remain unverified. |
| B4 Notifications | Partially implemented locally | Trusted booking request/approval/decline/cancellation and Request a Spot response events create recipient-scoped, deterministic, transactionally deduplicated notifications. Email-verification activity is supported. A navigation inbox provides unread count and recipient-only read state. New-message events depend on B8; remaining account-activity events, browser/mobile UX, and deployed indexes/rules/functions are unverified. |
| B5 Advanced pricing | Outstanding | Existing single nightly/weekly/monthly rate remains. Multi-charge schema, electricity inclusion/caps/metering, deposits, fees, and reliable itemized estimates remain. Estimate semantics for partial weekly/monthly periods need owner direction; no payment collection or settlement is implemented. |
| B6 RV compatibility/accessibility | Partially implemented | Existing RV length, hookups, pull-through, accommodation amenities, and restrictions remain; structured clearance, RV-specific hookups, road/entrance access, additional vehicle fit, and consistent search compatibility remain. |
| B7 Request a Spot | Security hardening implemented locally; remaining workflow outstanding | Draft mutations now use a trusted callable with strict server validation and server timestamps. Firestore client writes to source drafts are denied. Functions Emulator tests cover a 20-RV draft, malformed input, ownership, and a concurrent save/finalization race. Linked responses retain validation, participant authorization, and privacy protections. Legacy inline profiles still require a reviewed migration; response-to-booking-inquiry conversion and full employer/multiple-space UX remain. |
| B8 Secure messaging | Not implemented | No participant-authorized conversation workflow, reporting, message validation, unread indicators, or message notifications yet. |
| B9 Credibility pages | Not implemented | About, Contact, FAQ, Privacy, and Terms routes/content remain. Infrastructure may use clearly marked owner/legal-review placeholders; no legal policy, address, phone, or service promise is approved. |

### Changes and verification since checkpoint 15

- Booking inquiry creation and host decline now use trusted Functions, with
  server-computed nightly estimates and notification creation in the same
  transaction. Firestore rules deny direct client booking creation/updates;
  this also prevents client-side decline from bypassing the trusted function.
- Notification IDs are deterministic hashes of recipient and event identifiers.
  Functions create notifications transactionally and do not duplicate them on
  idempotent retries. Firestore reads are recipient-only; client writes are
  denied except a recipient's constrained unread-to-read transition.
- The notification menu is integrated into authenticated navigation and
  distinguishes loading, empty, and error states. It queries only the current
  user's records and caps the displayed feed at 20.
- The draft mutation path no longer performs complex inline-array field
  validation in Firestore rules. The latest Rules Emulator run passed 95/95 with
  no 1,000-expression-limit output. A malformed direct client decline attempt
  is expected to fail; the trusted host callable has separate Functions
  Emulator coverage.
- Latest focused results: `npx tsc --noEmit` passed; `npm run build` passed;
  `npm run test:unit` passed 94, failed 0, skipped 3 (97 total);
  `npm run test:rules` passed 95/95; `npm run test:functions` passed 15/15.
  `npm run lint` passed with 0 errors and 25 warnings before the last
  notification loading-state adjustment and must be rerun. Auth, Storage,
  dependency audit, browser/mobile, and final diff checks remain outstanding.

### Remaining blockers and sequence

1. Re-run lint and all requested Auth, Firestore, Storage, Functions, dependency,
   build, and diff checks after the latest changes.
2. Before B5 implementation, the owner must select the weekly/monthly partial
   period estimate rule. Applying a default without approval could display a
   misleading trip total. Variable metered electricity must remain visibly
   excluded from fixed estimates unless a host supplies a supported cap/rate.
3. Implement B5 pricing and B6 compatibility consistently across host forms,
   search, details, requests, trusted server validation, and tests.
4. Complete B7 conversion as a booking inquiry only (never auto-approved), then
   implement B8 messaging and integrate its notifications.
5. Add B9 page infrastructure with owner/legal-review markers; create isolated,
   repeatable demo seed/cleanup only after schemas and image-usage rights are
   established. Do not mix demo inventory with production data.
6. Perform desktop/mobile browser verification and prepare the final Phase 2
   handoff. No Phase 3 work or production release is authorized.

## 17. Phase 2 continuation addendum — pricing, compatibility, and B9 foundation (2026-12-03)

This addendum supersedes the B5, B6, and B9 status in checkpoint 16; checkpoint
16 remains preserved as a historical snapshot. Work is still local on
`phase-2/core-marketplace` at base commit `80f5e62180718857edb92f5632efaec113d8ad53`.
No commit, push, merge, deployment, production write, billing change, account
creation, or external communication was made. This is not a Phase 2 completion
or Phase 3 authorization.

### Current workstream status

| Workstream | Current status | Remaining work |
|---|---|---|
| B1 Account verification and trust | Implemented locally; prior Auth Emulator test passed 1/1 | Re-run in the final batch; production delivery/configuration and browser workflow remain unverified. |
| B2 Booking lifecycle/timezone | Implemented locally; prior Functions Emulator coverage passed | Re-run after remaining changes; deployed behavior and production contention remain unverified. |
| B3 Availability and hybrid inventory | Implemented locally; latest Firestore Rules run passed 96/96; prior Functions suite passed 15/15 | Browser consistency, full fresh Functions run, emulator demonstration, production scale/cost and deployment remain outstanding. |
| B4 Notifications | Partially implemented locally | Booking and Request a Spot events, deterministic deduplication, recipient-scoped inbox, unread state, and email-verification event exist. Message notifications, more account-activity events, browser/mobile verification, and deployed configuration remain outstanding. |
| B5 Advanced pricing | Partially implemented locally | Nightly/weekly/monthly estimate model itemizes configured fees, refundable deposit, selected pet/vehicle fees, and electricity status. Partial weekly/monthly periods require host confirmation; capped/metered electricity is excluded from known totals and flagged for confirmation. No payment or settlement exists. End-to-end host/listing/search consistency and browser verification remain. |
| B6 RV compatibility/accessibility | Partially implemented locally | Structured RV types/dimensions, clearance, road surface, site access, extra parking, arrival instructions, and restrictions feed host forms, search, listing details, validation, and Rules. Search deliberately leaves unknown compatibility for host confirmation. Hookups, accessibility breadth, and complete real workflow verification remain. |
| B7 Request a Spot | Security hardening implemented locally; conversion blocked pending owner architecture decision | Draft save/finalization/closure, private/public separation, validated additional RV child records, and authorized linked responses use trusted Functions. Existing host responses are opportunity documents without a listing or inventory reference. Converting one into the existing inventory-aware booking inquiry cannot be done safely until the owner selects how responses become associated with a real listing/resource and whether the traveler or host initiates that association. No response is auto-approved. |
| B8 Secure messaging | Not implemented | Participant-scoped conversations, message validation, unread indicators, reporting/abuse handling, and message notifications remain. |
| B9 Credibility pages | Page infrastructure implemented locally; content remains draft | `/about`, `/faq`, `/contact`, `/privacy`, and `/terms` exist with shared navigation. No contact channel, legal policy, business representation, or support promise is invented. Privacy/Terms explicitly require owner/legal review; no support submission workflow is implemented. |

### Changes and verification in this addendum

- Added a reusable itemized pricing estimator used in traveler estimates and
  trusted booking inquiry creation. Partial weekly/monthly periods require host
  confirmation; variable electricity is not silently included in a fixed total.
- Added structured RV compatibility information and search filters without
  treating unknown values as unlimited. The compatibility test's CommonJS
  harness was corrected and its three focused tests pass.
- Added shared informational-page navigation and owner/legal-review placeholders
  for About, FAQ, Contact, Privacy, and Terms. Contact does not publish an
  unverified email, phone number, address, or support hours.
- Latest checks after these changes: TypeScript passed; ESLint passed with 0
  errors and 25 warnings; production build passed and generated 39 route entries;
  unit tests passed 104, failed 0, skipped 3 (107 total); Firestore Rules
  Emulator passed 96/96; `git diff --check` passed.
- Previous Auth Emulator (1/1), Storage Rules Emulator (7/7), Functions Emulator
  (15/15), and dependency audit results are retained from the preceding
  checkpoint and have not all been freshly rerun after the current UI work.
  Production dependency audit previously reported 0 vulnerabilities; full
  dependency audit reported 16 development-tool-chain findings (15 moderate,
  1 high). Confirm with a fresh audit before final handoff.
- No emulator-seeded demonstration, licensed demonstration photography,
  full desktop/mobile browser verification, Google Maps manual-pin browser
  verification, or completed traveler/host/employer workflow walkthrough exists.

### Next actions and blockers

1. Resolve the B7 conversion contract: require an existing host-owned listing
   and optional inventory-unit selection before a host response can be accepted
   as a booking inquiry, or keep these offers separate from booking inquiries.
   The current response schema has no listing/resource association.
2. Implement B8 secure participant messaging and message notifications once the
   B7 participant/conversion boundary is confirmed.
3. Finish B5/B6 workflow integration, then implement the isolated 30-record
   emulator-only seed/cleanup if existing schemas support all three record
   groups. Do not mix it with production data or create real external accounts.
4. Verify map pin persistence, geocoder fallback/manual-pin precedence, desktop
   and mobile workflows, and all required emulator suites; rerun audits.
5. Complete remaining B9 owner/legal review and final handoff. Keep Phase 1
   deployment compatibility review separate; do not deploy unfinished Phase 2.

## 18. Historical Phase 2 handoff checkpoint — 2026-12-03

This section records the pre-continuation state and is superseded by the
2026-12-04 update in Section 20.

This is a consolidated status update, **not** a Phase 2 completion approval.
Development remains local on `phase-2/core-marketplace`, at
`80f5e62180718857edb92f5632efaec113d8ad53`. No commit, push, merge, deployment,
production-data write, migration, billing change, account creation, or external
communication was performed. The existing owner changes in
`src/app/account/account.module.css` and `navigation-entrypoints.test.js` remain
in the worktree and were preserved.

### Current route inventory

The latest production build lists 42 application pages and `/api/geocode`
(plus Next.js `/_not-found`):

- **Public and marketplace:** `/`, `/about`, `/faq`, `/contact`, `/privacy`,
  `/terms`, `/login`, `/signup`, `/search`, `/listings`, `/listings/[id]`,
  `/listings/map`, `/request-spot`, `/request-spot/details`,
  `/request-spot/respond`, `/requests`, `/community`, `/community/new`,
  `/community/posts/[id]`, `/members/[userId]`, `/reviews/new`, `/transport`,
  `/transport-network`, `/transport/request`, `/transport/provider`,
  `/insurance`, `/insurance/agent`, `/insurance/request`, `/unique-stays`,
  `/host-growth`, `/host/opportunities`.
- **Account:** `/account`, `/account/edit`, `/account/public-profile`,
  `/account/requests`, `/account/messages`.
- **Host:** `/host`, `/host/calendar`, `/host/listings/new`,
  `/host/listings/[id]/availability`, `/host/listings/[id]/edit`.
- **Owner:** `/owner`.
- **API:** `/api/geocode`.

The build is a route inventory, not evidence that every workflow or role has
been browser-verified. There is no dedicated, approved public prospective-host
inquiry workflow: Host Growth intake remains paused, and the current
`hostOpportunities` records are used for Request a Spot responses. Do not
reclassify or seed undeveloped properties as listings to work around that gap.

### B1–B9 implementation status

| Workstream | Current classification | Verified scope and remaining work |
|---|---|---|
| **B1 — Account verification and trust** | Implemented locally; production unverified | Auth Emulator passed 1/1 for registration, verification resend/action code, forced token refresh, and existing-user sign-in. Real email delivery, deployed settings, browser account flow, and production compatibility remain unverified. |
| **B2 — Booking lifecycle and timezone** | Implemented locally; final Functions run inconclusive | Trusted approval/cancellation paths preserve history, use checkout-exclusive ranges and property-local cancellation eligibility, and release inventory. Prior Functions run passed 17/17 before the last messaging hardening. The latest run reached the final test output but did not exit or produce a summary; rerun is required. Legacy listings without a timezone retain UTC compatibility behavior. |
| **B3 — Availability and hybrid inventory** | Implemented locally; final Functions run inconclusive | Explicit units and capacity groups, host blocks, public privacy-safe availability snapshots, local timezones, trusted capacity checks, and release paths exist. Rules Emulator passed 97/97. Prior Functions coverage passed; a fresh complete Functions exit, real inventory confirmation, search/listing/calendar consistency, Maps/browser behavior, cost/load behavior, production indexes, and deployment remain outstanding. |
| **B4 — Notifications** | Partially implemented | Deterministic recipient-scoped notifications cover booking and Request a Spot server operations, with unread/read state and in-app navigation. Message notification creation is implemented with B8. Broader account-activity coverage, browser/mobile UX, deployed rules/indexes/functions, and a fresh Functions test completion remain. No external email/SMS service was added. |
| **B5 — Advanced pricing** | Partially implemented | Local estimator and trusted inquiry paths support nightly/weekly/monthly structures, itemized configured fees, refundable deposits, pet/vehicle charges, and explicit variable-electricity confirmation. End-to-end consistency across listing creation/editing/search/details/booking and browser verification remain; no collection, commission, payout, refund, or settlement exists. |
| **B6 — RV compatibility/accessibility** | Partially implemented | Structured RV types/dimensions, clearance, road surface/site access, parking, instructions, restrictions, and search compatibility exist. Hookup and accessibility breadth and full form/search/details consistency require further verification. Unknown compatibility is not treated as a match guarantee. |
| **B7 — Request a Spot** | Partially implemented; security hardening local | Trusted draft/finalization/closure, private/public separation, validated additional-RV child documents, strict linked host responses, self-response prevention, and closure authorization exist. The selected conversion requires a host-owned listing and traveler acceptance; it atomically creates a **pending inquiry**, not an approved reservation. Legacy inline RV profiles still require migration/reconciliation. Complex-rule expression-limit warnings and fresh Functions completion remain blockers. Employer/multiple-space end-to-end browser coverage is absent. |
| **B8 — Secure messaging** | Partially implemented | Booking-participant conversations use trusted functions, participant authorization, bounded immutable text messages, unread counts, duplicate-send protection, and owner-readable reports. Request a Spot pre-booking conversations and report resolution/action are not implemented. Full browser/mobile and fresh Functions verification remain. |
| **B9 — Credibility pages** | Infrastructure implemented; content requires review | `/about`, `/faq`, `/contact`, `/privacy`, and `/terms` render shared navigation and avoid fabricated contact details or final legal terms. Privacy and Terms are draft infrastructure requiring owner/legal review; no functional contact submission channel exists. |

### Demonstration, maps, and workflow verification

The requested reusable, repeatable 30-record fictional demo seed and
demonstration-only cleanup command **were not implemented**. No synthetic demo
accounts, listing photos, Requests a Spot records, prospective-host inquiries,
or inventory records were created. There is no licensed demonstration
photography package or isolated populated browser environment.

Google Maps, address geocoding, manual pin placement/persistence, rural and
entrance locations, marker-to-listing navigation, and prevention of geocoder
overwrites were not verified in a populated demo. The five B9 pages were
browser-checked locally at a 390×844 mobile viewport: each returned HTTP 200,
rendered its expected heading, and had no horizontal overflow. This does not
verify desktop/mobile marketplace flows, authentication, employer/host
workflows, errors, empty states, maps, booking conflicts, or notifications.

### Fresh local verification

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Passed; no TypeScript errors. |
| `npm run lint` | Passed; 0 errors and 25 warnings. The two new message-page warnings were corrected; remaining warnings are elsewhere in the existing code/tests. |
| `npm run build` | Passed; 42 application pages and `/api/geocode` were listed, plus `/_not-found`. |
| `npm run test:unit` | 104 passed, 0 failed, 3 skipped (107 total). Skips are emulator-only cases. |
| `npm run test:auth` | Passed, 1/1. |
| `npm run test:rules` | Passed, 97/97. |
| `npm run test:rules:storage` | Passed, 7/7. One denied listing ownership mutation emitted Firestore's 1,000-expression evaluation-limit warning at the listing update rule; this needs investigation and a clean rerun before treating the rule path as verified. |
| `npm run test:functions` | **Inconclusive on the latest run.** The final test case emitted a pass line, but `node --test`/`emulators:exec` remained running without a final TAP summary or exit code and was terminated to release the emulator. A prior 17/17 run predates the last messaging hardening. |
| `npm audit --omit=dev --audit-level=low` | Passed; 0 production dependency vulnerabilities reported. |
| `npm audit --audit-level=low` | 16 development dependency findings: 15 moderate, 1 high, concentrated in Firebase Tools transitive dependencies. Proposed full remediation requires a breaking Firebase Tools downgrade; no dependency changes were made. |
| `git diff --check` | Passed before this documentation update; rerun after the update. |

Passing local builds and emulator checks do not establish production readiness.
No live Firebase configuration, deployed rules/indexes, production email
delivery, Cloud Functions deployment, Vercel environment, real inventory,
production concurrency, or billing behavior was inspected or changed.

### Security, architecture, and release blockers

- The Storage Rules suite exposed a Firestore 1,000-expression-limit warning
  while denying an ownership mutation at the listing update rule. Denial alone
  is not sufficient evidence that the rule path is robust; isolate the exact
  evaluation and reduce expression cost without weakening authorization or
  validation.
- The latest Functions Emulator run did not terminate cleanly after tests.
  Diagnose teardown/open handles, obtain a complete test summary and exit code,
  then rerun the trusted booking, cancellation, B7 conversion, and B8 messaging
  cases.
- No emulator-only 30-record seed/cleanup implementation or browser-ready
  dataset exists. Existing prospective-host intake is paused and does not
  provide a separately approved inquiry schema.
- Phase 1 release readiness remains separate and open: no PR/hosted CI/release
  approval or coordinated production deployment is evidenced here. The
  `@grpc/grpc-js@1.14.7` override remains outside Firestore's declared
  `~1.9.0` range, requiring vendor-compatibility review. Phase 2 rules deny
  legacy client booking/inventory writes and must not be deployed without
  matching Functions/app compatibility, indexes, and a rollback plan.
- Cloud Functions deployment still requires owner verification of Firebase
  project, enabled services, runtime permissions, callable invocation policy,
  quotas, cost, indexes, and rollback compatibility. No service was enabled and
  no billing plan was changed.
- Legal pages and business policies are not final; do not publish them without
  owner/legal approval.

### Working-tree and owner handoff

Branch: `phase-2/core-marketplace`. HEAD/base commit:
`80f5e62180718857edb92f5632efaec113d8ad53`. The latest status check reported
79 changed/untracked worktree entries, including the preserved owner edits
`src/app/account/account.module.css` and `navigation-entrypoints.test.js`.
Changes remain uncommitted; no changes were pushed, merged, deployed, or applied
to production. Recheck status and `git diff --check` immediately before any
future handoff because this worktree includes both earlier owner work and
Phase 2 development.

### Recommended continuation before independent QA

1. Reproduce and resolve the listing rule expression-limit warning; rerun both
   Firestore and Storage rules suites with no such warning.
2. Diagnose the Functions Emulator teardown hang and obtain a clean full-suite
   result after the final B7/B8 changes.
3. Finish B5/B6 end-to-end validation and complete B4 event coverage against
   trusted operations.
4. Confirm whether owner authorizes a separate prospective-host inquiry data
   contract; keep the paused Host Growth intake unchanged until then.
5. Implement a repeatable emulator-only demo seed/cleanup using synthetic
   identities and locally owned/appropriately licensed imagery; ensure every
   demo record is explicitly marked and no production project can be targeted.
6. Populate the emulator and complete desktop/mobile role-based workflows,
   including Maps/manual pins, booking conflict/release, pricing, notifications,
   messaging, loading/empty/error states, and accessibility review.
7. Refresh this plan with verified browser/test evidence, then stop for
   independent QA and owner approval. Do not mark Phase 2 complete, deploy, or
   begin Phase 3 based on the current evidence.

## 19. Final completion directive — persistent milestone tracker

This tracker is the active continuation point for the final Phase 2 assignment.
Do not treat prior results as evidence for changes made after their recorded
run. Update each milestone with its actual command, result, unresolved issues,
and dependent work before advancing.
The dated handoff in §21 supersedes older checklist counts and status claims.

### Recovery checkpoint

- **Latest archive:** `C:\Users\Betin\.copilot\session-state\2a5de94b-dcc5-44b4-acaf-41d67cffde0b\files\rvnb-phase2-recovery-20261204-location-privacy.zip`.
- Captures the current tracked patch plus 45 eligible untracked development
  files from base `80f5e62180718857edb92f5632efaec113d8ad53`; excludes
  environment files, credentials/key patterns, dependencies, logs, archives,
  and build outputs.
- The prior 2026-12-03 recovery archives remain historical snapshots. The
  refreshed archive contains 47 SHA-256-manifested files. It expanded
  successfully, every manifest checksum matched, and the tracked patch passed
  `git apply --check --reverse --binary` against the current worktree.
- **Recovery procedure:** use a clean checkout at
  `80f5e62180718857edb92f5632efaec113d8ad53`; from the repository root apply
  `tracked-changes.patch` with `git apply --binary`, then copy the archive's
  `untracked/` contents to matching repository-relative paths. Do not apply it
  over a worktree that already contains these changes.

### Independent QA reference

The supplied Cursor Canvas acceptance checklist URL redirected to
`authenticator.cursor.sh` and required authentication. The 195 criteria and
five walkthroughs were therefore inaccessible; no checklist contents are
assumed or attributed to QA. Continue against this plan and record the
limitation in the handoff.

### Milestone A–G checklist

- [x] **Recovery checkpoint:** verified and stored outside the repository at
  the path above.
- [x] **A — Technical stabilization/security:** local emulator verification is
  complete. Fresh runs passed Auth 1/1, Firestore Rules 100/100, Storage Rules
  7/7, and Functions 21/21. Negative authorization assertions produce expected
  permission-denied diagnostics. Functions discovery required
  `FUNCTIONS_DISCOVERY_TIMEOUT=60`; local Node is 24 while Functions request
  Node 22, and Firebase Tools/dependency deprecation warnings remain. These
  results do not establish production runtime parity, deployed rules/index
  parity, or production privacy remediation.
- [x] **B — Pricing/RV compatibility/location privacy:** local end-to-end
  verification now covers listing creation/editing, pricing, search filters,
  detail, inquiry, trusted host approval, and traveler account display. The
  browser confirmed integer-cent estimate presentation, separate refundable
  deposit, variable electricity disclosure, RV fit filters, coarse public
  location, and approved-participant private arrival UI. Geocoding during the
  listing test was mocked locally; no Google Maps request was made. Functions
  now write an explicit empty `accessInstructions` string for new snapshots;
  the client accepts an omitted legacy string but rejects malformed values.
  Rules/Functions tests cover approved-only access and exact-coordinate
  protection. Existing production coordinates, legacy arrival text, and
  approved bookings without snapshots still require a separately authorized
  production audit/migration.
- [x] **C — Requests/notifications/messaging:** locally implemented and
  regression-tested. The fresh Functions suite covers trusted booking,
  Request a Spot, and message events; participant-scoped conversations,
  unread state, duplicate-send protection, message reports, and owner-only
  report resolution. Browser evidence covers participant messaging and
  notification state; the current local host cancellation displayed the
  cancelled status, while Functions tests verify cancellation notifications.
  Email/SMS delivery and production deployment remain outside the local
  verification.
- [ ] **D — Prospective hosts/credibility:** the private prospective-host
  intake and owner review queue are locally implemented; the fresh Functions
  suite verifies privacy, validation, and idempotency, and the inquiry route
  has browser evidence. Public information pages remain subject to owner/legal
  review for credibility claims. This is intentionally separate from paused
  Host Growth intake, so milestone D is not fully accepted until that review
  decision is made.
- [x] **E — Isolated demonstration:** seeded the fixed local demo with 10
  listings, 10 inventory records, 10 Request a Spot submissions and public
  projections, 10 private prospective-host inquiries, and 31 synthetic
  profiles/accounts. Verified all 10 public listings have coarse-only
  coordinates with matching exact private coordinates. A   separate emulator seed/cleanup smoke left zero demo records and Auth accounts.
  The populated founder emulator remains intact: 10 listings, 10 inventory
  records, 10 source/public requests, 10 private inquiries, and 31 profiles.
  Only exact temporary test records were removed after cancellation; the
  original seeded booking remains. Never run cleanup against the populated main
  demo emulator.
- [ ] **F — Maps/browser:** local desktop workflows cover search, listing
  creation/editing, booking approval/cancellation, traveler private-arrival
  display, and host dashboards; earlier browser smoke covers mobile layouts,
  messaging, and host inquiries. Public listing detail uses coarse location.
  Live Google Maps loading, manual pin placement, and API-backed geocoding were
  not tested. They require founder authorization for scoped credentials and
  external requests, with possible billing; no key or Maps request was used.
  Complete any authorized API-specific checks and independent role-based
  desktop/mobile acceptance before closing F.
- [x] **G — Final local regression/handoff:** fresh unit tests passed 110/110
  with 3 emulator-only skips; TypeScript passed; ESLint reported 0 errors and
  25 warnings; production build passed with 43 App Router pages plus
  `/api/geocode` and `/_not-found`; Firestore Rules passed 100/100, Auth 1/1,
  Storage Rules 7/7, and Functions 21/21. `npm audit` reported 16
  vulnerabilities (15 moderate, 1 high); no upgrades were applied. README and
  this plan now contain the local founder walkthrough and readiness gates.
  This remains a local implementation checkpoint, not independent QA,
  production approval, or full Phase 2 acceptance.

### Approved decisions carried forward

- Public browsing is allowed while signed out; protected participation requires
  authentication, verified email, and backend/rules authorization.
- Only trusted server approval allocates inventory; pending inquiries do not.
  Use explicit units/capacity groups, checkout-exclusive ranges, property IANA
  timezones where explicitly confirmed, local-date cancellation rules, and
  atomic release. Preserve the documented UTC compatibility behavior for legacy
  records without a timezone; do not infer missing timezones.
- Keep all prices in integer cents. Partial weekly/monthly periods require host
  confirmation; deposits are separate from earned charges; metered electricity
  remains variable without sufficient known inputs. Never collect payment.
- Keep private residential and prospective-host exact coordinates protected;
  never publish contact details, gate codes, or sensitive arrival instructions.
- Keep messaging/notifications participant- or recipient-authorized and
  emulator demo data isolated to explicit `demo-` project IDs.
- Do not deploy, migrate production data, alter billing/Google configuration,
  add paid communication, publish unapproved legal/business policies, or begin
  Phase 3.

## 20. Location privacy and final regression update — 2026-12-04

This update supersedes earlier checklist statuses above where they conflict.
Work remains uncommitted on `phase-2/core-marketplace`; all Firebase operations
in this update used demo emulators only.

### Public and private location contract

- New and edited listing writes use `src/lib/location-privacy.ts` to publish a
  coarse coordinate pair and set `locationPrecision: "coarse"`. Exact
  coordinates, geocoding text, and place IDs are stored in host-only
  `listingPrivate/{listingId}` documents.
- Firestore Rules require the marker and a paired private-coordinate document
  for public coordinates, validate coarse-grid separation from exact values,
  and reject exact coordinates/geocoding metadata in public listing fields.
- Public map consumers preserve already-marked coarse coordinates and
  approximate unmarked legacy coordinates; listing detail links use the coarse
  location, while approved participants receive exact coordinates only from
  `bookingPrivate/{bookingId}`. The public listing detail was browser-checked
  against the verified demo-emulator app and showed only the coarse marker/map
  URL.
- Firestore Rules tests passed **100/100** after adding positive and negative
  location cases. Functions Emulator tests passed **21/21**, including exact
  coordinate snapshots during trusted approval. The seeded emulator contains
  10 verified public/private location pairs.
- Rules cannot redact existing public documents or update deployed records.
  Existing production exact-coordinate/geocoding exposure, legacy public
  arrival instructions, and approved reservations lacking private snapshots
  remain release blockers until a separate owner-authorized audit/migration is
  approved and independently verified. Production was not accessed.

### Route inventory from the production build

The current build lists **43 App Router pages**, `/api/geocode`, and the
framework `/_not-found` route:

- **Public/account:** `/`, `/about`, `/faq`, `/contact`, `/privacy`, `/terms`,
  `/login`, `/signup`, `/account`, `/account/edit`, `/account/public-profile`,
  `/account/requests`, `/account/messages`, `/members/[userId]`.
- **Marketplace:** `/search`, `/listings`, `/listings/[id]`, `/listings/map`,
  `/request-spot`, `/request-spot/details`, `/request-spot/respond`, `/requests`,
  `/reviews/new`, `/unique-stays`.
- **Community:** `/community`, `/community/new`, `/community/posts/[id]`.
- **Host/owner:** `/host`, `/host/calendar`, `/host/listings/new`,
  `/host/listings/[id]/edit`, `/host/listings/[id]/availability`,
  `/host/opportunities`, `/host-inquiry`, `/owner`.
- **Ecosystem:** `/transport`, `/transport-network`, `/transport/request`,
  `/transport/provider`, `/insurance`, `/insurance/agent`,
  `/insurance/request`, `/host-growth`.
- **API:** `/api/geocode`.

The build is route existence evidence only; it does not mark every route or
workflow complete.

### Latest local verification

| Check | Result |
|---|---|
| `npm run test:unit` | 110 passed, 0 failed, 3 skipped (113 total). |
| `npx tsc --noEmit` | Passed. |
| `npm run lint` | 0 errors, 25 warnings. |
| `npm run build` | Passed; 43 app routes, `/api/geocode`, and `/_not-found`. |
| Firestore Rules Emulator | 100/100 passed. |
| Auth Emulator | 1/1 passed. |
| Storage Rules Emulator | 7/7 passed. |
| Functions Emulator | 21/21 passed with `FUNCTIONS_DISCOVERY_TIMEOUT=60`. |
| Demo seed verification | 10 listings, 10 inventory docs, 10 source/public requests, 10 private inquiries, 31 profiles, and 10 safe public/private location pairs. |
| Isolated demo cleanup | Passed in a separate test project; the populated main demo was preserved. |
| `npm audit` | 16 vulnerabilities (15 moderate, 1 high); no upgrades applied. |
| `git diff --check` | Passed after this handoff update. |

Lint's 25 warnings remain technical debt. Firebase Tools and transitive
dependencies emit `punycode`/`url.parse()` deprecation warnings, and the
Functions emulator reports that `firebase-functions` is outdated. The
Firestore and Storage suites log expected permission-denied diagnostics during
negative authorization cases; all test processes exit successfully. No
automated dependency upgrades were applied.

### Remaining work and release gates

1. Independent QA should independently accept the locally verified listing
   creation/edit/search/detail/booking/approval/account pricing and
   RV-compatibility paths, including the approved-traveler exact-location view
   and remaining edge combinations.
2. Verify Google Maps/manual pin behavior only with separately authorized,
   properly scoped Maps configuration; no external Maps request was made here.
3. Obtain separate owner authorization for a read-only production privacy
   audit and any later migration. Do not treat this local Rules change as
   remediation of existing deployed public data.
4. Verify deployed Rules/Indexes/Functions compatibility, production
   notification delivery requirements, CI/PR status, legal content, monitoring,
   and rollback planning before any release decision. No deploy, commit, push,
   production write, billing change, or Phase 3 implementation is authorized.

## 21. Final Phase 2 reconciliation and founder handoff — 2026-12-04

This is the latest local status for `phase-2/core-marketplace`; it supersedes
older milestone counts and claims above. The working tree remains uncommitted
with the existing implementation preserved. No production data was accessed,
and no commit, push, deploy, billing change, production migration, or Phase 3
work was performed.

### Milestone reconciliation

| Milestone | Local status | Remaining work / boundary |
|---|---|---|
| A — Technical stabilization/security | Complete and locally verified | Auth 1/1, Firestore Rules 100/100, Storage Rules 7/7, Functions 21/21. Production rules/index/function parity, dependency remediation, and migration remain unverified. |
| B — Pricing/RV compatibility/location privacy | Complete for the local demo workflows | Browser evidence covers listing creation/editing, search, details, inquiry, trusted approval, traveler estimates, separate deposit, variable charges, and approved private-arrival UI. Functions/Rules cover declines, cancellation, privacy authorization, and reservation conflicts; callable tests confirm partial weekly/monthly inquiries remain unpriced pending host confirmation. Google Maps API/manual-pin checks and production privacy audit/migration are excluded pending owner authorization. |
| C — Requests/notifications/messaging | Implemented and locally verified | Functions/Rules coverage includes Request a Spot, linked responses, participant messaging, notifications, and report resolution; browser evidence includes participant messaging and local notification changes. Deployed delivery and email/SMS are not verified or implemented. |
| D — Prospective hosts/credibility | Partially complete | Private inquiry submission and owner review are implemented and emulator-tested. Public informational pages still require owner/legal approval for credibility claims; Host Growth intake remains intentionally paused. |
| E — Synthetic demo marketplace | Complete and preserved | Main emulator has 10 listings, 10 inventory records, 10 source/public requests, 10 private prospective-host inquiries, and 31 profiles. Exact temporary test records were removed; original seeded records and booking remain. |
| F — Maps and role-based browser walkthroughs | Partially complete; API-dependent tests blocked | Local desktop workflows and prior mobile smoke are recorded. Live Maps rendering, manual pin placement, and external geocoding require founder-approved scoped credentials/API access and may incur billing. |
| G — Regression and handoff | Local regression/handoff complete | Fresh unit, emulator, TypeScript, lint, build, and dependency checks are recorded in §20. Independent QA and production release approval remain separate gates. |

### Fresh regression result and warnings

The fresh run passed 110 unit tests, with 3 emulator-only skips and no failures;
TypeScript passed; ESLint reported 0 errors and 25 warnings; production build
passed with 43 App Router pages plus `/api/geocode` and `/_not-found`. Firestore
Rules passed 100/100, Auth 1/1, Storage Rules 7/7, and Functions 21/21. The
three unit skips require demo-emulator-backed Rules, listing-rating, and
Unique-Stays cases; all three subsequently passed in an isolated Firestore
Emulator run (39/39 tests across the three files). The additional security and
Functions suites were also run against isolated `demo-` projects. `npm audit`
found 16 dependency vulnerabilities (15 moderate, 1 high), largely in the
Firebase CLI dependency tree. Fixes were not applied because automated
upgrades were not authorized.

The emulator-only Unique Stays test now supplies verified Auth claims and
asserts that booking inquiries remain callable-only, matching the Rules
boundary. Its updated integration run passed; Functions coverage also verifies
partial weekly/monthly inquiries retain null estimates until host confirmation.

The host environment runs Node 24 while Functions request Node 22. Firebase
Tools reports an outdated `firebase-functions` package; `punycode` and
`url.parse()` deprecation warnings are emitted by dependencies. Negative Rules
tests produce expected permission-denied diagnostics. No test failures or
expression-limit errors blocked the fresh runs.

### Demonstration and Maps boundary

README now includes exact PowerShell startup commands, localhost URL, synthetic
traveler/host/owner logins, and expected walkthrough scenarios. The local app
is bound to loopback and confirms `demo-rvnb-local`; the populated main emulator
was not reset. No live Google Maps request or key was used. Tests still
requiring explicit founder authorization are: loading Google map tiles and
markers with a scoped Maps key; manually placing/repositioning a map pin;
live forward/reverse geocoding; and validating key/API restrictions and
billing configuration. Mocked local geocoding and coarse-location behavior
were verified without external Maps traffic.

The temporary test listing, cancelled test booking, private test listing
document, and its three test notifications were deleted only after checking
their exact IDs, ownership, synthetic markers, and cancelled status. The
associated private booking snapshot and reservation ledger had already been
removed by the trusted cancellation flow. Counts returned to the populated
baseline; the original seeded booking was preserved.

### Readiness assessment

| Readiness area | Assessment |
|---|---|
| Local demonstration readiness | **Ready for founder inspection.** Populated synthetic emulator data is preserved, the app is emulator-only on loopback, and README contains reproducible startup and walkthrough guidance. |
| Phase 2 implementation completeness | **Not complete.** Several platform areas remain intentionally partial, and Maps/manual pin plus production privacy remediation are not closed. Payments/refunds/payouts remain unimplemented; transport and insurance remain intake-only. |
| Independent QA readiness | **Ready for independent local QA, with explicit limitations.** QA can use the preserved demo and scenarios; Maps and production-data checks need separate authorization. The earlier external acceptance checklist was inaccessible, as recorded in §19. |
| Production release readiness | **Not ready / release-blocked.** Owner-authorized production privacy audit/migration, deployed Rules/Indexes/Functions verification, Maps/legal approval, dependency review, and operational/rollback readiness remain outstanding. |

Stop here for founder review. Do not run demo cleanup against the populated main
emulator, access production, deploy, alter billing, or begin Phase 3 without
separate authorization.

## 22. Founder demo discrepancy and persistent local recovery

This section supersedes the running-process/data-preservation assumptions in
checkpoint 021, without changing that historical checkpoint. At investigation
time no process listened on 3000/3001 or the four emulator ports. No emulator
export was found in the repository, session recovery files, or temporary
directory. The previous database and booking were in memory only and could
not be recovered. The founder explicitly authorized a fresh isolated demo and
a new booking rather than treating that original booking as preserved.

The existing `.env.local` selects non-demo project `rvnb-latest`, includes Maps
configuration, and lacks an emulator flag. Plain `npm run dev` therefore does
not guarantee demo isolation. This explains a startup path capable of showing
non-demo listings, but the precise source/process for the seven reported
legacy records could not be established after that process had ended.
No production endpoint was queried to compare those records. The shared
homepage retained fictional cards from its prior emulator session.

### Persistent startup and isolation

- `npm run demo:start` launches the current worktree's Next.js development
  server and Auth/Firestore/Functions/Storage emulators on loopback only, with
  fixed project `demo-rvnb-local`, fake Firebase values, and no Maps keys.
- Startup rejects occupied ports instead of silently choosing another website.
  Demo Firebase initialization rejects production builds/non-demo projects.
  A demo-only Content Security Policy blocks external scripts/connections.
- Every page displays `RVNB DEMO - Synthetic Data` (rendered with an em dash).
- `.firebase-demo` is Git-ignored and imported on restart. Auth, Firestore, and
  Storage snapshots are exported every 60 seconds; Firebase export-on-exit is
  configured. `npm run demo:export` explicitly saves immediately. Always wait
  for this command to succeed before stopping, especially on Windows or when
  terminating background services. Forced termination can lose changes since
  the last successful snapshot.
- README contains exact PowerShell startup, localhost URL, credentials,
  first-seed-only instructions, visibility expectations, and stop procedure.
  Existing `.env.local`, prior archives, and checkpoints are unchanged.

### Recreated records and verification

All 30 approved fictional records were recreated: 10 listings, 10 Request a
Spot records and public projections, and 10 private prospective-host inquiries.
The demo also has 10 private listing documents, 10 inventory resources, and
31 synthetic Auth accounts/profiles. A new approved booking
`demo-founder-replacement-booking-01` connects traveler 01 and host 01 to listing
01 for January 3-6, 2027, created and approved through local trusted Functions.
Its private snapshot, three occupied inventory days, and notifications are
present. This is a replacement, not recovery of the original booking.

A controlled stop of the app and all four emulators, followed by automatic
import, preserved the counts, approved booking/private snapshot, reservation
ledger, and login credentials/owner claim. The homepage shows three fictional
featured cards by design; unfiltered Listings shows all 10 fictional listings,
10 with approximate coordinates, and zero active filters. No listing is hidden
by an authentication requirement in that public view. Prospective-host
inquiries remain private; request management and booking details remain scoped
to authorized accounts.

Verification found an existing Maps side effect: `useJsApiLoader` loaded Google
scripts even with an empty key. Unauthenticated Maps script requests occurred
before this defect was identified; no Maps credentials were used. All three
map components now gate mounting of the loader in demo mode or without a key,
and demo geocoding returns HTTP 503 before external token verification or
geocoding. Subsequent browser inspection shows no Google script elements or
external resource hosts on the homepage/Listings page. Maps/API functionality
remains disabled, not independently accepted.

Focused demo tests cover inherited configuration overrides, port conflicts,
Maps loader suppression, geocoding suppression, CSP scope, and pre-initialization
Firebase guards. TypeScript and targeted ESLint pass. Prior full Phase 2 test
results above remain historical; this environment fix does not claim another
full production build or emulator Rules regression. No production data was
queried or modified, no records were deleted, and no commit/push/deploy,
billing change, dependency upgrade, or Phase 3 work was performed.

## 23. Final regression, legacy privacy gate, and QA baseline — 2026-12-04

This update supersedes earlier verification counts and privacy status where
they differ. The active branch remains `phase-2/core-marketplace` at
`80f5e62180718857edb92f5632efaec113d8ad53`; all work remains uncommitted.
The persistent demo was exported before isolated tests, stopped without
reseed/cleanup, then restarted from `.firebase-demo`. No production access,
Maps request, commit, push, deployment, dependency upgrade, or Phase 3
implementation occurred.

### Security finding and local remediation

The local security review identified that legacy public listing documents
without a privacy-version marker could be read by anonymous users while
containing exact coordinates, geocoded addresses, or arrival instructions.
This was a high-severity privacy exposure in the Rules/read contract, not an
assessment of any deployed production data.

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟠 HIGH | `firestore.rules` | 140-178, 911-929 | Legacy unversioned public listings could disclose exact location/address or arrival fields. Local reads now fail closed; production records remain unaudited. | 8/10 |

The local mitigation adds `publicPrivacyVersion: 1` to safe public listing
documents, validates public fields and coarse coordinates, rejects known
private fields/non-empty public arrival instructions on writes, gates public
direct reads, and requires the marker on public collection queries. Existing
hosts can still access their own legacy listing for recovery. Public consumers
were updated to filter by the marker. Firestore Rules passed **102/102** after
the change; the demo-only migration verified all ten synthetic public/private
location pairs and changed only their public marker.

This does not sanitize, restrict, or establish the status of production data.
Historical public exact coordinates/geocoding data, legacy public arrival
instructions, and approved bookings without participant-private snapshots
remain production release blockers. No production query or migration was
performed.

### Final Milestone A–G matrix

| Milestone | Final local status | Remaining boundary |
|---|---|---|
| A — Technical stabilization/security | Complete and locally verified | Node 22/runtime parity, deployed Rules/index/Functions parity, and production privacy remain unverified. |
| B — Pricing and RV compatibility | Implemented and locally verified for the demo | API-backed Maps/manual-pin checks and production migration remain blocked; full combinatorial independent QA is pending. |
| C — Requests, notifications, and messaging | Implemented and locally verified locally | Deployed delivery and email/SMS are not verified; independent QA remains pending. |
| D — Prospective hosts and credibility | Incomplete pending owner/legal review | Private inquiry/owner review works locally; public claims need review and Host Growth registration remains paused. |
| E — Persistent demonstration | Complete and verified locally | Do not seed, clean, or discard the populated snapshot. |
| F — Maps and browser verification | Local no-key behavior verified; API checks blocked | Live Maps, manual pins, and live geocoding need explicit founder authorization for credentials/API access and possible billing. |
| G — Regression and handoff | Local regression baseline complete and verified | This is not independent acceptance, production approval, or authorization to begin Phase 3. |

### Final regression results

| Check | Result |
|---|---|
| `npm run test:unit` | **112 passed, 0 failed, 3 skipped** (emulator-only skips). |
| `npm run test:demo` | **6/6 passed.** |
| `npm run test:auth` | **1/1 passed.** |
| `npm run test:rules` | **102/102 passed.** |
| `npm run test:rules:storage` | **7/7 passed.** |
| `npm run test:functions` | **21/21 passed**; emulator shut down cleanly. |
| `npx tsc --noEmit` | Passed after the production build completed. One concurrent type-check/build attempt raced Next.js generated `.next/dev/types`; the isolated rerun passed. |
| `npm run lint` | **0 errors, 25 warnings.** |
| `npm run build` | Passed; **43 App Router pages**, `/api/geocode`, and `/_not-found`. |
| `npm audit --omit=dev --audit-level=low` | **0 production dependency findings.** |
| `npm --prefix functions audit` | **0 findings.** |
| Root `npm audit` | **16 findings: 15 moderate, 1 high**, in the development/Firebase CLI dependency tree. An authorized forced-fix attempt increased findings to 24 (15 moderate, 8 high, 1 critical) and was reverted. |
| `git diff --check` | Passed after final documentation changes; recovery archive is outside the worktree. |

The first final unit pass found two outdated assertions: the Unique Stays query
now includes the required privacy marker, and the map interaction test needed
to render the guarded child component. A Storage Rules fixture also lacked the
new marker. These test/fixture issues were corrected; unit tests then passed
112/112 with three documented emulator-only skips, and Storage Rules passed
7/7. Negative authorization tests log expected permission-denied diagnostics.
No application-code failure remains from these test fixes.

### Runtime and dependency findings

- Local Node is **24.13.1**; Firebase Functions are configured for **Node 22**.
  The emulator warned that it used host Node 24. Tests passed there, but Node 22
  runtime parity is unverified. No runtime change was authorized.
- Installed `firebase-functions` is **6.6.0**, satisfying manifest range
  `^6.4.0`; npm reports **7.4.0** as latest. Firebase Tools warns the installed
  package is outdated and identifies a major-upgrade breakage risk. No upgrade
  was made.
- Installed `firebase-admin` is **13.10.0**, satisfying `^13.6.0`; npm reports
  **14.5.1** as latest. This is a major version change; the installed package
  had no audit finding, and no upgrade was authorized.
- The root high-severity `tar` issue and moderate findings are attached to
  development/Firebase CLI tooling, not production dependencies. The high
  finding is `tar@7.5.24`; advisories involve malicious archive extraction,
  including path/symlink containment. The 15 moderate transitive packages are
  `@google-cloud/pubsub`, `@opentelemetry/core`, `archiver`, `archiver-utils`,
  `exegesis`, `firebase-tools`, `gaxios`, `gcp-metadata`, `glob`, `google-gax`,
  `googleapis-common`, `minimatch`, `rimraf`, `uuid`, and `zip-stream`.
  Exploitation depends on vulnerable development-tool paths and crafted input.
  Production-only root and Functions audits report zero findings. The
  suggested `firebase-tools@13.11.2` is a major downgrade from installed
  `15.38.1`. After the founder selected the follow-up to fix all findings, a
  forced audit fix downgraded Firebase Tools, changed 48 packages, and
  increased the audit to 24 findings (15 moderate, 8 high, 1 critical). That
  attempt was reverted; the lockfile was restored, `npm ci` reinstalled the
  pinned 15.38.1 toolchain, and applicable tests passed again. No dependency
  changes remain. A safe all-findings fix needs a compatible upstream release
  or a separately reviewed targeted override strategy.
- ESLint retains 25 warnings; Firebase tooling emits `punycode` and
  `url.parse()` deprecation warnings. They are reported, not suppressed.

### Demo and browser evidence

Before isolated emulator testing, `npm run demo:export` succeeded. The launcher
then restored the same snapshot at fixed project `demo-rvnb-local` with Auth,
Firestore, Storage, Functions, and Next.js on loopback. The browser displayed
the synthetic-data banner and all ten public listings, reported ten mapped
records, and showed the expected no-key Maps fallback. No external Maps script
or geocoding request was used in final verification.

The synthetic snapshot remains at 10 listings, 10 inventory records, 10 source
and public Request a Spot records, 10 private prospective-host inquiries, 31
synthetic Auth accounts/profiles, and the replacement approved demo booking.
After restore, the owner dashboard displayed ten listings, ten traveler
requests, ten private prospective-host inquiries, and one booking. Earlier
host/traveler browser inspection showed the same approved booking, its known
charges estimate and separate deposit, and the private arrival section only in
the approved traveler view. The host was correctly denied `/owner`; no message
or booking action was submitted during these read-only checks.

First-time demo seeding now generates one random password for the synthetic
accounts and prints it only to the local seed terminal. No founder-demo or
emulator-test password literal is stored in the repository. The populated
snapshot was not reseeded or reset.

A prior 38-route smoke returned HTTP 200 without application-error text, with
`/transport-network` intentionally redirecting to `/transport`. At 375px,
`/listings`, `/search`, and a listing detail had no horizontal overflow. These
checks do not constitute a complete WCAG, mobile, or independent acceptance
review.

### Owner/legal decisions and production release blockers

- Obtain legal/owner approval of public information pages, credibility claims,
  privacy/terms copy, and Host Growth eligibility/funding language. Keep intake
  paused until terms are approved; do not imply approved awards, funding,
  eligibility, or guaranteed earnings.
- Separately authorize the production privacy audit and any later migration.
  Proposed audit, verification, staged rollout, and privacy-preserving rollback
  requirements are in
  [`PHASE2_GROK_QA_HANDOFF.md`](./PHASE2_GROK_QA_HANDOFF.md).
- Before production release, verify deployed Rules/indexes/Functions, client
  compatibility, backup/recovery, monitoring, notification policy, and
  rollback. Production privacy exposure is not fixed by local Rules or demo
  migration changes.
- Maps tile/marker requests, manual pin placement, live forward/reverse
  geocoding, key restrictions, and billing require explicit founder
  authorization. No external Maps request or key was used.
- Dependency/runtime changes, Git synchronization, deployment, commercial
  outreach, and Phase 3 implementation require their existing separate
  authorizations.

### Readiness and handoff

| Area | Assessment |
|---|---|
| Local demonstration readiness | **Complete and verified**; persistent snapshot restored and preserved. |
| Phase 2 technical implementation completeness | **Incomplete**; milestones D and F remain open, with production-only blockers separate. |
| Git commit readiness | **Complete and verified for the authorized synchronization**; exact staging paths and the Vercel deployment gate are verified. Final commit and remote-sync evidence belongs in the delivery report. |
| Independent QA readiness | **Complete and verified as a local baseline**; acceptance itself has not occurred, and the 195 criteria were inaccessible here. |
| Phase 3 development readiness | **Blocked by owner authorization**; research only, no implementation. |
| Production release readiness | **Blocked by owner, external, and legal requirements**; production privacy audit/migration and deployment parity are not verified. |

The detailed route inventory, architecture, synthetic demo procedure, test
results, QA steps, and no-claim-of-independent-verification statement are in
[`PHASE2_GROK_QA_HANDOFF.md`](./PHASE2_GROK_QA_HANDOFF.md). The complete
changed-file classification and proposed synchronization commands are in
[`PHASE2_GIT_HANDOFF.md`](./PHASE2_GIT_HANDOFF.md).

**Final pre-commit recovery checkpoint:** archived outside the repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-phase2-recovery-final-20261204-security-followup.zip`.
The archive contains the tracked patch and 50 eligible untracked files,
excludes credentials, environment files, emulator exports, logs, dependencies,
and build outputs, and has a SHA-256 manifest verified after extraction. The
tracked patch passed `git apply --check --reverse --binary` against the current
worktree. Preserve prior recovery checkpoints and do not commit or push without
founder authorization.

## 24. Vercel Phase 2 branch deployment gate — 2026-12-04

Added root [`vercel.json`](../vercel.json) with only the documented
`git.deploymentEnabled["phase-2/core-marketplace"] = false` rule. No prior
repository Vercel configuration existed, and no deployment settings were
changed. Vercel's [Git configuration documentation](https://vercel.com/docs/project-configuration/git-configuration)
indicates unspecified branches remain enabled; an overlapping matching `true`
rule can still permit a deployment. Its [`vercel.json` documentation](https://vercel.com/docs/project-configuration/vercel-json)
requires the file to be in the project root.

The application structure places `package.json`, `next.config.ts`, and `src/`
at the repository root, and there is no `.vercel/project.json`. The founder
manually confirmed the Vercel project is `rvnb`, connected to `Beto956/rvnb`,
with Root Directory `./`, production branch `main`, Preview enabled for all
unassigned Git branches, no custom environments, no visible conflicting
branch-specific overrides, Automatic Ignored Build Step, and no deploy hooks.
No dashboard settings were changed. With this confirmation, the local rule is
**verified safe for the authorized initial push**.

The rule must be included in the initial push commit for the new branch.
Vercel's documented commit-based branch configuration supports that behavior.
Unmatched branches, including `main`, retain the documented default behavior
unless separately configured in Vercel. No deployment is authorized; check
GitHub/Vercel statuses after synchronization and stop if a deployment starts.

The Git handoff inventory now contains 61 modified tracked files and 51
eligible untracked files, including `vercel.json`. Its first staging block
includes the configuration file. The gate review itself did not stage, commit,
push, or deploy; the founder has since authorized the previously prepared
two-commit synchronization.

**Updated recovery checkpoint:** archived outside the repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-phase2-recovery-final-20261204-vercel-gate.zip`.
This archive supersedes none of the preserved historical archives; it captures
the current tracked patch and all 51 eligible untracked files, including the
Vercel gate and updated handoff. Its manifest and patch applicability are
verified separately.

## 25. Final Phase 2 reconciliation and founder standby — 2026-12-05

This addendum supersedes earlier Phase 2 status/counts where they conflict,
without deleting any dated history. The independent acceptance export is now
available outside the repository at
`C:\RVNB-QA\RVNB-Phase2-Acceptance-Export`; every manifest checksum matched.
The audited branch/HEAD is `phase-2/core-marketplace` /
`0300ebbd4d625de4cefe7ddfbb82082b34e18c8c`. The working tree remains
uncommitted on that base.

The original 195 criteria remain unchanged at 90 PASS, 50 FAIL, 21 BLOCKED,
25 NOT RUN, and 9 N/A. The 20 supplemental rows remain separate. The additive
reconciliation and final report are
[`PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`](./PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv)
and [`PHASE2_FINAL_REPORT.md`](./PHASE2_FINAL_REPORT.md). They preserve
Grok's results and identify local evidence, remaining dependencies, and the
required independent retest. Phase 2 remains **not independently accepted**.

Local remediation addressed the manual-pin marker, Request a Spot legacy
draft preservation and field feedback, bounded legacy booking conflict scans,
emulator-only test execution, listing edit allowlists and cancellation timezone
snapshots, booking transition events, idempotency, quote snapshots, revenue
status filtering, verified-email gates, query-string redirects, geocode auth,
demo project isolation, and public listing contact-field denials. These are
local changes and tests, not production migrations or Grok re-ratings.

Remaining gates include production privacy audit/migration and deployed
Rules/index/Functions parity; Rules cost measurements and a padding mutation
guard; owner/legal decisions on roles, pricing, cancellation terms, caps, and
public claims; Maps keys/billing/manual verification; Node 22 runtime parity;
the complete authorization matrix; and independent Grok retesting. No
production access, deployment, Maps request, spending, dependency upgrade,
commit, push, merge, or Phase 3 implementation occurred.

The final local regression, build/header verification, typecheck, lint, diff
check, and recovery archive results are summarized in
[`PHASE2_FINAL_REPORT.md`](./PHASE2_FINAL_REPORT.md). The latest recovery
archive is outside the repository under the session `files` directory; see the
final handoff addenda for its verified path and digest. All earlier recovery
archives and historical documentation remain preserved.

**Disposition:** founder review and separately authorized Git synchronization
are the next gates. Grok owns independent acceptance. Phase 3 implementation
and production release remain unauthorized and blocked.

## 26. Founder-authorized synchronization and retest handoff — 2026-12-05

The founder authorized a separate implementation commit followed by a
documentation commit on `phase-2/core-marketplace`. The implementation commit
is `da03c87727e69b9ae38dbfb8d7477e12c5f20c3c`; the exact final branch-tip SHA
and remote verification are in the founder-delivered synchronization record.
The branch baseline remains
`0300ebbd4d625de4cefe7ddfbb82082b34e18c8c`.

The pre-sync code review found and the implementation corrected two defects:
the production CSP now allows only the configured `us-central1` Firebase
callable origin, and private listing edits use merge semantics for delete
sentinels. Regression coverage verifies the exact CSP origin and exercises the
same listing-write helper with a local Firestore batch without committing.
The complete 49-file inventory and Grok retest handoff are in
[`PHASE2_GROK_QA_HANDOFF.md`](./PHASE2_GROK_QA_HANDOFF.md).

Final regression: unit 127 passed / 3 emulator-only skips; emulator 39/39;
Auth 1/1; Firestore Rules 104/104; Storage Rules 8/8; Functions 27/27; demo
launcher 8/8; repeated booking contention N=2/5/10 passed. Typecheck and the
synthetic-config build passed; lint had 0 errors and 25 warnings. The original
195 statuses and 20 supplemental rows remain unchanged; Grok's NOT ACCEPTED
decision still stands.

The root `vercel.json` branch-specific deployment gate remains false, and CI
pushes are limited to `main`; no deployment is expected from this branch
synchronization. Production data and live Maps were not accessed. The founder snapshot was
imported without reseeding or cleaning; the local listings page returned HTTP
200 with 10 synthetic stays and Maps disabled, then the server was stopped.
Snapshot timestamps remained unchanged. Independent retesting,
production release, founder/legal decisions, and explicit Phase 3 scope
authorization remain outstanding; no Phase 3 implementation is authorized.

## 16. MD-01 listing creation Rules remediation — 2026-12-05

This dated update applies only to MD-01 (High), mapped by Grok to SEC-23,
DEV-B5, and CPX-AC6. It is local remediation evidence, not independent
acceptance. Grok's original Phase 2 **NOT ACCEPTED** determination and all
original criteria/results remain in force until Grok independently retests.

**Baseline:** branch `phase-2/core-marketplace`, HEAD
`fb0d1819ae8c39230fe214b94f2bf701dbffff7f`. The remediation is uncommitted
and unpushed.

**Root cause:** complete listing form payloads evaluated identity, field
allowlists, location validation, RV compatibility, accommodation, and amenity
checks in the same Rules create path. The Rules evaluator exceeded the
1,000-expression ceiling for RV/land payloads with location and accommodation
payloads without location. Earlier fixtures were not representative of the
form-generated maximum combinations.

**Local correction:** typed public listing creation retains verified-host
authorization, ownership, strict type-specific field allowlists, required
fields, pricing validation, coarse/private location checks, and the atomic
public/private pair. Nested RV compatibility, accommodation, and amenity checks
remain enforced when the paired private record is created against the public
record after the batch. Update-time checks remain in place. No private exact
coordinates or arrival instructions are made public, and no validation was
removed.

**Regression evidence:** Firestore Rules tests use the actual form payload
builder for five listing types × minimum/complete values × with/without
location (20 combinations), including subsequent edits, unauthorized writes,
invalid public fields, and guest privacy boundaries. All 20 pass in the
unmodified Rules. A test-only copy adding 150 `true` predicates through 15
helpers is rejected with the emulator's 1,000-expression message. This is
boundary evidence, not an exact expression count; Rules expression limits are
distinct from document access-call limits and billing cost. No separate SEC-21
requirement is certified by this test.

Actual browser submission and edit succeeded in isolated project
`demo-rvnb-md01-browser` using a synthetic verified host and no-location
listing. Emulator-mode manual pin placement is disabled; no Maps key or
external Maps request was used. Coordinate-bearing submissions and
private/public location isolation are tested with the application-generated
Rules matrix. Earlier isolated browser coverage created and edited all five
types. The populated founder demo was not used, reset, cleaned, or reseeded.

**Node 22 local regression:** Node `v22.23.5`; unit 127 passed/3
emulator-only skips; emulator 39/39; Auth 1/1; Firestore Rules 106/106;
Storage 8/8; Functions 27/27; demo launcher 8/8; booking concurrency N=2, 5,
10 passed. TypeScript passed; ESLint 0 errors/25 warnings; synthetic-config
build passed with Maps key unset. Functions Emulator reported host Node 22.
These results do not prove deployed Firebase or production runtime parity.

**Disposition:** locally resolved; Grok retest required. The additive
disposition for CPX-AC6 is recorded in
`docs/PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`; its original independent
PASS remains untouched. Implementation/test files are `firestore.rules`,
`firestore.rules.test.js`, `storage.rules.test.js`, and `unique-stays.test.js`.
The report and targeted QA handoff contain the full test matrix and evidence.

The verified recovery archive is outside this repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-md01-recovery-20261205.zip`;
its adjacent `.sha256` file records the archive digest. Production access,
deployment, Maps requests, spending, dependency upgrades, Git synchronization,
and Phase 3 implementation remain unauthorized.

## 27. Founder-authorized trusted listing writer — 2026-12-05

This addendum records the scoped MD-02 / SEC-24 implementation authorized on
`phase-2/core-marketplace` at baseline
`79aa91cf6ce0f0e031e9d1596386f8318adb3c60`. It is local implementation and
emulator evidence only. Grok's historical findings and independent acceptance
status are unchanged; Grok must rerun the original package against this
candidate.

### Architecture and policy

- Version-1 Firebase callables `createListing`, `updateListing`, and
  `updateListingPhotos` are the client listing-write surface. The five
  supported listing types use strict allowlists, nested validation, explicit
  Functions error classes, verified-email claims, and a transactionally
  checked current host profile. UID ownership comes only from Firebase Auth.
- Creation requires both `listings/{id}` and `listingPrivate/{id}` to be
  absent, then creates the public/private pair and operation receipt in one
  transaction. Existing public or private orphans fail closed; no automatic
  deletion, overwrite, migration, or production repair is allowed. Updates
  verify the public and private owner; only validated, compatible missing
  private companions can be repaired under the documented callable policy.
- Public coordinates are server-coarsened. Exact coordinates, geocoding
  metadata, and arrival instructions remain private. Location cases use
  synthetic fixtures; no external Maps/geocoding request was made.
- Request digests SHA-256 the JSON serialization of recursively key-sorted
  objects; array order is preserved. Receipts are UID-scoped, bind operation,
  listing, digest, and original result, and are create-only/server-only.
  Identical retries return the original result; operation-ID reuse with
  different input is rejected. Receipts have no automatic expiry and remain
  retained pending a separately approved retention policy.
- Content edits use `writeRevision`, initialize new records at revision 1,
  initialize validated compatible legacy records at revision 0 before an edit,
  and reject stale expected revisions. Photo metadata uses its own expected
  photo fingerprint and transaction checks without changing content revision.
- Firestore Rules deny direct public listing creation/content changes,
  `listingPrivate` writes, receipt access, and listing deletion. Public and
  authorized owner reads remain. Storage upload rules were not changed.

### Writer inventory, compatibility, and isolation

The host create/edit forms now use the v1 callables; photo upload/removal/order
metadata uses the narrowly scoped photo callable. The Unique Stays surface is
read-only and continues to use the public read model. Demo seed/privacy
utilities remain guarded to isolated demo emulator projects. The separate
inventory callable updates availability configuration only; booking,
reservation, payment, and financial records are outside this writer.
Regression evidence verifies prior booking price snapshots are unchanged by a
listing price edit. No generic CRUD or deletion endpoint was added.

Legacy records are not silently normalized: safe typed records are preserved,
validated missing-private repair is explicit, and unsafe or ambiguous shapes
are rejected for separately authorized repair. The existing self-service
guest-to-host transition remains available through its established flow;
another user cannot grant a host role by editing a profile.

### Local disposition and rollout boundary

The isolated Functions run passed 41/41 tests, including the original MD-01
and MD-02 case groups (30/30 and 33/33), all 305 mapped denial probes, orphan,
receipt, revision, photo, booking-snapshot, and concurrency cases. The final
full-regression, type-check, lint, and synthetic-build results are recorded in
`docs/PHASE2_FINAL_REPORT.md`. The actual browser create/edit path was exercised
with a verified synthetic host in a fresh emulator project; location was
omitted and emulator mode disabled manual Maps/geocoding integrations; no
external Maps/geocoding request was issued.

The later targeted corrections retain the full regression results at 328
passed, 6 intentionally skipped, and 0 failed on Node v22.23.5; the two-test
increase from the earlier 326-pass aggregate is from MD-A/MD-B and
AUD-TW-01 Functions regressions. Browser SW-01 verification is not claimed;
the fresh browser attempt was inconclusive due to detached development-server
HMR failures. See the 2026-12-06 targeted-corrections addendum.

Future production release remains unapproved. The proposed sequence is:
deploy and verify trusted Functions; schedule a controlled listing-write
maintenance window; enforce restrictive Firestore Rules; release the
callable-based client; and verify authorized workflows. Rollback must retain
restrictive Rules and fail closed. Separate approval is required for a
least-privilege Functions identity, App Check enforcement, abuse/cost controls,
production privacy audit and migration, deployment sequencing, and production
smoke verification. No production access, deployment, migration, dependency
upgrade, Git synchronization, commit, push, or Phase 3 work was authorized.
The verified recovery checkpoint is outside the repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-trusted-listing-writer-recovery-20261205.zip`;
the adjacent `.sha256` file records its digest.

## 28. Targeted trusted writer corrections — 2026-12-06

The baseline remains `b67b655542a43bd76e208b56e8d121257f2688de`. Grok
independently reported MD-02 32/33 and required only MD-A, MD-B, and
AUD-TW-01. Architecture, SEC-24 closure, 305/305 denials, direct-write
lockdown, and the existing Low backlog are preserved.

MD-A closes the listingType fallback by rejecting missing, null, and unknown
type results for typed listings and validates resulting documents completely.
MD-B restores the legacy nearbyAttractions 1,000-character limit. AUD-TW-01
updates the real host edit payload builder so cleared fields are not restored
from stored legacy amenities.

Local Functions regression evidence includes 30/30 MD-01, 33/33 MD-02,
305/305 security denials, MD-A/MD-B and real edit-payload coverage.
Recovery: `C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-targeted-trusted-writer-corrections-20261206.zip`;
the adjacent `.sha256` sidecar records the verified archive digest.

## 29. Phase 2 Remediation Package 01 — founder-approved decisions FD-001 to FD-003 (2026-12-24)

This dated addendum records the first founder-authorized remediation package
after the 2026-12-24 repository baseline verification and cross-audit
reconciliation. Starting baseline: `phase-2/core-marketplace` at
`cd63f3c3413d2ca71d02fcd58394b562a9f2df6e` (clean, synchronized with
`origin`). All changes below are **local and uncommitted** at the time of
writing; no commit, push, merge, deployment, index deployment, production
access, Maps request, dependency change, or Phase 3 work occurred. Grok's
historical acceptance results and all prior addenda are preserved unchanged.
Phase 2 is **not** declared formally accepted by this addendum.

### FD-001 — Request a Spot lifecycle (CLAUDE-06)

**Approved behavior.** Selecting a host's offer creates a *pending booking
inquiry* and does not fulfil the request. The request enters an explicit
pending-confirmation state, blocks simultaneous acceptance of another offer,
closes only when the host approves, reopens when the host declines and the
requested dates are still valid, and—when the traveler cancels—follows the
traveler's explicit choice to reopen or close. Explicitly closed or abandoned
requests can never be converted again.

**State model.** `spotRequests`/`spotRequestPublic.status` gains
`pending_confirmation` alongside `draft`/`open`/`closed`. New projection
fields: `acceptedResponseId`, `bookingId`, `pendingConfirmationAt`,
`reopenedAt`, `closureReason` (`booking_approved` | `dates_expired` |
`requester_abandoned`). `hostOpportunities.responseStatus` gains `declined`
and `withdrawn` (in addition to `accepted`); a converted offer keeps its
`bookingId` for history and can never be selected again.

**Trusted transitions (`functions/inventory.js`).**
- `acceptSpotResponse`: requires `open`; writes `pending_confirmation` to both
  projections atomically; a second acceptance fails `failed-precondition`
  ("Another host's offer is awaiting confirmation"); identical retry is
  idempotent; closed requests fail ("closed and can no longer be converted").
- `approveBooking`: closes both projections with
  `closureReason: "booking_approved"` and preserves `acceptedResponseId`/`bookingId`.
- `declineBooking`: reopens both projections (clearing the accepted link,
  stamping `reopenedAt`) when the request's `endDate`/`startDate` has not
  passed in the listing's property time zone; otherwise closes with
  `closureReason: "dates_expired"`. Marks the response `declined`, keeps the
  declined booking and `bookingEvents`, and tailors the traveler's
  `booking_declined` notification. Returns `requestOutcome`.
- `cancelBooking` (traveler, pending converted inquiry): requires a boolean
  `reopenRequest`; a missing choice fails `failed-precondition` and changes
  nothing. `true` → reopen (or `dates_expired` close if dates passed);
  `false` → close with `closureReason: "requester_abandoned"`. Marks the
  response `withdrawn`. Returns `requestOutcome`. Approved-stay cancellation
  and host behaviour are unchanged.
- `closeSpotRequest` still accepts only `open`; a pending request is resolved
  through its inquiry, never closed around it.

**Rules (`firestore.rules`).** `safeSpotRequestPublic` accepts the new status
and fields; `pending_confirmation` must carry both `acceptedResponseId` and
`bookingId`; `closedAt` is required only when `closed`. Host `get`/`list` of
public projections remain `status == 'open'` only, so a pending request is not
advertised to other hosts; the requester and owner retain full visibility. No
client write path changed (all remain denied).

**Client.** `request-spot-contract.ts` adds `spotRequestStatusLabel()`
("Open to hosts", "Awaiting host confirmation", "Closed") and closure labels;
My Requests shows the pending notice, an "Awaiting confirmation" filter,
per-offer states (awaiting / declined / withdrawn / approved), and disables
conversion while pending or closed; the host respond page explains a pending
request; My Trips offers **"Cancel and reopen request"** / **"Cancel and close
request"** for a pending converted inquiry (plain "Cancel" for direct
inquiries); `booking-approval.ts#cancelBooking` passes `reopenRequest` and
returns `requestOutcome`. Public board, indexes, and messaging rules are
unchanged.

### FD-002 — Listing type compatibility revalidation (CLAUDE-27)

**Approved behavior.** A pending inquiry cannot be approved if the listing's
current accommodation type is incompatible with the type recorded on the
inquiry.

**Implementation.** `approveBooking` calls `assertBookingTypeCompatible`
before any read of inventory or private arrival data and before any write:
`booking.listingType` must equal the listing's current `listingType`; for
legacy inquiries that only recorded `bookingType` (`RV` / `LAND` /
`RV_PROVIDED`) it must match the category implied by the current type. The
error is `failed-precondition` with a human-readable message naming both
types and advising the host to decline. The booking document, price snapshot,
inventory days, `bookingEvents`, and `bookingPrivate` are untouched on
rejection; decline remains available; unchanged listings approve normally and
keep the inquiry-time price snapshot. No new restrictions on pricing, pets,
guest capacity, or other fields were introduced.

### FD-003 — Messaging and notification reliability (CLAUDE-05/08/18)

**Part A — routing.** New `src/lib/notification-routes.ts` is the single
mapping used by `NotificationCenter`. Functions now stamp `recipientRole`
(`host` | `traveler` | `account`) on every notification. Destinations:
`new_message` → `/account/messages?conversationId=…`; `spot_response` →
`/account/requests?requestId=…`; `booking_requested` →
`/host#booking-requests`; `booking_approved`/`booking_declined` →
`/account#my-trips`; `booking_cancelled` → by `recipientRole` (host → host
dashboard, otherwise My Trips); `account_*` → `/account`. The retired
`/messages` route and the `type === "message"` mismatch are gone; a unit test
scans `functions/*.js` so every emitted type must be mapped to an existing
page.

**Part B — closure.** `functions/messaging.js` resolves the governing booking
of a Request a Spot thread from the trusted response record
(`hostOpportunities/{responseId}.bookingId`, retained through
`accepted`/`declined`/`withdrawn`) instead of the conversation's cached
`bookingId`; `getOrCreateSpotConversation` back-fills `bookingId` on existing
threads once an offer converts. Threads created before or after acceptance,
and direct booking threads, all reject new messages after the booking is
declined or cancelled; historical messages remain readable to participants;
unrelated active threads are unaffected.

**Part C — recent conversations.** New `src/lib/conversation-list.ts` queries
`conversations` per role with `orderBy("lastMessageAt","desc")` *before*
`limit(50)`, merges/de-duplicates deterministically, and exposes a
"Load older conversations" control (page size +50). Two composite indexes are
declared in `firestore.indexes.json` (`guestId+lastMessageAt desc`,
`hostId+lastMessageAt desc`); **they are not deployed**. Conversation
authorization is unchanged.

### Regression coverage added

- `functions/functions-emulator.test.js` (+8): FD-001 concurrent acceptance
  / approval closure; decline reopen + other-offer preservation +
  notification; decline after expired dates; traveler cancel with/without
  reopen and missing choice; explicitly closed request and pending-request
  host visibility; FD-002 type-change rejection, no reservation/disclosure,
  decline path, unchanged approval, price-snapshot preservation, legacy
  `bookingType`; FD-003B pre-/post-acceptance thread closure, history
  retention, unrelated threads; FD-003C 55-conversation ordering for both
  roles, authorization unchanged, index declarations.
- `firestore.rules.test.js` (+1): pending-confirmation projection shape and
  visibility.
- `notification-routes.test.js` (new, 4), `conversation-list.test.js`
  (new, 3), `booking-cancellation-ui.test.js` (+1). `package.json#test:unit`
  lists the two new files.

### Local verification

Run twice: first on the laptop's Node v24.13.1, then (2026-12-24 evening,
founder-authorized) on an isolated, checksum-verified portable Node
**v22.24.0** (`node-v22.24.0-win-x64.zip` from `https://nodejs.org/dist/`,
SHA-256 `4263b6f7…e3366` matched `SHASUMS256.txt`; extracted outside the
repository, system Node and PATH unchanged). The Functions emulator reported
`Using node@22 from host` on the Node 22 run. Both runs produced identical
totals.

| Command | Result (identical on Node 24.13.1 and Node 22.24.0) |
|---|---|
| `npm run test:unit` | 139 tests: 136 passed, 0 failed, 3 emulator-only skips; exit 0 |
| `npm run test:rules` | 108 tests: 105 passed, 0 failed, 3 superseded skips; exit 0; no expression-limit output |
| `npm run test:functions` | 49 passed, 0 failed; exit 0 |
| `npm run test:emulator` | 39 passed; exit 0 |
| `npm run test:auth` | 1 passed; exit 0 |
| `npm run test:rules:storage` | 8 passed; exit 0 |
| `npm run test:demo` | 8 passed; exit 0 |
| `npm run test:regression` (Node 22.24.0, single chained run) | exit 0 |
| `npx tsc --noEmit` | passed |
| `npm run lint` | 0 errors, 25 warnings (unchanged baseline) |
| `npm run build` (synthetic `demo-rvnb-build` config, Maps/geocoding keys blank) | passed |
| `git diff --check` | passed |

Aggregate across suites: 346 passed, 0 failed, 6 intentional skips. No
production project, live Maps, or deployment was touched.

### Outstanding limitations and independent verification required

- Node 22 runtime parity for this package was verified on 2026-12-24 with
  the isolated Node v22.24.0 run above; the production Firebase runtime
  itself remains unverified.
- A converted offer cannot be re-selected after decline/withdrawal and the
  same host cannot submit a second response to the same request (both IDs are
  deterministic). Documented behaviour; founder may revisit later.
- Request date validity uses the linked listing's `propertyTimeZone` (UTC
  fallback) and the request's `endDate` (or `startDate`); `flexibleDates`
  does not extend validity.
- Other hosts' pre-booking threads on the same request remain blocked while
  another offer is pending (pre-existing rule, unchanged).
- **Founder clarification requested, not implemented:** host-initiated
  cancellation of an *approved* reservation that originated from a Request a
  Spot leaves the request `closed` (`booking_approved`). Whether it should
  reopen is a business decision the package explicitly deferred.
- Browser walkthroughs for the new My Trips / My Requests states and the
  conversation "Load older" control were not performed in this session.
- Grok must independently retest FD-001/FD-002/FD-003 against the
  synchronized SHA once the founder authorizes commit and push; nothing here
  re-rates any original criterion.

## 30. Phase 2 Final Closure Package v1.0 — 2026-12-31

The Phase 2 final closure package was verified and placed on dedicated local
branch `phase-2/final-closure` from baseline
`83948d80084b56dcf96470dfeaa6f6f93ea27993`. All closure deliverables matched
their SHA256 manifest. No commit, push, deployment, production access,
migration, or Phase 3 implementation occurred.

Local closure implementation covers fail-closed booking type compatibility,
expired/undated request lifecycle guards, typed contention errors, immutable
cancellation-policy snapshots, numeric Request a Spot caps, legacy conversation
fallback/direct lookup, immediate My Requests refresh, listing edit amenity
cleanup, verified-email host and marketplace boundaries, deterministic money
formatting, and a CPX static/mutation guard.

The closure evidence runs completed 359 passed, 0 failed, and 6 intentional
skips across the latest broad suite snapshot, plus targeted named Functions
tests and H1-H14/demo evidence. TypeScript and the synthetic build passed;
lint retained 0 errors and 25 warnings. `npm audit --omit=dev` reported one
moderate `protobufjs` advisory; no dependency upgrade was authorized.

Named evidence includes trusted host-role onboarding, verified-email write
restrictions, fail-closed typeless booking approval, expired/undated request
handling, numeric limits, reserved IDs, spoofed sender and forged ledger
identity rejection, cancellation snapshot preservation, legacy conversation
fallback, and four CPX mutation checks. Exact per-path Firestore expression
cost measurement remains unavailable and is preserved for independent Reviewer
resolution.

Phase 2 remains NOT ACCEPTED. Phase 3 remains NOT READY and NOT AUTHORIZED.
Independent Grok retesting is required against the final closure candidate.

### Final closure evidence checkpoint — 2027-01-01

This checkpoint supersedes the earlier interim test totals above for current
local evidence. The final `npm run test:regression` run on Node 24.13.1
completed **377 tests: 371 passed, 0 failed, 6 skipped** (unit 143/140/0/3;
emulator 39/39; auth 1/1; Firestore Rules 114/111/0/3; Storage Rules 8/8;
Functions 61/61; demo/H1–H14 11/11). The Functions contention stress test at
N=2, 5, and 10 completed in that run; the previously noted stress timeout was
not reproduced. TypeScript, build (41 routes), and lint passed on Node 24;
lint retained 25 warnings. The required Node 22.23.5 final-candidate run and
independent SHA-bound review remain outstanding.

The local signed-out respond walkthrough used the synthetic
`demo-rvnb-closure-final` project. `/request-spot/respond?requestId=demo-request-01`
redirected to login with the full encoded return URL; reload preserved it and
the emulator contained zero host-opportunity documents. No production service
or Maps key was used. CP-04-04's runbook is updated; the second-person
fresh-clone walkthrough remains outstanding.

CPX status is **not complete numerical expression-cost verification**. The
unskipped guard pins the current `firestore.rules` and `functions/listings.js`
hashes, the MD-01 30-create and MD-02 33-edit callable suites pass, and the
emulator accepted 51 added expressions on one member-profile rule path. That
does not establish the required padding headroom on all 16 remaining
client-writable paths plus Storage or any per-path measured cost. Static
mutations for lockdown, typed listing validation, and amenity transitions are
rejected; the fourth mutation requiring a numeric path-cost threshold was not
executed because no cost measurement/baseline is available. CP-02-11..13 stay
open for independent Reviewer resolution; no waiver or measurement is
invented.

The latest `npm audit --omit=dev` reports `protobufjs@7.6.5` with
`GHSA-vr58-973w-rrxh` and `GHSA-85hq-9rm8-3w8q` (affected range `<=7.6.5`);
`7.6.6` is available and the Functions lockfile already resolves 7.6.6.
Founder review of a scoped root dependency update is recommended; no upgrade
was made.

CP-01-12 remains partial: no `approveBooking` read-amplification measurement,
shared geocode limiter, refresh-stable idempotency key, nonce-based production
CSP, or cleanup for uploaded-but-uncommitted Storage photos has been verified.
CP-03-06 still lacks the exhaustive `(from,to) × actor` emulator transition
matrix; named lifecycle tests cover key flows but do not replace that matrix.
The engineering-selected 50-foot `maxLengthFt` ceiling rejects longer RV
profiles; the new emulator assertion rejects 51 ft and 1e9, while the
existing worst-case create accepts 50 ft. Compatibility for RVs over 50 ft
needs founder/reviewer confirmation.

Phase classification: Phase 2 technical acceptance remains pending independent
verification and founder sign-off. Isolated Phase 3 sandbox entry does not
require production deployment or live-money authorization, but still requires
Phase 2 acceptance and separate written Phase 3 scope/backend authorization.
Production release and live-money activation remain separate later gates.
No Phase 3 work was started. Final recommendation for this evidence package:
**NOT READY FOR INDEPENDENT RETEST** until the material CPX, reliability, and
state-matrix evidence gaps are resolved or explicitly accepted by the
independent Reviewer and founder.
