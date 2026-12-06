# API

REST endpoints use the `/api` prefix. The API exposes a Swagger route inventory at `/api-docs`. Submit mutation bodies as JSON. Sign in with `POST /api/auth/login` and retain the HTTP-only session cookie. Responses use JSON, with `error` on failed requests.

| Route | Use |
| --- | --- |
| GET /api/health | Database readiness |
| POST /api/auth/register | Customer or owner registration |
| GET /api/auth/me | Resolve session |
| POST /api/auth/logout | Revoke session |
| GET /api/destinations | Destinations and their compounds |
| GET /api/properties | Published stays and budget alternatives |
| GET /api/properties/:id | Public listing details |
| GET /api/experiences | Filter by destination and experience kind |
| GET, PUT /api/favorites | Read favorites or update by property ID |
| GET, POST /api/bookings | Read role-scoped bookings or create a request |
| POST /api/bookings/:id/action | Approve, reject, cancel, pay, check in, check out or complete |
| PUT /api/bookings/:id/itinerary | Generate or save itinerary |
| POST /api/bookings/:id/review | Review a completed stay |
| GET /api/notifications | Read account notification history |
| POST /api/notifications/read | Mark account notifications read |
| GET, POST /api/owner/properties | View or create listings |
| PATCH /api/owner/properties/:id | Edit a draft or rejected listing |
| POST /api/owner/properties/:id/submit | Submit a listing for review |
| POST /api/owner/properties/:id/blackouts | Block dates |
| DELETE /api/owner/blackouts/:id | Remove a blocked range |
| GET /api/admin/overview | Database-backed aggregate report |
| GET /api/admin/properties | Review listings |
| POST /api/admin/properties/:id/moderate | Publish or reject a listing |
| GET /api/admin/users | Review users |
| GET /api/admin/finances | View sandbox payments and ledger entries |

Search accepts destination, compound, check-in and check-out dates, guests, type, nightly budget in EGP, and sort. It returns exact matches with separate results within a configurable tolerance of up to 10% above budget when fewer than four exact matches exist.

| Additional route | Use |
| --- | --- |
| POST /api/bookings/:id/cancellation | Cancel an eligible stay with a reason and simulate a refund when due |
| GET, POST /api/support | List or open private support tickets |
| POST /api/support/:id/resolve | Administrator resolves and notifies the requester |
| GET, PUT /api/admin/settings | Read and change approval hours, hold hours and budget tolerance |
| PUT /api/admin/destinations/:id | Add or update a destination |
| PUT /api/admin/compounds/:id | Add or update a compound |
| PUT /api/admin/experiences/:id | Add or update an experience |

| Operations route | Use |
| --- | --- |
| POST /api/media | Owner uploads raw JPEG, PNG or WebP (5 MB maximum) |
| GET /api/media/:id | Read moderated media or access an unpublished photo as owner/admin |
| GET, POST /api/verification/me | Inspect status or submit base64 identity and ownership images |
| GET /api/verification/reviews | Admin review queue |
| GET /api/verification/reviews/:id/:document | Audited private image access for administrators |
| POST /api/verification/reviews/:id | Approve, reject or request resubmission |
| GET /api/payouts | Owner-scoped or admin-wide sandbox settlement list |
| POST /api/payouts/:paymentId/simulate | Record an eligible sandbox settlement as admin |
| GET /api/development/deliveries | Inspect development-only captured outbound notifications |
