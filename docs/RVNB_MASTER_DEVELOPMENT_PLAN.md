# RVNB Master Development Plan v3.0

**Document status:** Authoritative master plan. Future development sessions must reference and update this document.
**Created:** 2026-12-03 (Phase 1 session)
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

- **36 routes** (35 pages + 1 API route). Most pages are `"use client"` with
  client-side Firebase reads; `next build` prerenders 34 static shells.
- **Firestore collections:** `users`, `memberProfiles`, `listings`,
  `bookings`, `listingReservations`, `dayMeta`, `spotRequests`,
  `spotRequestPublic`, `spotRequestPrivate`, `hostOpportunities`,
  `hostGrowthRegistrations`, `reviews`, `reviewReports`, `transportRequests`,
  `transportProviders`, `transportInterest`, `insuranceInterest`,
  `insuranceProviders`, `communityInterest`, `communityPosts` (+ `replies`
  subcollection), `communityReports`.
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

| Feature | Status (2026-12-03, post-Phase 1) | Evidence / notes |
|---|---|---|
| Email/password auth + password reset | Implemented but unverified | `src/app/login/page.tsx`, `src/app/signup/page.tsx`; reset via login-page action; reset error reveals account existence (Phase 2 fix) |
| Email verification | Not implemented | Badge reads `emailVerified`; nothing sends verification (Phase 2) |
| Social sign-in | Not implemented | Deferred (Phase 2+, owner decision) |
| Account management | Implemented but unverified | `/account`, `/account/edit` (save errors silent — Phase 2), `/account/public-profile`, `/members/[userId]` |
| Avatar/profile photos | Not implemented | `photoURL: null` by design |
| Roles guest/host/owner | Implemented but unverified | Owner custom claim verified by rules tests; host self-upgrade is by design |
| Listings CRUD + photos | Implemented but unverified | 5 listing types; photo pipeline tested by storage rules suite |
| Listing ratings display | Implemented but unverified | Bounded batching (30 listings / 501 reviews per batch) |
| Search & filtering | Partially implemented | Client-side fetch-all-then-filter; no pagination; dates are planning notes only (Phase 2/5) |
| Maps & geocoding | Implemented but unverified | `/api/geocode` hardened in Phase 1 (auth + rate limit + validation) |
| Host dashboard | Implemented but unverified | Client-side KPI computation; scale concerns (Phase 5) |
| Availability calendar | Partially implemented | Blocks dates in `dayMeta`; guest-facing search/booking does not consult availability (Phase 2) |
| Booking inquiry + approve/decline | Implemented but unverified | Transactional approval with overlap check + `listingReservations` ledger (`src/lib/booking-approval.ts`) |
| Booking cancellation | Not implemented | Status recognized for display only (Phase 2) |
| Payments / refunds / payouts | Not implemented | Bookings are unpaid estimates (Phase 3) |
| Reviews & ratings | Implemented but unverified | Bidirectional, completed-stay gated, immutable, rules-tested; no pre-publication moderation |
| Messaging | Not implemented | `mailto:` handoff only (Phase 2) |
| Notifications | Not implemented | Hosts must poll dashboard (Phase 2) |
| Request a Spot / workforce housing | Partially implemented | Full draft→finalize→respond lifecycle; public/private split; ends at contact handoff (conversion to bookings = Phase 2) |
| Transport | Partially implemented | Intake only (`transportRequests`/`transportProviders`); no matching/quotes/scheduling (Phase 5) |
| Insurance | Placeholder only | Intake forms; submissions visible only to submitter + owner (Phase 5) |
| Community | Implemented but unverified | Posts/replies/edits/reports; no likes; no moderation actions (Phase 5) |
| Owner dashboard | Partially implemented | Read-only oversight by design; no admin write actions (Phase 5) |
| Host Growth program | Deferred | Intake intentionally disabled pending privacy approval (`hostGrowthIntakeEnabled()` = false) |
| Firestore/Storage rules | Implemented but unverified (locally verified) | 84 Firestore + 7 Storage rules tests pass post-Phase 1; deployment to production not performed by sessions |
| SEO | Partially implemented | Root metadata only; no robots.txt/sitemap/OG; client-rendered content invisible to crawlers (Phase 5) |
| Accessibility / responsive | Implemented but unverified | Breakpoints, aria labels, reduced motion in sampled areas; no formal WCAG pass (Phase 5/6) |

