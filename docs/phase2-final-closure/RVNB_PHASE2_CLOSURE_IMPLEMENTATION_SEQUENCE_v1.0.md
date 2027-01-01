# RVNB — Phase 2 Closure Implementation Sequence v1.0

- **Deliverable:** 5 of the Phase 2 Final Closure Package (owner: Developer)
- **Baseline:** `83948d80084b56dcf96470dfeaa6f6f93ea27993` (branch `phase-2/core-marketplace`)
- **Author:** RVNB Developer, read-only. No tests, emulators, source edits or commits were made for this document.
- **Status:** **RECOMMENDATION ONLY. Nothing here is implemented, waived or approved.** All decisions belong to Beto.

### Inputs (read only)

| Input | sha256 |
|---|---|
| Sage `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv` (48 tasks) | `22098473c6c3aac87db49b180ecfa132259df659c39e2d0a15abb8ae4c2a96e6` (SHA256SUMS OK) |
| Sage `RVNB_PHASE2_FOUNDER_DECISION_REGISTER_v1.0.md` (FD-P2-01..17) | `5dcd4d5bc122213ac6a4454a44314d598ed31b8a8e597727001aadd70f0963e3` (OK) |
| Sage `RVNB_PHASE2_FINAL_CLOSURE_PACKAGE_v1.0.md` | `ddb7a75484b327c62d76cd78061d6b2b0ce6af38b312d5e9da56a42482e22ef4` (OK) |
| Sage `RVNB_PHASE3_TRANSITION_CHECKLIST_v1.0.md` | `77ad4080a064cab716a72414b2f101458934a8a2a16308e677982eec2e295cf9` (OK) |
| Reviewer CPX replacement proposal | `890aeb1adb78077b62ab576f5a4e28e5308bf01e1b563920728a49af87dcbc15` (OK) |
| Reviewer CP-02 task rows | `0b18d9cca91cd04610566957f469a0e9231ca4cbd53ab95f2f310c8f1ff00a7c` (OK) |
| Developer file map .md / .csv | `82bb9b04…5d3d` / `c9434375…14c6` |
| Developer browser walkthrough | `d4b229b8…1e1c0` |

Task IDs are Sage's CP IDs. Older IDs appear only as aliases. **ID mapping note:** in the register, `CP-01-01` = GROK-101 / AUD-FA-01 (DEV-A14) and `CP-01-02` = GROK-102 / AUD-FA-02 (DEV-A8). The dispatch note for this deliverable swapped the two; this document follows the register (section 7, D1).

---

## 1. Scope and rules

1. Baseline is `83948d8`. Work happens in **one coordinated VS Code implementation cycle** on a single closure branch off `83948d8`, followed by **targeted verification** (section 5), then **final acceptance** (`CP-07-08`, Beto).
2. No Phase 3 work. No deploys, no data migrations or backfills, and no index deploys without Beto's written approval.
3. Nothing in this sequence is implemented. Every grouping, size and criterion is a recommendation.
4. Each source file is changed in exactly one milestone (section 4), so VS Code edits each file once.
5. Founder-gated work is not started until the gating decision is recorded. Ungated work can start immediately.
6. Emulator runs use an explicit `demo-…` project id, never `demo-rvnb-local` or production, and never port 3000. No production Firebase access.

---

## 2. Step 0 — founder decisions that gate code

