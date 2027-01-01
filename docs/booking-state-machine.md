# RVNB Booking and Request State Machine

## Booking states

| From | To | Actor | Trusted boundary |
|---|---|---|---|
| null | pending/requested | Traveler | `createBookingInquiry` |
| pending/requested | approved/confirmed | Listing host | `approveBooking` |
| pending/requested | declined | Listing host | `declineBooking` |
| pending/requested/approved/confirmed | cancelled | Traveler or host where authorized | `cancelBooking` |

Legacy status spellings remain compatibility inputs. Unsupported or missing listing/booking types do not approve inventory.

## Request a Spot states

| State | Meaning | Conversion rule |
|---|---|---|
| draft | Private draft | Finalization required |
| open | Published to eligible hosts | A host offer may be accepted |
| pending_confirmation | One offer is awaiting host confirmation | No conflicting offer may be accepted |
| closed | Explicitly closed or abandoned | No conversion |

The authoritative inventory ledger is `inventoryDays` for confirmed inventory-backed listings. `listingReservations` is retained only for legacy compatibility. Release operations must use the matching authoritative representation.
