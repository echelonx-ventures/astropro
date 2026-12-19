#!/bin/sh
# Database backup script for the db-backup container.
# Runs an initial dump on start, then repeats every BACKUP_INTERVAL_SECONDS.
# Old backups beyond BACKUP_RETENTION_DAYS are removed.
#
# Output format: pg_dump -Fc (custom format, compressed) — restore with
#   pg_restore -d <db> <backup-file>
# NOT gunzip: the -Fc format is not a plain SQL stream.
#
# Offsite upload: when BACKUP_S3_BUCKET is set AND the AWS CLI is present,
# each backup is uploaded to s3://$BACKUP_S3_BUCKET/backups/ (requires
# AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY + AWS_REGION in env).
#
# The backup container uses postgres:16-alpine which does NOT include the
# AWS CLI. The compose file mounts a shared volume so the host-side rclone
# or awscli container can pick up dumps. Alternatively, set BACKUP_S3_BUCKET
# and use a custom image with AWS CLI pre-installed.

set -eu

BACKUP_INTERVAL=${BACKUP_INTERVAL_SECONDS:-86400}  # default: 24 hours
RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-30}
BACKUP_DIR=${BACKUP_DIR:-/backups}
S3_BUCKET=${BACKUP_S3_BUCKET:-}

echo "[backup] Starting backup loop (interval: ${BACKUP_INTERVAL}s, retention: ${RETENTION_DAYS} days)"
if [ -n "$S3_BUCKET" ]; then
  echo "[backup] Offsite S3 sync enabled: s3://${S3_BUCKET}/backups/"
fi

while true; do
  TIMESTAMP=$(date -u +%Y%m%d_%H%M%S)
  BACKUP_FILE="${BACKUP_DIR}/db_${TIMESTAMP}.dump"
  TMP_FILE="${BACKUP_FILE}.partial"

  echo "[backup] Dumping database to ${BACKUP_FILE}"
  # Write to a partial file first: a failed dump never leaves a corrupt
  # backup that looks valid. pg_dump failure aborts the script (set -e).
  if pg_dump --format=custom --file="$TMP_FILE" "$PGDATABASE"; then
    mv "$TMP_FILE" "$BACKUP_FILE"

    # Smoke test: pg_restore --list reads the archive TOC without restoring.
    if pg_restore --list "$BACKUP_FILE" > /dev/null; then
      SIZE=$(ls -lh "$BACKUP_FILE" | awk '{print $5}')
      echo "[backup] Backup complete (${SIZE}) and verified"

      # Offsite S3 upload (only when bucket configured + AWS CLI present)
      if [ -n "$S3_BUCKET" ] && command -v aws >/dev/null 2>&1; then
        echo "[backup] Uploading to s3://${S3_BUCKET}/backups/..."
        if aws s3 cp "$BACKUP_FILE" "s3://${S3_BUCKET}/backups/$(basename "$BACKUP_FILE")" --only-show-errors; then
          echo "[backup] Offsite upload complete"
        else
          echo "[backup] WARNING: Offsite upload failed (local backup still available)" >&2
        fi
      fi
    else
      echo "[backup] ERROR: dump verification failed for ${BACKUP_FILE}" >&2
      rm -f "$BACKUP_FILE"
    fi
  else
    echo "[backup] ERROR: pg_dump failed" >&2
    rm -f "$TMP_FILE"
  fi

  # Remove backups older than retention period
  find "$BACKUP_DIR" -name "db_*.dump" -mtime +"$RETENTION_DAYS" -delete 2>/dev/null || true
  echo "[backup] Cleaned up backups older than ${RETENTION_DAYS} days"

  sleep "$BACKUP_INTERVAL"
done