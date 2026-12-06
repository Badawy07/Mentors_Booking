# Database

PostgreSQL 16 with PostGIS and btree_gist runs on the local Compose network. The Prisma schema and SQL migrations are under `database/prisma/`. The migration adds an exclusion constraint for active reservations and a spatial index for optional property coordinates. Location filtering currently uses destination and compound relationships.

`npm run db:generate` generates the Prisma Client into the installed workspace. `npm run db:migrate` runs the checked-in SQL through the npm-distributed Prisma WebAssembly schema engine and PostgreSQL driver. This path avoids a separate binary download. Use Node 24 for WebAssembly module support. The engine records applied migrations in PostgreSQL. Do not edit a migration after applying it to a shared environment.

`npm run db:seed` adds fictional listings and experiences using stable IDs. It is gated by development mode and preserves existing records on subsequent runs. See [ERD](ERD.md).
