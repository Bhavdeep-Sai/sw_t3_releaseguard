#!/usr/bin/env bash
# Comprehensive mocked unit tests for scripts/rollback.sh.
# Does not touch real Docker containers, volumes, or databases.

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/../.." && pwd)"
ROLLBACK_SCRIPT="${REPO_ROOT}/scripts/rollback.sh"

TMP_ROOT="$(mktemp -d)"
trap 'rm -rf -- "${TMP_ROOT}"' EXIT

MOCK_BIN="${TMP_ROOT}/bin"
mkdir -p "${MOCK_BIN}"

# Create configurable mock docker binary
cat > "${MOCK_BIN}/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

state_file="${MOCK_STATE_FILE}"
args="$*"

if [[ "$1" == "image" && "$2" == "inspect" ]]; then
  if [[ "${MOCK_MISSING_IMAGE:-false}" == "true" ]]; then
    exit 1
  fi
  exit 0
fi

if [[ "$1" == "compose" && "$2" == "up" ]]; then
  if [[ "${MOCK_COMPOSE_FAIL:-false}" == "true" ]]; then
    exit 1
  fi
  echo "compose_up:${DEMO_IMAGE:-unset}" >> "${state_file}"
  exit 0
fi

if [[ "$1" == "compose" && "$2" == "exec" && "$*" == *"wget"* ]]; then
  url="${@: -1}"
  if [[ "${url}" == */live ]]; then
    if [[ "${MOCK_LIVE_FAIL:-false}" == "true" ]]; then
      exit 1
    fi
    echo '{"status":"alive","service":"releaseguard-demo"}'
    exit 0
  fi
  if [[ "${url}" == */health ]]; then
    if [[ "${MOCK_HEALTH_FAIL:-false}" == "true" ]]; then
      echo '{"status":"unhealthy"}'
      exit 0
    fi
    echo '{"status":"healthy","service":"releaseguard-demo"}'
    exit 0
  fi
  if [[ "${url}" == */version ]]; then
    ver="${MOCK_VERSION:-1.0.0}"
    echo "{\"service\":\"releaseguard-demo\",\"version\":\"${ver}\"}"
    exit 0
  fi
fi

if [[ "$1" == "compose" && "$2" == "exec" && "$*" == *"POSTGRES_DB"* ]]; then
  echo "releaseguard"
  exit 0
fi

if [[ "$1" == "compose" && "$2" == "exec" && "$*" == *"psql"* ]]; then
  call_count=0
  if [[ -f "${state_file}.dbcalls" ]]; then
    call_count="$(cat "${state_file}.dbcalls")"
  fi
  call_count=$((call_count + 1))
  echo "${call_count}" > "${state_file}.dbcalls"
  if [[ "${MOCK_DB_LOSS:-false}" == "true" && "${call_count}" -ge 2 ]]; then
    echo "health_checks:1"
    echo "incidents:0"
  else
    echo "health_checks:10"
    echo "incidents:2"
  fi
  exit 0
fi

echo "unexpected mock docker call: ${args}" >&2
exit 1
EOF
chmod +x "${MOCK_BIN}/docker"

VALID_MANIFEST="${TMP_ROOT}/releases-valid.json"
cat > "${VALID_MANIFEST}" <<'EOF'
{
  "schemaVersion": 1,
  "service": "demo-service",
  "releases": [
    {
      "id": "demo-good-v1",
      "imageName": "releaseguard-demo",
      "imageTag": "good-v1",
      "imageDigest": null,
      "commitId": "abc1234",
      "expectedVersion": "1.0.0",
      "healthMode": "healthy",
      "compatible": true,
      "createdAt": "2026-12-30T10:00:00Z",
      "status": "verified_baseline",
      "knownGood": true,
      "faulty": false
    },
    {
      "id": "demo-good-v2",
      "imageName": "releaseguard-demo",
      "imageTag": "good-v2",
      "imageDigest": null,
      "commitId": "def5678",
      "expectedVersion": "1.2.0",
      "healthMode": "healthy",
      "compatible": true,
      "createdAt": "2026-12-31T10:00:00Z",
      "status": "verified_baseline",
      "knownGood": true,
      "faulty": false
    },
    {
      "id": "demo-incompat",
      "imageName": "releaseguard-demo",
      "imageTag": "old-v0",
      "imageDigest": null,
      "commitId": "0001111",
      "expectedVersion": "0.9.0",
      "healthMode": "healthy",
      "compatible": false,
      "createdAt": "2026-12-20T10:00:00Z",
      "status": "incompatible",
      "knownGood": true,
      "faulty": false
    },
    {
      "id": "demo-bad-v1",
      "imageName": "releaseguard-demo",
      "imageTag": "bad-v1",
      "imageDigest": null,
      "commitId": "9998888",
      "expectedVersion": "1.1.0-faulty",
      "healthMode": "faulty",
      "compatible": true,
      "createdAt": "2026-12-31T11:00:00Z",
      "status": "faulty_simulation",
      "knownGood": false,
      "faulty": true
    }
  ]
}
EOF

