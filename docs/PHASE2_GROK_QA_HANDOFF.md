# RVNB Phase 2 Independent QA Handoff

## Baseline and authority

- Repository: `Beto956/rvnb`
- Branch: `phase-2/core-marketplace`
- Base/HEAD: `80f5e62180718857edb92f5632efaec113d8ad53`
- Candidate baseline: the current uncommitted worktree based on that commit.
  No synchronized commit SHA exists yet. The founder must authorize Git
  synchronization before Grok begins acceptance against a shared baseline.
- Roadmap: [`RVNB_MASTER_DEVELOPMENT_PLAN.md`](./RVNB_MASTER_DEVELOPMENT_PLAN.md),
  authoritative v3.1.
- Demo: persistent local Firebase emulators, project `demo-rvnb-local`, started
  with `npm run demo:start`. Use only fictional accounts/data. Follow the
  README's export and recovery instructions; do not seed or clean the populated
  founder environment.

Grok is assigned independent technical QA and Phase 3 research. This handoff
records local implementation and verification only; it does not claim Grok has
reviewed or accepted the work. Per the founder directive, Grok has prepared 195
acceptance criteria, but the linked Canvas checklist was not accessible from
this environment because it requires authentication. Obtain the criteria
directly from Grok before asserting criterion-by-criterion coverage.

## Milestone A–G status

| Milestone | Current local status | Independent QA focus / remaining gate |
|---|---|---|
| A — Technical stabilization and security | Implemented and locally verified | Reconcile local emulators with deployed Rules, indexes, Functions, and runtime; do not access production without separate approval. |
| B — Pricing and RV compatibility | Implemented and locally verified for demo workflows | Exercise estimates, unknown/variable charges, deposits, dimensions, hookups, accessibility, turning constraints, and date conflicts across edge combinations. |
| C — Requests, notifications, and messaging | Implemented and locally verified | Recheck lifecycle, duplicate handling, role scopes, reports, and notifications; production email/SMS delivery is not implemented or verified. |
| D — Prospective hosts and credibility | Private inquiry workflow implemented; public claims pending owner/legal review | Keep Host Growth registration paused. Do not imply finalized eligibility, financial support, earnings, or legal policies. |
| E — Persistent demonstration | Complete and verified locally | Confirm imported snapshot and synthetic counts; preserve the replacement booking and data. |
| F — Maps and browser verification | Local fallback and no-key behavior verified; live Maps blocked | Manual pin, live tiles, and geocoding need separately authorized credentials/API requests and may incur billing. |
| G — Regression and handoff | Local regression baseline prepared and verified | This is not independent acceptance, production approval, or a Phase 3 implementation authorization. |

## Route inventory

The final production build lists 43 App Router pages, `/api/geocode`, and
`/_not-found`. A prior 38-route browser smoke returned HTTP 200 without
application-error text; `/transport-network` intentionally redirects to
`/transport`. The inventory is route-existence evidence, not proof that each
workflow or permission state has passed independent acceptance.

- **Public and account:** `/`, `/about`, `/faq`, `/contact`, `/privacy`,
  `/terms`, `/login`, `/signup`, `/account`, `/account/edit`,
  `/account/public-profile`, `/account/requests`, `/account/messages`,
  `/members/[userId]`.
- **Marketplace:** `/search`, `/listings`, `/listings/[id]`,
  `/listings/map`, `/request-spot`, `/request-spot/details`,
  `/request-spot/respond`, `/requests`, `/reviews/new`, `/unique-stays`.
- **Community:** `/community`, `/community/new`, `/community/posts/[id]`.
- **Host and owner:** `/host`, `/host/calendar`, `/host/listings/new`,
  `/host/listings/[id]/edit`, `/host/listings/[id]/availability`,
  `/host/opportunities`, `/host-inquiry`, `/owner`.
- **Ecosystem:** `/transport`, `/transport-network`, `/transport/request`,
  `/transport/provider`, `/insurance`, `/insurance/agent`,
  `/insurance/request`, `/host-growth`.
- **API:** `/api/geocode`.

The earlier mobile browser spot-check covered `/listings`, `/search`, and a
listing detail at 375px with no horizontal overflow. It is not a full responsive
or accessibility audit.

## Firebase, identity, and authorization

- The client uses Firebase Auth, Firestore, and Storage. Cloud Functions perform
  trusted booking, inventory, Request a Spot, notification, messaging, and
  prospective-host operations.
