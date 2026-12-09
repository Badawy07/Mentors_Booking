# Mentors Booking platform upgrade

## Implemented behavior

- Customers can reach the two coastal catalog results from the main navigation. Available destinations, their descriptions, and their resorts come from PostgreSQL. The customer hero uses the administrator’s bilingual headline, description, and selected project image when a published homepage record exists.
- The three portals share a notification history and toast interface. Notification records have timestamps and can link to the related booking, property, or identity review. Unread items can be marked individually or in bulk. Realtime reconnects refresh the history. Initial history establishes a baseline so a reload does not replay notices. Optional sounds require interaction in the current tab. Browsers with the Web Locks API coordinate playback across tabs on the same origin.
- Owners can copy a listing into a draft and archive eligible listings. The copy includes the listing fields and media references owned by the same account. It starts without bookings, reviews, or inventory blocks. Archive preserves historical records. An active request, hold, or reservation prevents archival.
- Admins can edit homepage content, manage destination descriptions and availability, search and page through accounts on the server, and suspend or reactivate customer and owner accounts. Suspension requires a reason and revokes active sessions. The account status endpoint accepts only customer and owner targets. Property moderation, destination changes, homepage publications, and account status changes write audit entries.
- Disabling a destination removes its public inventory and blocks new requests. Existing booking actions continue through their normal authorization, availability, and payment checks.
- Owners set minimum and maximum nights in the pricing step. Catalog search and the booking API enforce those limits, and listing copies retain them. Migration `202612060003_stay_limits` preserves the existing 1–30 night range for older listings.
- The owner listing editor has six steps for basic information, location, property details, pricing, photos, and review. Existing draft and moderation endpoints handle saving and submission.
- Administrators can correct a customer or owner display name with a recorded reason. The update leaves credentials, roles, and sessions intact.
- Submitted customer search filters survive refresh in the same tab. Restoration clears expired date ranges and unavailable location selections.

## Components and files

| Area | Files |
| --- | --- |
| Homepage configuration | `backend/src/modules/homepage.ts`, `shared/homepage-panel.tsx`, `frontend/customer/app/page.tsx` |
| Destination, booking, and property lifecycle | `backend/src/modules/places.ts`, `catalog.ts`, `booking.ts`, `management.ts`, `shared/places-panel.tsx` |
| Account access and status | `backend/src/modules/auth.ts`, `management.ts`, `shared/dashboard.tsx` |
| Notification delivery and interface | `backend/src/app.ts`, `backend/src/modules/booking.ts`, `management.ts`, `shared/notification-center.tsx`, `shared/notifications.css` |
| Shared types and customer rendering | `shared/client.ts`, `shared/package.json`, `frontend/customer/app/marketplace.tsx`, `layout.tsx`, `style.css` |
| Verification | `backend/tests/booking.test.ts`, `tests/e2e/workflows.spec.ts` |

## Database and API

Migration `202612060002_marketplace_content` adds bilingual destination descriptions and availability flags, the homepage and audit tables, the archived listing status, notification categories and resource references, and account suspension timestamps. Existing destinations remain enabled. Existing notices receive the general update category. The migration preserves existing rows and does not reset the database.

| Endpoint | Access and behavior |
| --- | --- |
| `GET /api/homepage` | Public published hero settings or an empty configuration |
| `PUT /api/admin/homepage` | Administrator publishes the bilingual hero and an approved local image |
| `GET /api/admin/destinations` | Administrator sees enabled and disabled destinations |
| `PUT /api/admin/destinations/:id` | Administrator updates the destination, availability, and descriptions |
| `POST /api/owner/properties/:id/duplicate` | Owner copies a listing they own |
| `POST /api/owner/properties/:id/archive` | Owner archives an eligible listing they own |
| `PUT /api/admin/users/:id/status` | Administrator suspends or reactivates a customer or owner with an audit reason |
| `GET /api/admin/users?page=0` | Administrator lists accounts with server-side search, role filtering, sorting, and pagination |
| `POST /api/notifications/:id/read` | Signed-in recipient marks one of their notifications as read |
| `GET /api/admin/audit` | Administrator browses general administrative audit records, with a resource filter and cursor pagination |
| `PATCH /api/admin/users/:id/profile` | Administrator updates a customer or owner display name and records an audit reason |

