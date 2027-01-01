# RVNB — Phase 2 Final Closure Package v1.0

- **Candidate SHA:** `83948d80084b56dcf96470dfeaa6f6f93ea27993` (branch `phase-2/core-marketplace`)
- **Date:** 2026-12-31 (America/Chicago / CST)
- **Author:** Sage (independent consolidation, read-only). No source edits, installs, emulators, deployments, or Phase 3 implementation were performed.
- **Current Determination:** **Phase 2 remains NOT ACCEPTED. Phase 3 is NOT READY and NOT AUTHORIZED.** Formal acceptance and authorization decisions belong solely to Beto.

---

## 1. Package Deliverables & Ownership Split

| # | Deliverable | Filename | Owner | Status |
|---|---|---|---|---|
| 1 | Phase 2 Final Closure Package | `RVNB_PHASE2_FINAL_CLOSURE_PACKAGE_v1.0.md` | Sage | Included in this folder |
| 2 | Phase 2 Closure Task Register | `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv` | Sage (CP-02 rows merged from Reviewer) | Included in this folder (53 tasks) |
| 3 | Phase 2 Founder Decision Register | `RVNB_PHASE2_FOUNDER_DECISION_REGISTER_v1.0.md` | Sage | Included in this folder (17 decisions: `FD-P2-01..17`) |
| 4 | Phase 2 Final Acceptance Matrix | `RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv` | **Auditor** | Written by the Auditor. Not copied into this folder: the Auditor will regenerate it from the revised task register and `RVNB_PHASE2_CLOSURE_v1.0_ERRATA.md`. The previous version (`/workspace/auditor-p2-closure/RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv`, sha256 `996628685d4262e1b82eb5fda2193f7318ca0ae998323634110137ce45800fd8`) was used for reconciliation. |
| 5 | Phase 2 Closure Implementation Sequence | `RVNB_PHASE2_CLOSURE_IMPLEMENTATION_SEQUENCE_v1.0.md` | **Developer** | Written by the Developer. Copied unchanged into this folder; sha256 `49f98c78a84d7463763b8c644b8019a1a70d7f9149d3cb72d5d5155e85a8c65a` verified. New task IDs are mapped to its milestones in the errata. |
| 6 | Phase 3 Transition Checklist | `RVNB_PHASE3_TRANSITION_CHECKLIST_v1.0.md` | Sage | Included in this folder |
| 7 | Checksums | `SHA256SUMS` | Sage | Included in this folder (covers all six other files) |
| — | Closure corrections | `RVNB_PHASE2_CLOSURE_v1.0_ERRATA.md` | Sage | Included in this folder |

---

## 2. Verified Inputs & Authoritative Baseline

| Input | Path | Verified SHA-256 (prefix) |
|---|---|---|
| Sage FINAL Consolidated Report | `/workspace/sage-audit-83948d80-report/RVNB-Phase2-Consolidated-Acceptance-Report-83948d80-FINAL.md` | `eeb23b87…` |
| Sage Historical Data & Closure Draft | `/workspace/sage-audit-83948d80-report/RVNB-Phase2-Historical-Data-and-Closure-Draft-83948d80.md` | `10547854…` |
| Auditor Final Matrix (215 rows) | `/workspace/auditor-p2fa-83948d8-run/matrix-83948d8.csv` | `7d9a5314…` |
| Auditor FAIL Classification | `/workspace/auditor-p2fa-83948d8-run/fail-classification-83948d8.csv` | `81430a67…` |
| Reviewer CP-02 Replacement Proposal | `/workspace/reviewer-closure/reviewer-cp02-cpx-replacement-proposal-v1.0.md` | `890aeb1a…` |
| Reviewer CP-02 Task Rows (17 rows: 14 CP-02 + 3 CP-01 refs) | `/workspace/reviewer-closure/reviewer-cp02-task-rows-v1.0.csv` | `0b18d9cc…` |
| Reviewer CP-02 Permission Matrices | `/workspace/reviewer-closure/reviewer-cp02-permission-matrices-v1.0.md` | `520f0a12…` |
| Developer Closure File Map (37 rows / 25 code tasks / 7 passes) | `/workspace/dev-p2-closure-filemap-83948d8.csv` (`.md`: `82bb9b04…`) | `c9434375…` |
| Developer Browser Walkthrough | `/workspace/dev-qa-logs/83948d8/dev-p2-ui-walkthrough-83948d8.md` | `d4b229b8…` |
| Original `fb0d181` Baseline Export | `/workspace/sage-rvnb-export-phase2-v2/` | Verified |
| Phase 3 Financial Research Export | `/workspace/sage-rvnb-export-phase3-v1.0/` | Verified |