- Protected mutations require verified identity where applicable. Host access
  is tied to the authenticated user and owned listings. Owner access requires a
  server-managed strict boolean custom claim; client profile data cannot grant
  that claim.
- Firestore Rules deny client creation or mutation of trusted bookings,
  reservations, inventory, conversation/message records, and owner-only
  inquiries/reports. Functions enforce participant and state-transition
  checks; Rules constrain reads and remaining client actions.
- Public request projections are separate from private source requests.
  Host responses and conversations remain participant-scoped. Pending booking
  inquiries do not reserve inventory.

## Booking and pricing lifecycle

1. A traveler submits a date inquiry through a trusted callable. Pending
   inquiries do not allocate dates.
2. The host approves or rejects. Approval validates dates and capacity, writes
   the booking/private participant snapshot, and allocates inventory
   transactionally. Rejection does not reserve inventory.
3. Cancellation uses a trusted operation and releases inventory; both host and
   traveler views display status and notifications.
4. Estimates use integer cents, show known charges separately from a refundable
   deposit, and label unresolved or metered utilities as variable. Partial
   weekly/monthly periods remain unpriced until host confirmation. No payment,
   charge, refund, payout, or deposit collection occurs.
5. RV-fit data is explicit. Unknown dimensions, access, or compatibility are
   not treated as unrestricted or confirmed.

## Public and private location model

- New public listings contain only approximate coordinates and
  `publicPrivacyVersion: 1`. Public list queries require that marker; direct
  reads validate the safe public shape. Writes reject exact address/location
  fields and non-empty nested arrival instructions.
- Exact coordinates, geocoding details, and host arrival instructions belong
  in host-private `listingPrivate` documents. Trusted approval copies the
  participant-approved arrival snapshot into `bookingPrivate`; only approved
  booking participants can read it.
- The local demo-only privacy migration verified ten synthetic public/private
  listing pairs and updated only the public marker. No production data was
  accessed or modified. Existing production coordinates, legacy arrival text,
  and approved bookings missing snapshots remain release blockers until a
  separately authorized audit and migration are independently verified.

### Proposed production audit/migration (not authorized or performed)

1. Obtain written authorization defining read-only audit scope, production
   project, operators, data retention, and any later write window.
2. Take and verify an encrypted, access-controlled backup; inventory public
   listings, public request projections, exact coordinates/addresses, arrival
   instructions, and approved bookings lacking private snapshots. Record
   counts and checksums without exporting data to this handoff.
3. Exercise an idempotent migration on a production-like isolated copy. For
   each listing, preserve exact details only in the host-private record,
   calculate and validate a coarse public coordinate, remove private public
   fields, then set the marker. Verify every record before/after by ID and
   invariant.
4. Deploy the matching client query/index and restrictive Rules/Functions
   changes in a coordinated window. Verify signed-out public, owner, host,
   unrelated traveler, pending, rejected, approved traveler, and approved host
   access. Include direct gets and collection queries.
5. Rollback must not restore public exact locations or legacy public arrival
   text. Keep restrictive Rules in place; roll back application/Functions only
   to a version compatible with those Rules, and resume the idempotent
   migration from the verified backup if interrupted. Any Rules rollback that
   could expose private data requires a new explicit security decision.

## Demo startup and preservation

From PowerShell at the repository root:

```powershell
npm run demo:start
```

Open `http://localhost:3000`. The launcher binds to loopback, uses fixed project
`demo-rvnb-local`, disables Maps keys, imports `.firebase-demo` when present,
and shows **RVNB DEMO — Synthetic Data**. Do not use plain `npm run dev`,
`npm start`, `demo:seed`, or `demo:clean` during founder inspection.

The preserved snapshot contains 10 fictional listings, 10 inventory records,
10 source and public Request a Spot records, 10 private prospective-host
inquiries, 31 synthetic Auth accounts/profiles, private listing-location
records, and the approved replacement demonstration booking
`demo-founder-replacement-booking-01`. Browser checks after snapshot restore
showed all ten public listings and the owner dashboard's ten listings, ten
requests, ten private inquiries, and one booking. Host and traveler views
confirmed the same approved booking; the traveler saw the private arrival
section. No booking, message, or seed data was changed during those checks.

