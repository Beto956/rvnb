# Phase 2 Authorization and Path Matrix

This matrix describes the current local Firestore and Storage rules and the
trusted Functions boundary. It incorporates approved decisions FD-P2-01
through FD-P2-17. It is an implementation reference, not an acceptance result:
the rule suite and independent Reviewer must still verify the listed behavior.

## Role model

The eight acceptance actors are:

1. **Signed out** — no Firebase Auth identity.
2. **Unverified account** — authenticated, `email_verified != true`.
3. **Verified traveler** — verified account with `users/{uid}.role == "guest"`.
4. **Individual host** — verified account with `users/{uid}.role == "host"`.
5. **Commercial host** — same authorization as individual host; there is no
   separate commercial-host claim or role.
6. **Employer / team requester** — same authorization as a verified traveler;
   this is a Request a Spot request type, not a privileged account role.
7. **Prospective landowner** — an account may submit the verified host-interest
   flow, but this status is not a role or access grant. Host Growth intake is
   currently closed.
8. **Owner** — authenticated account with the server-managed `owner: true`
   custom claim. A client profile cannot create or change this claim.

Individual and commercial hosts share the `host` role. Employer and prospective
landowner labels do not independently grant permissions. Unless a row says
otherwise, direct client writes to marketplace records are denied and must use
the listed trusted callable.

## Role capability summary

`Public` means the same read-only projection is available regardless of role.
`Self` means the authenticated account must match the record owner or
participant. `Verified` means Firebase's verified-email claim is required.
`Host` means a verified host-role account. Owner dashboard access is read-only
unless a specific callable explicitly permits an owner moderation action.

| Capability | Signed out | Unverified | Verified traveler | Individual host | Commercial host | Employer/team | Prospective landowner | Owner |
|---|---|---|---|---|---|---|---|---|
| Read public listing projection | Public | Public | Public | Public | Public | Public | Public | Yes |
| Read own listing records | No | Self if hostId matches | No | Self | Self | No | No | Yes |
| Read exact listing/private arrival data | No | No | No | Verified + owns listing | Verified + owns listing | No | No | `listingPrivate` remains host-owner scoped |
| Read public member profiles | Public | Public | Public | Public | Public | Public | Public | Yes |
| Create/update own public member profile | No | No | Verified + Self | Verified + Self | Verified + Self | Verified + Self | Verified + Self | Same self rule |
| Create Request a Spot draft / inquiry | No | No | Verified | Verified | Verified | Verified | Verified | Same account rules |
| Read own Request a Spot records | No | Self | Self | Self | Self | Self | Self | Yes |
| Read open host board / submit linked host response | No | No | No | Host | Host | No | No | Owner read; not host-action substitute |
| Create/manage a listing | No | No | No | Verified host callable | Verified host callable | No | Not until host role | Trusted callable only |
| Create booking inquiry / accept an offer | No | No | Verified traveler | Host response controls are separate | Host response controls are separate | Verified traveler | Verified traveler only if acting as traveler | Trusted callable boundary |
| Approve/decline/cancel booking | No | No | Traveler cancellation only through callable | Own-listing host callable | Own-listing host callable | Traveler cancellation only | Same participant policy | No direct admin write |
| Read/send messages | No | No | Verified participant | Verified participant | Verified participant | Verified participant | Verified participant | Owner read; send only if participant |
| Publish community/review/intake content | No | No | Verified | Verified | Verified | Verified | Verified | Owner moderation/read scope |
| Upload listing photo | No | No | No | Verified + owns listing | Verified + owns listing | No | No | No owner bypass of path ownership |
| Resolve message report | No | No | No | No | No | No | No | Owner callable |

This table intentionally does not imply access from a business label alone.
Employer requests and prospective-host inquiries still use the account's
underlying authentication, verification, ownership, and participant checks.

## Firestore path capabilities

`Get` is a document lookup; `List` is a query. `Client write` lists allowed
client operations; all operations not listed are denied. "Callable" means
clients cannot write directly and must invoke the trusted Functions operation.
Owner read overrides apply only where explicitly stated by the rule.

