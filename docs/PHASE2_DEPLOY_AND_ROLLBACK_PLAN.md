# RVNB Phase 2 Deploy and Rollback Plan

**Status:** Prepared for founder review only. No deployment is authorized by
this document or the local closure work. Run these steps only after a separate
written release authorization identifies the exact Firebase project, Vercel
project, candidate commit, operator, and maintenance window.

## Release prerequisites

Before any production command:

1. Confirm Phase 2 technical acceptance and founder release authorization.
2. Record the full candidate SHA, clean worktree, release owner, target Firebase
   project ID, Vercel project/domain, and approved window.
3. Confirm backup/export and restore procedures for Firestore, Auth, and
   Storage; identify rollback artifacts and their hashes.
4. Review the current live rules/indexes/functions against the exact target
   project. Do not assume the local branch matches production.
5. Confirm required Firebase/Vercel environment variables, least-privilege
   credentials, security rules, billing, and scoped Google API restrictions.
6. Confirm the reviewed `firestore.rules` and `functions/listings.js` SHA-256
   values are recorded in the CPX release record and match the candidate.
7. Confirm Vercel cannot automatically deploy an unauthorized branch and the
   target is the intended production project.
8. Freeze unrelated changes and announce the release/rollback operator.

Use explicit project identifiers for every command; do not rely on an active
Firebase alias or the default project.

## Ordered deployment sequence

The order is **indexes → Firestore/Storage Rules → Functions → app**. Stop on
any failed preflight or smoke test; do not continue to the next artifact.

### 1. Firestore indexes

Review the candidate `firestore.indexes.json` diff and confirm the queries that
require each composite index. Deploy indexes first and wait until each required
index reports ready:

```powershell
$projectId = "<founder-approved-firebase-project-id>"
firebase deploy --only firestore:indexes --project $projectId
```

Verify index state in the authorized Firebase project. Do not delete indexes
during rollback while any deployed app/function may still use them.

### 2. Firestore and Storage Rules

Save exact prior rule artifacts and their SHA-256 hashes before deploying:

```powershell
Get-FileHash .\firestore.rules -Algorithm SHA256
Get-FileHash .\storage.rules -Algorithm SHA256
firebase deploy --only firestore:rules,storage --project $projectId
```

Run the signed-out/public, verified participant, host-ownership, owner-read,
and private-data denial smoke checks. Verify that direct client listing,
booking, inventory, conversation, and message mutations remain denied.

### 3. Firebase Functions

Verify the selected Node runtime, package lock, current deployed Functions, and
callable contract compatibility. Deploy only the reviewed Functions artifact:

```powershell
firebase deploy --only functions --project $projectId
```

Run callable health and synthetic-authorized smoke checks for listing writes,
availability, booking lifecycle, Request a Spot response conversion, and
messaging. Stop if typed errors, notifications, or transaction invariants
differ from the candidate evidence.

### 4. Web application

Verify Vercel project, branch association, environment variables, and
deployment protection. Deploy the reviewed candidate only after prior
artifacts pass:

```powershell
$vercelProjectId = "<founder-approved-vercel-project-id>"
vercel deploy --prod --project $vercelProjectId
```

Confirm the resulting deployment URL and full source commit SHA. Do not use
this command without the separate production authorization and the approved
Vercel project selected.

## Post-deploy smoke matrix

Record expected and observed result, actor, timestamp, artifact version, and
pass/fail for each check:

| Surface | Required check |
|---|---|
| Signed out | `/request-spot/respond` redirects to login with the request return URL; no response is written. |
| Public listings | Public queries show only published safe projections; exact coordinates, contact data, and arrival instructions are absent. |
| Host listing | Verified owner creates/edits a listing; other hosts cannot change it; `maxLengthFt` and typed fields remain validated. |
| Request a Spot | Traveler creates a request; host response is linked; accepted offer waits for host confirmation; competing acceptance is rejected. |
| Booking | Host approval reserves exactly one inventory unit; decline/cancel preserve the selected state; no conflicting reservation succeeds. |
| Private details | Only approved participants read the booking-private snapshot. |
| Messaging | Only participants read/send; ordering and pagination work; terminal threads reject new messages. |
| Notifications | Recipient routing, unread state, and destinations match the event actor/role. |
| Owner tools | Owner claim reads authorized datasets; direct client administrative writes remain denied. |

Use synthetic accounts and a controlled release fixture. Do not use live payment,
real user data, or live Maps/geocoding in these smoke checks unless separately
authorized.

## Rollback triggers

Stop and initiate the approved rollback plan if any of the following occurs:

- Indexes remain building beyond the approved window or required queries fail.
- Public/private data boundaries, role checks, or owner/participant restrictions
  differ from the expected matrix.
- Booking approval creates duplicate inventory, partial writes, or conflicting
  reservations.
- Messaging permits a non-participant or terminal-thread write.
- The app is incompatible with deployed callable/rule contracts.
- Unexpected production errors, data loss, or integrity drift appears.

## Artifact-specific rollback

Rollback decisions belong to the release owner. Preserve logs and evidence;
do not make an unreviewed hotfix during rollback.

1. **Web app:** Repoint Vercel to the recorded last-known-good deployment. Verify
   it remains compatible with currently deployed Functions and Rules.
2. **Functions:** Restore the exact prior source artifact/commit and deploy the
   affected functions. Verify the prior callable request/response contract and
   transaction behavior.
3. **Rules:** Restore the archived prior Firestore and Storage Rules artifacts
   by their recorded hashes. Immediately rerun read/write boundary smoke checks.
4. **Indexes:** Keep additive indexes in place until the release owner confirms
   no active code uses them. Remove only through a separately reviewed change
   after traffic and query dependencies are retired.
5. **Data:** No automatic rollback or migration is defined here. Stop writes
   affecting damaged data, preserve evidence/backups, and require a separately
   approved recovery plan. Do not run a production migration as part of rollback.

## Release record

Capture full candidate and deployed commit SHAs, rules/listings SHA-256 values,
index readiness, Firebase/Vercel artifact IDs, operator approvals, smoke-test
results, start/end timestamps, any rollback decision, and final status.

Current local candidate hash pins (not yet a release commit):

| File | SHA-256 |
|---|---|
| `firestore.rules` | `19c146b0687192106015ed88a1aee7cbee6881163dc4c712a0b4353e4afd9eec` |
| `functions/listings.js` | `518eed4344fec3f98caaf4c6a61b8b5a27c9e144dbad857b0b334ec1b9a8d870` |

**Current state:** No production deployment, index deployment, production
Firebase access, production migration, or Phase 3 work was performed. Founder
approval and independent verification remain separate gates.
