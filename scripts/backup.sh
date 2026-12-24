#!/bin/sh
# Backups for the db-backup container (image: scripts/backup.Dockerfile).
#
#   backup.sh loop                 back up now if one is due, then on a schedule (default)
#   backup.sh once                 back up now, e.g. before a deploy
#   backup.sh list                 list the backups on this server
#   backup.sh fetch <name>         copy an off-site backup back to this server
#   backup.sh restore <name> [db]  restore into a NEW database (never overwrites)
#   backup.sh check                exit 0 only when the last backup is recent (healthcheck)
#
# One backup is: a pg_dump of the database, a tar of the uploaded documents
# (already encrypted by the API), a test restore of the dump into a throwaway
# Postgres inside this container, and an off-site copy when BACKUP_S3_BUCKET is
# set. Old backups are only removed after a backup that fully succeeded, so a
# run of failures can never delete the last good one.
#
# See DISASTER_RECOVERY_RUNBOOK.md section 4 for the full recovery steps.

set -u
umask 077

INTERVAL=${BACKUP_INTERVAL_SECONDS:-86400}
RETRY=${BACKUP_RETRY_SECONDS:-900}
RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-30}
DOCS_RETENTION_DAYS=${BACKUP_DOCUMENTS_RETENTION_DAYS:-7}
BACKUP_DIR=${BACKUP_DIR:-/backups}
STATUS_DIR=${BACKUP_STATUS_DIR:-/backup-status}
DOCUMENTS_DIR=${BACKUP_DOCUMENTS_DIR:-/documents}
S3_BUCKET=${BACKUP_S3_BUCKET:-}
STATUS_FILE=$STATUS_DIR/status.json
LAST_SUCCESS_FILE=$STATUS_DIR/last-success
# S3-compatible storage other than AWS (Cloudflare R2, Backblaze B2, MinIO...).
if [ -n "${BACKUP_S3_ENDPOINT:-}" ]; then export AWS_ENDPOINT_URL="$BACKUP_S3_ENDPOINT"; fi

STEP=start
TABLES=0
OFFSITE=off
WORK=

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }
fail() { log "ERROR: $*" >&2; return 1; }

# 0 when there is none, also when the backups are gone but their status is not.
last_success() {
  ls "$BACKUP_DIR"/db_*.dump >/dev/null 2>&1 && cat "$LAST_SUCCESS_FILE" 2>/dev/null || echo 0
}

# Read by the API (GET /admin/backup/health and the admin alerts). It holds no
# customer data; the API container never gets the backups themselves.
write_status() {
  cat > "$STATUS_FILE.tmp" <<JSON
{"ok":$1,"finishedAt":$(date +%s),"lastSuccessAt":$(last_success),"intervalSeconds":$INTERVAL,"failedStep":"$2","file":"$3","sizeBytes":$4,"tables":$TABLES,"offsite":"$OFFSITE"}
JSON
  chmod 644 "$STATUS_FILE.tmp" && mv "$STATUS_FILE.tmp" "$STATUS_FILE"
}

stop_scratch() {
  [ -n "$WORK" ] || return 0
  gosu postgres pg_ctl -D "$WORK/data" -m immediate stop >/dev/null 2>&1
  rm -rf "${WORK:?}"
  WORK=
}

# A dump holds the rights of this role, but not the role itself: roles belong to
# the server. The API runs the queries of a tenant as this role.
ADD_ROLE="DO \$\$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'platform_tenant') THEN CREATE ROLE platform_tenant NOLOGIN; END IF;
  EXECUTE format('GRANT platform_tenant TO %I', current_user);
END \$\$"

# Restores the dump into a throwaway Postgres that only this container can
# reach, so the check never touches the live database.
test_restore() {
  WORK=$(mktemp -d /var/tmp/restore-test.XXXXXX) || return 1
  chown postgres "$WORK"
  gosu postgres initdb -D "$WORK/data" -U postgres --auth=trust --locale=C --encoding=UTF8 >/dev/null &&
    gosu postgres pg_ctl -D "$WORK/data" -w -l "$WORK/log" \
      -o "-c listen_addresses='' -k $WORK -c fsync=off" start >/dev/null || return 1
  createdb -h "$WORK" -U postgres restored &&
    psql -h "$WORK" -U postgres -d restored -qc "$ADD_ROLE" &&
    pg_restore -h "$WORK" -U postgres -d restored --no-owner --exit-on-error "$1" || return 1

  count="select count(*) from information_schema.tables where table_schema='public'"
  migrations="select coalesce(max(migration_name),'none') from _prisma_migrations where finished_at is not null"
  TABLES=$(psql -h "$WORK" -U postgres -d restored -Atc "$count") || { TABLES=0; return 1; }
  [ "$TABLES" -gt 0 ] && [ "$TABLES" = "$(psql -Atc "$count")" ] || { log "table counts differ"; return 1; }
  [ "$(psql -h "$WORK" -U postgres -d restored -Atc "$migrations")" = "$(psql -Atc "$migrations")" ] ||
    { log "migrations differ"; return 1; }
}

# upload <local file> <name in the bucket>
upload() { aws s3 cp "$1" "s3://$S3_BUCKET/backups/$2" --sse AES256 --only-show-errors; }

