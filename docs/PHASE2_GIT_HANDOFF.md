# RVNB Phase 2 Git Synchronization Handoff

## Repository state

- Repository: `Beto956/rvnb`
- Branch: `phase-2/core-marketplace`
- HEAD/base: `80f5e62180718857edb92f5632efaec113d8ad53`
- Remote: `origin` → `https://github.com/Beto956/rvnb.git`
- State at final review: uncommitted worktree; nothing staged; no deleted files.
- The proposed baseline is this worktree after founder-authorized
  synchronization. No candidate commit SHA exists.

The review found 61 modified tracked files and 51 untracked deliverable/source
files. They are classified below by purpose. The commands later in this
document are proposals only; no file was staged, committed, or pushed.

## Vercel branch deployment gate

- Added root `vercel.json` with the narrowly scoped rule
  `"phase-2/core-marketplace": false`. No prior Vercel configuration file was
  present to overwrite.
- The repository has no `.vercel/project.json` or other repository-level
  deployment branch patterns. The Next.js app markers (`package.json`,
  `next.config.ts`, and `src/`) are at the repository root, so `.` is the
  expected Vercel project root.
- The founder confirmed the Vercel project is `rvnb`, connected to
  `Beto956/rvnb`, with Root Directory `./`, production branch `main`, and
  Preview enabled for all unassigned Git branches. No custom environments or
  conflicting branch-specific overrides were visible; Ignored Build Step is
  Automatic and there are no deploy hooks. No dashboard settings were changed.
- With the confirmed root and dashboard settings, the exact branch rule safely
  prevents automatic deployment of `phase-2/core-marketplace`. The gate is
  cleared for the authorized initial push.
