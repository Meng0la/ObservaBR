#!/usr/bin/env bash
# Run on ephemeral CI only. No external connection or production secrets.
set -euo pipefail
umask 077
root=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
  rm -rf -- "$root"
}
trap cleanup EXIT
container=$(docker run -d --network none --memory 768m --cpus 2 \
  -e POSTGRES_PASSWORD=fixture-only-not-production \
  postgres:17.12-bookworm@sha256:1eff563f6c868b9b433566e9f3cf6e5c79fbd3b95bf70ec7277d376cdbfc50d7)
[[ "$container" =~ ^[a-f0-9]{64}$ ]]
ready=false
for i in $(seq 1 60); do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; then ready=true; break; fi
  sleep 1
done
[[ "$ready" == true ]]
docker exec "$container" createdb -U postgres archive_source
docker exec "$container" createdb -U postgres archive_restored
for migration in supabase/migrations/*.sql; do
  docker exec -i "$container" psql -X -q -U postgres -d archive_source -v ON_ERROR_STOP=1 < "$migration" >/dev/null
done
docker exec -i "$container" psql -X -q -U postgres -d archive_source -v ON_ERROR_STOP=1 < scripts/storage/archive-fixture.sql >/dev/null
fingerprint() {
  docker exec -i "$container" psql -X -qAt -U postgres -d "$1" -v ON_ERROR_STOP=1 < scripts/storage/archive-fingerprint.sql > "$2"
}
fingerprint archive_source "$root/before"
# Verify the fixture actually contains raw evidence and revisions before testing restore.
grep -q '^evidence|1|0$' "$root/before"
grep -Eq '^data_revisions\|1\|[a-f0-9]{64}$' "$root/before"
[[ "$(grep -Ec '^[a-z_]+\|[0-9]+\|[a-f0-9]{64}$' "$root/before")" == 17 ]]
# Dump as dedicated read-only backup role, with RLS enabled. No production access.
docker exec "$container" pg_dump -U postgres -d archive_source --role=observabr_backup \
  --schema=observabr --format=custom --enable-row-security --no-password --lock-wait-timeout=15s > "$root/source.dump"
node scripts/storage/archive-roundtrip.ts "$root"
# Extensions are external dependencies of a schema-only selection; provision explicitly.
docker exec "$container" psql -X -q -U postgres -d archive_restored -v ON_ERROR_STOP=1 \
  -c 'CREATE SCHEMA extensions; CREATE EXTENSION pg_trgm WITH SCHEMA extensions; CREATE EXTENSION unaccent WITH SCHEMA extensions; GRANT USAGE ON SCHEMA extensions TO observabr_reader,observabr_writer,observabr_backup;' >/dev/null
docker exec -i "$container" pg_restore -U postgres -d archive_restored \
  --exit-on-error --single-transaction --no-owner < "$root/verified.dump"
fingerprint archive_restored "$root/after"
cmp -s "$root/before" "$root/after"
echo 'ARCHIVE_RESTORE_OK tables=17 evidenceHash=true rowHashes=true foreignKeys=true rls=true acl=true sequences=true'