The admin audit screen lives in `shared/audit-panel.tsx`. It displays actor and resource identifiers, action, reason, and timestamp. Identity document access remains in its separate audit store. The owner listing wizard supports moving newly selected images earlier or later before upload.

## Run locally

From the repository root in PowerShell, start the project’s existing PostgreSQL and Redis services if they are down. Use the existing local configuration in `.env`.

```powershell
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run dev
```

The default ports are 3000 for customers, 5173 for owners, 5174 for administrators, and 4000 for the API. If the Windows `tsx` watcher fails, build first and run the compiled backend in its own terminal.

```powershell
npm.cmd run build
npm.cmd --prefix backend run start
```

When using the compiled backend, start the built portals in separate terminals with `npm.cmd --prefix frontend/customer run start`, `npm.cmd --prefix frontend/owner run start`, and `npm.cmd --prefix frontend/admin run start`.

Run `npm.cmd test` for backend integration coverage and `npm.cmd run test:e2e` against the running local portals. The reservation workflow provisions temporary dashboard credentials so an existing demo password change does not prevent the test from starting.

## Browser captures

- [Customer marketplace](../previews/customer-home-desktop.png)
- [Arabic mobile marketplace](../previews/customer-home-ar-mobile.png)
- [Owner notifications](../previews/owner-notifications-desktop.png)
- [Admin homepage editor](../previews/admin-homepage-content-desktop.png)
- [Admin audit on desktop](../previews/admin-audit-desktop.png) and [mobile](../previews/admin-audit-mobile.png)

## Verification results

- Backend integration suite passed all 16 tests, including audited display-name editing and credential preservation, the administrator-only audit endpoint, stay length enforcement, account suspension, cross-account notification reads, and booking integrity after a destination is disabled.
- Playwright passed all five local Chromium workflows, including the dedicated search filter restoration test, the three-portal reservation, realtime owner notification, sound preference persistence across reload, independent sessions, and mobile Arabic search.
- Workspace TypeScript checks and production builds passed. No field performance measurement or full accessibility conformance audit was performed.

## Real-time notification phase

- Booking requests, approval or rejection, payment-required holds, recorded sandbox deposits, cancellations, stay transitions, reviews, and upcoming arrival and departure reminders use database-backed history. The BullMQ worker creates reminders with deterministic identifiers so repeat runs cannot insert duplicates.
- Administrators receive new request, recorded deposit, cancellation, support, and owner verification queue events. Notification delivery uses existing authenticated Socket.IO sessions and re-fetches private history over the API. Sandbox notifications explicitly identify sandbox payments.
- All three portals use the project-owned `frontend/customer/public/notification.wav` chime. The existing mute preference controls playback. A permitted click or keypress unlocks audio without replaying historical notices. Web Locks coordinate playback across same-origin tabs.
- Shared toast rendering supports success, error, warning and information styles. Dashboard mutations and portal request failures use the shared feedback queue. Persistent notifications also appear as toasts.
- Dedicated backend coverage verifies recipient isolation, repeated request and payment idempotency, and reminder deduplication. No database migration is required for this phase.
- All 17 backend tests, five Playwright workflows, TypeScript checks, and production builds passed. Chromium verified live booking notices in three separate sessions, owner audio playback, and the customer’s payment-required update. The customer polling route now avoids the trailing-slash redirect that previously prevented connection. Desktop and mobile [owner notification screenshots](../previews/owner-notifications-desktop.png) were refreshed.
- Open acceptance coverage includes cross-tab audio and reconnect fault injection, comprehensive operational alerts, and action-specific toast coverage across every form. Live payment verification and external delivery depend on their configured providers.

## Phase 02 presentation and background

