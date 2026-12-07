#!/usr/bin/env bash
# Nightly: pg_dump the site's database (custom format) to /data/panfleto-site/backups, copy it to OCI
# (panfleto-backups, db/panfleto-site/, which the bucket's lifecycle rule expires), keep seven locally.
# Run by panfleto-site-backup.timer at 03:30 UTC; the watchdog checks the unit.
#
# Restore: docker exec -i panfleto-site-db-1 pg_restore -U panfleto -d panfleto --clean --if-exists --no-owner < FILE
set -euo pipefail
DIR=/data/panfleto-site/backups
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
NAME="panfleto-site-$STAMP.dump"
F="$DIR/$NAME"
install -d -m 0750 "$DIR"
docker exec panfleto-site-db-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner' > "$F.part"
mv "$F.part" "$F"
[ "$(stat -c %s "$F")" -gt 10000 ] || { echo "✗ $F is suspiciously small" >&2; exit 1; }
docker exec -i panfleto-site-db-1 pg_restore --list < "$F" > /dev/null || { echo "✗ $F does not read back" >&2; exit 1; }
NS="$(oci os ns get --auth instance_principal --query data --raw-output)"
oci os object put --auth instance_principal --namespace "$NS" --bucket-name "${BUCKET:-panfleto-backups}" \
  --name "db/panfleto-site/$NAME" --file "$F" --force > /dev/null
oci os object head --auth instance_principal --namespace "$NS" --bucket-name "${BUCKET:-panfleto-backups}" \
  --name "db/panfleto-site/$NAME" > /dev/null
ls -1t "$DIR"/panfleto-site-*.dump | tail -n +8 | xargs -r rm -f
echo "✓ backup $NAME ($(du -h "$F" | cut -f1)) → db/panfleto-site/"