**Current Independently Established Matrix Tally (215 rows, unchanged):**
- **PASS:** 2 (`DEV-A10`, `CPX-AC6`)
- **FAIL:** 35 (Category breakdown: A 3, B 5, C 6, D 10, E 7, F 0, G 4)
- **PARTIAL:** 15
- **BLOCKED:** 26
- **NOT RUN:** 126
- **NOT APPLICABLE:** 11
- **Coverage:** All **202** non-PASS / non-N/A rows map to at least one task in `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv` (0 uncovered). No proposed correction is marked implemented or passed.

---

## 3. Workstream Summaries (CP-01 through CP-07)

### CP-01 — Functional and Legacy (13 tasks: `CP-01-01` through `CP-01-13`)
Addresses all confirmed functional and legacy regressions without double-counting:
- `CP-01-01`: Legacy conversation discoverability & direct-link fallback (`GROK-101` = `AUD-FA-01`; maps to `DEV-A14`). Client-only.
- `CP-01-02`: Immediate My Requests status refresh on acceptance (`GROK-102` = `AUD-FA-02`; maps to `DEV-A8`, Category A).
- `CP-01-03`: AUD-TW-01 variant fix — strip/filter RV-utility keys on non-`host_rv` edit-page type switches (confirmed on `rv_space -> cabin`; statically also affects `land_space` and `host_rv` switching to `cabin`/`mobile_home`) + regression test exercising `edit/page.tsx`'s own change-building code (maps to `P2-REL-19`, Category A, and `WT-D2`).
- `CP-01-04`: Host `pending_confirmation` unreachable message cleanup (`GROK-107` = `AUD-FA-03`; relates to `DEV-A13`) without weakening privacy.
- `CP-01-05`: Typed contention conflict error mapping in the callable wrapper at `functions/index.js:27-40` (`RES-AC2`).
- `CP-01-06`: Blocked-date picker UI visibility (`INV-AC9`).
- `CP-01-07`: Employer extra-RV UI cap & friendly error (`WT-D4`, gated by `FD-P2-07`).
- `CP-01-08`: Booking lifecycle (`functions/inventory.js`, `functions/request-spot.js`): `GROK-104`, `P2-S4`/`GROK-105`, and `P2-S1`/`GROK-009` including `approveBooking` & `cancelBooking` at `functions/inventory.js:99-104` where `string()` does not reject `/` (the same ID check is applied to `listings.js` and `messaging.js` in their passes).
- `CP-01-09`: Historical record compatibility & dry-runnable normalization plan (`H1–H14`, `P2-S5`; `P2-S6`/`P2-S7` confirmed non-defects).
- `CP-01-10`: Listing writer (`functions/listings.js`): `P2-S2`/`GROK-010` `maxLengthFt` bound.
- `CP-01-11`: Firestore rules: `GROK-003` listings list/get consistency and `GROK-004` `photoURL` scheme.
- `CP-01-12`: Reliability hardening: `GROK-005`, `GROK-006`, `GROK-007`, `GROK-008`, `GROK-011`.
- `CP-01-13`: Messaging (`functions/messaging.js`): `GROK-106` empty conversation on declined/withdrawn response.

