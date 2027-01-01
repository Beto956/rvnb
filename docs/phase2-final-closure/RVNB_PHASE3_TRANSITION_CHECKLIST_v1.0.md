# RVNB — Phase 3 Transition Checklist v1.0

- **Baseline:** Candidate `83948d80084b56dcf96470dfeaa6f6f93ea27993` (Phase 2 **NOT ACCEPTED**; no Phase 3 implementation is authorized by the current assignment).
- **Sources:** `/workspace/sage-rvnb-export-phase3-v1.0/` (Phase 3 Research Package v1.0 & Roadmap v1.0, milestones M0–M12), `/workspace/sage-rvnb-export-phase2-v2/Phase3-Entry-Readiness-Assessment-v2.0.md`, and `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv`.
- **Scope Boundary:** No payment processor, checkout, webhook, ledger, payout, refund, or tax code is implemented in Phase 2. Every item below is a gate to be verified before transitioning.
- **Do not conflate gates:** Phase 2 technical acceptance, isolated Phase 3 test-mode development, production deployment, and live-money activation are separate decisions. Production deployment and live-payment authorization are **not prerequisites** for isolated Phase 3 sandbox development. Gate 0 and separate written Phase 3 scope/backend authorization still precede any Phase 3 work; Gate 2 and Gate 3 apply only to production release and real-money activation.

## Current transition classification

| Classification | Current disposition |
|---|---|
| Phase 2 technical acceptance | **Not accepted.** Independent retest, path-by-path authorization evidence, CPX cost resolution, Node 22.23.5 final-candidate verification, remaining CP-01-12/CP-03-06 requirements, and founder sign-off are open. |
| Phase 3 sandbox entry | **Not authorized under this assignment.** It does not require public production deployment or live payments; it does require Gate 0 acceptance and separate written Phase 3 scope/backend and test-mode decisions. |
| Production release | Separate Gate 2; requires production-only release conditions, approvals, and explicitly authorized deployment. |
| Live-money activation | Separate Gate 3; requires financial/legal/provider controls and explicit live-money authorization. |

---

## Gate 0 — Phase 2 Technical Acceptance (Roadmap M0 — Required Before Any Phase 3 Work)

| # | Prerequisite | Linked Closure Task / Decision | Status at `83948d80` |
|---|---|---|---|
| 0.1 | All Phase 2-blocking functional fixes implemented and verified (`GROK-101` legacy conversations, `GROK-102`/`DEV-A8` My Requests refresh, `AUD-TW-01 variant`/`P2-REL-19` edit-page type switch + regression test) | `CP-01-01`, `CP-01-02`, `CP-01-03` | Open |
| 0.2 | CP-02 authorization matrices (`P2-AUTH-01`, `P2-AUTH-15`), `GROK-001` user bounds + verified `isHost()`, and `GROK-002` unverified-write policy resolved | `CP-02-01..03`, `CP-02-05`, `CP-02-15`, `FD-P2-02`, `FD-P2-03` | Open |
| 0.3 | `CPX-AC2/4/5` replacement criteria approved by Beto and unskipped regression guard (with >=50-expression margin + rules/listings sha256 pin) passing inside `npm run test:regression` | `CP-02-11..13`, `FD-P2-01` | Open |
| 0.4 | Targeted verification suites (`CP-07-01..06`) executed on Node 22.23.5 against final closure SHA and reconciled in `RVNB_PHASE2_FINAL_ACCEPTANCE_MATRIX_v1.0.csv` | `CP-07-01..06`, `CP-07-08` | Open |
| 0.5 | Beto records formal written Phase 2 technical acceptance sign-off | `CP-06-01`, `CP-07-08` | Open |

**Current local evidence:** The closure regression completed on Node 24 (377 total,
371 passed, 0 failed, 6 skipped), and the build/typecheck/lint completed on that
runtime. This does not satisfy the required Node 22.23.5 final-candidate run,
independent Reviewer/Grok retest, unresolved CPX numeric/path-wide evidence,
remaining reliability/state-matrix gaps, or founder sign-off.

---

## Gate 1 — Phase 3 Sandbox Entry Prerequisites (Required Before Roadmap M1–M6 Test-Mode Build)

*(Per Phase 3 Roadmap v1.0, Phase 3 sandbox work may begin after independent Phase 2 technical acceptance without requiring a public production launch first, provided every item below is satisfied.)*

