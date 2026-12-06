# Decisions

- Pending requests can overlap. Approval allocates inventory. Half-open date intervals let a new guest arrive on the preceding guest's departure date.
- The database exclusion constraint is the final authority on overlapping reservations. Booking writes and calendar edits lock the property before checking availability.
- Store 20% deposit and 5% commission alongside the agreed total. Round to the nearest piastre. Sandbox capture atomically posts a balanced ledger.
- Only a local sandbox adapter is implemented. The application requires explicit development mode and refuses to start with it enabled in production.
- Prisma Client and the migration runner use registry-distributed WebAssembly artifacts. The native engine download host is outside the selected cloud environment's allowed destinations. npm lockfile integrity checks remain active.
- Development uses the compiled Next.js application on port 3000. In this cloud instance the development HMR connection did not initialize the browser reliably. The Vite dashboards still support hot reload. Set `CUSTOMER_HMR=true` on systems with working Next.js hot reload.
- The customer and owner workspaces expose structured support tickets. Only the requester and administrators can read them. No direct owner-customer messaging is implemented.
- Sandbox booking cancellation policies are clearly marked development examples. The booking keeps the policy identifier selected at request time. The sandbox ledger posts refund reversals atomically.
