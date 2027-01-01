# RVNB Phase 2 Local Candidate Release Notes

**Candidate branch:** `phase-2/final-closure`
**Candidate SHA:** Local worktree changes are not committed; record the exact
source SHA only after an authorized synchronization.
**Status:** Local remediation candidate; Phase 2 remains NOT ACCEPTED pending
independent retesting and founder sign-off.

## Included work

- Request a Spot response acceptance, pending confirmation, host approval or
  decline, traveler cancellation choice, and My Requests refresh behavior.
- Listing type compatibility checks, typed edit transitions, bounded numeric
  request/listing fields, and private location/arrival separation.
- Participant-scoped messaging and notifications, legacy conversation
  discoverability/direct lookup, ordering, and terminal-thread write guards.
- Verified-email write restrictions, trusted host-role onboarding, immutable
  role/owner boundaries, reserved document ID rejection, and typed transaction
  contention errors.
- Historical-data dry-run tooling and synthetic emulator checks.

## Signed-out respond behavior

**Expected:** A signed-out visitor opening
`/request-spot/respond?requestId=demo-request-01` is sent to `/login`, with the
complete respond URL retained in the encoded `next` parameter. Reload preserves
that login destination and creates no host-response document.

**Observed:** On 2027-01-01, the isolated `demo-rvnb-closure-final` browser
opened the route, redirected to
`/login?next=%2Frequest-spot%2Frespond%3FrequestId%3Ddemo-request-01`, and
remained there after reload. The emulator query returned zero
`hostOpportunities` documents. A browser screenshot of the login state was
captured in the session. No production service or Maps key was used.

## Known limitations and deferred verification

- CPX padding evidence is limited to the executed 51-expression emulator
  probe and representative source-mutation checks. No exact per-path
  expression-cost measurements are claimed.
- Node 22.23.5 full-regression evidence, exhaustive booking state/actor matrix,
  second-person fresh-clone verification, independent Reviewer/Grok retest,
  and any required browser screenshot/log must be recorded separately.
- `protobufjs` advisory review remains a founder decision; no dependency
  upgrade is included.
- Production legal copy, deployment, live Maps, index deployment, migrations,
  payment activation, and Phase 3 work are not included or authorized.

No production deployment or live Google Maps activation is authorized by these
release notes. Phase 2 remains NOT ACCEPTED.
