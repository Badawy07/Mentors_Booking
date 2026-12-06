# Testing

Run `npm test` against a migrated, seeded development database. The suite covers finance rounding, Cairo summer and winter deadlines, role restrictions, mutation validation, property moderation, booking idempotency, concurrent approvals and deposits, adjacent reservations, expiry, availability filtering and itinerary creation.

Run `npm run test:e2e` with all four services available. Playwright uses separate browser contexts per role. Screens from the runs are written to `previews/`. These tests create demonstration data. `npm run typecheck` checks TypeScript across all workspaces. `npm run build` builds the API and all three web applications.

A representative k6 catalog script is in `tests/load/catalog.js`. Run `k6 run tests/load/catalog.js` against an isolated test instance. The API rate limit applies to the load runner. Tune the run and test topology for an authorized performance baseline.

The verified local browser run used Chromium and passed both tests. The integration suite passed seven tests. The local k6 run passed 200 of 200 requests at 10 concurrent virtual users, with zero HTTP failures and a p95 of 66 ms. These timings describe the seeded local catalog only.
