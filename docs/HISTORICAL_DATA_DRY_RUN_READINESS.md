# RVNB Historical Data Dry-Run Readiness

The H1-H14 tool is a read-only inventory and eligibility report. It does not
normalize, backfill, delete, or otherwise mutate records. Production execution
and any migration remain prohibited; dry-run findings are for a later,
separately approved release plan.

| ID | Detection condition | Safe disposition |
|---|---|---|
| H1 | Listing missing a supported `listingType` | Preserve the listing; require host/owner review before using it for a new booking. |
| H2 | Booking missing or using an unsupported `bookingType` | Preserve history; do not approve or convert it until reviewed. |
| H3 | Listing has no `listingPrivate/{listingId}` companion | Preserve public listing; do not infer private instructions or exact location. |
| H4 | Legacy `listingReservations` record exists | Preserve the legacy ledger; compare it with the authoritative inventory ledger before any cutover. |
| H5 | Legacy reservation is marked cancelled | Preserve the historical state; do not treat it as an active conflict without validating its booking relationship. |
| H6 | Approved/confirmed/completed booking has a past checkout date | Preserve booking and ledger history; do not rewrite dates or state. |
| H7 | Conversation has no `lastMessageAt` | Preserve messages and use the UI's legacy ordering/direct-lookup fallback; backfill is a separate migration. |
| H8 | Request has either missing or invalid stay date | Preserve the request; do not accept it or reopen it for new responses. |
| H9 | Legacy `requested` booking has no reservation snapshot | Preserve it; determine pending/approved meaning from linked events and ledgers before any normalization. |
| H10 | Host response is declined or withdrawn | Preserve response and existing thread; do not create a new thread or allow new messages. |
| H11 | Approved/confirmed/cancelled booking has absent or UTC-only cancellation time zone | Preserve the stored value; use a verified listing timezone only after owner review. |
| H12 | Booking lacks cancellation-policy version or text snapshot | Preserve the record; do not fabricate historical consent or retroactively replace policy. |
| H13 | Inventory-day record lacks a resource identifier | Preserve the ledger entry; do not infer a resource from its document ID alone. |
| H14 | Request is closed or carries `booking_approved` closure reason | Preserve the closed state. FD-P2-14 keeps post-approval cancellation closed; reopening requires a new request. |

`legacyBookingEligibility` marks a pending record eligible for further review only
when the listing exists and has a supported type, the booking type matches the
listing, the traveler and host identities are consistent, and both stay dates
are valid and ordered. It is a fail-closed report predicate, not an approval
decision; the trusted `approveBooking` callable remains authoritative and still
checks current availability, ownership, compatibility, and transaction state.
Missing or contradictory data is classified for manual review.

The script `scripts/closure-historical-dry-run.cjs` is emulator-only and read-only:

```powershell
$env:FIRESTORE_EMULATOR_HOST="127.0.0.1:8080"
$env:RVNB_DRY_RUN_PROJECT_ID="demo-rvnb-closure"
node scripts/closure-historical-dry-run.cjs
```

It refuses non-demo projects, production credentials, and runs without the
Firestore emulator. It reads all pages of the listed top-level collections and
prints JSON with `mutationCount: 0`, H1-H14 findings, and per-booking eligibility
reasons. The synthetic emulator test seeds isolated legacy-shaped records,
checks the findings and fail-closed eligibility, and compares each seeded
record before and after the scan.

No production collection access, migration, normalization, or backfill is
authorized. The result is a prerequisite plan only; it is not evidence that
production records are ready or that a migration has run.
