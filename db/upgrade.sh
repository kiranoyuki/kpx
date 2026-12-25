#!/usr/bin/env bash
# Run one data fix from db/upgrades/ on a database already in use: all of it or
# none of it, with a backup beside the database first.
#
#   DATABASE_PATH=/data/kpx.db db/upgrade.sh 2026-12-23-patient-decides
#
# Stop the API first; it is the only process that may write (conventions.md §3).
# -bail is what makes it all or nothing: without it the sqlite3 CLI steps over a
# failed statement and still reaches COMMIT.
set -euo pipefail
cd "$(dirname "$0")"
fix="upgrades/${1:?name the fix, for example 2026-12-23-patient-decides}.sql"
DB="${DATABASE_PATH:-$PWD/kpx.db}"
[ -f "$fix" ] || { echo "No such fix: $fix" >&2; exit 1; }
[ -f "$DB" ] || { echo "No database at $DB" >&2; exit 1; }

name() { backup="$DB.before-$1-$(date -u +%Y%m%dT%H%M%SZ)"; }
name "$1"
while [ -e "$backup" ]; do sleep 1; name "$1"; done # never write over an earlier backup
sqlite3 -bail -cmd '.timeout 5000' "$DB" ".backup '$backup'"
echo "Backup: $backup"

if ! sqlite3 -bail -cmd '.timeout 5000' "$DB" < "$fix"; then
  echo "The fix failed; nothing was changed." >&2
  exit 1
fi
[ "$(sqlite3 "$DB" 'PRAGMA integrity_check;')" = ok ] && [ -z "$(sqlite3 "$DB" 'PRAGMA foreign_key_check;')" ] \
  || { echo "The database does not check out after the fix; go back to the backup." >&2; exit 1; }
echo "Done: $1"