Before stopping or restarting, run `npm run demo:export` and wait for success.
Do not delete `.firebase-demo`; automatic snapshots are a recovery aid, not a
substitute for an explicit export.

## Verification results

| Check | Result |
|---|---|
| Unit tests | 112 passed, 0 failed, 3 emulator-only skips. |
| Demo launcher tests | 6/6 passed. |
| Auth Emulator | 1/1 passed. |
| Firestore Rules Emulator | 102/102 passed. |
| Storage Rules Emulator | 7/7 passed. |
| Functions Emulator | 21/21 passed; process shut down cleanly. |
| TypeScript | `npx tsc --noEmit` passed after the build completed. |
| ESLint | 0 errors, 25 warnings. |
| Production build | Passed; 43 App Router pages, `/api/geocode`, and `/_not-found`. |
| Production dependency audit | Root `npm audit --omit=dev`: 0 findings; Functions audit: 0 findings. |
| Full root dependency audit | 16 development-tree findings: 15 moderate, 1 high. A forced-fix attempt was reverted after increasing findings to 24, including 1 critical and 8 high. |
| Diff check | Passed after final documentation changes; rerun if the worktree changes before synchronization. |

The first rerun exposed stale test expectations for the new public privacy
query and the map wrapper, plus a Storage test fixture missing the required
privacy marker. These test-only issues were corrected and the affected suites
passed. Expected permission-denied diagnostics occur in negative Rules tests.

## Technical limitations and owner decisions

- Local Node is 24.13.1 while Functions target Node 22. Emulator tests ran on
  the host Node 24 runtime; Node 22 runtime parity was not verified.
- Installed `firebase-functions` is 6.6.0 within the manifest's `^6.4.0` range;
  npm reports 7.4.0 as latest. The emulator warns it is outdated and warns a
  major upgrade has breaking changes. No upgrade was made.
- Installed `firebase-admin` is 13.10.0 within `^13.6.0`; npm reports 14.5.1
  as latest. This major update was not applied; Functions audit reported no
  vulnerability in the installed package.
- The root high `tar` and 15 moderate findings are in the development/Firebase
  CLI dependency tree, not production dependencies. The high finding is
  `tar@7.5.24`; its advisories concern malicious archive extraction, including
  path/symlink containment issues. The moderate transitive packages are
  `@google-cloud/pubsub`, `@opentelemetry/core`, `archiver`, `archiver-utils`,
  `exegesis`, `firebase-tools`, `gaxios`, `gcp-metadata`, `glob`, `google-gax`,
  `googleapis-common`, `minimatch`, `rimraf`, `uuid`, and `zip-stream`.
  Exploitation depends on vulnerable development-tool paths and crafted input;
  root production-only and Functions audits both report zero findings. The
  suggested `firebase-tools@13.11.2` is a major downgrade from installed
  `15.38.1`. After the founder selected the follow-up to fix all findings, a
  forced audit fix downgraded Firebase Tools, changed 48 packages, and
  increased the audit to 24 findings (15 moderate, 8 high, 1 critical). That
  remediation was reverted; the lockfile was restored, `npm ci` reinstalled
  the pinned 15.38.1 toolchain, and applicable tests passed again. No
  dependency changes remain. A safe all-findings fix needs a compatible
  upstream release or a separately reviewed targeted override strategy.
- ESLint retains 25 warnings. Firebase tooling emits `punycode` and
  `url.parse()` deprecation warnings. Neither is silently treated as a pass
  for production runtime compatibility.
- Live Google Maps tiles/markers, manual pin placement, live geocoding, key
  restrictions, and billing are unverified. No external Maps API request or
  Maps credential was used for final checks.
- Public information/legal pages and Host Growth credibility, eligibility, and
  funding language require owner/legal approval. Host Growth intake remains
  paused; no funding or earnings are guaranteed.
- Production privacy audit/migration, deployed Rules/index/Functions parity,
  operational monitoring, CI/PR, rollback readiness, release approval, and
  any Phase 3 implementation remain outstanding.
- First-time seeding generates a transient local account password and prints
  it only in the seed terminal. The repository and this handoff contain no
  local demo/test account password.

## Independent acceptance procedure

1. Wait for founder-authorized Git synchronization and verify the shared commit
   SHA before testing.
2. Start the isolated demo and check the banner, fixed emulator project,
   ten-listing public result, no-key map fallback, and snapshot counts.