| Decision | Gates | Effect on code |
|---|---|---|
| **FD-P2-08** legacy/malformed typeless booking approval (GROK-103 / P2-S3) | `CP-03-04` | Fail-closed (recommended) vs legacy allowance decides the `assertBookingTypeCompatible` change. |
| **FD-P2-02** role capability matrix and unverified client writes (GROK-002) | `CP-02-03`; informs `CP-02-01`, `CP-02-02`, `CP-02-05` (isHost verification part) | Decides whether `emailVerified()` is added to any of the 16 signed-in-only client-writable paths, and whether `isHost()` requires verification. |
| **FD-P2-03** self-selected host role (P2-AUTH-13/14/19, GROK-001) | `CP-02-06`; may add code to `CP-02-05` | If host granting must be server-authored, `firestore.rules:758-777`, `src/app/signup/page.tsx` and `HostGuard.tsx` change in the rules milestone. |
| **FD-P2-01** CPX supersession (CPX-AC2/4/5) | `CP-02-11`, `CP-02-12`, `CP-02-13` (and release item `CP-02-14`) | If approved, the replacement guard suite is added (M8). If rejected, CPX-AC2/4/5 stay blocked. |
| **FD-P2-06** cancellation policy text and snapshot (SAGE-G3) | `CP-03-03` | Needs approved, legally reviewed text before UI and snapshot code. |
| **FD-P2-07** Request a Spot caps incl. extra RVs (P2-REL-09, WT-D4) | `CP-05-05`, `CP-01-07` | Sets the extra-RV cap (10 vs 20) and other caps the UI and server enforce. |
| **FD-P2-14** P2-S5 and legacy normalization H1–H14 | `CP-01-09` (release condition) | Any backfill, including a `lastMessageAt` backfill for legacy conversations, is a migration and needs this approval. `CP-01-01` itself does **not** need a backfill if the UI fallback is used. |
| FD-P2-04, FD-P2-05 | `CP-03-01` | Docs/decision only. |
| FD-P2-09, FD-P2-10, FD-P2-11, FD-P2-16 | `CP-03-05`, `CP-03-07`, `CP-04-02`, `CP-05-04` | Supersession/deferral decisions; code only if the founder chooses implementation. |
| FD-P2-12 | `CP-04-04` | Run-book content. |
| FD-P2-13 | `CP-05-01`, `CP-05-02` | Deploy plan approval; no deploy in this cycle. |
| FD-P2-15 | `CP-05-03` | Legal text and claims. |
| FD-P2-17 | `CP-07-07` | Scoped Maps key or deferral. |

**Can start regardless of decisions:** `CP-01-01`, `CP-01-02`, `CP-01-03`, `CP-01-04`, `CP-01-05`, `CP-01-06`, `CP-03-02`, `CP-03-06`, and the ungated parts of `CP-01-08` (GROK-104, GROK-106, P2-S1, P2-S2, P2-S4, GROK-003..008 where they are code). `CP-02-05`'s profile-field bounds can start; its `isHost()` verification part waits for FD-P2-02.

**Backfill note:** no FD-P2 entry names a `lastMessageAt` backfill specifically. It falls under FD-P2-14 (legacy normalization H1–H14, which includes H7). The recommended `CP-01-01` fix is a UI fallback with no migration.

---

## 3. Milestones (dependency-ordered)

Common completion commands for every code milestone, on Node 22 (v22.23.5):

```
npm run test:regression
npx tsc --noEmit
npm run lint
npm run build        # synthetic env, e.g. NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-rvnb-qa-dev and placeholder public Firebase keys
```

Common expectations: regression exit 0, **at least 352 tests, 0 failed**, skip count **6** unless a change is justified in writing; `tsc` exit 0; lint **0 errors and no more than 25 warnings**; build exit 0. If FD-P2-01 is approved, the CPX guard (M8) runs inside `npm run test:regression` and must not be skipped, so it adds to the test count without adding skips.

Browser steps refer to `/workspace/dev-qa-logs/83948d8/dev-p2-ui-walkthrough-83948d8.md`.

### M1 — Booking lifecycle server
- **Tasks:** `CP-01-05` (RES-AC2), `CP-03-04` (GROK-103 / P2-S3), `CP-03-03` (SAGE-G3, gated), plus the `functions/inventory.js` and `functions/request-spot.js` parts of `CP-01-08` (GROK-104, P2-S4 / GROK-105, P2-S1 / GROK-009 id checks, GROK-005 read bound or documentation), and the server cap message part of `CP-01-07` (gated). The `CP-03-06` transition-matrix test is added here (docs in MD).
- **Files:**
  - `functions/inventory.js`: `assertBookingTypeCompatible` :150-169 and its call :1098 (CP-03-04); `acceptSpotResponse` :839-950, arrival check :943 (GROK-104); `spotRequestDatesRemainValid` :172-178, `spotRequestReleaseOutcome` :235-252 (P2-S4); `string()` :99-104, `validDocumentId` :617-622, `approveBooking` :1069, `cancelBooking` :1334 (P2-S1); approve read loop :1139-1175 (GROK-005); cancellation snapshot :1209, :1453 area (CP-03-03).
  - `functions/index.js`: callable wrapper :27-40 (CP-01-05).
  - `functions/request-spot.js`: `requestIdFrom` :259-263 (P2-S1); `MAX_RV_PROFILES` :6, :101-102 (CP-01-07).
  - `src/app/listings/[id]/page.tsx` and new `src/lib/cancellation-policy.ts` (CP-03-03, only after FD-P2-06).
