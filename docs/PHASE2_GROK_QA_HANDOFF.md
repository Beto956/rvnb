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