| Firestore match path | Get / list | Client create | Client update | Client delete | Trusted/server boundary and current test evidence |
|---|---|---|---|---|---|
| `hostGrowthRegistrations/{registrationId}` | Signed-in own-record lookup/list | Denied while intake gate is false | Denied | Denied | `hostGrowthIntakeEnabled()` is false; test coverage must preserve closed intake. |
| `users/{userId}` | Owner or self | Self, guest-only initial shape | Self, limited profile fields; role immutable | Denied | `users can create their own profile but cannot spoof another profile`; `users can access only their own profile and cannot self-upgrade guest to host`. |
| `memberProfiles/{userId}` | Public profile or self | Verified self, schema checked | Verified self, schema checked | Denied | `member profile: owner can create and read; cross-user reads respect visibility`; verified-email tests; omitted optional-field test. |
| `listings/{listingId}` | Owner, host owner, or safe public listing | Denied | Denied | Denied | `createListing` / `updateListing` callables; direct listing create/edit/delete denial tests. Public list uses `publicPrivacyVersion == 1` as the queryable publication invariant; see the list/get note below. |
| `listingPrivate/{listingId}` | Verified listing owner only | Denied | Denied | Denied | Trusted listing callables; host-only private read test. |
| `listingWriteReceipts/{receiptId}` | Denied | Denied | Denied | Denied | Server-only idempotency receipts; direct receipt access denial test. |
| `bookings/{bookingId}` | Owner, stored traveler/host, or listing host | Denied | Denied | Denied | Inquiry, accept, approve, decline, cancel callables; direct mutation and participant-read tests. |
| `bookingEvents/{eventId}` | Owner or verified stored traveler/host | Denied | Denied | Denied | Server-only transition ledger; callable transaction tests assert event identity and persistence. |
| `bookingPrivate/{bookingId}` | Approved participant; no list | Denied | Denied | Denied | Server-only snapshot; private-read participant test. |
| `notifications/{notificationId}` | Recipient only | Denied | Recipient may set only `readAt` from null to request time | Denied | Notification creation is server-only; recipient/read-state rules test. |
| `conversations/{conversationId}` | Owner or verified participant | Denied | Denied | Denied | `getOrCreateConversation` / `getOrCreateSpotConversation`; participant-read and legacy-thread tests. |
| `conversations/{conversationId}/messages/{messageId}` | Owner or verified conversation participant | Denied | Denied | Denied | `sendMessage` callable; direct message writes denied; sender spoofing and terminal-thread tests. |
| `messageReports/{reportId}` | Owner only | Denied | Denied | Denied | Report creation/resolution callables; owner-only resolution test. |
| `prospectiveHostInquiries/{inquiryId}` | Owner only | Denied | Denied | Denied | `createProspectiveHostInquiry` callable; owner-only review. |
| `listingReservations/{listingId}` | Verified listing owner, subject to record identity | Denied | Denied | Denied | Legacy ledger retained for compatibility; reservation ledger direct-write denial test. |
| `dayMeta/{docId}` | Signed-in owner of linked listing | Denied | Denied | Denied | `setListingDayMeta` callable; host-read and trusted-write tests. |
| `listingInventory/{resourceId}` | Denied | Denied | Denied | Denied | `configureListingInventory` / `getHostInventory` trusted boundary. |
| `inventoryDays/{dayId}` | Denied | Denied | Denied | Denied | Trusted reservation ledger; direct reads/writes and transaction tests. |
| `spotRequests/{requestId}` | Owner or requester | Denied | Denied | Denied | Draft/finalize/close callables; requester-scoped reads and direct-write denial tests. |
| `spotRequests/{requestId}/additionalRvs/{profileId}` | Owner or requester | Verified requester with editable draft | Verified requester with editable draft | Verified requester with editable draft | Draft callable owns persisted request state; additional-RV ownership and email-verification tests. |
| `spotRequestPublic/{requestId}` | Owner, requester, or eligible host on open safe projection | Denied | Denied | Denied | `finalizeSpotRequest`, `closeSpotRequest`, response/booking lifecycle callables; projection immutability tests. |
| `spotRequestPublic/{requestId}/additionalRvs/{profileId}` | Owner, requester, or host of open finalized request | Verified requester, draft, source-profile match | Same | Verified requester, editable draft | Public projection is server-published; source matching and verified-delete tests. |
| `spotRequestPrivate/{requestId}` | Owner or requester only | Denied | Denied | Denied | Contact/private data is trusted-callable only; private request detail tests. |
| `reviews/{reviewId}` | Owner or published review | Verified eligible booking participant, deterministic ID | Denied | Denied | Rule-owned create is eligibility checked; review authorization/content tests. |
| `reviewReports/{reportId}` | Owner only | Verified signed-in reporter, deterministic ID | Denied | Denied | Private moderation intake; report ownership and immutability tests. |
| `hostOpportunities/{docId}` | Owner, linked requester/host, or eligible verified host on generic intake | Verified generic submission only; linked responses use callable | Denied | Denied | `submitLinkedSpotResponse` and generic intake callable; requester/host scoping and anonymous-write denial tests. |
| `transportRequests/{requestId}` | Owner or self | Verified self, validated schema | Denied | Denied | Verified transport request tests. |
| `transportInterest/{interestId}` | Owner or self | Verified self, validated schema | Denied | Denied | Verified transport-interest tests. |
| `transportProviders/{providerId}` | Owner or self | Verified self, validated schema | Denied | Denied | Verified provider tests. |
| `insuranceInterest/{interestId}` | Self | Verified self, validated schema | Denied | Denied | Verified insurance-interest tests. |
| `insuranceProviders/{providerId}` | Self | Verified self, validated schema | Denied | Denied | Verified insurance-provider tests. |
| `communityInterest/{interestId}` | Self | Verified self, validated schema | Denied | Denied | Verified community-interest tests. |
| `communityPosts/{postId}` | Owner, active public post, or author | Verified author, validated schema | Verified author; limited active edit or soft-remove | Denied | Community post creation/update/verification tests. |
| `communityPosts/{postId}/replies/{replyId}` | Owner, active public reply, or author | Verified author on active parent | Verified author; limited active edit or soft-remove | Denied | Reply parent/ownership/verification tests. |
| `communityReports/{reportId}` | Owner or reporter; list owner-only | Verified reporter, validated schema | Denied | Denied | Private community moderation; reporter identity and immutability tests. |

