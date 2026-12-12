# One image for every compose service. The services differ only in the command
# they run and the directory they run it from, so building three near-identical
# images would only make `docker compose up` slower.
#
# Dependencies are installed here, not on the host: `docker compose up` in a
# clean checkout has to work before anyone has run `npm ci`. `sqlite3` is the
# CLI `db/build.sh` needs; the compilers are for better-sqlite3 when no prebuilt
# binary matches the platform.
FROM node:26-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    sqlite3 \
    python3 \
    make \
    g++ \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Manifests first, so the dependency layer survives source edits.
COPY db/package.json db/package-lock.json ./db/
COPY src/api/package.json src/api/package-lock.json ./src/api/
COPY src/ui-clinic/package.json src/ui-clinic/package-lock.json ./src/ui-clinic/

RUN npm --prefix db ci --no-audit --no-fund \
  && npm --prefix src/api ci --no-audit --no-fund \
  && npm --prefix src/ui-clinic ci --no-audit --no-fund

COPY . .

CMD ["bash"]