3. Exercise traveler, host, and owner roles independently. Attempt protected
   routes and private reads as signed out, unrelated, pending, rejected, and
   approved users.
4. Verify listing create/edit, hourly/day/date constraints, pricing/deposits,
   RV compatibility, inquiry/approval/rejection/cancellation, Request a Spot,
   host responses, messaging, notifications, and private arrival access.
5. Check every route above for loading, error, empty, mobile, keyboard, and
   accessibility behavior. Do not use real personal or property information.
6. Record failures against the 195 criteria when the founder/Grok supplies
   them. Keep Maps/API and production-data checks blocked until explicitly
   authorized.
7. Report independent pass/fail/blocked evidence separately from this local
   implementation report. Do not begin Phase 3 implementation.

Git inventory, proposed staging groups, commit messages, and push commands are
recorded separately in [`PHASE2_GIT_HANDOFF.md`](./PHASE2_GIT_HANDOFF.md).

## Team boundaries

VS Code owns technical implementation; Grok owns independent technical QA and
Phase 3 research; Alfred owns business development/commercial readiness;
ChatGPT Work owns headquarters documentation/financial planning; ChatGPT owns
coordination and architectural review; the founder retains final approval.
This handoff does not assume or duplicate work assigned to the other roles.

## Final acceptance reconciliation addendum — 2026-12-05

This addendum supersedes the older baseline, criteria-access, and verification
statements above. The checksummed independent export is now available outside
the repository at `C:\RVNB-QA\RVNB-Phase2-Acceptance-Export`; all entries in
its SHA-256 manifest match. The export corresponds to branch
`phase-2/core-marketplace` at
`0300ebbd4d625de4cefe7ddfbb82082b34e18c8c`.

The original 195 criterion rows and their statuses were not changed. The 20
supplemental findings remain separate. See
[`PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`](./PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv)
for the additive local disposition and
[`PHASE2_FINAL_REPORT.md`](./PHASE2_FINAL_REPORT.md) for defect, security,
milestone, blocker, and retest details. The independent report's NOT ACCEPTED
decision remains in effect; local implementation evidence is not a Grok
re-rating.

The final local regression workflow passed: unit 126/126 with three
emulator-only skips, emulator 39/39, Auth 1/1, Firestore Rules 104/104,
Storage Rules 8/8, Functions 27/27, and demo launcher 8/8. Repeated booking
contention passed at N=2, 5, and 10. Separate build, lint, typecheck, headers,
and archive results are recorded in the final report.

No production data, live Maps service, or external deployment was used. The
founder's populated demonstration snapshot and synthetic records were not
reseeded, cleaned, or otherwise changed. Production privacy migration, live
artifact parity, legal/owner decisions, Maps credentials/billing, Node 22
runtime parity, and independent retesting remain gates.

The candidate is still an uncommitted worktree based on the audited HEAD; no
shared candidate SHA exists. Do not start Grok acceptance until the founder
separately authorizes synchronization and provides the synchronized SHA. Keep
the original QA export outside Git, preserve the branch-specific Vercel
deployment restriction, and do not start Phase 3.

The latest recovery archive is intentionally outside Git:

- Path: `C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-phase2-final-recovery-20261205.zip`
- SHA-256: `c4a6603e9dc37abbfdd33ff0cd7a4a973730ac13561f3119be43667389d550ba`
- Extracted contents and all 11 payload entries in its internal checksum manifest verified.

It preserves the pre-archive final remediation state and excludes the independent
QA export, ignored emulator state, secrets, dependencies, and generated build
output. The archive was created outside Git; no synchronization or deployment
was performed.

## Final synchronization and independent retest handoff — 2026-12-05

The founder has authorized two separated commits on `phase-2/core-marketplace`.
The implementation commit is
`da03c87727e69b9ae38dbfb8d7477e12c5f20c3c`. A separate documentation commit
follows it. The exact final branch-tip SHA and remote verification are in the
founder-delivered synchronization record; use that full SHA for independent
retesting, not the pre-sync baseline.

The original acceptance report remains **NOT ACCEPTED**. The source matrix
contains 195 original criteria plus 20 supplemental rows (215 total); every
source column/value and original status is preserved in
[`PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`](./PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv).
The local reconciliation is additive evidence only.

### Complete changed-file inventory (49 files)

**Implementation/configuration (31):**

