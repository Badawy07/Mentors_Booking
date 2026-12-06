#!/usr/bin/env bash
set -euo pipefail
umask 077
mkdir -p backups
output=${1:-backups/mentors-$(date -u +%Y%m%dT%H%M%SZ).dump}
if [[ -e "$output" ]]; then
  echo "Backup already exists: $output" >&2
  exit 1
fi
temp=$(mktemp "${output}.XXXXXX")
trap 'rm -f "$temp"' EXIT
docker compose exec -T postgres pg_dump -U mentors -d mentors -Fc > "$temp"
docker compose exec -T postgres pg_restore --list < "$temp" > /dev/null
mv -n "$temp" "$output"
printf '%s\n' "$output"
