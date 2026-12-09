# Phase 07 final platform audit

This audit supplements the [original master prompt audit](MASTER_PROMPT_AUDIT.md) with the current upgrade and Phase 01–07 evidence. The original upgrade brief, phase instructions, and project reports were used for traceability. The older audit remains the source for master-spec requirements outside the upgrade brief. Subrequirements in the same row share a status only when they share evidence.

| Requirement | Status | Evidence or gap |
| --- | --- | --- |
| Existing Next.js, Vite, Express, Prisma, PostgreSQL/PostGIS and Redis architecture | Implemented and verified | Workspace builds and local three-portal runs |
| Customer and owner registration, login, logout and administrator isolation | Implemented and verified | Auth and reservation suites, including distinct portal cookies |
| Owner eligibility, proof of authorization, admin approval and same-account switching | Implemented and verified | Dedicated role-switch browser flow and backend authorization tests |
| Existing profiles, credentials, bookings and favorites survive switching | Implemented and verified | Backend role-switch regression; single account and user ID |
| Branded sign-in cover, viewport sizing and basic responsive navigation | Implemented and verified | Chromium layout checks at six widths and login captures |
| Customer background beyond hero and protected listing photography | Implemented and verified | Existing local image and layout captures; property photos remain separate |
| New licensed seaside asset from requested source | Blocked by an external dependency | Image endpoint and CDN unreachable; existing local asset is still used |
| Arabic and English navigation, visual symmetry and accessibility | Implemented but not fully verified | Arabic mobile critical path passes; full translation, contrast, keyboard and assistive-technology audit open |
| Shared button feedback, forms, cards, dialogs and loading | Implemented but not fully verified | Existing flows exercise controls; no exhaustive state-by-state audit |
| Destination, compound, dates, guests, rooms, types, verified, sorting, strict and total budget filters | Implemented and verified | Catalog suite and representative browser flows |
| Minimum nightly price, bilingual keywords and amenities | Implemented and verified | Phase 07 backend and dedicated search browser tests |
| Filter persistence, request cancellation, skeletons and details navigation | Implemented and verified | Reload workflow, gallery and reservation tests |
| Ranking by popularity/rating, map/view/distance/group search, full catalog pagination and scroll restoration | Incomplete | Open original search and interaction requirements |
| Property details, ordered photos, cover and responsive swipe gallery | Implemented and verified | Three-portal listing and photo workflow |
| Video upload progress, preview, validation, removal and range delivery | Implemented but not fully verified | Invalid and unauthorized upload tests pass; successful ingestion needs real MP4 and ffprobe |
| Video posters, duration display, mixed-media fullscreen and configurable publication rule | Incomplete | Optional video and cover poster supported; richer gallery and admin enforcement open |
| Continuous publication, half-open date ranges and back-to-back stays | Implemented and verified | Backend visibility, overlap and adjacent-reservation regressions |
| Customer availability, reserved/blocked differentiation and alternative dates | Implemented and verified | Public range test and browser calendar rendering; suggested date is rechecked when dates are entered |
| Owner and admin availability oversight and authorized reservation details | Implemented and verified | Inventory API authorization and calendar rendering |
| Approval, rejection, expired holds, cancellation, checkout, completion and guest reviews | Implemented and verified | Backend lifecycle and full reservation browser workflows |
| Sandbox payment capture, confirmation, refund, commission and payout | Implemented and verified | Idempotency, reconciliation and reservation tests use explicitly labeled sandbox fixtures |
| Live payment confirmation and payouts | Blocked by an external dependency | No approved provider integration or credentials; sandbox evidence does not establish live readiness |
| Concurrent approval, expiry and duplicate payments | Implemented and verified | Property locks, row locks, half-open database exclusion, repeat-request tests |
| Favorites and booking history | Implemented and verified | Role-switch regressions, API coverage and reservation workflow |
| Persistent realtime notices in all three portals, owner approval and payment-required feedback | Implemented and verified | Three-session browser workflow and recipient-scoped backend tests |
| Notification read controls, unread counts, related links and privacy | Implemented but not fully verified | Owner history and backend recipient tests; exhaustive counter and connection permission tests open |
| Sound preference, autoplay handling and no history replay | Implemented and verified | Owner audio playback and reload browser assertions |
| Cross-tab sound deduplication, reconnect under packet loss and broad operational events | Implemented but not fully verified | Web Locks and reconnect refresh exist; fault-injection and all event variants remain open |
| Success, error, warning and informational toasts | Implemented but not fully verified | Booking and generic portal actions covered; form-by-form feedback remains incomplete |
| Owner dashboard, six-step wizard, saved progress, media recovery and submission | Implemented and verified | Owner leave/resume, cover reorder, moderation and booking browser test |
| Owner property fields, price, size, suitability, amenities and stay limits | Implemented and verified | Wizard and stay rule tests; suitability is a listing attribute |
| Owner duplication, eligible archival, availability and reviews | Implemented and verified | API regressions and owner dashboard workflow |
| Weekend/seasonal rates, geospatial editing, deeper earnings and lifecycle controls | Incomplete | Current owner dashboard retains existing pricing and financial records |
| Admin account views, search/paging, name correction, suspension and reactivation | Implemented and verified | Role and audit tests plus admin browser controls |
| Admin host and identity moderation and private documents | Implemented and verified | Separate queue and role-switch workflow; manual review |
| Admin listing review, publication, reports and auditable reasons | Implemented and verified | Backend preserves confirmed bookings through suspension and republication |
| Admin reservations, payment/refund oversight and guarded cancellation | Implemented and verified | Role-protected paginated reservation API, sandbox lifecycle and activity tests |
| Admin metrics and non-sensitive audit events | Implemented and verified | Counts compared to PostgreSQL and audit endpoint tests |
| Homepage hero, background, featured entities, banners, offers, events, notices, FAQs and policy copy | Implemented and verified | Direct CMS integration test and publish-to-public browser test; media upload path uses existing normalization |
| Homepage section visibility, ordering and image previews | Implemented but not fully verified | Implemented editor and renderer; desktop/mobile captures and limited content combinations |
| Admin account provisioning/recovery/archival, granular permissions and broader listing editing | Incomplete | See Phase 06 open requirements |
| Admin dispute cases, owner-only CMS, onboarding policies, categories/amenity catalogs and identity audit browser | Incomplete | These still need local implementation |
| Destination and compound administration, descriptions and enable/disable | Implemented and verified | Catalog/inventory test protects existing bookings when a destination is disabled |
| Custom destination covers, complete CMS policy and rollout verification | Incomplete | Local approved catalog asset choices are available |
| Redis jobs and reconnect behavior under normal operation | Implemented and verified | Local stack, notification playback and booking lifecycle |
| Image optimization and bounded uploads; video loads on playback | Implemented but not fully verified | Sharp optimization and media validation; full video browser acceptance remains open |
| Production field performance, CDN/cache policy and full independent security review | Incomplete | Local smoke is limited to loopback fixtures |
| Payment, email, SMS, push, automated identity and external media providers | Blocked by an external dependency | See credential and integration table below |
| Backup, restore, CI and production topology | Implemented but not fully verified | Historical independent local restore and build reports; no production rollout or disaster-recovery claim |

