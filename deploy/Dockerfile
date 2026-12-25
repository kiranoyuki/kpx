# The staging images: `api` (the Node API, which builds its seed database on
# first start) and `web` (Caddy, serving both UIs and proxying /api to the API).
# Everything is compiled here; the server only pulls and runs.
#
#   docker build -f deploy/Dockerfile --target api -t kpx-api .
#   docker build -f deploy/Dockerfile --target web -t kpx-web .

FROM node:26-slim AS build
# Compilers for better-sqlite3 when no prebuilt binary matches the platform.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# Manifests first, so the dependency layer survives source edits.
COPY db/package.json db/package-lock.json ./db/
COPY src/api/package.json src/api/package-lock.json ./src/api/
COPY src/ui-clinic/package.json src/ui-clinic/package-lock.json ./src/ui-clinic/
COPY src/ui-patient/package.json src/ui-patient/package-lock.json ./src/ui-patient/
RUN for p in db src/api src/ui-clinic src/ui-patient; do npm --prefix "$p" ci --no-audit --no-fund || exit 1; done

COPY db ./db
COPY src ./src
# Staging runs on seed data with stub auth on, so the patient site keeps its
# mock sign-in (`src/ui-patient/src/actingPatient.ts`).
ARG VITE_KPX_MOCK_AUTH=true
ENV VITE_KPX_MOCK_AUTH=$VITE_KPX_MOCK_AUTH
RUN npm --prefix db run build \
  && npm --prefix src/api run build \
  && npm --prefix src/ui-clinic run build \
  && npm --prefix src/ui-patient run build \
  && npm --prefix db prune --omit=dev --no-audit --no-fund \
  && npm --prefix src/api prune --omit=dev --no-audit --no-fund

FROM node:26-slim AS api
# sqlite3 is the CLI db/build.sh uses to build the seed database on first start.
RUN apt-get update \
  && apt-get install -y --no-install-recommends sqlite3 \
  && rm -rf /var/lib/apt/lists/* \
  && mkdir -p /data && chown node:node /data
WORKDIR /app
# Same layout as the repo: @kpx/db is a file: dependency, linked to ../../db.
COPY --from=build --chown=node:node /app/db/package.json /app/db/build.sh /app/db/upgrade.sh ./db/
COPY --from=build --chown=node:node /app/db/modules ./db/modules
COPY --from=build --chown=node:node /app/db/upgrades ./db/upgrades
COPY --from=build --chown=node:node /app/db/dist ./db/dist
COPY --from=build --chown=node:node /app/db/node_modules ./db/node_modules
COPY --from=build --chown=node:node /app/src/api/package.json ./src/api/
COPY --from=build --chown=node:node /app/src/api/dist ./src/api/dist
COPY --from=build --chown=node:node /app/src/api/node_modules ./src/api/node_modules
COPY --chown=node:node deploy/start-api.sh ./start-api.sh
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATABASE_PATH=/data/kpx.db
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["./start-api.sh"]

FROM caddy:2-alpine AS web
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/src/ui-clinic/dist /srv/clinic
COPY --from=build /app/src/ui-patient/dist /srv/patient