`.firebaserc`, `.gitignore`, `firestore.indexes.json`, `firestore.rules`,
`next.config.ts`, `package.json`, `storage.rules`;
`functions/demo-data.js`, `functions/inventory.js`, `functions/messaging.js`;
`scripts/demo.cjs`;
`src/app/account/edit/page.tsx`, `src/app/api/geocode/route.ts`;
`src/app/components/HostBookingCalendar.tsx`,
`src/app/components/HostBookingRequestsPanel.tsx`,
`src/app/components/HostDashboardKpis.tsx`,
`src/app/components/HostGuard.tsx`,
`src/app/components/HostListingForm.tsx`,
`src/app/components/HostRevenueSummary.tsx`,
`src/app/components/HostStatsRow.tsx`,
`src/app/components/hostDashboardUtils.ts`;
`src/app/host/listings/[id]/edit/page.tsx`,
`src/app/host/listings/new/page.tsx`, `src/app/host/page.tsx`,
`src/app/listings/[id]/bookingpaneltemp.tsx`,
`src/app/request-spot/details/detailspagecontent.tsx`,
`src/app/request-spot/page.module.css`, `src/app/request-spot/page.tsx`,
`src/app/search/page.tsx`, `src/lib/listing-location-fields.ts`,
`src/lib/request-spot-draft.ts`.

**Tests (12):**

`firestore.rules.test.js`, `listing-photos.test.js`,
`storage.rules.test.js`, `unique-stays.test.js`,
`functions/demo-data.test.js`, `functions/functions-emulator.test.js`,
`scripts/demo.test.cjs`, `functions/inventory-cost.test.js`,
`geocode-auth.test.js`, `host-dashboard-metrics.test.js`,
`host-listing-location.test.js`, `request-spot-draft.test.js`.

**Documentation (6):**

`README.md`, `docs/PHASE2_GIT_HANDOFF.md`,
`docs/PHASE2_GROK_QA_HANDOFF.md`,
`docs/RVNB_MASTER_DEVELOPMENT_PLAN.md`,
`docs/PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`,
`docs/PHASE2_FINAL_REPORT.md`.

### Defect and verification summary

The report's D01–D24 and SEC-01–SEC-20 tables remain the detailed defect-by-defect
record. In the final pre-sync review, two additional implementation defects
were corrected without changing Grok's criteria:

- Production CSP now allows only the configured `us-central1-{projectId}`
  Firebase callable origin; a regression test checks that exact origin and
  rejects a broad Functions wildcard.
- Listing edits without exact coordinates now use merge semantics for private
  delete sentinels. A focused test exercises the same helper with a real local
  Firestore `WriteBatch`, without committing or making a network request.

Final local regression: unit 127 passed / 0 failed / 3 emulator-only skips;
emulator 39/39; Auth 1/1; Firestore Rules 104/104; Storage Rules 8/8;
Functions 27/27; demo launcher 8/8. Booking contention passed at N=2, 5, and
10. `npx tsc --noEmit` and the synthetic-config production build passed.
ESLint reported 0 errors and 25 warnings. No live Maps request or production
access was used; no dependency versions changed.

### Remaining decisions, limitations, and release gates

- **Technical limitations:** Node 24.13.1 was used locally; Functions target
  Node 22, so runtime parity remains unverified. Rules expression-cost and
  padding-mutation evidence remain open. The persistent `.firebase-demo`
  snapshot was imported without reseeding or cleaning; `/listings` returned
  HTTP 200 and rendered 10 synthetic stays with Maps disabled. The demo server
  was stopped afterward and snapshot timestamps remained unchanged.
- **Founder/legal decisions:** host role policy; Request a Spot caps/policy;
  pricing, fees, deposits and unknown charges; cancellation terms/version and
  disclosures; notification policy; legal pages and public eligibility,
  funding and credibility claims; any additive B6 criterion.
- **Production release blockers:** authorized privacy audit/migration and
  rollback; deployed Rules/index/Functions/app parity and deployment order;
  Node 22/runtime plan; production CSP/header and monitoring/App Check/abuse
  control review; Maps key restrictions, quotas/billing and manual pin review;
  counsel approval and final release sign-off.
- **Phase 3 technical entry (not production release):** synchronized and
  independently accepted Phase 2 candidate; complete local regression on the
  supported runtime; closure or explicit founder disposition of remaining
  Phase 2 technical findings; and explicit founder authorization for a scoped
  Phase 3 assignment. Production migrations, live Maps, legal/commercial
  decisions and release approval remain separate production/commercial gates.