## Security review

- Authentication derives password hashes using the existing salted scrypt flow. Privileged operations call server-side role checks. Portal session cookies use HttpOnly, SameSite=Lax and production Secure. Mode handoffs are short-lived, stored by digest, single-use and now revoked on logout. The regression checks that an existing session in the other portal still works.
- Prisma builders and tagged SQL are used for request-driven database access. Public customer content is rendered as React text. Upload MIME types are bounded and photos are decoded and re-encoded. H.264 validation requires ffprobe. No independent malware scan or dependency remediation was performed in this audit.
- Same-origin proxies, JSON requirements, cross-site write rejection, portal-specific cookies and rate limits are in place. The backend separately checks resource ownership and notification recipients. Existing tests cover cross-site writes, private media and document access, administrative actions and cross-account notification reads. No broader penetration-test claim is made.
- Sandbox payments are gated by development configuration. A live provider adapter and signed webhook reconciliation remain prerequisites for verified live payments. The separate InstaPay brief is not satisfied by screenshots or OCR, and no transfer was represented as verified.
- Booking acceptance and payment use property locks, booking-row locking where needed and the database overlap constraint. Backend tests cover concurrent acceptance, payment and refunds as well as cancellation, expiry and back-to-back nights.

## External configuration and verification

Runtime settings already consumed include `DATABASE_URL`, `REDIS_URL`, `IDENTITY_ENCRYPTION_KEY`, `IDENTITY_RETENTION_DAYS`, `PAYMENT_PROVIDER`, `DEMO_MODE`, `API_ORIGIN`, `OWNER_PUBLIC_URL`, and `VITE_CUSTOMER_PUBLIC_URL`. For video, use `FFPROBE_PATH` if ffprobe is outside PATH and set `TEST_MP4_PATH` to a real short H.264 MP4 to run the opt-in regression. Do not put credentials in source or screenshots.