- **Tests to add:** functions suite: "CP-03-04 untyped legacy booking approval is refused" (no type snapshot, non-string type, listing type removed; no inventory, `bookingPrivate` or notification writes); "GROK-104 accepting an offer on an expired open request is refused"; "P2-S4 undated request does not reopen"; "CP-01-05 contention losers receive typed conflict" (N=2/5/10); "P2-S1 reserved ids return invalid-argument" (approveBooking, cancelBooking, createBookingInquiry); CP-03-06 exhaustive (from,to) × actor transition matrix; CP-03-03 snapshot test if implemented.
- **Dependencies / gates:** FD-P2-08 (`CP-03-04`), FD-P2-06 (`CP-03-03`), FD-P2-07 (`CP-01-07` server message).
- **Size:** CP-01-05 S, CP-03-04 S, CP-03-03 M, CP-01-08 share about M → about **M–L**.
- **Completion:** common commands and counts. Reviewer probes S3-01..10, S4-01/02, G104-01..03 and the S1 approve/cancel cases return the expected typed results. Browser: walkthrough steps 4–7 still behave, and step 6 still returns "Another host's offer is awaiting confirmation…".

### M2 — Listing editor and writer
- **Tasks:** `CP-01-03` (AUD-TW-01 variant / P2-REL-19 / WT-D2), plus the `functions/listings.js` part of `CP-01-08` (P2-S2 / GROK-010 `maxLengthFt` bound, P2-S1 `identifier()`).
- **Files:**
  - `src/app/host/listings/[id]/edit/page.tsx`: `buildListingEditPatch` :120-152 (AUD-TW-01 fix :130-148), `listingToFormValues` :170, call :379.
  - `src/app/components/HostListingForm.tsx`: :259, :342, :420, type select :529.
  - `src/lib/stay-amenities.ts`: :33, `normalizeStayAmenities` :44-57, `relevantAmenities` :60-62.
  - `src/lib/listing-types.ts`: nested `stayAmenities` diff :103-117 (only if the fix lives there).
  - `functions/listings.js`: `RV_AMENITIES` :23-25, `validateStayAmenities` :212-218 (kept strict), `identifier()` :79-83, `maxLengthFt` :270-273.
- **Tests to add:** functions suite: "CP-01-03 edit-page type switch keeps normalized stayAmenities and is accepted by updateListing" — load stored rv_space, land_space and host_rv through `__listingToFormValues`, switch to cabin and mobile_home **without** replacing `stayAmenities`, build the patch with `__buildListingEditPatch`, submit via `updateListing`; host_rv target as positive control that keeps RV amenities. "P2-S2 maxLengthFt above maximum rejected". "P2-S1 reserved listing ids rejected".
- **Dependencies / gates:** none.
- **Size:** CP-01-03 S + CP-01-08 share S → **S**.
- **Completion:** common commands and counts; MD-01/MD-02 and existing AUD-TW-01 tests still pass. Browser: steps 1 (five-type create), 2 (four title edits), 3 (rv_space → cabin saves and persists after reload), plus land_space → mobile_home, host_rv → cabin, and a switch to host_rv; step 12 (unverified host refusal).

### M3 — Messaging
- **Tasks:** `CP-01-01` (GROK-101 / AUD-FA-01 / DEV-A14), plus the `functions/messaging.js` part of `CP-01-08` (GROK-106, P2-S1 `documentId`).
- **Files:**
  - `src/lib/conversation-list.ts`: ordered queries :38-47, merge :65-77, `loadConversationPage` :85-93, `loadConversationById` :95-103 (never imported).
  - `src/app/account/messages/page.tsx`: params :49-51, selection :79-80, list load :100, bookingId/responseId redirect :118-135, "Loading conversation…" :263.
  - `functions/messaging.js`: `documentId` :33-38, `verifiedSpotResponseParticipants` :66-118, spot conversation create :170-200.
  - `firestore.rules:1072-1076` already allows participant get/list; no rules change expected.