### CP-02 — Authorization and Security (15 tasks: `CP-02-01` through `CP-02-15`)
`CP-02-01` through `CP-02-14` were authored by the **Reviewer** (`reviewer-cp02-task-rows-v1.0.csv`, `reviewer-cp02-permission-matrices-v1.0.md`, `reviewer-cp02-cpx-replacement-proposal-v1.0.md`), merged with the **Auditor's** CPX amendments:
- **5 Mandatory Verification tasks** (`CP-02-01`, `CP-02-02`, `CP-02-07`, `CP-02-08`, `CP-02-10`): `P2-AUTH-01` role matrix, `P2-AUTH-15` per-collection Firestore/Storage matrix, spoofed `senderId` test, forged ledger `bookingId`/`guestId` test, and signed-out/unverified private reads.
- **3 Proposed Superseded Requirement tasks** (`CP-02-11` `CPX-AC2`, `CP-02-12` `CPX-AC4`, `CP-02-13` `CPX-AC5`), grouped under **`FD-P2-01`** with Auditor's amendments: >=50-expression padding headroom on every remaining client-writable rule path (951–999 allowed only by written Reviewer + Beto waiver), guard running inside `npm run test:regression` (not skipped), and mutation check CPX-AC5(ii) pushing a path past 950 or >25 above recorded, whichever is lower. The final wording is in FD-P2-01.
- **2 Founder Decision tasks** (`CP-02-03` `GROK-002` / `FD-P2-02`; `CP-02-06` `P2-AUTH-13/14/19` / `FD-P2-03`).
- **2 Production Release Condition tasks** (`CP-02-04` rate limits `P2-MSG-07`; `CP-02-14` retained & amended `CPX-AC12` pinning `firestore.rules` and `functions/listings.js` sha256 to the release commit).
- **2 Mandatory Implementation tasks:** `CP-02-05` (`GROK-001`: `users/{uid}` type/length caps + `emailVerified()` in `isHost()`), and `CP-02-15` (added by Sage per the Auditor): add the approved role matrix and per-collection permission matrix to the repo docs for `P2-AUTH-01` and `P2-AUTH-15`. `CP-02-15` depends on `CP-02-01`, `CP-02-02`, `FD-P2-02` and `FD-P2-03`.
- **1 Proposed Deferred Requirement task** (`CP-02-09` Storage checks for removed photos and token URLs, also referencing `GROK-011`; cleanup itself is listed in `CP-01-12`).
- *Deduplication note:* The Reviewer's 3 `REFERENCE ONLY` rows point to existing CP-01 functional tasks (`CP-01-01` `DEV-A14`/`GROK-101`, `CP-01-02` `DEV-A8`/`GROK-102`, `CP-01-03` `P2-REL-19`/`AUD-TW-01 variant`) and are not duplicated as CP-02 tasks.

**Reconciled GROK-002 Unverified Client-Writable Path Count:**
Independent derivation from `firestore.rules` at `83948d80` finds **18** `match` blocks with non-`false` `allow create/update/write/delete`:
- **1 gated closed:** `hostGrowthRegistrations` (L55) calls `hostGrowthIntakeEnabled()` (L13–15), which returns `false`.
- **1 requires `emailVerified()`:** `hostOpportunities` (L1285).
- **16 active client-writable paths require only `signedIn()`:** `users`, `memberProfiles`, `notifications` (`readAt`), `spotRequests/{id}/additionalRvs`, `spotRequestPublic/{id}/additionalRvs`, `reviews`, `reviewReports`, `transportRequests`, `transportInterest`, `transportProviders`, `insuranceInterest`, `insuranceProviders`, `communityInterest`, `communityPosts`, `communityPosts/{id}/replies`, and `communityReports`.
- In addition, spot-request draft callables skip verification at `functions/request-spot.js:269,384`.
- *Why Sage's earlier count differed:* Sage's earlier count of 13 grouped subcollections (`additionalRvs`, `replies`) under parent collections and excluded `notifications` `readAt`. The reconciled figure is **16 of 17 active client-writable paths** (17 of 18 match blocks if counting closed `hostGrowthRegistrations`), matching the Reviewer's count.

### CP-03 — Booking Policies and Financial Readiness (7 tasks: `CP-03-01` through `CP-03-07`)
No payments are implemented. Covers written pricing policy (`PRC-AC1`) & long-stay utilities (`SAGE-G4`) under `CP-03-01`, shared deterministic USD formatter (`PRC-AC11`) under `CP-03-02`, versioned cancellation policy disclosure & immutable booking snapshot (`SAGE-G3`) under `CP-03-03`, legacy typeless booking fail-closed guard (`GROK-103`/`P2-S3`) under `CP-03-04`, `SAGE-G5` supersession (`CP-03-05`), written booking state-machine table + exhaustive matrix test + authoritative inventory ownership (`listingReservations` vs `inventoryDays`) under `CP-03-06` (`INV-AC1`), and `SAGE-G1` B6 deferral (`CP-03-07`). **SAGE-G1 remains a Phase 2 blocker unless Beto approves deferral FD-P2-10.**

