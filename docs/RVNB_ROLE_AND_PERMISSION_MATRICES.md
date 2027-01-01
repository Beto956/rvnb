# RVNB Role and Permission Matrices

## Role capability policy

| Role | Initial setup | Public content | Marketplace submissions | In-app notifications | Host listing writes | Owner administration |
|---|---|---|---|---|---|---|
| Signed out | Denied | Public reads only | Denied | Denied | Denied | Denied |
| Unverified signed-in | Users/member profile setup allowed | Public reads only | Denied | Own readAt allowed | Denied | Denied |
| Verified guest/traveler | Allowed | Allowed where owned and scoped | Allowed | Own recipient notifications | Denied | Denied |
| Verified host | Allowed | Allowed where owned and scoped | Allowed | Own recipient notifications | Trusted callable only | Denied |
| Owner/admin | Server-managed | Server-managed | Server-managed | Server-managed | Server-managed | Owner-only server controls |

Host role assignment is performed through the verified `requestHostRole` callable. Signup creates a `guest` role. Owner/admin claims remain server-only.

## Collection and Storage boundary summary

| Collection/path | Public reads | Participant/owner reads | Client create/update | Trusted server |
|---|---|---|---|---|
| `users/{uid}` | No | Owner | Initial guest setup; bounded profile fields | Role/onboarding updates |
| `memberProfiles/{uid}` | Published only | Owner | Bounded profile fields | No privileged role writes |
| `listings/{id}` | Public-safe fields | Host owner | Denied | Listing callables |
| `listingPrivate/{id}` | None | Verified host | Denied | Listing callables |
| `listingWriteReceipts/{id}` | None | None | Denied | Server |
| `bookings/{id}` | None | Participant/host | Denied | Booking callables |
| `bookingPrivate/{id}` | None | Approved participant/host | Denied | Booking callables |
| `conversations/{id}` | None | Participants | Denied | Messaging callables |
| `conversations/{id}/messages/{id}` | None | Participants | Denied | Messaging callables |
| `notifications/{id}` | None | Recipient | readAt only | Notification creation |
| `spotRequests/*` | None | Requester/owner | Draft subprofiles only when verified | Request callables |
| `spotRequestPublic/*` | Approved host board/open only | Requester/authorized host | Denied | Request callables |
| `reviews/{id}` | Published only | Owner/moderation | Verified signed-in, server-eligible | No direct privileged update |
| Community/intake | Scoped public data | Requester/owner | Verified signed-in only | Some trusted callables |
| Storage listing photos | Public listing photos only | Owner where applicable | Trusted photo callable/uploads under Rules | Photo metadata callable |

The matrix is implementation policy, not independent acceptance evidence.