- **Tests to add:** `conversation-list.test.js`: "CP-01-01 legacy conversation without lastMessageAt is included by the fallback loader"; functions suite: "GROK-106 no conversation created on declined/withdrawn response", "P2-S1 reserved conversation id rejected"; rules suite: participant can read a legacy conversation, non-participant denied.
- **Dependencies / gates:** none for the UI fallback. A `lastMessageAt` backfill would be a migration under FD-P2-14 and is not planned.
- **Size:** CP-01-01 M + CP-01-08 share S → **M**.
- **Completion:** common commands and counts. Sage legacy probe pattern 5/5 still holds, with the list now including the legacy conversation. Browser: steps 8 and 11 (legacy conversation listed for traveler and host), 9 (modern direct link), 10 and 11 (legacy direct link opens with both messages instead of "Loading conversation…").

### M4 — My Requests and respond page
- **Tasks:** `CP-01-02` (GROK-102 / AUD-FA-02 / DEV-A8), `CP-01-04` (GROK-107 / AUD-FA-03 / DEV-A13).
- **Files:**
  - `src/app/account/requests/workspace.tsx`: `acceptResponse` :52-75, controls :118-122, `ResponsePanel` :146-160, `useMyRequests` :177, `closeRequest` retry :229, :257.
  - `src/lib/use-my-requests.ts`: :8-30 (register says `src/hooks/use-my-requests.ts`, which does not exist).
  - `src/app/request-spot/respond/page.tsx`: read :160, pending branch :188-193, catch :197-202.
- **Tests to add:** UI/unit test "CP-01-02 My Requests refreshes after accept"; browser evidence for CP-01-04.
- **Dependencies / gates:** none. CP-01-04's register outcome is a generic unavailable message without weakening privacy, so no rules change is planned.
- **Size:** S + S → **S**.
- **Completion:** common commands and counts; Reviewer FA02 and FA03 probes still pass. Browser: steps 4–7 — after accepting, status shows "Awaiting Host Confirmation" and Close/Accept disappear without reload; second accept still refused. Host opens the respond URL for a pending_confirmation or closed request and sees the unavailable message.

### M5 — Rules and security
- **Tasks:** `CP-02-05` (GROK-001), plus the rules part of `CP-01-08` (GROK-003 listings list/get, GROK-004 photoURL). Conditional: `CP-02-03` (GROK-002) and `CP-02-06` (host role) only if the founder decisions require code.
- **Files:** `firestore.rules`: `isHost()` :73-76, `memberProfiles` `safeMemberProfile` photoURL :752, users :758-777 (update :766-775), listings get/list :1010-1018, host reads :1154, :1158, :1177, :1292; conditional `src/app/signup/page.tsx`, `src/app/components/HostGuard.tsx`.
- **Tests to add:** rules suite: "CP-02-05 oversized or non-string displayName/city/state denied"; "GROK-003 list cannot return listings get would deny"; "GROK-004 photoURL with non-https scheme denied"; unverified-actor tests per CP-02-03 decision; plus the CP-02-02 untested matrix cells.
- **Dependencies / gates:** FD-P2-02, FD-P2-03. **Touches `firestore.rules`:** the full rules suite and, if FD-P2-01 is approved, the CPX guard must pass, and the guard's recorded rules sha256 must be updated in the same commit.
- **Size:** CP-02-05 S + CP-01-08 rules share S → **S** (M if FD-P2-02/03 require code).
- **Completion:** common commands and counts; rules 108 tests (105 pass, 3 skipped) plus new tests, skips unchanged. Browser: signup as guest and as host, profile edit, step 12.