### CP-04 — Demo Environment Integrity (4 tasks: `CP-04-01` through `CP-04-04`)
Covers seed CLI `--confirm-demo` safety, production bundle exclusion, clean/reset snapshot & storage proof, Admin SDK rule-bypass exceptions and launch fictionality/coordinate/key checks (`CP-04-01`), `DEMO-AC4` marker equivalence (`CP-04-02`), per-surface Demo labels & `noindex` (`CP-04-03`), and demo runbook + second-person fresh-clone verification (`CP-04-04`, `SAGE-G6`).

### CP-05 — Documentation, Release and Credibility (5 tasks: `CP-05-01` through `CP-05-05`)
Covers ordered Firebase/Vercel deploy & rollback plan + signed-out respond release note & browser check (`CP-05-01`, `P2-REL-17/18`, `REL-C5`), the 15 `BLOCKED` production deployment window items (`CP-05-02`), site-wide footer, metadata, unsupported marketing claims & counsel-reviewed legal pages (`CP-05-03`, `DEV-C10`, `P2-REL-14`, `SAGE-G7`, `GROK-012`), `P2-MSG-12` deferral (`CP-05-04`), and `P2-REL-09` numeric caps decision (`CP-05-05`).

### CP-06 — Founder Decisions (1 governance task: `CP-06-01`; 17 decisions `FD-P2-01..17`)
Consolidated in `RVNB_PHASE2_FOUNDER_DECISION_REGISTER_v1.0.md`. Separates policy/scope/legal/authorization decisions from routine engineering fixes.

### CP-07 — Final Verification and Phase 3 Transition (8 tasks: `CP-07-01` through `CP-07-08`)
Groups all 126 `NOT RUN` rows (plus remaining `PARTIAL` and Maps-`BLOCKED` rows) into 7 targeted suite/area verification tasks + 1 final reconciliation gate — zero redundant 126-row churn and no vague "general audit".

---

## 4. Finite Scope Sections (A–F)

### Section A — Must Be Implemented Before Phase 2 Closes (20 `MANDATORY IMPLEMENTATION` tasks)
- **Phase 2-blocking implementation (7 tasks):** `CP-01-01`, `CP-01-02`, `CP-01-03`, `CP-02-15`, `CP-03-03`, `CP-04-04`, `CP-05-01`. These cover legacy conversations, My Requests refresh, the AUD-TW-01 variant, `GROK-001`, adoption of the approved authorization matrices into repo docs, cancellation policy, the demo runbook, and the deploy/rollback plan and release notes. The `CP-02-11/12/13` guard implementation also follows once `FD-P2-01` is approved.
- **Included in the single coordinated closure cycle for clean closure / Phase 3 readiness (13 tasks):** `CP-01-04`, `CP-01-05`, `CP-01-06`, `CP-01-07`, `CP-01-08`, `CP-01-10`, `CP-01-11`, `CP-01-12`, `CP-01-13`, `CP-02-05`, `CP-03-02`, `CP-03-04`, `CP-03-06`. The Developer's `RVNB_PHASE2_CLOSURE_IMPLEMENTATION_SEQUENCE_v1.0.md`, read together with `RVNB_PHASE2_CLOSURE_v1.0_ERRATA.md`, sequences these into one coordinated cycle.

### Section B — Must Be Independently Verified Before Technical Acceptance (12 `MANDATORY VERIFICATION` tasks)
- **CP-02 security verification (5):** `CP-02-01` (`P2-AUTH-01`), `CP-02-02` (`P2-AUTH-15`), `CP-02-07` (spoofed `senderId`), `CP-02-08` (forged ledger IDs), `CP-02-10` (signed-out/unverified private reads).
- **CP-07 targeted suite verification (7):** `CP-07-01` (unit/build/lint/typecheck/`npm audit` on Node 22.23.5), `CP-07-02` (30 auth/privacy/rules rows + R2-03..10), `CP-07-03` (38 reservation/inventory/pricing rows), `CP-07-04` (9 messaging rows), `CP-07-05` (7 demo emulator rows), `CP-07-06` (32 browser/UI/walkthrough rows + re-check of `DEV-A8`, `DEV-A13`, `DEV-A14`, `WT-D2`), `CP-07-08` (final independent reconciliation into `RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv`).

