# Browser screenshots

The Playwright suite captures actual pages of the local application with fictional content. Desktop captures use a 1440×1000 viewport and mobile captures use a 390×844 viewport.

- Customer files cover the homepage, search, property detail, booking request, sandbox checkout, bookings and vacation itinerary.
- Owner files cover the overview, listing wizard, availability calendar and request review.
- Admin files cover the overview, property moderation and sandbox finances.
- `*-ar-mobile.png` files show Arabic RTL on mobile.

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Customer home | [Desktop](customer-home-desktop.png) | [Mobile](customer-home-mobile.png) |
| Search results | [Desktop](customer-search-desktop.png) | [Mobile](customer-search-mobile.png) |
| Property details | [Desktop](customer-property-desktop.png) | [Mobile](customer-property-mobile.png) |
| Booking request | [Desktop](customer-request-desktop.png) | [Mobile](customer-request-mobile.png) |
| Sandbox checkout | [Desktop](customer-sandbox-checkout-desktop.png) | [Mobile](customer-sandbox-checkout-mobile.png) |
| Customer bookings | [Desktop](customer-bookings-desktop.png) | [Mobile](customer-bookings-mobile.png) |
| Vacation itinerary | [Desktop](customer-vacation-desktop.png) | [Mobile](customer-vacation-mobile.png) |
| Owner overview | [Desktop](owner-overview-desktop.png) | [Mobile](owner-overview-mobile.png) |
| Owner request | [Desktop](owner-request-desktop.png) | [Mobile](owner-request-mobile.png) |
| Owner calendar | [Desktop](owner-calendar-desktop.png) | [Mobile](owner-calendar-mobile.png) |
| Add property | [Desktop](owner-wizard-desktop.png) | [Mobile](owner-wizard-mobile.png) |
| Admin overview | [Desktop](admin-overview-desktop.png) | [Mobile](admin-overview-mobile.png) |
| Property verification | [Desktop](admin-property-verification-desktop.png) | [Mobile](admin-property-verification-mobile.png) |
| Financial management | [Desktop](admin-finances-desktop.png) | [Mobile](admin-finances-mobile.png) |
| Customer identity submission | [Desktop](customer-identity-desktop.png) | [Mobile](customer-identity-mobile.png) |
| Administrator identity review | [Desktop](admin-identity-review-desktop.png) | [Mobile](admin-identity-review-mobile.png) |
| Sandbox payout management | [Desktop](admin-payouts-desktop.png) | [Mobile](admin-payouts-mobile.png) |
| Arabic home | | [RTL mobile](customer-home-ar-mobile.png) |
| Arabic search filters | | [RTL mobile](customer-filters-ar-mobile.png) |

Run `CHROMIUM_PATH=path/to/chromium npm run test:e2e` to refresh the captures.
