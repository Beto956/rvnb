This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Local Firebase demo emulators (development only)

You can run the app against local Firebase emulators (Auth, Firestore, Storage)
so signed-in flows can be tested without touching production data.

**Start the persistent demonstration** (PowerShell, from this repository):

```powershell
Set-Location C:\Users\Betin\rvnb
npm run demo:start
```

This single command starts Auth (9099), Firestore (8080), Storage (9199),
Functions (5001), and Next.js (3000), bound to `127.0.0.1`. It refuses occupied
ports rather than silently switching to 3001 or reusing another environment.
It overrides Firebase configuration with synthetic values and fixed project
`demo-rvnb-local`, clears inherited service-account/token configuration, and
disables both Maps keys. Maps loaders and external geocoding are explicitly
disabled in demo mode. Every page displays **RVNB DEMO — Synthetic Data**.
Demo responses also use a local-only Content Security Policy that blocks
external scripts and service connections, including production Firebase APIs.
The Firebase CLI's unqualified project default is also `demo-rvnb-local`;
non-demo operations must specify an explicit project and require separate
authorization.

For a fresh clone or an isolated local run, set `RVNB_DEMO_PROJECT_ID` to a
unique `demo-`-prefixed ID before running `demo:start`, `demo:seed`, or
`demo:export`. The launcher stores alternate-project snapshots in a separate
`.firebase-demo-demo-<project-id>` directory, never in the founder's default
`.firebase-demo` snapshot. The value is restricted to a safe demo-prefixed ID,
must match the seed command's project, and Firebase credentials are rejected.

Do not use plain `npm run dev`, `npm start`, or a production build for founder
inspection: the unchanged `.env.local` contains non-demo configuration.
The demo launcher overrides it without modifying it. Demo mode rejects
non-development builds and non-`demo-` Firebase project IDs; unavailable
emulators cause local service failures, never a production fallback.

### Persistence and stopping

The launcher automatically imports `.firebase-demo` when an export exists.
Auth accounts, Firestore records (including bookings/private snapshots), and
Storage objects are exported there every 60 seconds. Firebase also has
export-on-exit configured. The directory is local-only and Git-ignored.
Functions code is loaded from the current worktree, not from an export.

Before stopping or restarting, save a current snapshot from a second terminal:

```powershell
npm run demo:export
```

Wait for the snapshot success message, then stop the startup terminal with
`Ctrl+C`. Restart with `npm run demo:start` and **do not reseed**.
Explicit export is important on Windows or before terminating a background
process: forced termination/power loss can lose changes since the last
successful snapshot, and export-on-exit cannot guarantee recovery then.
Do not delete `.firebase-demo` or run cleanup during founder inspection.

**First initialization only**, if no snapshot exists, populate the synthetic
demo marketplace from a second terminal after the emulators are ready:

```bash
npm run demo:seed
npm run demo:export
```

The seed creates fictional users, listings, inventory, Request a Spot records,
and private prospective-host inquiries. It prints local-only test account
details to that terminal. Do not use real contact details, real property data,
or real photos in the demo.

### Synthetic listing privacy marker

Current seeds create public listings with `publicPrivacyVersion: 1` and keep
exact coordinates and arrival details in host-private records. An older
synthetic snapshot can be upgraded without reseeding with
`npm run demo:privacy-migrate`. This command is limited to the fixed local demo
project; it verifies all ten expected public/private listing pairs and changes
only the privacy marker. It fails closed if the data does not match that
synthetic contract. The current founder snapshot has already been migrated.
Export after any migration with `npm run demo:export`.

### Founder walkthrough

The persistent local snapshot is populated for the current walkthrough. Do not
reseed or clean it just to start the app:

```powershell
npm run demo:start
```