# A backup gets its dated name only when every step succeeded. Until then it
# uses fixed names that the next attempt overwrites, so a step that keeps
# failing (retried all day) can't fill the disk. pending.dump has passed the
# test restore and can be used with "restore" if the upload is what fails.
run_steps() {
  ts=$(date -u +%Y%m%d_%H%M%S)
  DUMP=db_$ts.dump
  DOCS=
  unfinished=$BACKUP_DIR/unfinished
  pending=$BACKUP_DIR/pending

  STEP=dump
  pg_dump --format=custom --file="$unfinished.dump" || { fail "pg_dump failed"; return 1; }

  STEP=restore-test
  test_restore "$unfinished.dump" || { fail "the dump could not be restored"; return 1; }
  stop_scratch
  mv "$unfinished.dump" "$pending.dump" || { fail "could not save the dump"; return 1; }

  # After the dump, so every document the dump mentions is in the archive.
  STEP=documents
  if [ -n "$(ls -A "$DOCUMENTS_DIR" 2>/dev/null)" ]; then
    tar -cf "$unfinished.tar" -C "$DOCUMENTS_DIR" .
    # GNU tar: 1 = a file changed or was deleted meanwhile, 2 = real error.
    if [ $? -gt 1 ] || ! tar -tf "$unfinished.tar" >/dev/null; then
      fail "could not archive the documents"; return 1
    fi
    mv "$unfinished.tar" "$pending.tar" || { fail "could not save the documents"; return 1; }
    DOCS=documents_$ts.tar
  fi

  if [ -n "$S3_BUCKET" ]; then
    STEP=offsite
    OFFSITE=failed
    upload "$pending.dump" "$DUMP" && { [ -z "$DOCS" ] || upload "$pending.tar" "$DOCS"; } ||
      { fail "off-site upload failed"; return 1; }
    OFFSITE=ok
  fi

  STEP=save
  mv "$pending.dump" "$BACKUP_DIR/$DUMP" &&
    { [ -z "$DOCS" ] || mv "$pending.tar" "$BACKUP_DIR/$DOCS"; } ||
    { fail "could not save the backup"; return 1; }

  STEP=
  find "${BACKUP_DIR:?}" -name 'db_*.dump' -mtime +"$RETENTION_DAYS" -delete
  find "${BACKUP_DIR:?}" -name 'documents_*.tar' -mtime +"$DOCS_RETENTION_DAYS" -delete
}

run_backup() (
  exec 9>"$BACKUP_DIR/.lock"
  flock 9
  trap stop_scratch EXIT
  trap 'exit 143' TERM INT
  if run_steps; then
    size=$(stat -c %s "$BACKUP_DIR/$DUMP")
    date +%s > "$LAST_SUCCESS_FILE"
    write_status true "" "$DUMP" "$size"
    log "OK: $DUMP ($size bytes, $TABLES tables, test restore passed), documents: ${DOCS:-none}, off-site: $OFFSITE"
  else
    write_status false "$STEP" "" 0
    exit 1
  fi
)

safe_name() {
  case "$1" in
    */*|'') echo "Give a backup name from 'backup.sh list'" >&2; exit 2 ;;
    db_*.dump|documents_*.tar|pending.dump) ;;
    *) echo "Not a backup name: $1" >&2; exit 2 ;;
  esac
}

mkdir -p "$BACKUP_DIR" "$STATUS_DIR"
chmod 700 "$BACKUP_DIR"
chmod 755 "$STATUS_DIR"

case "${1:-loop}" in
  loop)
    trap 'exit 0' TERM INT
    log "every ${INTERVAL}s, keeping dumps ${RETENTION_DAYS} days and documents ${DOCS_RETENTION_DAYS} days"
    [ -n "$S3_BUCKET" ] || log "WARNING: BACKUP_S3_BUCKET is empty: backups stay on this server and are lost with it"
    while true; do
      # A container restart does not start an extra backup.
      wait_s=$(( $(last_success) + INTERVAL - $(date +%s) ))
      if [ "$wait_s" -le 0 ]; then
        run_backup & wait $!
        if [ $? -eq 0 ]; then continue; fi
        log "trying again in ${RETRY}s"
        wait_s=$RETRY
      fi
      sleep "$wait_s" & wait $!
    done
    ;;
  once) run_backup ;;
  check)
    [ $(( $(date +%s) - $(last_success) )) -le $(( INTERVAL + 7200 )) ]
    ;;
  list) ls -lh "$BACKUP_DIR" ;;
  fetch)
    safe_name "${2:-}"
    [ -n "$S3_BUCKET" ] || { echo "BACKUP_S3_BUCKET is not set" >&2; exit 2; }
    aws s3 cp "s3://$S3_BUCKET/backups/$2" "$BACKUP_DIR/$2" --only-show-errors && log "fetched $2"
    ;;
  restore)
    safe_name "${2:-}"
    target=${3:-${PGDATABASE}_restored}
    # createdb fails when the database exists, so nothing is ever overwritten.
    createdb "$target" &&
      psql -d "$target" -qc "$ADD_ROLE" &&
      pg_restore -d "$target" --no-owner --exit-on-error "$BACKUP_DIR/$2" &&
      log "restored $2 into the new database $target"
    ;;
  *) sed -n '2,10p' "$0"; exit 2 ;;
esac