### M6 — Reliability and platform hardening
- **Tasks:** the remaining parts of `CP-01-08`: GROK-006 (`src/app/api/geocode/route.ts` :10-43, :108-110), GROK-007 (new `src/app/error.tsx`, `not-found.tsx`, `loading.tsx`; idempotency refs in `bookingpaneltemp.tsx` :57-58, `new/page.tsx` :33-57, `edit/page.tsx` :234), GROK-008 (`next.config.ts` :16, :36-41). GROK-003/004 are in M5, GROK-005 in M1.
- **Files:** as listed. `edit/page.tsx` is owned by M2: if GROK-007 needs an idempotency change there, do it in M2 (section 4). `bookingpaneltemp.tsx` is owned by M7: same rule.
- **Tests to add:** `geocode-auth.test.js` additions (no live Google calls); unit test for persisted idempotency key; build/browser CSP check.
- **Dependencies / gates:** none; items may be documented as accepted instead of fixed, per CP-01-08 acceptance.
- **Size:** about **M**.
- **Completion:** common commands and counts; pages still render with the CSP; error boundary shows on a forced error.

### M7 — UI polish
- **Tasks:** `CP-01-06` (INV-AC9), `CP-03-02` (PRC-AC11), `CP-01-07` UI part (WT-D4, gated FD-P2-07).
- **Files:**
  - `src/app/listings/[id]/bookingpaneltemp.tsx`: date inputs :305-337, availability :113, :224 (register names `src/app/components/BookingForm.tsx`, which does not exist).
  - `src/app/request-spot/page.tsx`: "+ Add another RV" :1351-1356.
  - Money displays: `src/app/components/hostDashboardUtils.ts` :93-99, `src/app/account/components/AccountTripsPanel.tsx` :167, :171, `bookingpaneltemp.tsx` :295-299, :417-435, `HostBookingRequestsPanel.tsx` :95; new shared formatter (register names `src/lib/format.ts`, new file; it also names `src/app/account/trips/page.tsx`, which does not exist).
- **Tests to add:** unit test "CP-03-02 amounts formatted en-US USD"; blocked-night computation test; extra-RV cap test.
- **Dependencies / gates:** FD-P2-07 for CP-01-07.
- **Size:** M + S + S → **M**.
- **Completion:** common commands and counts. Browser: traveler picker on a listing with approved/blocked nights; amounts under a non-US browser locale; WT-D4 extra-RV cap.

### M8 — CPX replacement guard (conditional on FD-P2-01)
- **Tasks:** `CP-02-11`, `CP-02-12`, `CP-02-13` (proposed superseded, pending FD-P2-01).
- **Files:** new guard test file wired into `npm run test:regression` (for example `firestore.rules.test.js`, or a new file added to `test:rules`), `package.json` script line if a new file is added. Runs after M2 and M5 so the pinned sha256 values are final.
- **Final wording (Reviewer-accepted Auditor amendments; pending FD-P2-01):**
  - **CPX-AC2 (c):** each of the 16 remaining client-writable rule paths plus the Storage photo path must accept its largest valid payload with 50 or more expressions of padding, so the worst-case cost is 950 or less; 951–999 needs a written waiver from the Reviewer and Beto; 1000 or more fails. (a) and (b) as in the proposal: 30 worst-case creates + 33 MD-02 edits including real edit-page normalized `stayAmenities` and type switches via callables; direct client writes to listings, listingPrivate and receipts denied.
  - **CPX-AC4 (c):** the cost guard runs inside `npm run test:regression`, can't be skipped, and fails if any path is over 950 or more than 25 above its recorded cost.
  - **CPX-AC5 (ii):** the mutation must push the path past 950 or more than 25 above its recorded cost, whichever is lower, and the guard must then fail. Mutations (i), (iii) and (iv) as proposed.
- **Size:** M + M + M → **M–L**.
- **Completion:** common commands; guard present and unskipped in regression output; four mutation runs fail and restore to pass.

### MD — Docs and decisions in parallel
- **Tasks:** `CP-03-06` docs part (new `docs/booking-state-machine.md`; test in M1), `CP-04-04` (run-book, FD-P2-12), `CP-05-01` (deploy/rollback plan and release notes, FD-P2-13; docs only, no deploy).
- **Completion:** documents present; second-person fresh-clone run recorded for CP-04-04; signed-out respond browser check captured for CP-05-01.

