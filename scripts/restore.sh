#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
source "${SCRIPT_DIR}/lib/postgres.sh"

usage() {
  echo "Usage: scripts/restore.sh <backup.dump> <releaseguard_restore_NAME>" >&2
}

if [[ "$#" -ne 2 ]]; then
  usage
  exit 2
fi

backup_path="$1"
target_database="$2"
if [[ ! -f "${backup_path}" || -L "${backup_path}" ]]; then
  echo "ERROR: The backup must be an existing regular file, not a symbolic link." >&2
  exit 2
fi

if [[ ! "${target_database}" =~ ^releaseguard_restore_[A-Za-z0-9_]+$ ]] ||
  [[ "${#target_database}" -gt 63 ]]; then
  echo "ERROR: The target database must use the releaseguard_restore_ prefix and be at most 63 characters." >&2
  exit 2
fi

suffix="${target_database#releaseguard_restore_}"
baseline_database="releaseguard_baseline_${suffix}"
if [[ "${#baseline_database}" -gt 63 ]]; then
  echo "ERROR: The derived baseline database name exceeds PostgreSQL's 63-character limit." >&2
  exit 2
fi

checksum_path="${backup_path}.sha256"
if [[ ! -f "${checksum_path}" || -L "${checksum_path}" ]]; then
  echo "ERROR: The backup checksum file is missing or is not a regular file." >&2
  exit 1
fi

read -r expected_digest expected_filename extra < "${checksum_path}" || true
actual_filename="$(basename -- "${backup_path}")"
if [[ ! "${expected_digest:-}" =~ ^[[:xdigit:]]{64}$ ]] ||
  [[ "${expected_filename:-}" != "${actual_filename}" ]] ||
  [[ -n "${extra:-}" ]]; then
  echo "ERROR: The backup checksum file has an invalid format." >&2
  exit 1
fi

actual_digest="$(sha256sum "${backup_path}")"
actual_digest="${actual_digest%% *}"
if [[ "${actual_digest}" != "${expected_digest}" ]]; then
  echo "ERROR: Backup checksum verification failed." >&2
  exit 1
fi

if ! postgres_validate_dump "${backup_path}"; then
  echo "ERROR: The backup is not a valid PostgreSQL custom-format archive." >&2
  exit 1
fi

source_database="$(postgres_source_database)"
if [[ "${target_database}" == "${source_database}" ||
  "${baseline_database}" == "${source_database}" ]]; then
  echo "ERROR: Refusing to restore into the configured source database." >&2
  exit 1
fi

if postgres_database_exists "${target_database}" ||
  postgres_database_exists "${baseline_database}"; then
  echo "ERROR: The restore target or baseline database already exists; refusing to overwrite either." >&2
  exit 1
fi

temporary_dir="$(mktemp -d)"
cleanup() {
  rm -rf -- "${temporary_dir}"
}
trap cleanup EXIT

postgres_create_database "${target_database}"
postgres_create_database "${baseline_database}"
postgres_restore "${backup_path}" "${target_database}"
postgres_restore "${backup_path}" "${baseline_database}"

postgres_write_manifest "${temporary_dir}/target.manifest" "${target_database}"
postgres_write_manifest "${temporary_dir}/baseline.manifest" "${baseline_database}"

if ! cmp -s "${temporary_dir}/baseline.manifest" "${temporary_dir}/target.manifest"; then
  echo "ERROR: Restored table counts, record IDs, or values differ from the backup baseline." >&2
  echo "Both isolated databases were retained for investigation: ${target_database}, ${baseline_database}" >&2
  exit 1
fi

table_count="$(wc -l < "${temporary_dir}/target.manifest" | tr -d '[:space:]')"
printf 'Restore verified: %s\nBaseline retained: %s\nMatching tables (row counts, IDs, and values): %s\n' \
  "${target_database}" "${baseline_database}" "${table_count}"
