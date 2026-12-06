# Architecture

Next.js serves the customer marketplace. Two Vite applications provide owner and administrator workflows. Each frontend proxies same-origin requests to an Express modular monolith. Prisma maps domain records to PostgreSQL and PostGIS. Redis and BullMQ schedule expiration. PostgreSQL owns availability, payment records and notification history. Socket.IO delivers in-app updates to authenticated sessions.

Development uses isolated fictional records for Egypt's North Coast and Ain Sokhna. All amounts are integer piastres. Calendar dates represent Cairo civil dates, with UTC instants for session and booking deadlines.
