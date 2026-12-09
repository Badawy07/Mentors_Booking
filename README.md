# Mentors Booking

Mentors Booking is a local development marketplace for fictional stays and experiences on Egypt’s North Coast and in Ain Sokhna. It includes a Next.js customer site, separate Vite workspaces for owners and administrators, and an Express API backed by PostgreSQL and Redis.

## Project layout

| Folder | Contents |
| --- | --- |
| `frontend/customer` | Next.js customer website |
| `frontend/owner` | Vite owner dashboard |
| `frontend/admin` | Vite super admin dashboard |
| `backend` | Express routes, domain modules, authentication, worker and backend tests |
| `database` | Prisma schema, migrations, seed data and database tooling |
| `shared` | Shared frontend components, API client and dashboard configuration |
| `infrastructure` | Development launchers, deployment and maintenance scripts |
| `tests` | Browser and load tests and test-runner configuration |
| `previews` | Screenshots captured from the running applications |
| `docs` | Architecture, operations and the master-prompt audit |

## Run locally

Use Node 24, npm, Docker and Docker Compose.

```sh
cp -n .env.example .env
npm ci --ignore-scripts
npm run dev:configure
docker compose up -d --wait
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

| Service | Address |
| --- | --- |
| Customer site | http://localhost:3000 |
| Owner workspace | http://localhost:5173 |
| Admin workspace | http://localhost:5174 |
| API health | http://127.0.0.1:4000/api/health |
| Swagger | http://127.0.0.1:4000/api-docs |

`npm run dev` builds the customer app before starting it. Restart it after customer code changes, or use `CUSTOMER_HMR=true npm run dev` where Next.js hot reload is available. The two Vite workspaces reload during development.

## Reset an account password

From an interactive terminal in the project root, set `DATABASE_URL` in the environment or root `.env` to the database that holds the account. Run the command with the existing account's email.

```sh
npm run accounts:password -- --email admin@mentors.test
```

Enter a password of 12–128 characters and enter it again to confirm. Both entries are hidden. Press Ctrl+C to cancel at either prompt. After a successful reset, the account must sign in again with the new password.

## Start services independently

Install the npm workspace from the project root and initialize PostgreSQL and Redis as shown above. Then run each service in a separate terminal from the project root.

```sh
npm run dev -w @mentors/api
npm run dev -w @mentors/customer
npm run dev -w @mentors/owner
npm run dev -w @mentors/admin
```

Each workspace has its own `package.json` and optional `.env.example`. Copy a workspace template to `.env` inside that workspace only to override that service's root settings. Shell variables take precedence over workspace settings. Keep the database URL, Redis URL and identity encryption key in the root `.env` for migrations and tests. Frontend proxy and port variables are `API_ORIGIN`, `CUSTOMER_PORT`, `OWNER_PORT`, and `ADMIN_PORT`. If you change the API port, update `API_ORIGIN`. The dashboards serve their own copy of the sample photos and require only the API for data.

After `npm run build`, `npm run start -w @mentors/api` and `npm run start -w @mentors/customer` start their built applications. The dashboard `start` commands serve the built frontends for local checks. Build the customer app with the `API_ORIGIN` you intend to use when serving that build. Next.js records its API and Socket.IO proxy destinations at build time.

Development accounts are `customer@mentors.test`, `owner@mentors.test`, and `admin@mentors.test`. Use the value of `DEMO_ACCOUNT_PASSWORD` in your local `.env`. The setup command generates it for a fresh database. If the demo accounts already exist, set the variable to their existing password before running tests. Use separate browser profiles for simultaneous sign-ins on localhost, where cookies are shared across ports.

```sh
npm run typecheck
npm run lint          # TypeScript checks across all workspaces
npm test              # Requires migrated, seeded local PostgreSQL
npm run build
npx playwright install chromium
npm run test:e2e      # Requires the four development services
npm run backup
```

Set `CHROMIUM_PATH` for an existing compatible Chromium binary. Run browser tests against disposable development data. They create a published test listing and a paid sandbox booking. See [testing](docs/TESTING.md) and the [preview index](previews/README.md).

See [progress](PROGRESS.md) for implemented features and outstanding requirements, [architecture](docs/ARCHITECTURE.md) for boundaries, and the [production checklist](docs/PRODUCTION_CHECKLIST.md) for launch prerequisites.
## Platform upgrade

See [the platform upgrade report](docs/platform-upgrade.md) for the latest database migration, API changes, local commands, and open scope.
