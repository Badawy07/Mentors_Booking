#!/usr/bin/env bash
set -euo pipefail
archive=${1:?Provide a backup archive}
target=mentors_restore_$(date +%s)_$$
docker compose exec -T postgres createdb -U mentors "$target"
trap 'docker compose exec -T postgres dropdb -U mentors "$target"' EXIT
docker compose exec -T postgres pg_restore --exit-on-error -U mentors -d "$target" < "$archive"
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U mentors -d "$target" -c '
SELECT count(*) AS restored_properties FROM "Property";
SELECT conname AS booking_overlap_constraint FROM pg_constraint WHERE conname = '\''no_overlapping_reservations'\'';
'
