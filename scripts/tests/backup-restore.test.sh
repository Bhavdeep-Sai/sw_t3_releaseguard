#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_DIR="$(mktemp -d)"
trap 'rm -rf -- "${TEST_DIR}"' EXIT

mkdir -p "${TEST_DIR}/bin" "${TEST_DIR}/backups"
export MOCK_DOCKER_LOG="${TEST_DIR}/docker.log"
export MOCK_CREATED_DATABASES="${TEST_DIR}/created-databases.log"
export MOCK_RESTORED_DATABASES="${TEST_DIR}/restored-databases.log"

cat > "${TEST_DIR}/bin/docker" <<'MOCK_DOCKER'
#!/usr/bin/env bash
set -euo pipefail

arguments="$*"
printf '%s\n' "${arguments}" >> "${MOCK_DOCKER_LOG}"

case "${arguments}" in
  *'printf "%s" "$POSTGRES_DB"'*)
    printf 'releaseguard'
    ;;
  *'pg_dump'*)
    printf 'disposable logical backup fixture'
    ;;
  *'pg_restore --list'*)
    if [[ -n "${MOCK_INVALID_ARCHIVE:-}" ]]; then
      exit 1
    fi
    printf 'PostgreSQL custom archive listing\n'
    ;;
  *"SELECT tablename FROM pg_tables"*)
    printf 'incidents\nmonitored_services\n'
    ;;
  *"SELECT 1 FROM pg_database WHERE datname = '"*)
    if [[ -n "${MOCK_EXISTING_DB:-}" && "${arguments}" == *"${MOCK_EXISTING_DB}"* ]]; then
      printf '1'
    fi
    ;;
  *"SELECT count(*) FROM public."*)
    printf '2'
    ;;
  *"COPY (SELECT COALESCE"*)
    printf 'incident-1\nservice-1\n'
    ;;
  *"COPY (SELECT to_jsonb"*)
    if [[ -n "${MOCK_DIVERGE_DB:-}" && "${arguments}" == *"${MOCK_DIVERGE_DB}"* ]]; then
      printf '{"id":"different"}\n'
    else
      printf '{"id":"record-1"}\n{"id":"record-2"}\n'
    fi
    ;;
  *'createdb --template=template0 '*)
    printf '%s\n' "${arguments}" >> "${MOCK_CREATED_DATABASES}"
    ;;
  *'pg_restore '*)
    printf '%s\n' "${arguments}" >> "${MOCK_RESTORED_DATABASES}"
    ;;
  *)
    echo "Unexpected docker invocation in test mock." >&2
    exit 1
    ;;
esac
MOCK_DOCKER
chmod +x "${TEST_DIR}/bin/docker"
export PATH="${TEST_DIR}/bin:${PATH}"

BACKUP_DIR="${TEST_DIR}/backups" "${SCRIPT_DIR}/backup.sh"
backup_path="$(find "${TEST_DIR}/backups" -maxdepth 1 -type f -name '*.dump' -print -quit)"
[[ -n "${backup_path}" ]]
[[ -f "${backup_path}.sha256" ]]
(
  cd -- "$(dirname -- "${backup_path}")"
  sha256sum --check --status "$(basename -- "${backup_path}").sha256"
)

mkdir -p "${TEST_DIR}/invalid-backups"
if MOCK_INVALID_ARCHIVE=1 BACKUP_DIR="${TEST_DIR}/invalid-backups" \
  "${SCRIPT_DIR}/backup.sh"; then
  echo "Backup accepted an invalid PostgreSQL archive." >&2
  exit 1
fi
[[ -z "$(find "${TEST_DIR}/invalid-backups" -maxdepth 1 -type f -print -quit)" ]]

created_before_invalid_archive=0
if [[ -f "${MOCK_CREATED_DATABASES}" ]]; then
  created_before_invalid_archive="$(wc -l < "${MOCK_CREATED_DATABASES}" | tr -d '[:space:]')"
fi
export MOCK_INVALID_ARCHIVE=1
if "${SCRIPT_DIR}/restore.sh" "${backup_path}" releaseguard_restore_invalid; then
  echo "Restore accepted an invalid PostgreSQL archive." >&2
  exit 1
fi
unset MOCK_INVALID_ARCHIVE
created_after_invalid_archive=0
if [[ -f "${MOCK_CREATED_DATABASES}" ]]; then
  created_after_invalid_archive="$(wc -l < "${MOCK_CREATED_DATABASES}" | tr -d '[:space:]')"
fi
[[ "${created_before_invalid_archive}" == "${created_after_invalid_archive}" ]]

if "${SCRIPT_DIR}/restore.sh" "${backup_path}" not-a-safe-target 2>/dev/null; then
  echo "Restore accepted a database name outside the isolated prefix." >&2
  exit 1
fi

"${SCRIPT_DIR}/restore.sh" "${backup_path}" releaseguard_restore_test
[[ "$(grep -c 'exec createdb --template=template0' "${MOCK_CREATED_DATABASES}")" == "2" ]]
[[ "$(grep -c 'exec pg_restore --format=custom' "${MOCK_RESTORED_DATABASES}")" == "2" ]]

export MOCK_DIVERGE_DB="releaseguard_restore_divergent"
if "${SCRIPT_DIR}/restore.sh" "${backup_path}" releaseguard_restore_divergent 2>/dev/null; then
  echo "Restore accepted values that differed from the backup baseline." >&2
  exit 1
fi
unset MOCK_DIVERGE_DB
if grep -Eiq 'dropdb|DROP DATABASE|--clean' "${MOCK_DOCKER_LOG}"; then
  echo "Restore attempted to delete or clean a database." >&2
  exit 1
fi

before_tamper="$(wc -l < "${MOCK_DOCKER_LOG}" | tr -d '[:space:]')"
export MOCK_EXISTING_DB="releaseguard_restore_existing"
if "${SCRIPT_DIR}/restore.sh" "${backup_path}" releaseguard_restore_existing 2>/dev/null; then
  echo "Restore accepted an existing target database." >&2
  exit 1
fi
after_existing="$(wc -l < "${MOCK_DOCKER_LOG}" | tr -d '[:space:]')"
[[ "${after_existing}" -gt "${before_tamper}" ]]

unset MOCK_EXISTING_DB
before_tamper="$(wc -l < "${MOCK_DOCKER_LOG}" | tr -d '[:space:]')"
printf 'tampered' >> "${backup_path}"
if "${SCRIPT_DIR}/restore.sh" "${backup_path}" releaseguard_restore_tampered 2>/dev/null; then
  echo "Restore accepted a backup that failed checksum verification." >&2
  exit 1
fi
after_tamper="$(wc -l < "${MOCK_DOCKER_LOG}" | tr -d '[:space:]')"
[[ "${before_tamper}" == "${after_tamper}" ]]

echo "PASS: backup checksum, isolated restore, data comparison, and safety guards"