---

## 4. Files changed once

| File | Milestone | Note |
|---|---|---|
| `functions/inventory.js` | M1 | CP-01-05, CP-03-04, CP-03-03 snapshot, CP-01-08 (GROK-104, P2-S4, P2-S1, GROK-005) |
| `functions/index.js` | M1 | CP-01-05 |
| `functions/request-spot.js` | M1 | P2-S1, CP-01-07 server message |
| `src/app/listings/[id]/page.tsx` | M1 | CP-03-03 (gated) |
| `src/lib/cancellation-policy.ts` (new) | M1 | CP-03-03 (gated) |
| `src/app/host/listings/[id]/edit/page.tsx` | M2 | CP-01-03; any GROK-007 idempotency edit is done here too |
| `src/app/components/HostListingForm.tsx` | M2 | CP-01-03 |
| `src/lib/stay-amenities.ts` | M2 | CP-01-03 |
| `src/lib/listing-types.ts` | M2 | only if needed |
| `functions/listings.js` | M2 | CP-01-03 server compatibility, P2-S2, P2-S1 |
| `src/lib/conversation-list.ts` | M3 | CP-01-01 |
| `src/app/account/messages/page.tsx` | M3 | CP-01-01 |
| `functions/messaging.js` | M3 | GROK-106, P2-S1 |
| `src/app/account/requests/workspace.tsx` | M4 | CP-01-02 |
| `src/lib/use-my-requests.ts` | M4 | CP-01-02 |
| `src/app/request-spot/respond/page.tsx` | M4 | CP-01-04 |
| `firestore.rules` | M5 | CP-02-05, GROK-003, GROK-004, conditional CP-02-03/06 |
| `src/app/signup/page.tsx`, `src/app/components/HostGuard.tsx` | M5 | only if FD-P2-03 requires |
| `src/app/api/geocode/route.ts` | M6 | GROK-006 |
| `next.config.ts` | M6 | GROK-008 |
| `src/app/error.tsx`, `not-found.tsx`, `loading.tsx` (new) | M6 | GROK-007 |
| `src/app/host/listings/new/page.tsx` | M6 | GROK-007 |
| `src/app/listings/[id]/bookingpaneltemp.tsx` | M7 | CP-01-06, CP-03-02; any GROK-007 idempotency edit is done here too |
| `src/app/request-spot/page.tsx` | M7 | CP-01-07 |
| money display components, new formatter | M7 | CP-03-02 |
| guard test file, `package.json` (if needed) | M8 | conditional FD-P2-01 |
| docs files | MD | CP-03-06, CP-04-04, CP-05-01 |

Justified cross-milestone work: `CP-01-08` is one register task spanning several files, so its parts are implemented in the milestone that owns each file. The task is counted once (M1) and no file is reopened. `edit/page.tsx` and `bookingpaneltemp.tsx` could be touched by GROK-007; schedule those edits inside M2 and M7. `CP-01-07` has a server part in `request-spot.js` (M1) and a UI part in `request-spot/page.tsx` (M7); these are different files.

---

## 5. Verification milestone (CP-07)

Runs once on the single final closure SHA after M1–M7 (and M8 if approved).

| Lane | Re-runs | CP tasks |
|---|---|---|
| Developer / CI | One `npm run test:regression`, `npx tsc --noEmit`, `npm run lint`, `npm run build` on Node 22.23.5, plus `npm audit`; clean `npm ci` if authorized | `CP-07-01` |
| Reviewer | Rules and storage suites plus R2-03..R2-10; FA03 and unverified-actor probes | `CP-07-02`, `CP-02-02`, `CP-02-10` |
| Reviewer | Functions suite, contention N=2/5/10, FD-001/FD-002 legacy probes (S1, S2, S3, S4, G104, G106), FA02 | `CP-07-03` |
| Reviewer | Messaging isolation, closure, spoofed senderId, legacy fallback | `CP-07-04`, `CP-02-07`, `CP-02-08` |
| Reviewer / Developer | Demo seed/reset checks on an isolated demo project | `CP-07-05` |
| Developer / QA | One browser walkthrough: repeat walkthrough steps 1–12, plus the other type switches, extra-RV cap, blocked-night picker, money formatting, photos; Firestore dump afterwards | `CP-07-06` |
| Reviewer | Capability matrix and per-path matrix adoption | `CP-02-01`, `CP-02-02` |
| Auditor | Matrix update into `RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv` | feeds `CP-07-08` |
| All | Final reconciliation and package to Beto | `CP-07-08` |

