# RVNB - Phase 2 Final Local Verification Report

**Baseline:** `83948d80084b56dcf96470dfeaa6f6f93ea27993`
**Closure branch:** `phase-2/final-closure`
**Node:** isolated Node.js `v22.24.0`
**Environment:** local Firebase emulators and synthetic demo configuration only

## Full regression

| Suite | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|
| Unit | 144 | 141 | 0 | 3 |
| Emulator | 39 | 39 | 0 | 0 |
| Auth | 1 | 1 | 0 | 0 |
| Rules | 110 | 107 | 0 | 3 |
| Storage Rules | 8 | 8 | 0 | 0 |
| Functions | 53 | 53 | 0 | 0 |
| Demo | 10 | 10 | 0 | 0 |
| **Aggregate** | **365** | **359** | **0** | **6** |

## Final evidence corrections

After the named evidence additions, the relevant suites show:

| Suite/evidence | Latest observed result |
|---|---|
| Unit suite | 144 tests, 141 passed, 0 failed, 3 skipped |
| Firestore Rules suite | 110 tests, 107 passed, 0 failed, 3 skipped |
| Demo plus H1-H14 dry-run | 10 tests, 10 passed |
| Targeted closure Functions tests | Closure numeric, spoof/ledger, and host-role tests passed; reserved-ID and fail-closed typeless tests passed |

Named correction evidence includes:

- `trusted host-role onboarding rejects unverified and signed-out actors and promotes only verified guests`
- `closure numeric limits reject oversized counts, budgets, and additional RV profiles`
- `reserved document identifiers and fail-closed typeless bookings are rejected`
- `closure spoofed senderId and forged ledger identity fields are ignored by trusted callables`
- `FD-002: missing or malformed listing and booking types fail closed`
- `booking inquiries and declines create private, idempotent recipient notifications`
- `property-local cancellation uses calendar dates across DST transitions`
- `CPX-AC2: 51-expression padding guard remains executable in emulator`
- `CPX closure mutation guard: four representative mutations are detectable`
- `closure: legacy conversations without lastMessageAt remain discoverable and direct lookup resolves`
- `closure: unverified users cannot publish community or intake submissions`

## Additional checks

- `npx tsc --noEmit`: passed after the build regenerated Next.js types.
- `npm run lint`: 0 errors, 25 warnings.
- `npm run build`: passed with synthetic Firebase configuration.
- `npm audit --omit=dev`: 1 moderate `protobufjs` advisory; no dependency changes authorized.
- `git diff --check`: passed.
- Lockfiles: unchanged.
- Package checksum manifest: all seven package files verified.

## Dependency advisory

- Package: `protobufjs`
- Root lockfile affected version: `7.6.5`
- Functions lockfile: `7.6.6` (fixed compared with the affected root range)
- Advisory range: versions `<=7.6.5`
- npm advisory IDs: `GHSA-vr58-973w-rrxh` and `GHSA-85hq-9rm8-3w8q`
- npm result: fix available via an authorized dependency update
- Dependency path:
  - root: `firebase-tools -> @google-cloud/pubsub -> google-gax -> @grpc/proto-loader -> protobufjs`
  - root: `firebase -> @firebase/firestore -> @grpc/proto-loader -> protobufjs`
- Applicable exposure: local Firebase CLI/emulator tooling and build-time gRPC/protobuf decoding. The vulnerable package is not a browser code path.
- Recommendation: founder-authorized review of a scoped `protobufjs`/Firebase tooling update. Do not run `npm audit fix` or dependency upgrades under this closure authorization.

## Limitations

- No exact expression-cost measurement was available; the CPX guard uses static/transactional safeguards and a mutation check, not invented numeric measurements.
- No live Firebase, live Maps, production deploy, index deploy, or migration was performed.
- Browser walkthrough is partial and requires independent QA against the final closure SHA.