Retest all 195 original criteria and applicable supplemental findings against
the exact synchronized SHA in the founder-delivered synchronization record.
Do not edit Grok's original criteria or declare independent acceptance on
Grok's behalf.

## Targeted MD-01 retest handoff — 2026-12-05

This dated section supersedes earlier runtime and Rules-count statements in
this handoff for the MD-01 candidate; prior Phase 2 results remain historical.

This handoff covers only the founder-authorized MD-01 correction. The current
local candidate is on `phase-2/core-marketplace`, based on
`fb0d1819ae8c39230fe214b94f2bf701dbffff7f`; the fix remains uncommitted and
unpushed. No shared candidate SHA has been created. Grok's original **NOT
ACCEPTED** determination remains in force pending independent retest.

### Defect and implementation

MD-01 (High), mapped by Grok to SEC-23, DEV-B5, and CPX-AC6, was caused by
complete application-generated listing payloads evaluating nested RV
compatibility/accommodation checks and location/public validation together on
the listing create path. The Rules evaluator exceeded its 1,000-expression
limit for the reported RV/land-with-location and accommodation-without-location
cases.

The correction preserves verified-host authorization, ownership, strict
type-specific public allowlists, core-field/pricing checks, coarse/private
location validation, and an atomic listing plus `listingPrivate` pair. Nested
RV compatibility, accommodation, and amenity checks remain enforced in the
private-create validation against the post-batch public listing. Update
validation remains in place. Exact coordinates and arrival instructions remain
private.

### Changed-file inventory

**Implementation and regression files (4):**

- `firestore.rules`
- `firestore.rules.test.js`
- `storage.rules.test.js`
- `unique-stays.test.js`

**Updated documentation (4):**

- `docs/PHASE2_FINAL_REPORT.md`
- `docs/PHASE2_GROK_QA_HANDOFF.md`
- `docs/RVNB_MASTER_DEVELOPMENT_PLAN.md`
- `docs/PHASE2_FINAL_ACCEPTANCE_RECONCILIATION.csv`

The CSV preserves all original criterion text and results. Its additive local
disposition for CPX-AC6 now records MD-01 as locally addressed and awaiting
Grok; the original independent PASS remains unchanged. The MD-01 report table
also records the SEC-23 / DEV-B5 / CPX-AC6 mapping. Do not treat either local
disposition as independent acceptance.

### Local evidence to reproduce

- `npm run test:rules` under Node `v22.23.5`: 106/106 passed. The test loads
  the actual form payload builder and exercises 20 combinations: five listing
  types, minimum and complete values, and with/without location. It verifies
  subsequent updates, unauthorized creation, malformed public fields, and
  guest privacy boundaries.
- A mutation-only Rules copy invokes 15 helpers with ten `true` predicates
  each on a complete cabin payload. The padded operation is denied with
  `maximum of 1000 expressions to evaluate`; the same unpadded complete payload
  passes. The emulator does not expose a reliable exact expression count.
- The Functions/Firestore distinction matters: this is Rules expression-limit
  evidence, not a document access-call count or billing-cost measurement. It
  does not certify any separate SEC-21 requirement.
- The actual form was used in a fresh `demo-rvnb-md01-browser` emulator project
  with a synthetic verified host. RV-space no-location creation and a later
  title edit succeeded. The first attempt used a stale pre-verification token
  and was denied; after logout/login, the refreshed verified token succeeded.
  Earlier isolated browser coverage created and edited all five types.
- No Maps key or external Maps request was used. Emulator mode intentionally
  disables map pin placement, so coordinate-bearing browser submission was
  not run. Coordinate-bearing and private/public separation cases pass in the
  Rules Emulator payload matrix.
- Full Node 22 regression: unit 127 passed/3 emulator-only skips; emulator
  39/39; Auth 1/1; Firestore Rules 106/106; Storage 8/8; Functions 27/27;
  demo launcher 8/8. Booking contention passed at N=2, 5, and 10. TypeScript
  passed; ESLint had 0 errors/25 warnings; synthetic-config production build
  passed (41 routes).

### Independent retest request

1. Reproduce the five-type, minimum/complete, location/no-location matrix using
   the application payload builder. Confirm the atomic public/private pair is
   required.