| # | Prerequisite | Linked Closure Task / Decision | Why Required for Phase 3 |
|---|---|---|---|
| 1.1 | **Founder written authorization for Phase 3 scope (B1) and backend architecture (B3 — Option C hybrid recommended)** | Founder governance (`B1`, `B3`) | No Phase 3 work is authorized without Beto's written sign-off. |
| 1.2 | **Legacy typeless booking approval fixed (`GROK-103` / `P2-S3`)** | `CP-03-04`, `FD-P2-08` | Prevents malformed/typeless bookings from reserving inventory or entering payment state machines. |
| 1.3 | **Typed contention error mapping (`RES-AC2`)** | `CP-01-05` | Payment checkout cannot retry or handle generic `internal` 500s safely under booking contention. |
| 1.4 | **Written Phase 2 pricing policy (D-C1) & deterministic USD cent formatter (`PRC-AC1`, `PRC-AC11`)** | `CP-03-01`, `CP-03-02`, `FD-P2-04`, `FD-P2-05` | Foundation for M2 chargeable quotes, platform fees, taxes, and double-entry integer-cent ledger. |
| 1.5 | **Versioned cancellation policy text, pre-request disclosure & immutable booking snapshot (`SAGE-G3`)** | `CP-03-03`, `FD-P2-06` | Required before M8 refund calculation and dispute handling. |
| 1.6 | **Written booking state-machine transition table & authoritative inventory ownership doc (`INV-AC1`, `listingReservations` vs `inventoryDays`)** | `CP-03-06` | Required before extending booking states for payment hold/capture/expiry in M3. |
| 1.7 | **Idempotency & edge-case hardening (`GROK-007`, `GROK-104/106`, `P2-S1/S2/S4`)** | `CP-01-08`, `CP-01-10`, `CP-01-12`, `CP-01-13` | Prevents duplicate charges/writes on refresh and malformed IDs in financial callables. |
| 1.8 | **Historical data policy (`P2-S5`, `H1–H14` dry-run normalization plan)** | `CP-01-09`, `FD-P2-14` | Ensures legacy records cannot break Phase 3 ledger or booking-conversion invariants. The H1–H14 documentation and synthetic emulator dry-run are locally complete; production normalization remains prohibited until separately authorized. |
| 1.9 | **Test-mode payment provider & sandbox account decision (B4–B6)** | Phase 3 Roadmap M4 | Provider choice (e.g. Stripe Connect test mode) and account owner must be approved by Beto. |

---

## Gate 2 — Production Release Prerequisites (Required Before Production Deployment)

| # | Prerequisite | Source / Reference |
|---|---|---|
| 2.1 | All applicable Phase 2 production-release conditions completed, including H1–H14 readiness, abuse controls, CPX release hashes, demo isolation, counsel-reviewed production copy, and scoped Maps verification | `RVNB_PHASE2_CLOSURE_TASK_REGISTER_v1.0.csv` |
| 2.2 | Explicit production authorization; export/diff current Firestore Rules, verify Vercel environment and key restrictions, deploy indexes/Rules/Storage/Functions/app in the reviewed order, run production smoke tests, and record owner sign-off | `CP-05-01`, `CP-05-02`, `FD-P2-13` |
| 2.3 | Commercial hosting plans and deployed Node runtime verified for the production environment | Phase 3 Roadmap G18 |
| 2.4 | Approved data backup/restore and any production normalization plan; no migration is implied by this checklist | `CP-01-09`, `FD-P2-14` |

## Gate 3 — Live-Money Activation (Required Before Real Payments)

| # | Prerequisite | Source / Reference |
|---|---|---|
| 3.1 | Verified host status and server-authored role/payout onboarding | `FD-P2-03`, `GROK-001`, `GROK-002`, Roadmap M5 |
| 3.2 | Phase 3 financial security controls: App Check, callable quotas, `defineSecret` (G17), `finance-admin` custom claim (G16), signed `onRequest` webhooks with event-ID deduplication (G13), and live-money blockers closed | Phase 3 Roadmap v1.0 & Entry Readiness v2.0 |
| 3.3 | Double-entry integer-cent ledger, immutable financial snapshots, payout reconciliation, and zero card/bank PAN storage in Firestore | Phase 3 Roadmap M2, M7 |
| 3.4 | Legal and tax counsel sign-off on payment terms, cancellation/refund tiers, security deposits, occupancy-tax handling, and pilot host agreements | Phase 3 Roadmap M8–M12 |
| 3.5 | Beto's explicit written live-money go-live authorization | Phase 3 Roadmap M12 |

---

*This checklist does not authorize Phase 3 sandbox entry, production deployment, or financial activation.*