- The owner and admin sign-in screens now use the full viewport with a centered, non-repeating, aspect-ratio-preserving cover image. The customer sign-in overlay uses the same cover treatment. The dashboards themselves retain their solid backgrounds.
- The customer marketplace now has a photographic backdrop beneath the hero and on search and other main views. Cards and content panels retain opaque or near-opaque surfaces. Existing listing photographs and managed hero settings are preserved.
- The backdrop uses the existing local `frontend/customer/public/images/hero.webp` as a fallback. The source and commercial-use terms of the selected replacement candidate were verified on the [Gene Giromini photo page](https://unsplash.com/photos/modern-house-on-rocky-coastline-overlooking-the-ocean-LPG4arfWvxg) and [Unsplash License](https://unsplash.com/license). Both the Unsplash download endpoint and its image CDN refused the workspace connection. The candidate is excluded from runtime, and the fallback's original source has not been independently verified in this phase.
- Button sizes, pressed states, mobile navigation spacing, and form and panel overflow were adjusted within the existing design system. The existing submission guards and notification behavior remain in place.
- Browser captures are stored in `previews/`: owner and admin sign-in, customer home and search, customer property details, and owner and admin overview. Each has desktop and mobile versions.
- Chromium passed horizontal-overflow checks at 360, 390, 768, 1024, 1440, and 1920 px for the portal sign-in and overview screens, customer home, search results, and property details. All five Playwright workflows passed, including the booking and realtime notification regression. All 17 backend tests, TypeScript checks, and production builds passed.

## Phase 03 availability and continuous booking

- Publication and inventory are independent. A paid, confirmed, or completed booking never changes listing publication. Undated catalog searches continue to show published stays.
- Nights are half-open intervals in Cairo calendar dates. A July 10–15 stay occupies July 10–14. July 15 can be used as a new check-in. Pending requests do not reserve inventory. An approved request becomes an expiring payment hold. Confirmed, checked-in, checked-out, and completed stays keep their original occupied nights. Cancelled, rejected, and expired bookings release inventory.
- Overlap checks, blackout writes, approvals, and payment capture retain the property transaction lock. Payment repeats return the existing capture, and new captures recheck availability while excluding their own hold. The booking row lock serializes the status check with the expiration worker. PostgreSQL's existing half-open overlap exclusion constraint remains the final guard.
- The public availability endpoint adds an occupancy type to each date range and exposes no booking or customer identifiers. The customer calendar differentiates reserved and owner-blocked nights, and conflicting selections suggest a later date to check. The authorized `GET /api/inventory/:id` endpoint powers owner and administrator calendar views.
- No schema migration or payment-provider change is required. A suggested date is checked again when the customer selects a full stay. Customer calendar pages show 28 nights at a time; the date fields also support the full configured stay range.
- All 18 backend tests and five Playwright workflows passed. The suites cover public visibility after payment and completion, half-open overlaps, adjacent reservations, cancellation, expiration, owner blocks, concurrent approval and payment, stay limits, private inventory access, and calendar rendering. TypeScript checks and production builds passed.

## Phase 04 same-account host onboarding

- A verified customer can choose **Become a Host**, submit proof of rental authorization, and view the separate host application's status. The original customer identity review remains independent. Administrators approve, reject, or request resubmission under **Host applications**, with encrypted documents and audited access and decisions.
- Approved customers and existing owners can switch between the customer and hosting portals using independent cookies. The source portal issues a random one-time handoff valid for 60 seconds. The browser passes it in a URL fragment, removes the fragment before redemption, and exchanges it for a new mode-scoped session. The server verifies current account eligibility at redemption and on each protected request. Administrator mode cannot be selected or redeemed through switching.
- Both modes keep the same user ID, bookings, reviews, favorites, credentials, and account notification history. Booking views apply the active portal's role filter. Suspended accounts lose sessions and cannot redeem a handoff. No owner access is granted until the host application is approved.
- Migration `202612060004_host_activation` adds the host application table and optional mode and handoff fields on sessions. Existing sessions and users retain their original modes and credentials. Host authorization uses the existing `IDENTITY_ENCRYPTION_KEY` and document retention period.
- Configure `OWNER_PUBLIC_URL` for the customer frontend and `VITE_CUSTOMER_PUBLIC_URL` for the owner frontend when deploying on different public origins. Set the Vite value before building the owner frontend. The existing localhost defaults support local development.
- All 19 backend tests and six Playwright workflows passed, along with TypeScript checks and production builds. Tests cover approval, password and account data preservation, rejection of unauthorized portal access and token replay, suspension, and the browser round trip without another login. Captures show the [customer application](../previews/customer-host-application-desktop.png) and [hosting mode](../previews/owner-switched-mode-desktop.png).

## Phase 05 owner listing workflow

- The six-step wizard checkpoints validated steps on the server. **Save and close** saves the active form, and **Resume listing draft** restores its step, values, and saved media. One unfinished wizard is kept per owner. **Discard progress** removes that checkpoint while leaving saved listings intact.
- The owner dashboard now includes a Guest reviews view backed by existing property reviews. The wizard also stores property size and guest suitability alongside its existing location, room, price, stay-length and amenity fields.
- Successfully uploaded photos are checkpointed individually. Owners can change the cover and reorder or remove saved photos. Existing listing photos are kept when editing unless explicitly removed. Final creation uses an owner-scoped idempotency key so a retry returns the existing draft.
- The media step includes optional MP4 upload, progress, preview, and removal. PostgreSQL stores video in the existing media table. The server accepts H.264 MP4 up to 25 MB, three minutes and 4K after probing the actual file. Unpublished video requires owner or administrator access. Public property details fetch video only on playback, and streaming supports HTTP byte ranges.
- Windows development needs `ffprobe.exe` on PATH or `FFPROBE_PATH` set to its absolute path. The production application Dockerfile installs the FFmpeg package. The local workspace had no `ffprobe` executable and could not reach the Windows binary download host. Upload validation therefore fails with HTTP 503 for an MP4 that reaches the probe. No external storage credentials are required.
- To run the real-video acceptance test after installing the validator, set `TEST_MP4_PATH` to an actual short H.264 MP4 and run `npm.cmd test`. The test verifies upload, private access, and byte-range playback. Malformed and unauthorized uploads are covered in the default suite.
- Migration `202612060005_listing_progress` adds owner-scoped wizard progress, idempotent listing creation keys, optional video and property size fields, and media MIME metadata. Existing photos retain their WebP metadata, and existing listings and reservations required no data rewrite.
- Local verification passed 21 backend tests and all six Playwright workflows, along with TypeScript checks and production application builds. The real-MP4 test was skipped because the validator and a working fixture were unavailable. The browser reservation workflow verified draft recovery after reload, persisted photo order and cover, moderation, booking and availability, and owner access to the resulting guest review.
- Captures include the recovered media step on [desktop](../previews/owner-listing-media-desktop.png) and [mobile](../previews/owner-listing-media-mobile.png), and the listing review on [desktop](../previews/owner-listing-review-desktop.png) and [mobile](../previews/owner-listing-review-mobile.png).

## Phase 06 administrator and homepage management

- The Accounts view retains audited display-name changes, suspension, reactivation, and searchable pagination. Administrators can open recent customer and hosting history, including property, verification status, booking, review, payment, refund, and payout records. The activity API returns selected data and excludes credentials and identity documents.
- Property moderation requires a rejection reason. Administrators can review listing media, suspend publication and republish a suspended listing, with an audited reason. Suspension leaves all booking and payment rows intact and blocks new requests or approvals while the listing is suspended. Existing accepted holds and the cancellation/payment state machines remain in place.
- Customers can report a published property through private support. Staff can filter property reports and resolve them through the existing support workflow. Report resolution records the property and ticket identifiers in the audit log.
- Administrators can search and filter the reservation ledger on the server, with pagination and recorded payment and refund status. Overview counts come from current database records. The owner count includes approved same-account hosts who remain eligible. Sandbox deposit totals and net commission are labeled separately.
- The homepage editor manages bilingual hero text, hero image, page background, featured properties and destinations, visibility and ordering, banners, offers, events, announcements, FAQs, contact information, and policy text. Uploaded images use the existing validated WebP pipeline. Preview images and customer rendering use local assets, and the existing coastal background remains the default. Publishing is audited.
- Migration `202612070001_admin_homepage` adds optional homepage sections, property references on support reports, structured audit details, and the suspended listing state. Existing records and audit history are preserved.
- Verification passed 23 backend tests, all seven Playwright workflows, workspace TypeScript checks, and production builds. The pre-existing real-MP4 test was skipped because its fixture is unavailable. Tests cover administrator authorization, private reports, account history, audited suspension, confirmed-reservation preservation, and publishing content that appears on the public homepage. Captures include the admin editor on [desktop](../previews/admin-homepage-phase06-desktop.png) and [mobile](../previews/admin-homepage-phase06-mobile.png), and the published homepage on [desktop](../previews/customer-published-homepage-desktop.png) and [mobile](../previews/customer-published-homepage-mobile.png).

| Endpoint | Administrator or public use |
| --- | --- |
| `GET /api/admin/users/:id/activity` | Recent account history without secrets |
| `GET /api/admin/reservations` | Search and paginate reservation, payment, and refund records |
| `PUT /api/admin/properties/:id/publication` | Suspend or republish with a recorded reason |
| `POST /api/media/homepage` | Validate and upload an administrator-owned WebP publication asset |
| `PUT /api/admin/homepage` | Publish hero and optional ordered content sections |
| `POST /api/support` | Existing private endpoint now accepts an optional reported property identifier |

### Remaining original administrator requirements

Admin-created accounts with invitation delivery, secure password recovery, profile edits beyond display names, eligible account archival, granular owner permissions, administratively created or edited listings, admin archival, property category and amenity catalogs, and identity-audit browsing remain open. Account activity shows recent records, and the property picker uses the existing bounded property feed. Disputes use support and the existing guarded cancellation process. A separate dispute case lifecycle remains open. Host policy text can be published as homepage content. Owner-only announcements, owner CMS delivery, and configurable onboarding and media policy enforcement remain open. Existing destinations, compounds, marketplace settings, and admin-role isolation remain in place.

## Phase 07 final verification

The [final platform audit](final-platform-audit.md) maps the upgrade and Phase 01–07 requirements to evidence, incomplete local work, or external dependencies. It also records the security review and provider configuration and verification steps.

- Customer advanced filters now expose minimum nightly price, bilingual keyword search and amenities. The guest selector covers the supported 1–30 range. These filters use the existing catalog API and survive a refresh after submission.
- Signing out now revokes unused mode-switch handoffs for that account. Other already authenticated portal sessions remain valid.
- Phase 07 modified `backend/src/modules/auth.ts`, `backend/src/modules/catalog.ts`, `frontend/customer/app/marketplace.tsx`, `backend/tests/booking.test.ts`, and `tests/e2e/workflows.spec.ts`. No migration was required for these changes. Earlier phase migration and setup details remain in this report.
- The final run passed 25 backend tests, eight Chromium Playwright workflows, TypeScript checks, and production builds. One opt-in real-video test was skipped. The loopback catalog smoke recorded zero failures in 40 requests at four concurrent clients, with a 68 ms p95. Current screenshot links and remaining readiness work are in the final audit.

## Open scope

- Real-video acceptance on a host with the validator, a full-screen mixed-media gallery, and configurable admin video publication policy.
- Weekend pricing and expanded geospatial property editing.
- Remaining administrative scope is listed under Phase 06, including account provisioning and archival, owner-only content and policy controls, and administrative listing creation and editing.
- Complete notification event coverage and production traffic, accessibility, and field performance verification.

### Remaining requirements by upgrade phase

| Phase | Open work |
| --- | --- |
| Customer and authentication | Guest/host account chooser for signed-out visitors and complete bilingual navigation and responsive review. |
| Notifications | General success/error/warning toasts, full event coverage including owner registration, payment failure and announcements, reconnect burst and cross-tab sound verification. |
| Media | Valid-video acceptance with the configured validator, admin publication policy, dedicated generated posters, and full-screen mixed-media viewing. |
| Owner | Coordinates, weekend prices, richer availability and property performance, and remaining lifecycle states. |
| Admin | The account, property, booking, CMS, marketplace policy and audit gaps listed above. |
| Interaction and refresh | Shared button variants and loading states, scroll and search results restoration, persisted non-sensitive listing edits and coverage of error and retry paths. |
| Destinations | Custom cover uploads and an end-to-end verification of admin editing, disable and re-enable. |
| Performance and accessibility | Production load and field metrics, complete keyboard and RTL review, accessibility audit, and media optimization after video support. |
| Verification | End-to-end tests for the remaining workflows, failure paths, media authorization, and broader device and language coverage. |

Live payment and external delivery require the provider access listed in [the original master prompt audit](MASTER_PROMPT_AUDIT.md). The local work listed above remains implementation scope.
