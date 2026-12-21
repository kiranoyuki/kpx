#!/bin/sh
# Starts the API. On the very first start the data volume is empty, so the seed
# database is built into it; after that the database is never touched here.
# To start over on fresh seed data, remove the volume (deploy/README.md).
set -eu
if [ ! -f "$DATABASE_PATH" ]; then
  echo "No database at $DATABASE_PATH: building the seed database."
  (cd /app/db && ./build.sh)
  cp /app/db/kpx.db "$DATABASE_PATH.tmp"
  mv "$DATABASE_PATH.tmp" "$DATABASE_PATH"
  rm -f /app/db/kpx.db
fi
cd /app/src/api
exec node dist/main.js