### Listing query publication invariant

The public `listings` query is intentionally queryable using the indexed
`publicPrivacyVersion == 1` field. Direct listing writes are denied, and the
trusted listing callables construct/validate the public document and keep exact
location, arrival instructions, and contact details in `listingPrivate`.
Unversioned legacy documents do not qualify for the public list query; a direct
get additionally applies `safePublicListing`. This distinction is the documented
query-safety rationale, not a claim that list and get execute identical checks.
The Rules emulator query test must continue to verify that unfiltered listing
queries fail, the public-version query returns only published safe records, and
host-owner recovery remains available.

## Storage path capabilities

| Storage match path | Get / list | Create | Update | Delete | Test evidence |
|---|---|---|---|---|---|
| `/listingPhotos/{uid}/{listingId}/{fileName}` | Public get; list denied | Verified owner of the linked listing only; new UUID `.webp`, at most 5 MiB, image/webp, restricted metadata | Denied (immutable object names) | Verified listing owner only after the path is no longer referenced | `actual owner can upload; public get allowed; public listing denied`; ownership, unverified, size/type/name, immutability, and reference-safe cleanup tests. |

## Trusted callable operations and server-only writes

Callable authorization is checked using authenticated UID, verified-email
status, stored participant/host ownership, listing type, and/or owner claim as
appropriate. Firebase Admin writes bypass Firestore client rules; this table
does not treat that bypass as an authorization grant.

| Callable group | Primary actor | Server-owned writes |
|---|---|---|
| `requestHostRole` | Verified signed-in account; owner claim is preserved | Host role onboarding timestamp and `users/{uid}.role`; owner claim is not replaced |
| Request a Spot draft/finalize/close and linked response | Verified requester or verified host as appropriate | Source/private request, public projection, response, relationship, notifications |
| Booking inquiry/accept/approve/decline/cancel | Verified traveler or stored host participant | Booking, inventory/reservation ledger, private snapshot, events, notifications, linked request projections |
| Listing create/update/photo operations | Verified host owning the listing | Public/private listing data, revision receipts, photo references |
| Availability/inventory configuration | Verified listing host | Inventory resources, day metadata, availability state |
| Conversation/message/read/report operations | Verified conversation participant; owner only for report resolution | Conversation metadata, messages, notifications, read state, moderation record |
| Generic service/community/host-interest submissions | Verified submitter | Validated owner-stamped intake records |

## Verification state

This matrix records observed rule semantics and the named automated test
families above. It does not certify every role × operation cell as independently
tested. CP-02-02 remains open until the Reviewer reconciles each matrix cell to
an executed allow/deny case or a written waiver. CP-02-01 likewise requires
independent confirmation that the role-level capability summary matches the
approved FD-P2-02 and FD-P2-03 dispositions.