2. Verify that compatibility, accommodation, and amenity validation still
   rejects malformed values, while legitimate max-combination app payloads
   pass without create-then-edit.
3. Independently run the padding mutation and confirm the emulator reports
   the expression evaluation ceiling for the padded case, not an access-call
   limit. Do not infer a numeric expression count from this test.
4. Recheck ownership, verified-email requirements, public/private data
   isolation, location consistency, and existing listing-update restrictions.
5. Preserve every original criterion and Grok result; record a new independent
   status only after Grok's own retest.

No separate confirmed mandatory defect outside MD-01 was implemented. The
founder's persistent demo, external QA originals, and historical reports were
preserved. The branch-specific Vercel deployment gate remains intact. No
commit, push, deployment, production access, Maps request, spending, dependency
upgrade, or Phase 3 work was performed.

The verified recovery checkpoint is outside the repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-md01-recovery-20261205.zip`;
the adjacent `.sha256` file records its digest.

## Targeted trusted writer correction retest — 2026-12-06

Grok's independent 32/33 MD-02 result was traced to MD-A and AUD-TW-01:
typed listings could enter legacy validation after an invalid listingType
result, and stored power could be restored after an accommodation transition.
Grok also required MD-B's legacy 1,000-character nearby-attractions limit.

Local corrections:

1. `functions/listings.js` rejects null and unsupported `listingType` values,
   rejects removal of an existing typed listing type, and validates every
   resulting typed document with the complete type-specific validator.
   `nearbyAttractions` is capped at 1,000 in both typed and legacy paths.
2. The edit page has a real `buildListingEditPatch` helper. Its restore guard
   skips a field when `updates[field] === null`, so explicitly cleared power
   is not restored from raw legacy amenities.

Permanent regressions cover MD-A across all five types, invalid nested
accommodation/amenity/RV fields, hookups, dimensions and oversized text,
unchanged public/private/revision/receipt state on rejection, MD-B exact
1,000/oversized 1,001 boundaries, and RV/land transitions to cabin, host RV,
and mobile home. SW-01 is retained in the 33-case MD-02 matrix and is also
covered by the real edit-payload test. The current Functions suite is 41/41;
the complete existing Node 22 regression log reconciles to 328 passed,
6 intentionally skipped, and 0 failed (the prior 326-pass aggregate preceded
the two added Functions tests). The skips are three emulator-only unit tests
and three superseded typed-listing Rules tests, now covered by emulator and
trusted-callable suites respectively.

Browser limitation: the fresh browser session did not complete reliably due
to detached Next development HMR failures. The callable SW-01 matrix and real
edit-page payload-builder regression pass, but do not claim browser acceptance.
No Maps request was made.

Grok's independent SEC-24 closure and 305/305 denial result remain
unchanged. The original independent harnesses remain preserved. The
candidate is not reclassified as independently accepted.
Recovery archive:
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-targeted-trusted-writer-corrections-20261206.zip`;
the adjacent `.sha256` sidecar records the verified archive digest.

## Trusted listing writer retest handoff — 2026-12-05

This is an additive local handoff for the founder-authorized MD-02 / SEC-24
candidate. The original Grok evidence package, payloads, identifiers, and
historical findings were not edited. Current local Git baseline:
`phase-2/core-marketplace` at
`79aa91cf6ce0f0e031e9d1596386f8318adb3c60`; implementation is synchronized
in commit `8f4f102` and documentation in commit `85e78ec`.
Local results below are not Grok acceptance. Keep every original independent
status unchanged until Grok completes its own retest.

### Candidate contract and security boundaries

The supported version-1 write surface is `createListing`, `updateListing`,
and `updateListingPhotos`. A callable requires an authenticated user, a
verified-email claim, and a transactionally verified current host profile;
ownership is derived only from the caller UID. Requests reject unknown keys,
malformed nested values, unsupported listing types, and invalid photo
metadata. Functions errors are explicit, not generic internal errors.

Creation atomically creates the public listing, private companion, and
server-only operation receipt, and requires both listing documents to be
absent. Public/private orphans fail closed; an owner-matching orphan is not
overwritten. Updates check public and private ownership and allow only the
documented validated missing-private repair. Unsafe or ambiguous legacy data
is rejected, not silently discarded or migrated.