Evidence per verification task:
- `CP-02-01`: committed role capability matrix approved by Beto (FD-P2-02).
- `CP-02-02`: per-path Firestore/Storage matrices with each cell tested or waived.
- `CP-02-07`: emulator output showing stored senderId equals caller.
- `CP-02-08`: emulator output showing forged ids never stored.
- `CP-02-10`: rules output showing signed-out/unverified reads denied, verified participant allowed.
- `CP-07-01`: logs with exit codes, counts (≥352, 0 failed, 6 skipped unless justified), lint summary, build routes, npm audit.
- `CP-07-02`: rules/storage logs mapped to the 30 rows.
- `CP-07-03`: functions logs mapped to the 38 rows.
- `CP-07-04`: messaging logs mapped to the 9 rows.
- `CP-07-05`: demo logs mapped to the 7 rows.
- `CP-07-06`: walkthrough report, screenshots, Firestore dump.
- `CP-07-08`: reconciled matrix, SHA256SUMS, Beto's written decision.

**Final repository checkpoint:** record the closure commit SHA, `git status --porcelain` empty, lockfiles unchanged unless intentionally updated, and SHA256SUMS of evidence.

---

## 6. What stays out

- **Release conditions:** `CP-01-09` (historical data, FD-P2-14), `CP-02-04` (rate limits), `CP-02-14` (CPX-AC12 sha pin), `CP-04-01` (demo hardening), `CP-04-03` (demo labels), `CP-05-02` (production deploy), `CP-05-03` (footer, legal pages, claims; FD-P2-15), `CP-07-07` (Maps; FD-P2-17).
- **Deferred (pending FD):** `CP-02-09` (GROK-011), `CP-03-07` (SAGE-G1, FD-P2-10), `CP-05-04` (P2-MSG-12, FD-P2-16).
- **Superseded (pending FD):** `CP-03-05` (FD-P2-09), `CP-04-02` (FD-P2-11). `CP-02-11`, `CP-02-12`, `CP-02-13` are pending FD-P2-01 and are planned conditionally as M8.
- **Founder-decision tasks:** `CP-02-03`, `CP-02-06`, `CP-03-01`, `CP-05-05`, `CP-06-01`.
- **Phase 3:** everything in `RVNB_PHASE3_TRANSITION_CHECKLIST_v1.0.md` (Gate 1 and Gate 2), including payments, ledger and payout onboarding.

---

## 7. Reconciliation

