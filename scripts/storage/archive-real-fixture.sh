#!/usr/bin/env bash
# Synthetic source only; loopback port with a dedicated read-only login.
set -euo pipefail
container=''
trap 'if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi' EXIT
container=$(docker run -d -p 127.0.0.1::5432 --memory 768m --cpus 2 \
  -e POSTGRES_PASSWORD=fixture-only-not-production \
  postgres:17.12-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7)
ready=false
for i in $(seq 1 60); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]]
docker exec "$container" createdb -U postgres archive_source
for migration in supabase/migrations/*.sql; do
  docker exec -i "$container" psql -X -q -U postgres -d archive_source -v ON_ERROR_STOP=1 < "$migration" >/dev/null
done
docker exec -i "$container" psql -X -q -U postgres -d archive_source -v ON_ERROR_STOP=1 < scripts/storage/archive-fixture.sql >/dev/null
docker exec "$container" psql -X -q -U postgres -d archive_source -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE observabr_archive_fixture LOGIN PASSWORD 'fixture-only-not-production'; GRANT observabr_backup TO observabr_archive_fixture;" >/dev/null
port=$(docker port "$container" 5432/tcp)
[[ "$port" =~ ^127\.0\.0\.1:([0-9]+)$ ]]
ARCHIVE_MODE=fixture ARCHIVE_PERSIST=true BACKUP_DATABASE_URL="postgresql://observabr_archive_fixture:fixture-only-not-production@$port/archive_source" node scripts/storage/archive-real.ts
