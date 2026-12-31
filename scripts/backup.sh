#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${BACKUP_DIR:-${REPO_ROOT}/backups}"

source "${SCRIPT_DIR}/lib/postgres.sh"

if [[ "$#" -ne 0 ]]; then
  echo "Usage: scripts/backup.sh (set BACKUP_DIR to choose the output directory)" >&2
  exit 2
fi

umask 077
mkdir -p -- "${BACKUP_DIR}"

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
filename="releaseguard-${timestamp}.dump"
backup_path="${BACKUP_DIR}/${filename}"
checksum_path="${backup_path}.sha256"

if [[ -e "${backup_path}" || -e "${checksum_path}" ]]; then
  echo "ERROR: A backup already exists for timestamp ${timestamp}; refusing to overwrite it." >&2
  exit 1
fi

temporary_dump="$(mktemp "${BACKUP_DIR}/.releaseguard-dump.XXXXXX")"
temporary_checksum="$(mktemp "${BACKUP_DIR}/.releaseguard-checksum.XXXXXX")"
cleanup() {
  rm -f -- "${temporary_dump}" "${temporary_checksum}"
}
trap cleanup EXIT

postgres_dump "${temporary_dump}"
if [[ ! -s "${temporary_dump}" ]]; then
  echo "ERROR: PostgreSQL produced an empty backup." >&2
  exit 1
fi
postgres_validate_dump "${temporary_dump}"
digest="$(sha256sum "${temporary_dump}")"
digest="${digest%% *}"
printf '%s  %s\n' "${digest}" "${filename}" > "${temporary_checksum}"

ln -- "${temporary_dump}" "${backup_path}"
rm -- "${temporary_dump}"
ln -- "${temporary_checksum}" "${checksum_path}"
rm -- "${temporary_checksum}"
trap - EXIT

printf 'Backup created: %s\nChecksum created: %s\n' "${backup_path}" "${checksum_path}"