## 6. Known security concerns

**Resolved in Phase 1 (2026-12-03, local, pending commit/deploy):**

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

- 🟠 Dev dependencies: 16 vulnerabilities (1 high, 15 moderate) in the
  `firebase-tools` transitive chain; excluded by `npm audit --omit=dev` and not
  shipped to the app runtime. Fixes currently proposed by npm require a major
  Firebase Tools downgrade, not authorized.
- 🟠 Legacy listing documents bypass `safeTypedListing`; legacy booking branch is
  weaker than the typed branch (`firestore.rules`).
- 🟠 `spotRequestPublic` validators constrain field names but mostly not
  types/lengths.
- 🟠 Password-reset flow reveals account existence.
- 🟠 No email verification; no host identity verification.
- 🟡 Public listing reads expose all stored listing fields (by design — never
  store private fields on listing docs).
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
- Deploy updated `firestore.rules` to production after the Phase 1 change is
  committed and approved (deployment order notes in `README.md` still apply).

### Controlled rollout sequence (no deployment performed)

1. Verify the exact Firebase project ID against the owner-approved production
   project; do not rely on `.firebaserc`'s default alias alone.
2. Confirm current indexes are already deployed (Phase 1 changes no indexes).
3. Deploy the hardened Firestore rules first to close the anonymous write path.
   The older client may temporarily fail only on generic `/request-spot/respond`
   submissions; deploy the new app immediately after.
4. Deploy the approved Vercel application. The new client sends the required
   `submitterId` and Firebase ID token. Verify geocoding succeeds for an
   authenticated host and rejects unauthenticated requests.
5. Apply Google Cloud API key restrictions/quotas with owner approval, then
   perform smoke tests using an approved test account and non-production data
   or a designated production fixture. Do not create real requests/listings
   just to test.
6. Confirm the live app commit, deployed rules version, Vercel environment
   configuration, and logs with the owner. Local tests do not establish this.

**Rollback:** If the new app has issues, roll back the Vercel deployment while
keeping the hardened rules deployed; old clients may have generic submissions
and geocoding blocked until a forward fix. Do **not** restore the vulnerable
anonymous-write rule. If the rules cause broader regressions, deploy a reviewed
hotfix that preserves the anonymous-write denial, then re-test Request a Spot,
booking, listing, and Storage flows before continuing.

## 7. Production launch blockers

1. Deploy the fixed `firestore.rules` (unauthenticated write path exists in
   production until deployed).
2. Decision: launch posture — contact-handoff marketplace (near-term viable) vs.
   paid bookings (requires Phase 3).
3. Email verification (Phase 2).
4. Booking cancellation flow (Phase 2) — required before real traveler volume.
5. Notifications for booking inquiries/approvals (Phase 2).
6. Firebase production dependency audit must remain clean; current
   `@grpc/grpc-js@1.14.7` override clears the known production advisories.
7. Legal/privacy requirements (Phase 6; includes Host Growth privacy approval if
   that program launches).
8. Production security verification: deployed rules/indexes parity with repo.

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
- Owner dashboard remains read-only in current release (per `docs/owner-dashboard.md`).
- Host Growth intake remains disabled pending privacy approval.
- Logo/branding assets are locked (do not alter).

## 10. Decisions awaiting owner approval

- Launch posture decision (contact-handoff vs. transactional) and Phase 2
  authorization/scope.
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

## 11. Verification requirements

Every development session must run and report before completion:

1. `npx tsc --noEmit`
2. `npx eslint .` (changed files must be clean; full-repo counts reported)
3. `npm run build`
4. `npm run test:unit`
5. `npm run test:rules` (emulator; demo project only)
6. `npm run test:rules:storage` (emulator; demo project only)
7. `npm audit --omit=dev` (document deltas)
8. `git --no-pager diff` review (no unintended changes; owner's uncommitted work preserved)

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
  branch/PR preparation.
- Final verification after the dependency override: TypeScript pass; ESLint 0
  errors / 23 warnings; build pass; unit 92 pass / 3 skips; Firestore rules
  84/84; Storage rules 7/7; production dependency audit 0 findings. One
  Firestore emulator run initially failed to start due to parallel emulator port
  contention with Storage; rerun sequentially passed.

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