Operation receipts are keyed by SHA-256 of UID + NUL + operation ID. The
canonical digest recursively sorts object keys, preserves array order, and
hashes the canonical JSON payload. A receipt binds UID, operation, listing,
request digest, and original result; create-only semantics return the original
result on an identical retry and reject operation-ID reuse with different
input. Receipts are server-only and currently retained without automatic
expiry pending separate policy approval. Listing content updates use an
expected `writeRevision`; new records start at 1, validated legacy updates
start at 0, and stale revisions fail. Photo mutations use a separate expected
photo fingerprint and do not increment the content revision.

Rules deny direct public listing creation/content changes, all direct
`listingPrivate` mutations, receipt access, and listing deletion. Public
read behavior remains. Storage Rules and upload paths were not changed.
Photo metadata is committed through `updateListingPhotos`; the isolated
Storage Rules fixture now seeds trusted state and verifies direct client
metadata changes fail while upload and reference-safe cleanup still work.

### Required independent retest

Use the original harness and evidence as read-only inputs. Use only a fresh
Node 22 isolated `demo-rvnb-*` Auth/Firestore/Functions/Storage emulator
project; do not connect to, seed, reset, clean, or migrate the founder's
persistent demo. Run `npm run test:regression` first and review the local
results in `docs/PHASE2_FINAL_REPORT.md`.

1. **MD-01:** rerun all 30 original valid create cases through
   `createListing` v1. Preserve each original identifier, payload, expected
   result, all five listing types, and location variants.
2. **MD-02:** rerun all 33 valid cases through the trusted callable path:
   10 UPDRAW, 17 EDITFORM, and 6 additional retests. Preserve exact original
   case identifiers, values, transitions, and expected outcomes.
3. **Denials / SEC-24:** rerun all 305 original denial probes. Use verified,
   authorized synthetic hosts for malicious-payload validation probes.
   Keep authentication, verification, role, and ownership cases separate.
   Require the documented specific Functions or Rules error class for each
   mapped case and verify no partial public/private writes or receipt writes.
   Internal errors, timeouts, and Rules expression-limit failures do not count
   as successful denials.
4. **Direct-write mapping:** rerun client SDK creation, public/private content
   mutation, photo metadata, receipt access, and deletion attempts and require
   Rules denial. Adapt only the transport: valid listing workflows now use the
   v1 callables; direct-write probes still test the original bypass objective.
   Preserve public reads and unrelated booking, inventory, and Storage paths.
5. **Idempotency / concurrency / legacy:** cover identical and changed-payload
   retries, duplicate IDs, cross-user receipt isolation, stale revisions,
   competing listing edits, photo/listing races, atomic rollback, private
   orphans, mismatched companions, and only the explicit safe repair policy.
   Preserve unknown safe legacy data and reject unsafe/ambiguous records.
6. **Photos / bookings:** verify authorized upload, ownership/path validation,
   count and payload boundaries, ordering, removal, and cleanup. Confirm a
   listing price edit leaves existing booking snapshots, inventory, and
   reservations unchanged.
7. **Browser:** create and edit through the actual host UI in a fresh emulator
   browser session using a verified synthetic host. The completed local
   walkthrough created and reloaded an edited no-location listing. Emulator
   mode disabled manual Maps/geocoding integrations; no external Maps request
   was issued. Do not represent this as live Maps verification.

### Local evidence and boundaries

The adapted local Functions suite reports 39/39 passing tests, including
MD-01 30/30, MD-02 33/33, and 305/305 mapped denial probes. It also exercises
SEC-24, photo metadata, receipts, revisions, booking-snapshot preservation,
and booking contention at N=2, 5, and 10. TypeScript, ESLint, and a
synthetic-config build are separately recorded in the final report. The
original external harness remains unchanged; local adapted fixtures are in
`functions/functions-emulator.test.js`.

No independent acceptance is claimed. No production deployment, production
inventory/repair, Maps request, dependency upgrade, financial change, or Phase
3 implementation is authorized. Any production release still requires
separate approval for least-privilege Functions identity, App Check, abuse and
cost controls, privacy audit/migration, release sequencing, and smoke checks.
The verified recovery checkpoint is outside the repository at
`C:\Users\Betin\.copilot\session-state\9f3b8441-d57b-457c-b957-4e458be81d3f\files\rvnb-trusted-listing-writer-recovery-20261205.zip`;
the adjacent `.sha256` file records its digest.
