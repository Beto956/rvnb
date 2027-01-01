# RVNB Synthetic Demo Runbook

## Start

1. Use a machine with Node 22.
2. Run `npm run demo:start`.
3. Sign in only with a synthetic account ending in `@example.test`.
4. Do not configure or use live Maps keys.

## Seed and reset

Use the existing demo seed/clean scripts only against a demo-prefixed emulator project. Never run seed or clean operations against production.

The synthetic snapshot should preserve deterministic demo IDs and `isDemoRecord` markers.

## Founder replacement booking scenario

The founder replacement booking is a manual isolated-emulator scenario:

1. Sign in as the synthetic host.
2. Create or identify the synthetic listing.
3. Sign in as a synthetic traveler.
4. Submit a pending inquiry.
5. Approve it through the host dashboard.
6. Verify the approved trip appears under My Trips.
7. Record the booking ID and inventory state.

This runbook requires a second-person fresh-clone verification. No live or production scenario is claimed.
