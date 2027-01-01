# RVNB Phase 2 Deploy and Rollback Plan

## Proposed production sequence

1. Prepare and verify composite Firestore indexes.
2. Deploy and verify Firebase Functions.
3. Verify application compatibility against callable and data contracts.
4. Deploy Firestore and Storage Rules.
5. Run synthetic/owner-authorized smoke tests.

Actual production deployment is not authorized by this implementation cycle.

## Rollback

- Application rollback: restore the last known deployment ID.
- Function rollback: restore and verify the prior function bundle.
- Rules rollback: use the recorded prior rules artifact; restore application compatibility before production traffic.
- Index rollback: retain active indexes until dependent queries are retired.

Material rollback compatibility risks remain documented and require separate release approval.
