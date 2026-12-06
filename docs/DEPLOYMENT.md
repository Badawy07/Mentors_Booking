# Deployment

The local workflow is in the root README. The configuration in `infrastructure/compose.production.yml` is a deployment starting point. It separates the API, customer app, dashboard static servers, database, Redis and migration job. The application ports are bound to loopback. No deployment has been authorized.

Use Node 24 for the build. Supply a unique `POSTGRES_PASSWORD` and a corresponding `DATABASE_URL`. Keep `DEMO_MODE=false`, configure `API_BIND` and `API_PORT` for the API listener, and point the customer build and runtime `API_ORIGIN` at the internal API. `REDIS_URL` identifies the queue service. Configure separate TLS hostnames for the workspaces so their sessions are independent. Keep PostgreSQL and Redis private and provision an application role with the minimum database privileges.

```sh
docker compose -f infrastructure/compose.production.yml config --quiet
docker compose -f infrastructure/compose.production.yml build
```

The production configuration intentionally requires operator provisioning for database, admin access, TLS, logging, storage and external integrations. See the [production checklist](PRODUCTION_CHECKLIST.md).

In Codex Cloud, pass the environment’s CA bundle to BuildKit so npm can verify the registry through the managed proxy:

```sh
docker build --secret "id=proxy_ca,src=$CODEX_PROXY_CERT" --target application -f infrastructure/Dockerfile -t mentors-booking:app .
docker build --secret "id=proxy_ca,src=$CODEX_PROXY_CERT" --target dashboard -f infrastructure/Dockerfile -t mentors-booking:dashboard .
```

Use the default Docker build network. The CA is mounted for dependency installation and excluded from the image.

For a working document intake, inject a 32-byte hex `IDENTITY_ENCRYPTION_KEY` through secure environment configuration and set `IDENTITY_RETENTION_DAYS` (1–90, default 30). Preserve the key across reschedules. Restrict database backup access because backups can contain encrypted identity files. See the [integration requirements](MASTER_PROMPT_AUDIT.md#production-credentials-and-access).