- Vercel's [Git configuration documentation](https://vercel.com/docs/project-configuration/git-configuration)
  says unspecified branches remain deployment-enabled and that an overlapping
  matching `true` rule can enable deployment. The exact branch rule therefore
  preserves the default for `main` and other unmatched branches. The
  [`vercel.json` documentation](https://vercel.com/docs/project-configuration/vercel-json)
  requires the file to be in the project root.
- The config must be included in the first pushed commit for the new branch.
  The rule's effect on that initial push is supported by Vercel's documented
  commit-based configuration behavior. Deployment status will be checked after
  synchronization; no deployment is authorized.

## File classification

### Repository, emulator, and documentation controls

- `.gitignore` — protect local environment, emulator export, dependency,
  generated build, and debug-log data.
- `vercel.json` — disable automatic Vercel deployments only for
  `phase-2/core-marketplace`.
- `AGENTS.md` — Next.js-generated managed guidance; the installed CLI
  recreates this file, so keep it with the worktree.
- `README.md` — local demo startup, safety, privacy-marker migration, and
  founder walkthrough.
- `docs/RVNB_MASTER_DEVELOPMENT_PLAN.md` — authoritative Phase 2 roadmap,
  milestone reconciliation, limitations, and readiness record.
- `docs/PHASE2_GROK_QA_HANDOFF.md` — independent QA baseline and procedures.
- `docs/PHASE2_GIT_HANDOFF.md` — this file; inventory and proposed sync commands.
- `firebase.json`, `firebase.demo.json` — emulator/functions/rules wiring and
  a non-secret local demo template.
- `firestore.indexes.json` — required marker-aware query indexes.
- `next.config.ts` — local demo security headers/configuration.
- `package.json` — test and demo scripts; no dependency upgrade.
- `functions/package.json`, `functions/package-lock.json` — Functions runtime
  and reproducible dependency lock.
- `scripts/demo.cjs` — isolated demo lifecycle, snapshot, and fail-closed
  environment handling.

### Firebase privacy, trusted services, and application data access

- `firestore.rules` — public/private listing location boundaries, participant
  access, trusted mutation restrictions, and role enforcement.
- `functions/demo-data.js` — synthetic seed/cleanup contract and guarded local
  privacy-marker migration; generates transient local seed credentials.
- `functions/index.js`, `functions/inventory.js`, `functions/messaging.js`,
  `functions/notifications.js`, `functions/pricing-estimate.d.ts`,
  `functions/pricing-estimate.js`, `functions/prospective-host-inquiries.js`,
  `functions/request-spot.js` — trusted Functions and domain validation.
- `src/lib/auth-context.tsx`, `src/lib/firebase.ts` — auth/session and emulator
  initialization.
- `src/lib/booking-approval.ts`, `src/lib/inventory.ts`,
  `src/lib/messaging.ts`, `src/lib/pricing-estimate.ts`,
  `src/lib/prospective-host-inquiry.ts`, `src/lib/request-spot.ts` — client
  callable adapters and typed workflow contracts.
- `src/lib/location-privacy.ts`, `src/lib/listing-types.ts`,
  `src/lib/my-requests.ts`, `src/lib/owner-dashboard.ts` — privacy-safe
  location, listing compatibility, traveler request, and owner data models.
- `src/app/api/geocode/route.ts` — demo no-key/geocoding boundary.
- `src/app/components/HostLocationPicker.tsx`,
  `src/app/components/ListingsMap.tsx`,
  `src/app/components/ListingsMapPanel.tsx`,
  `src/app/listings/map/page.tsx` — coarse public map and no-key fallback.
- `src/app/owner/components/ModerationSection.tsx` — owner-only review and
  moderation presentation.

### Marketplace, account, traveler, host, and information UI

- `src/app/account/account.module.css`,
  `src/app/account/components/AccountTripsPanel.tsx`,
  `src/app/account/page.tsx`,
  `src/app/account/requests/workspace.module.css`,
  `src/app/account/requests/workspace.tsx`,
  `src/app/account/components/BookingAccessInstructions.tsx`,
  `src/app/account/components/EmailVerificationNotice.module.css`,
  `src/app/account/components/EmailVerificationNotice.tsx`,
  `src/app/account/messages/page.module.css`,
  `src/app/account/messages/page.tsx` — account, trips, private arrival,
  verification, requests, and messaging.
- `src/app/components/HostBookingRequestsPanel.tsx`,
  `src/app/components/HostListingForm.tsx`,
  `src/app/components/HostListingsPanel.tsx`,
  `src/app/components/ListingsResults.tsx`,
  `src/app/components/authnav.tsx`,
  `src/app/components/featuredlistingspreview.tsx`,
  `src/app/components/hostDashboardUtils.ts`,
  `src/app/components/InfoPageShell.module.css`,
  `src/app/components/InfoPageShell.tsx`,
  `src/app/components/NotificationCenter.module.css`,
  `src/app/components/NotificationCenter.tsx` — shared marketplace, host,
  navigation, informational, and notification components.
- `src/app/host/calendar/page.tsx`,
  `src/app/host/listings/[id]/edit/page.tsx`,
  `src/app/host/listings/new/page.tsx`,
  `src/app/host/listings/[id]/availability/availability.module.css`,
  `src/app/host/listings/[id]/availability/page.tsx`,
  `src/app/host/opportunities/page.tsx`,
  `src/app/host/page.tsx`,
  `src/app/host-inquiry/HostInquiryForm.tsx`,
  `src/app/host-inquiry/page.module.css`,
  `src/app/host-inquiry/page.tsx` — host management, inventory, inquiry, and
  paused Growth-related calls to action.
- `src/app/listings/[id]/bookingpaneltemp.tsx`,
  `src/app/listings/[id]/page.tsx`,
  `src/app/listings/page.tsx`,
  `src/app/search/page.module.css`,
  `src/app/search/page.tsx`,
  `src/app/unique-stays/workspace.tsx`,
  `src/app/request-spot/details/detailspagecontent.tsx`,
  `src/app/request-spot/page.tsx`,
  `src/app/request-spot/respond/page.tsx`,
  `src/app/requests/page.tsx` — listing detail, search, Unique Stays, inquiry,
  and public Request a Spot workflows.
- `src/app/login/page.tsx`, `src/app/signup/page.tsx`,
  `src/app/members/[userId]/page.tsx`,
  `src/app/layout.tsx`, `src/app/globals.css`,
  `src/app/page.module.css`, `src/app/page.tsx` — auth, profiles, global/demo
  presentation, and homepage navigation.
- `src/app/about/page.tsx`, `src/app/contact/page.tsx`,
  `src/app/faq/page.tsx`, `src/app/privacy/page.tsx`,
  `src/app/terms/page.tsx` — public informational and policy-stage pages.

### Focused test coverage

- Root: `auth-emulator.test.js`, `booking-cancellation-ui.test.js`,
  `firestore.rules.test.js`, `info-pages.test.js`, `listing-photos.test.js`,
  `listing-ratings.test.js`, `navigation-entrypoints.test.js`,
  `owner-dashboard.test.js`, `pricing-estimate.test.js`,
  `rv-compatibility.test.js`, `storage.rules.test.js`,
  `unique-stays.test.js`.
- Functions/demo: `functions/demo-data.test.js`,
  `functions/functions-emulator.test.js`, `scripts/demo.test.cjs`.

The handoff does not include `.env.local`, any `.env*` file, local emulator
exports (`.firebase-demo`), local demo account passwords, dependency folders,
debug logs, build outputs, temporary test output, or recovery archives.
`.firebase-demo/`, `.env*`, `functions/node_modules/`, and debug logs were
verified ignored. The synthetic seed now creates a random password at first
initialization and prints it only in the local seed terminal; the populated
snapshot was not reseeded. `firebase.demo.json` contains emulator settings, not
credentials.

## Proposed commit structure

After founder authorization, use two reviewable commits:

1. `feat: complete Phase 2 marketplace workflows and privacy boundaries`
   — application, Firebase, Functions, emulator/demo configuration, and tests.
2. `docs: finalize Phase 2 verification and QA handoff`
   — README, authoritative plan, QA/Git handoffs, and generated `AGENTS.md`.

### Commit 1 staging command

Run from the repository root only after reviewing `git status --short`:

```powershell
git add -- .gitignore firebase.demo.json firebase.json firestore.indexes.json firestore.rules next.config.ts package.json vercel.json
git add -- auth-emulator.test.js booking-cancellation-ui.test.js firestore.rules.test.js info-pages.test.js listing-photos.test.js listing-ratings.test.js navigation-entrypoints.test.js owner-dashboard.test.js pricing-estimate.test.js rv-compatibility.test.js storage.rules.test.js unique-stays.test.js
git add -- functions/demo-data.js functions/demo-data.test.js functions/functions-emulator.test.js functions/index.js functions/inventory.js functions/messaging.js functions/notifications.js functions/package-lock.json functions/package.json functions/pricing-estimate.d.ts functions/pricing-estimate.js functions/prospective-host-inquiries.js functions/request-spot.js
git add -- scripts/demo.cjs scripts/demo.test.cjs
git add -- src/app/account/account.module.css src/app/account/components/AccountTripsPanel.tsx src/app/account/components/BookingAccessInstructions.tsx src/app/account/components/EmailVerificationNotice.module.css src/app/account/components/EmailVerificationNotice.tsx src/app/account/messages/page.module.css src/app/account/messages/page.tsx src/app/account/page.tsx src/app/account/requests/workspace.module.css src/app/account/requests/workspace.tsx src/app/about/page.tsx src/app/api/geocode/route.ts src/app/components/HostBookingRequestsPanel.tsx src/app/components/HostListingForm.tsx src/app/components/HostListingsPanel.tsx src/app/components/HostLocationPicker.tsx src/app/components/InfoPageShell.module.css src/app/components/InfoPageShell.tsx src/app/components/ListingsMap.tsx src/app/components/ListingsMapPanel.tsx src/app/components/ListingsResults.tsx src/app/components/NotificationCenter.module.css src/app/components/NotificationCenter.tsx src/app/components/authnav.tsx src/app/components/featuredlistingspreview.tsx src/app/components/hostDashboardUtils.ts src/app/contact/page.tsx src/app/faq/page.tsx src/app/globals.css src/app/host-inquiry/HostInquiryForm.tsx src/app/host-inquiry/page.module.css src/app/host-inquiry/page.tsx src/app/host/calendar/page.tsx 'src/app/host/listings/[id]/availability/availability.module.css' 'src/app/host/listings/[id]/availability/page.tsx' 'src/app/host/listings/[id]/edit/page.tsx' src/app/host/listings/new/page.tsx src/app/host/opportunities/page.tsx src/app/host/page.tsx src/app/layout.tsx 'src/app/listings/[id]/bookingpaneltemp.tsx' 'src/app/listings/[id]/page.tsx' src/app/listings/map/page.tsx src/app/listings/page.tsx src/app/login/page.tsx 'src/app/members/[userId]/page.tsx' src/app/owner/components/ModerationSection.tsx src/app/page.module.css src/app/page.tsx src/app/privacy/page.tsx src/app/request-spot/details/detailspagecontent.tsx src/app/request-spot/page.tsx src/app/request-spot/respond/page.tsx src/app/requests/page.tsx src/app/search/page.module.css src/app/search/page.tsx src/app/signup/page.tsx src/app/terms/page.tsx src/app/unique-stays/workspace.tsx
git add -- src/lib/auth-context.tsx src/lib/booking-approval.ts src/lib/firebase.ts src/lib/inventory.ts src/lib/listing-types.ts src/lib/location-privacy.ts src/lib/messaging.ts src/lib/my-requests.ts src/lib/owner-dashboard.ts src/lib/pricing-estimate.ts src/lib/prospective-host-inquiry.ts src/lib/request-spot.ts src/lib/rv-compatibility.ts
git diff --cached --check
git diff --cached --stat
git status --short
git commit -m "feat: complete Phase 2 marketplace workflows and privacy boundaries" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
```

### Commit 2 staging and synchronization commands

```powershell
git add -- AGENTS.md README.md docs/RVNB_MASTER_DEVELOPMENT_PLAN.md docs/PHASE2_GROK_QA_HANDOFF.md docs/PHASE2_GIT_HANDOFF.md
git diff --cached --check
git diff --cached --stat
git status --short
git commit -m "docs: finalize Phase 2 verification and QA handoff" -m "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"
git push -u origin phase-2/core-marketplace
```

Do not run these commands until the founder authorizes synchronization. Recheck
the current worktree and staged diff at that time; do not stage new or unrelated
files merely because they share one of these directories.