INVALID_MANIFEST="${TMP_ROOT}/releases-invalid.json"
echo "{ not valid json" > "${INVALID_MANIFEST}"

run_case() {
  local name="$1"
  local expected_exit="$2"
  local expected_text="$3"
  shift 3
  local out_file="${TMP_ROOT}/out.txt"
  local state_file="${TMP_ROOT}/state-${RANDOM}.txt"
  : > "${state_file}"
  set +e
  PATH="${MOCK_BIN}:${PATH}" MOCK_STATE_FILE="${state_file}" "$@" >"${out_file}" 2>&1
  local rc=$?
  set -e
  if [[ "${rc}" -ne "${expected_exit}" ]]; then
    echo "FAIL [${name}]: expected exit ${expected_exit}, got ${rc}" >&2
    cat "${out_file}" >&2
    exit 1
  fi
  if [[ -n "${expected_text}" ]] && ! grep -qi "${expected_text}" "${out_file}"; then
    echo "FAIL [${name}]: expected output matching '${expected_text}'" >&2
    cat "${out_file}" >&2
    exit 1
  fi
  echo "PASS [${name}]"
}

RECORD_FILE="${TMP_ROOT}/rollback-history.jsonl"

# 1. Valid latest compatible known-good release selection + successful rollback
MOCK_VERSION="1.2.0" run_case "latest compatible known-good selection & success" 0 "demo-good-v2" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --timeout 5 --record-file "${RECORD_FILE}"

# 2. Explicit target release
MOCK_VERSION="1.0.0" run_case "explicit known-good target success" 0 "demo-good-v1" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1 --timeout 5

# 3. Missing manifest
run_case "missing release manifest" 1 "not found" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${TMP_ROOT}/does-not-exist.json"

# 4. Invalid JSON manifest
run_case "invalid JSON manifest" 1 "Invalid JSON" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${INVALID_MANIFEST}"

# 5. Missing known-good Docker image
MOCK_MISSING_IMAGE="true" run_case "missing known-good image" 1 "image not found" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1

# 6. Incompatible release rejection
run_case "incompatible release rejection" 1 "incompatible" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-incompat

# 7. Faulty release rejection
run_case "faulty release rejection" 1 "not a verified known-good" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-bad-v1

# 8. Compose deployment failure
MOCK_COMPOSE_FAIL="true" run_case "compose deployment failure" 1 "Compose failed" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1 --timeout 5

# 9. Health verification failure & timeout handling
MOCK_HEALTH_FAIL="true" MOCK_VERSION="1.0.0" run_case "health verification failure & timeout" 1 "health_endpoint_unhealthy" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1 --timeout 1

# 10. Version mismatch detection & timeout handling
MOCK_VERSION="9.9.9" run_case "version mismatch detection" 1 "version_mismatch" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1 --timeout 1

# 11. Database preservation failure (row loss detected)
MOCK_DB_LOSS="true" MOCK_VERSION="1.0.0" run_case "database row loss detection" 1 "Database preservation check failed" \
  bash "${ROLLBACK_SCRIPT}" --manifest "${VALID_MANIFEST}" --target demo-good-v1 --timeout 5

# 12. Verify rollback result record written
if [[ ! -s "${RECORD_FILE}" ]] || ! grep -q '"status":"SUCCESS"' "${RECORD_FILE}"; then
  echo "FAIL: rollback result record file missing or invalid" >&2
  exit 1
fi
echo "PASS [rollback result record written]"

echo "RESULT: ALL 12 ROLLBACK UNIT TESTS PASSED"
