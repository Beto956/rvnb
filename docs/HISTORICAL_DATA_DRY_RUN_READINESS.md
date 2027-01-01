# RVNB Historical Data Dry-Run Readiness

The closure package covers H1-H14 without production execution or mutation.

| ID | Compatibility check |
|---|---|
| H1 | Missing or unsupported listingType |
| H2 | Missing bookingType |
| H3 | Missing listingPrivate companion |
| H4 | Legacy listingReservations record |
| H5 | Cancelled legacy reservation |
| H6 | Approved historical stay |
| H7 | Conversation missing lastMessageAt |
| H8 | Request missing start/end date |
| H9 | Pending legacy inquiry |
| H10 | Declined or withdrawn response |
| H11 | Legacy UTC cancellationTimeZone |
| H12 | Missing cancellation policy snapshot |
| H13 | Missing inventory resource |
| H14 | Legacy closed Request a Spot |

The script `scripts/closure-historical-dry-run.cjs` is emulator-only and read-only:

```powershell
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
$env:RVNB_DRY_RUN_PROJECT_ID="demo-rvnb-closure"
node scripts/closure-historical-dry-run.cjs
```

It refuses non-demo projects and prints a JSON report with `mutationCount: 0`.
No production collection, migration, normalization, or backfill is authorized.
