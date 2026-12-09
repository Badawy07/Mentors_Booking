FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/customer/package.json frontend/customer/package.json
COPY frontend/admin/package.json frontend/admin/package.json
COPY frontend/owner/package.json frontend/owner/package.json
COPY shared/package.json shared/package.json
RUN --mount=type=secret,id=proxy_ca \
    if [ -f /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; \
    npm ci --ignore-scripts --fetch-retries=1 --fetch-timeout=30000
COPY --chown=node:node . .
RUN npm run db:generate && API_ORIGIN=http://api:4000 npm run build
FROM build AS application
ENV NODE_ENV=production DEMO_MODE=false API_BIND=0.0.0.0
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
USER node
CMD ["node", "backend/dist/server.js"]
FROM nginx:alpine AS dashboard
COPY infrastructure/dashboard.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/frontend/owner/dist /srv/owner
COPY --from=build /app/frontend/admin/dist /srv/admin
RUN chmod -R a+rX /srv/owner /srv/admin
