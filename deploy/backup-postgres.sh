#!/usr/bin/env bash
# Daily Postgres dump for ShifoAI on UzCloud VPS.
# Cron example (14-day retention):
#   15 2 * * * /opt/shifoai/deploy/backup-postgres.sh >> /var/log/shifoai-backup.log 2>&1
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/.env.prod}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/shifoai}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT_DIR/docker-compose.prod.yml}"

if [[ -f "$ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  set -a
  source "$ENV_FILE"
  set +a
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RAW="$BACKUP_DIR/shifoai-$STAMP.sql"
GZ="$RAW.gz"

docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-shifo}" -d "${POSTGRES_DB:-shifoai}" --clean --if-exists \
  > "$RAW"

gzip -f "$RAW"

if [[ -n "${BACKUP_AGE_RECIPIENT:-}" ]]; then
  age -r "$BACKUP_AGE_RECIPIENT" -o "$GZ.age" "$GZ"
  rm -f "$GZ"
  echo "Encrypted with age: $GZ.age"
elif [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  gpg --batch --yes -o "$GZ.gpg" -r "$BACKUP_GPG_RECIPIENT" --encrypt "$GZ"
  rm -f "$GZ"
  echo "Encrypted with gpg: $GZ.gpg"
else
  echo "Wrote $GZ (unencrypted — set BACKUP_AGE_RECIPIENT or BACKUP_GPG_RECIPIENT)"
fi

find "$BACKUP_DIR" -type f \( -name 'shifoai-*.sql.gz' -o -name 'shifoai-*.sql.gz.age' -o -name 'shifoai-*.sql.gz.gpg' \) \
  -mtime +"$RETENTION_DAYS" -delete

echo "Backup finished at $STAMP (retention ${RETENTION_DAYS}d)"