The external variables below describe proposed adapter configuration. The current app does not consume them.

| Integration | Missing credential/configuration and verification |
| --- | --- |
| Live deposits and refunds | Select an approved marketplace provider, provision merchant and public checkout keys, a webhook signing secret, account IDs and environment-specific callback URLs. Suggested: `PAYMENT_API_KEY`, `PAYMENT_PUBLIC_KEY`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_MERCHANT_ID`. Implement hosted checkout and signed webhook reconciliation. Exercise verified success, invalid signatures, duplicate events, failure and refund in provider sandbox first. |
| Owner payouts | Obtain marketplace payout entitlement and owner onboarding/account references. Suggested: `PAYOUT_API_KEY`, `PAYOUT_WEBHOOK_SECRET`. Add payout state reconciliation and prove retry/idempotency with provider test accounts. |
| Email | Choose transactional provider or SMTP, verify sender domain, and provision `EMAIL_API_KEY` or `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `EMAIL_FROM`. Verify delivery, bounce and retry with provider test recipients. |
| SMS | Obtain approved sender ID or messaging service, API credentials and callback secret. Suggested: `SMS_ACCOUNT_ID`, `SMS_API_SECRET`, `SMS_SENDER_ID`, `SMS_WEBHOOK_SECRET`. Test delivery receipts with authorized Egyptian numbers. |
| Push | Provision push project, service identity and web push public/private keys. Suggested: `PUSH_PROJECT_ID`, `PUSH_SERVICE_ACCOUNT`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`. Add subscription lifecycle and verify test-device delivery and revocation. |
| Automated identity | Select the vendor and configure its API and signed callbacks. Suggested: `IDENTITY_PROVIDER_KEY`, `IDENTITY_WEBHOOK_SECRET`, and a KMS key reference. Verify synthetic-document rejection, review, audit and retention in the provider sandbox. Manual review stays available locally. |
| External media | Provision endpoint, region, public/private bucket names and scoped workload identity. Suggested: `MEDIA_STORAGE_ENDPOINT`, `MEDIA_STORAGE_REGION`, `MEDIA_BUCKET`, `IDENTITY_BUCKET`. Verify signed private reads, range playback, lifecycle expiry and isolation across buckets. Local database-backed assets continue to work. |

Use the [local startup instructions](platform-upgrade.md#run-locally) and the [test guide](TESTING.md) for repeatable backend and browser verification. Production readiness depends on closing the security, operations, provider, and performance gaps above.

## Final local run

| Check | Result |
| --- | --- |
| Backend Vitest integration suite | 25 passed, one opt-in real-video case skipped |
| Chromium Playwright suite | Eight passed, including the three-session sandbox reservation, role switching, homepage publishing and dedicated advanced filters |
| Workspace TypeScript and production application builds | Passed across all workspaces |
| Responsive coverage | Critical sign-in, overview, customer home, search and property paths exercised at 360, 390, 768, 1024, 1440 and 1920 px |
| Local catalog smoke test | 40 loopback requests, four concurrent clients, zero errors, p50 13 ms, p95 68 ms. Desktop fixture performance only |

Playwright refreshed desktop and mobile captures under `previews/`, including [sign-in](../previews/owner-sign-in-mobile.png), [customer homepage](../previews/customer-home-desktop.png), [customer search](../previews/customer-search-mobile.png), [property details](../previews/customer-property-mobile.png), [owner media](../previews/owner-listing-media-mobile.png), [owner notifications](../previews/owner-notifications-desktop.png), and [admin homepage management](../previews/admin-homepage-phase06-desktop.png). The browser evidence covers critical flows and does not constitute a full accessibility or cross-browser review.