Open [http://localhost:3000](http://localhost:3000). Confirm the startup notice
says the active project is `demo-rvnb-local`; if it does not, stop and check the
environment before signing in. The app only enables emulator mode on localhost
with a `demo-` project ID and fails closed rather than falling back to
production. Do not use production credentials, real personal information,
property data, gate codes, or live Maps configuration in this walkthrough.

The homepage deliberately previews **three** featured fictional listings.
[/listings](http://localhost:3000/listings) shows all **ten**, with **ten**
coordinate-bearing spots and **zero** active filters. "Mapped" describes saved
approximate coordinates; no live Google map is loaded. State/budget/hookup
filters can reduce the visible result count.

The previous in-memory emulator had already stopped without an export when
the founder discrepancy was investigated. Its original booking could not be
recovered. With founder authorization, all 30 approved fictional records
(10 listings, 10 requests, 10 private prospective-host inquiries), 10 inventory
records, 10 private listing documents, public request projections, and 31
synthetic Auth accounts/profiles were recreated. A **new** approved booking,
`demo-founder-replacement-booking-01`, links traveler 01 and host 01 to listing
01 for January 3-6, 2027; it is not the recovered original booking.

Use these synthetic accounts:

| Role | Email |
|---|---|
| Traveler | `rvnb-demo-traveler-01@example.test` |
| Host | `rvnb-demo-host-01@example.test` |
| Owner review queue | `rvnb-demo-owner-00@example.test` |

On first initialization, `npm run demo:seed` prints a randomly generated,
local-only shared password in the startup terminal. Existing snapshot account
passwords are not stored in this repository. Do not reseed or reset the
populated snapshot to recover credentials; request an authorized local
credential reset if needed. Do not send real messages or enter real contact
information, and never copy demo passwords into source control.

| Scenario | Pages / actions | Expected result |
|---|---|---|
| Browse and compare stays | `/search` → open a listing such as `/listings/demo-listing-01` | Search filters the synthetic inventory; detail shows known-charge estimates, the refundable deposit separately, variable electricity as unpriced, RV-fit declarations, and approximate public location. No payment is collected. |
| Host listing and availability | Sign in as Host → `/host` → manage a listing or inspect its calendar | Hosts can create/edit listing details and inspect availability. Use a newly created synthetic listing if you want to save changes; avoid editing seeded records when preserving the baseline matters. |
| Booking lifecycle | Sign in as Traveler → request available dates on a listing → sign in as Host and approve or decline from `/host` → return to Traveler `/account` | Pending inquiries do not reserve dates. Approval reserves inventory and shows the private arrival section only to approved participants; decline does not reserve dates. Cancellation releases the reservation. All totals remain estimates; no charge or refund occurs. |
| Request a Spot | Traveler `/request-spot` → Host `/host/opportunities` → Traveler `/account/requests` | The request and linked host response remain participant-scoped. Accepting a response creates a pending booking inquiry; it is not an approved reservation. |
| Messaging and notifications | Open `/account/messages` from a booking or linked request; use the notification control in the header | Participants can read their conversation and see in-app event notifications. Email/SMS delivery is not part of this demo. |
| Prospective host | Submit fictional details at `/host-inquiry`; review as Owner at `/owner` | The inquiry is private and owner-reviewable, separate from the paused Host Growth intake. No funding, legal, or eligibility promise is implied. |

Public maps use approximate locations. Do not open manual-pin controls or
configure a Google Maps key during this no-external-API walkthrough. Saved
changes persist through the snapshot/import workflow above; avoid the cleanup
command below while preserving the populated founder demo.

To remove only the deterministic demo records and synthetic accounts, run:

```bash
npm run demo:clean
```

Cleanup is intended for an isolated demo emulator. It refuses to delete records
that do not match the demo ownership markers and expected IDs. Do not run it
against an emulator containing other local test data.

**Stop the demo environment:** run `npm run demo:export` successfully, then
press `Ctrl+C` in the startup terminal. Do not switch to production settings
as part of the founder demonstration.

The final local verification and independent-QA limitations are recorded in
[`docs/RVNB_MASTER_DEVELOPMENT_PLAN.md`](./docs/RVNB_MASTER_DEVELOPMENT_PLAN.md),
[`docs/PHASE2_GROK_QA_HANDOFF.md`](./docs/PHASE2_GROK_QA_HANDOFF.md), and
[`docs/PHASE2_GIT_HANDOFF.md`](./docs/PHASE2_GIT_HANDOFF.md).

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Transport intake

`/transport` is an early-access information and intake hub, not an operational
transport marketplace. `/transport/request` collects private requests;
`/transport/provider` collects private provider registrations. The interest form
records general interest separately. All submissions require sign-in.

- Existing collections remain `transportRequests`, `transportProviders`, and
  `transportInterest`; no schema, rules, index, or access changes are introduced.
  Current rules allow owner creation/get only, with no public/cross-user reads,
  client lists, updates, or deletes. Provider declarations are not verified.
- There is no request board, provider directory, automated matching, quotation,
  scheduling, messaging, tracking, payment, transport review, or booking workflow.
  No staff notification is implemented. Authorized operations would need
  appropriately scoped Firebase/Google Cloud IAM access or a separately designed
  server-side staff workflow; no administrator privileges are added to clients.
- Request drafts are retained in browser session storage while editing and across
  sign-in. Provider drafts use the existing session-storage flow. Inputs remain
  editable after a failed write. Successful writes clear drafts without turning
  a storage-cleanup failure into a failed-submission message.
- Synchronous guards prevent double-click/concurrent writes and repeat submissions
  from the mounted success state. These are not durable server idempotency keys:
  reloads, other tabs, or ambiguous network outcomes can still cause duplicates.
- Request length is currently required and approximate (feet); weight is optional
  (pounds), with legacy omission normalized to zero. Height, width, explicit
  known/estimated status, and structured hitch details are not collected. Do not
  invent values. Adding unknown-length support or these fields requires coordinated
  schema/rules/downstream design, not only UI controls.

Validate with `node --test transport.test.js`, TypeScript, changed-file ESLint,
and `npm run build`. Focused privacy tests:
`npx firebase emulators:exec --only firestore --project demo-rvnb-rules-test "node --test --test-name-pattern=transport firestore.rules.test.js"`.
Use demo fixtures/emulators for writes, never production submissions.

## My Requests

Every signed-in member (including hosts) can use `/account/requests`. The account
dashboard shows the three most recent requests with a View all link. The existing
`/requests` route remains the host-only open-request board; booking inquiries stay
in Trips. Public member profiles never include private requests or responses.

- Selection is shareable through `/account/requests?requestId=DOCUMENT_ID`.
  Mobile shows either the list or a full-width response panel with Back to requests.
- Requests are queried with `requesterId == currentUser.uid`. All owned documents
  are loaded (no truncated totals); filters and location search operate on that
  complete result. Request ordering is local so legacy documents without
  `createdAt` are not silently excluded. Refresh reloads requests and counts.
- Response counts use owner-and-request-scoped Firestore aggregate queries.
  Selected responses use the same constraints. Counts are response totals, not
  unread counts; responses are not reservations. Data is a snapshot, not a live
  listener.
- Response normalization follows the current and original response writers:
  `cityLocation`, `stateRegion`, `rvSpotsCount`/`rvSpotsOffered` (including `5+`),
  `powerOption`, and explicit amenity booleans. Missing values are omitted or
  shown as unknown. Generic older opportunities without verified request/owner
  linkage are intentionally not matched by city or exposed as linked responses.
- Native disclosures expand host details. Only a valid host-provided email enables
  `mailto:` links. Public-profile lookup failures never block authorized responses.
- Continuing `/request-spot?requestId=DOCUMENT_ID` loads an owned editable draft.
  Saving rechecks owner/status in a transaction and updates the same document;
  finalized requests cannot be edited. Finalization still writes contact information
  only to `spotRequestPrivate`, not the host-visible projection.

### Validation and deployment

Run `npx tsc --noEmit`, ESLint on changed source files, `npm run build`, and
`npm run test:rules`. The rules script uses only the `demo-rvnb-rules-test`
emulator project. Never point rules tests at a production project.
Storage rules tests use a separate script, `npm run test:rules:storage`, which
targets the `demo-rvnb-listing-photos` emulator project. Each suite's project
must match the `projectId` hardcoded in its test file: the Storage rules read
listing documents cross-service via `firestore.get()`, and the Storage emulator
resolves those reads in its startup project's namespace — a mismatch makes the
seeded listings invisible and every owner upload fail with `storage/unauthorized`.

Deployment order (not performed automatically):

1. Deploy [Firestore indexes](firestore.indexes.json) and wait for the
   `hostOpportunities(requesterId, requestId)` index to become ready.
2. Deploy [Firestore rules](firestore.rules), including owner-scoped `spotRequests`
   list permission. No other read boundaries are broadened.
3. Release the application after both dependencies are ready.

At high account volumes, replace full owner reads and per-request aggregate counts
with coordinated pagination/server totals before imposing any client-side limits.
No lifecycle, payment, messaging, notification, or booking-conversion behavior is
introduced by this feature.

## Listing ratings and map indicators

The listing-detail header and Ratings & reviews section share one server-confirmed
query for this listing's published `traveler_to_host` reviews. The average and count
include the complete query result, not just the latest 20 reviews displayed below.
Loading, failures with retry, and a genuine empty result are separate states.
Existing completed-stay review eligibility and write rules are unchanged.

Public Listings cards batch up to 30 listing IDs per query, with two batches in
flight per result set. Each query reads at most 501 matching published traveler
reviews: 500 plus an overflow sentinel. Only complete batches are summarized.
An overflowing batch displays **Ratings unavailable**, never a partial average
or a false **No reviews yet**. For higher review volumes, deploy trusted
per-listing backend rollups before replacing this bounded fallback. Firestore's
client aggregate queries do not group averages by listing ID; using them per card
would introduce the per-card query fan-out this implementation avoids.

Only finite numeric `lat` / `lng` values in geographic range are accepted; zero
is valid. These are the formats written by the existing listing form. A saved pin
is host-selected, not verified. Listings cards have separate, keyboard-accessible
listing links and View on map buttons, which focus the full-width map and open
the corresponding existing pin preview. No new location fields are exposed.

### Validation and release dependency

- Run `node --test listing-ratings.test.js listing-photos.test.js` for mocked
  rating, coordinate, map, card, detail, and photo regressions.
- For actual query permissions, run
  `npx firebase emulators:exec --only firestore --project demo-rvnb-rules-test "node --test --test-concurrency=1 listing-ratings.test.js firestore.rules.test.js"`.
  Without an emulator, the one query-permissions test is explicitly skipped.
- Before an approved application release, deploy the narrow
  `reviews(listingId, direction, status)` index in
  [firestore.indexes.json](firestore.indexes.json), alongside the existing detail
  index with `createdAt DESC`, and wait for readiness. No new rules or review-write
  permissions are required. Nothing here automatically deploys.

Search, featured previews, and member/account rating widgets are outside this
Listings-card addition. In particular, existing member/account summaries that
use recent-review subsets are not changed by this listing-specific implementation.

## Unique Stays

`/unique-stays` discovers stationary host-provided RVs, mobile homes, and cabins
in the existing listing system. Shared host controls, declared amenities,
listing-specific ratings, photos, maps, and typed guest inquiries are documented
in [Unique Stays](docs/unique-stays.md), including canonical values, legacy
compatibility, nightly-only estimates, tests, limitations, and rules-first
release prerequisites. Weekly/monthly totals require host confirmation; no
payments or automatic reservations are introduced.