| CP ID | Class | Placed in |
|---|---|---|
| CP-01-01 | Implementation | M3 |
| CP-01-02 | Implementation | M4 |
| CP-01-03 | Implementation | M2 |
| CP-01-04 | Implementation | M4 |
| CP-01-05 | Implementation | M1 |
| CP-01-06 | Implementation | M7 |
| CP-01-07 | Implementation | M7 (UI), server part M1 |
| CP-01-08 | Implementation | M1 (parts in M2, M3, M5, M6 by file) |
| CP-01-09 | Release condition | Out of scope (release) |
| CP-02-01 | Verification | Verification |
| CP-02-02 | Verification | Verification |
| CP-02-03 | Founder decision | Founder-decision gate (Step 0) |
| CP-02-04 | Release condition | Out of scope (release) |
| CP-02-05 | Implementation | M5 |
| CP-02-06 | Founder decision | Founder-decision gate (Step 0) |
| CP-02-07 | Verification | Verification |
| CP-02-08 | Verification | Verification |
| CP-02-09 | Deferred | Out of scope (deferred) |
| CP-02-10 | Verification | Verification |
| CP-02-11 | Superseded | M8 conditional (pending FD-P2-01) |
| CP-02-12 | Superseded | M8 conditional (pending FD-P2-01) |
| CP-02-13 | Superseded | M8 conditional (pending FD-P2-01) |
| CP-02-14 | Release condition | Out of scope (release) |
| CP-03-01 | Founder decision | Founder-decision gate (Step 0) |
| CP-03-02 | Implementation | M7 |
| CP-03-03 | Implementation | M1 (gated FD-P2-06) |
| CP-03-04 | Implementation | M1 (gated FD-P2-08) |
| CP-03-05 | Superseded | Out of scope (superseded) |
| CP-03-06 | Implementation | MD (docs), test in M1 |
| CP-03-07 | Deferred | Out of scope (deferred) |
| CP-04-01 | Release condition | Out of scope (release) |
| CP-04-02 | Superseded | Out of scope (superseded) |
| CP-04-03 | Release condition | Out of scope (release) |
| CP-04-04 | Implementation | MD (gated FD-P2-12) |
| CP-05-01 | Implementation | MD (gated FD-P2-13) |
| CP-05-02 | Release condition | Out of scope (release) |
| CP-05-03 | Release condition | Out of scope (release) |
| CP-05-04 | Deferred | Out of scope (deferred) |
| CP-05-05 | Founder decision | Founder-decision gate (Step 0) |
| CP-06-01 | Founder decision | Founder-decision gate (Step 0) |
| CP-07-01 | Verification | Verification |
| CP-07-02 | Verification | Verification |
| CP-07-03 | Verification | Verification |
| CP-07-04 | Verification | Verification |
| CP-07-05 | Verification | Verification |
| CP-07-06 | Verification | Verification |
| CP-07-07 | Release condition | Out of scope (release) |
| CP-07-08 | Verification | Verification |

**Result: 48/48 placed.** By class: implementation 15, verification 12, founder decision 5, release 8, deferred 3, superseded 5, matching the register's type counts.

### Discrepancies and conflicts (register not modified)

- **D1 — CP-01-01 / CP-01-02 mapping:** the dispatch note said CP-01-01 = GROK-102/DEV-A8 and CP-01-02 = GROK-101/DEV-A14. The register has the reverse: CP-01-01 = GROK-101/AUD-FA-01/DEV-A14, CP-01-02 = GROK-102/AUD-FA-02/DEV-A8. This document follows the register.
- **D2 — non-existent paths in the register:** CP-01-02 lists `src/hooks/use-my-requests.ts` (actual `src/lib/use-my-requests.ts`); CP-01-06 lists `src/app/components/BookingForm.tsx` (the traveler date inputs are in `src/app/listings/[id]/bookingpaneltemp.tsx`); CP-03-02 lists `src/app/account/trips/page.tsx` (trips are rendered by `src/app/account/components/AccountTripsPanel.tsx`) and `src/lib/format.ts` (does not exist yet; would be new). CP-03-05 lists `src/app/components/ListingCard.tsx` and `src/app/host/dashboard/page.tsx`, which do not exist. Several docs paths are new files, which is fine.
- **D3 — CP-01-05 location:** its outcome says the callable wrapper is in `functions/inventory.js`; the wrapper is in `functions/index.js:27-40`. The files column does list `functions/index.js`.
- **D4 — CP-01-08 bundles items across milestones:** one task covers fixes in `inventory.js`, `messaging.js`, `listings.js`, `request-spot.js`, `next.config.ts` and rules. It is counted once but implemented by file owner.
- **D5 — CP-01-01 lists `functions/messaging.js`:** the legacy-conversation fix is client-side; messaging.js is needed there only for GROK-106/P2-S1 from CP-01-08.
- **D6 — CPX amendment wording drift:** the closure package summary describes CPX-AC5 (ii) as pushing a path "past its recorded margin or >1,000 expressions". The final Reviewer-accepted wording is "past 950 or more than 25 above its recorded cost, whichever is lower". The founder decision register carries the final wording. The CP-02-11/12 register text uses "≥50-expression padding margin", consistent with AC2 (c).
- **D7 — classification vs gating:** CP-04-04 and CP-05-01 are "MANDATORY IMPLEMENTATION" but are docs tasks gated by FD-P2-12/13; CP-03-03 is implementation but blocks Phase 2 and needs legal review. Not conflicts, just noted for scheduling.
