# RVNB Synthetic Demo Runbook

This runbook uses local Auth, Firestore, Storage, and Functions emulators plus
synthetic accounts and records only. Do not configure production Firebase
credentials, real contact details, real property information, photos, or Google
Maps keys. For a first/fresh-clone walkthrough, use an isolated
`demo-`-prefixed project ID rather than the founder's persistent
`demo-rvnb-local` snapshot.

## Prerequisites

- Node.js 22 and npm dependencies already present.
- Firebase Emulator Suite ports 3000, 4000, 4400, 4500, 5001, 8080, 9099, and
  9199 free on loopback.
- No `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_TOKEN`, or production
  `FIREBASE_CONFIG` set.

## Fresh isolated start and seed

In PowerShell terminal 1, from the repository root:

```powershell
Set-Location C:\Users\Betin\rvnb
$env:RVNB_DEMO_PROJECT_ID = "demo-rvnb-closure-review"
npm run demo:start
```

Wait for the launcher to report that the local app is available at
`http://localhost:3000`. It binds services to loopback, overrides Firebase
configuration with synthetic values, disables Maps/geocoding, and rejects
occupied ports rather than switching to another environment.

In PowerShell terminal 2, set the same project ID and initialize the isolated
synthetic dataset:

```powershell
Set-Location C:\Users\Betin\rvnb
$env:RVNB_DEMO_PROJECT_ID = "demo-rvnb-closure-review"
npm run demo:seed
npm run demo:export
```

The seed creates fictional users, listings, inventory, open Request a Spot
records, and private prospective-host inquiries. It prints a random password
for this emulator run only. Use only the synthetic `@example.test` accounts;
never copy the password into source control or reuse it elsewhere.

## Founder replacement booking walkthrough

The seed does not create a booking. Use a disposable synthetic listing/request
pair and perform the following in the browser:

1. Sign in as a synthetic traveler and create a pending booking inquiry for a
   future date on an available demo listing.
2. Verify the traveler sees a pending request and that no inventory reservation
   or private arrival snapshot exists yet.
3. Sign in as the linked synthetic host and approve the inquiry.
4. Verify one reservation is created, the booking is approved, and the linked
   traveler can see the private arrival snapshot.
5. Return as the traveler and verify the approved stay appears in My Trips.
6. Record the synthetic booking ID and observed inventory state in the
   verification log; do not record credentials.

The approved founder replacement scenario is a manual emulator walkthrough,
not part of the seeded snapshot. No live-money payment, email/SMS delivery, or
live Maps request is performed.

## Save, stop, restart, and reset

Before stopping or restarting, export from terminal 2 and wait for success:

```powershell
$env:RVNB_DEMO_PROJECT_ID = "demo-rvnb-closure-review"
npm run demo:export
```

Stop terminal 1 with `Ctrl+C`. Restart with the same project ID using
`npm run demo:start`; the isolated snapshot will be imported automatically.
Do not reseed a populated snapshot.

For intentional cleanup, confirm that only the disposable isolated demo project
is in use, then run in terminal 2:

```powershell
$env:RVNB_DEMO_PROJECT_ID = "demo-rvnb-closure-review"
npm run demo:clean
```

Cleanup refuses records that do not match the demo markers and deterministic
IDs. Do not run it against the founder's `demo-rvnb-local` data or an emulator
containing unrelated tests. If the persistent snapshot itself must be removed,
first verify its exact project-specific path and obtain approval; do not delete
or overwrite another demo snapshot.

## Fresh-clone verification record

The second-person fresh-clone walkthrough required by FD-P2-12 remains
independent work. The implementer may prepare this runbook but must not claim
that a second person completed it. The verifier should record the fresh-clone
commit SHA, Node/npm versions, commands, observed startup/seed results, booking
ID, cleanup result, and any deviation without including the generated password.

## Scope boundary

This local runbook does not authorize deployment, production Firebase access,
database migration, live Maps access, Phase 3 implementation, or Phase 2
acceptance.