### Section C — Needs Founder Approval (17 decisions: `FD-P2-01` through `FD-P2-17`)
- **Required before Phase 2 technical acceptance:** `FD-P2-01` (CPX-AC2/4/5 replacements), `FD-P2-02` (`P2-AUTH-01` / `GROK-002`), `FD-P2-06` (`SAGE-G3` cancellation policy), `FD-P2-07` (`P2-REL-09` caps), `FD-P2-08` (`GROK-103` P2 block decision), `FD-P2-10` (`SAGE-G1` remains a Phase 2 blocker unless Beto approves this deferral), `FD-P2-12` (`SAGE-G6` founder booking), `FD-P2-13` (`P2-REL-18` deploy plan).
- **Required before Phase 3 / production:** `FD-P2-03` (self-service host role), `FD-P2-04` (`PRC-AC1` pricing policy), `FD-P2-05` (`SAGE-G4` utilities), `FD-P2-09` (`SAGE-G5`), `FD-P2-11` (`DEMO-AC4`), `FD-P2-14` (`P2-S5` / `H1–H14`), `FD-P2-15` (legal pages & marketing claims — **legal review required**), `FD-P2-16` (`P2-MSG-12` deferral), `FD-P2-17` (Maps key authorization).

### Section D — Can Wait Until Production Deployment Without Weakening Financial or Security Integrity (8 `PRODUCTION RELEASE CONDITION` tasks)
`CP-01-09` (production execution of `H1–H14` normalization), `CP-02-04` (callable rate limits `P2-MSG-07` — must be live before public traffic/money), `CP-02-14` (`CPX-AC12` release-commit sha256 pin), `CP-04-01` (demo seed hardening, prod bundle strip & launch fictionality/key sign-off), `CP-04-03` (`DEMO-AC7` demo surface labels/`noindex`), `CP-05-02` (15 `BLOCKED` production deployment window items), `CP-05-03` (site-wide footer, marketing claims & counsel-reviewed `/terms`/`/privacy`), `CP-07-07` (live Maps/manual-pin browser verification with scoped key).

**Pending until production — 25 rows with `Blocks_Acceptance = Yes` that map only to production release conditions.** Taken from the Auditor's matrix (sha256 `996628685d…`). These rows remain open and are not waived; each must be completed or explicitly decided by Beto before production release.

| Task | Count | Acceptance rows |
|---|---:|---|
| `CP-07-07` | 8 | DEV-B1, DEV-B3, DEV-B4, DEV-B5, DEV-B7, DEV-B8, DEV-B9, DEV-B13 |
| `CP-04-01` | 2 | DEMO-AC14, P2-PRIV-12 |
| `CP-05-02` | 15 | P2-REL-03, P2-REL-04, P2-REL-05, P2-REL-06, P2-REL-07, P2-REL-08, P2-REL-10, P2-REL-12, P2-REL-13, P2-REL-16, P2-REL-20, REL-C1, REL-C2, REL-C4, REL-C6 |
| **Total** | **25** | |

