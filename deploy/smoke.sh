#!/bin/bash
# Smoke test of a running staging stack (deploy/compose.yml), through Caddy.
# CI runs it on plain HTTP with KPX_PATIENT_HOST=http://patient.localhost and
# KPX_CLINIC_HOST=http://clinic.localhost on port 8080.
set -euo pipefail
cd "$(dirname "$0")"
base="http://127.0.0.1:${KPX_HTTP_PORT:-8080}"
compose=(docker compose -f compose.yml)
body=$(mktemp)
trap 'rm -f "$body"' EXIT

check() { # name, expected status, curl args...
  local name=$1 expect=$2; shift 2
  local got
  got=$(curl -s -o "$body" -w '%{http_code}' "$@")
  if [ "$got" != "$expect" ]; then echo "✘ $name: HTTP $got, expected $expect"; head -c 600 "$body"; echo; exit 1; fi
  echo "✓ $name (HTTP $got)"
}
clinic=(-H 'Host: clinic.localhost')
patient=(-H 'Host: patient.localhost')

for _ in $(seq 1 60); do
  curl -sf "${clinic[@]}" "$base/api/health" >/dev/null && break
  sleep 2
done

check "the clinic app is served" 200 "${clinic[@]}" "$base/"
grep -q '<div id="root">' "$body"
check "a deep link in the clinic app falls back to the app" 200 "${clinic[@]}" "$base/payroll"
check "the API answers through the clinic site" 200 "${clinic[@]}" "$base/api/health"
check "the manager reads the clinic API (stub auth, seed data)" 200 "${clinic[@]}" -H 'X-Acting-User: u-mgr01' "$base/api/clinic/me"
grep -q 'Manager' "$body"
check "an unknown user is refused" 401 "${clinic[@]}" -H 'X-Acting-User: u-nobody' "$base/api/clinic/me"
check "the patient app is served" 200 "${patient[@]}" "$base/"
check "the public API answers through the patient site" 200 "${patient[@]}" "$base/api/public/services"
check "the patient portal API requires sign-in" 401 "${patient[@]}" "$base/api/patient/plans"
check "a patient reads their own plan approvals through the patient site" 200 "${patient[@]}" -H 'X-Acting-User: u-pat02' "$base/api/patient/plans"
grep -q '"id":"tp-02"' "$body"
check "the clinic API is not reachable from the patient site" 404 "${patient[@]}" -H 'X-Acting-User: u-mgr01' "$base/api/clinic/me"

# A booking request survives an API restart: the database lives in the volume
# and is built only once.
day=$(date -u -d '+7 days' +%F)
check "a booking request is taken" 201 "${patient[@]}" -H 'Content-Type: application/json' \
  -d "{\"fullName\":\"Khách Thử Nghiệm\",\"phone\":\"0903 999 $(date +%S)1\",\"preferredDate\":\"$day\",\"preferredPeriod\":\"Morning\",\"serviceCategoryId\":\"sc-01\"}" \
  "$base/api/public/booking-requests"
reference=$(sed -n 's/.*"reference":"\([^"]*\)".*/\1/p' "$body")
# So does a picture, whose file is kept beside the database.
picture=$(mktemp)
trap 'rm -f "$body" "$picture"' EXIT
base64 -d > "$picture" <<<'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
check "a picture is added to a patient's record" 201 "${clinic[@]}" -H 'X-Acting-User: u-mgr01' \
  -F "data={\"type\":\"Photograph\",\"takenAt\":\"$(date -u +%F)\"}" -F "file=@$picture" "$base/api/clinic/patients/u-pat03/pictures"
picture_id=$(sed -n 's/.*"id":"\([^"]*\)".*/\1/p' "$body")
"${compose[@]}" stop api >/dev/null 2>&1
"${compose[@]}" run --rm --no-deps api ./db/upgrade.sh 2026-12-23-patient-decides
echo "✓ a data fix runs from the image"
"${compose[@]}" start api >/dev/null 2>&1
for _ in $(seq 1 60); do
  curl -sf "${clinic[@]}" "$base/api/health" >/dev/null && break
  sleep 2
done
check "after a restart, the request is still there ($reference)" 200 "${patient[@]}" "$base/api/public/booking-requests/$reference"
check "after a restart, the picture is still there" 200 "${clinic[@]}" -H 'X-Acting-User: u-mgr01' "$base/api/clinic/pictures/$picture_id/file"
cmp "$picture" "$body"
echo "smoke: all checks passed"