### Section E — Proposed Deferrals (3) and Proposed Superseded Requirements (5), With Justification
- **Proposed Deferrals (all require Beto's written approval; zero silent waivers):**
  1. `CP-02-09` (`GROK-011` / `P2-AUTH-23`, `P2-PRIV-04`): Storage checks for removed photos and orphan cleanup — no private data leaked; defer to scheduled cleanup job. Orphan-photo cleanup is also listed in `CP-01-12` and should be implemented only once.
  2. `CP-03-07` (`SAGE-G1` / `FD-P2-10`): B6 RV/property compatibility matching — core `listingType` (`FD-002`) and `maxLengthFt` (`P2-S2`) safety already enforced. **SAGE-G1 remains a Phase 2 blocker unless Beto approves deferral FD-P2-10.**
  3. `CP-05-04` (`P2-MSG-12` / `FD-P2-16`): Notification preferences & unsubscribe UI — no email/SMS notifications exist in Phase 2.
- **Proposed Superseded Requirements (all require Beto's written approval):**
  1. `CP-02-11` (`CPX-AC2`), `CP-02-12` (`CPX-AC4`), `CP-02-13` (`CPX-AC5`) via `FD-P2-01`: Listing client writes are locked `if false` in `firestore.rules:1017-1018`; Reviewer + Auditor replacement criteria preserve the security and >=50-expression budget objective on every remaining client-writable rule path.
  2. `CP-03-05` (`SAGE-G5` / `FD-P2-09`): Undated listing cards cannot show a stay total; aggregate approved-only dashboard revenue already passed `INV-AC16`.
  3. `CP-04-02` (`DEMO-AC4` / `FD-P2-11`): `isDemoRecord` + `demo-` prefix already provides deterministic 10/10/10 isolation.

### Section F — Belongs to Phase 3 and Is Out of Scope for Phase 2
Payment processors (Stripe Connect / escrow), hosted checkout, signed payment webhooks, double-entry integer-cent financial ledger, host payout onboarding/scheduling, automated refunds/disputes/chargebacks, security deposits, employer net-terms/monthly billing, occupancy tax calculation/remittance, finance-admin claims, App Check / `defineSecret` payment secrets, and production Blaze/Vercel commercial hosting upgrades. See `RVNB_PHASE3_TRANSITION_CHECKLIST_v1.0.md`.

---

## 5. Final Recommendation & Totals

### Register Totals (53 tasks, 17 founder decisions)

| Classification | Task Count |
|---|---:|
| `MANDATORY IMPLEMENTATION` | **20** |
| `MANDATORY VERIFICATION` | **12** |
| `FOUNDER DECISION` | **5** (covering **17** formal decisions `FD-P2-01..17`) |
| `PRODUCTION RELEASE CONDITION` | **8** |
| `PROPOSED DEFERRED REQUIREMENT` | **3** |
| `PROPOSED SUPERSEDED REQUIREMENT` | **5** |
| **Total Tasks** | **53** |

### Complexity by Workstream

| Workstream | S | M | L | Total Tasks |
|---|---:|---:|---:|---:|
| **CP-01** Functional & Legacy | 9 | 3 | 1 | 13 |
| **CP-02** Authorization & Security (Reviewer; CP-02-15 added by Sage) | 9 | 6 | 0 | 15 |
| **CP-03** Booking Policies & Financial Readiness | 5 | 2 | 0 | 7 |
| **CP-04** Demo Environment Integrity | 2 | 2 | 0 | 4 |
| **CP-05** Documentation, Release & Credibility | 1 | 4 | 0 | 5 |
| **CP-06** Founder Decisions Governance | 1 | 0 | 0 | 1 |
| **CP-07** Final Verification & P3 Transition | 4 | 3 | 1 | 8 |
| **Total** | **31** | **20** | **2** | **53** |

*(Note: Developer's file map `dev-p2-closure-filemap-83948d8.csv` separately sizes the 25 code-change items as 15 S, 9 M, 1 L (`GROK-002`) across 7 implementation passes.)*

### Formal Verdicts
- **Phase 2 Acceptance:** **NOT ACCEPTED.** Phase 2 remains NOT ACCEPTED until this closure package is completed, independently re-verified on the final closure SHA, and formally signed off by Beto.
- **Phase 3 Readiness:** **NOT READY / NOT AUTHORIZED.** Phase 3 sandbox entry requires Phase 2 technical acceptance (M0), `GROK-103` resolution, `SAGE-G3` cancellation policy snapshot, `PRC-AC1` written pricing policy, and Beto's explicit written Phase 3 authorization. Sage does not authorize Phase 3.

### Truncation Note & Recommended Next Steps (Sage Addition)
*Note:* The founder's directive message was truncated in Section 8 after *"Estimated implementation complexity by workstream. R…"*. The subsection below is **Sage's addition** to complete that section:

**Recommended Next Steps (Sage addition):**
1. **Beto reviews `RVNB_PHASE2_FOUNDER_DECISION_REGISTER_v1.0.md`** and records written decisions on the 8 Phase 2-blocking decisions (`FD-P2-01`, `02`, `06`, `07`, `08`, `10`, `12`, `13`) first so implementation is not blocked.
2. **Developer executes one coordinated implementation cycle** following `RVNB_PHASE2_CLOSURE_IMPLEMENTATION_SEQUENCE_v1.0.md` (7 file-bundled passes) on a single closure branch off `83948d80`.
3. **Independent targeted verification (`CP-07-01..06`)** runs on Node 22.23.5 against the single final closure SHA (Reviewer security/CPX probes + Developer/QA browser walkthrough + Auditor matrix reconciliation).
4. **Final sign-off (`CP-07-08`):** Present the reconciled `RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv` and `RVNB_PHASE3_TRANSITION_CHECKLIST_v1.0.md` to Beto for formal Phase 2 acceptance and (separately) Phase 3 sandbox authorization.
