#!/usr/bin/env bash
# ReleaseGuard F5 safe manual rollback script for demo-service.
# Reads and validates docs/releases.json, deploys the target compatible
# known-good image using the existing Docker Compose architecture, verifies
# /live, /health, /version, PostgreSQL availability, and pre-existing row
# counts, and reports the actual elapsed rollback duration.
#
# Safety guarantees:
# - Never runs `docker compose down -v`
# - Never deletes or resets the PostgreSQL volume or database
# - Never overwrites backup files
# - Never deploys unrecorded, incompatible, or missing Docker images

set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd)"

MANIFEST_PATH="${MANIFEST_PATH:-${REPO_ROOT}/docs/releases.json}"
TARGET_RELEASE_ID=""
TIMEOUT_SECONDS="${ROLLBACK_TIMEOUT_SECONDS:-120}"
RECORD_FILE=""
DEMO_INTERNAL_URL="${DEMO_INTERNAL_URL:-http://demo-service:8080}"

if [[ -f "${SCRIPT_DIR}/lib/postgres.sh" ]]; then
  # shellcheck source=scripts/lib/postgres.sh
  source "${SCRIPT_DIR}/lib/postgres.sh"
fi

usage() {
  cat <<'EOF' >&2
Usage: scripts/rollback.sh [--manifest PATH] [--target RELEASE_ID] [--timeout SECONDS] [--record-file PATH]

Options:
  --manifest PATH      Path to release manifest JSON (default: docs/releases.json)
  --target RELEASE_ID  Specific compatible known-good release ID to deploy
  --timeout SECONDS    Bounded timeout for deploy & verification (default: 120)
  --record-file PATH   Optional file to append JSON rollback result record
EOF
}

while [[ "$#" -gt 0 ]]; do
  case "$1" in
    --manifest)
      [[ "$#" -ge 2 ]] || { usage; exit 2; }
      MANIFEST_PATH="$2"
      shift 2
      ;;
    --target)
      [[ "$#" -ge 2 ]] || { usage; exit 2; }
      TARGET_RELEASE_ID="$2"
      shift 2
      ;;
    --timeout)
      [[ "$#" -ge 2 ]] || { usage; exit 2; }
      TIMEOUT_SECONDS="$2"
      shift 2
      ;;
    --record-file)
      [[ "$#" -ge 2 ]] || { usage; exit 2; }
      RECORD_FILE="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage
      exit 2
      ;;
  esac
done

if [[ ! "${TIMEOUT_SECONDS}" =~ ^[1-9][0-9]*$ ]]; then
  echo "ERROR: --timeout must be a positive integer number of seconds." >&2
  exit 2
fi

for cmd in docker node; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "ERROR: Required command '${cmd}' is not available." >&2
    exit 1
  fi
done

if [[ ! -f "${MANIFEST_PATH}" || -L "${MANIFEST_PATH}" ]]; then
  echo "ERROR: Release manifest not found or is not a regular file: ${MANIFEST_PATH}" >&2
  exit 1
fi

# Validate manifest and select target compatible known-good release using Node.js.
selection_output="$(
  MANIFEST_PATH="${MANIFEST_PATH}" TARGET_RELEASE_ID="${TARGET_RELEASE_ID}" node -e '
    const fs = require("node:fs");
    const manifestPath = process.env.MANIFEST_PATH;
    const requestedId = process.env.TARGET_RELEASE_ID || "";

    let manifest;
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } catch (err) {
      console.error(`ERROR: Invalid JSON in release manifest: ${err.message}`);
      process.exit(1);
    }

    if (!manifest || typeof manifest !== "object" || !Array.isArray(manifest.releases) || manifest.releases.length === 0) {
      console.error("ERROR: Release manifest must contain a non-empty releases array.");
      process.exit(1);
    }

    const seenIds = new Set();
    for (const r of manifest.releases) {
      if (!r || typeof r !== "object") {
        console.error("ERROR: Every release entry must be an object.");
        process.exit(1);
      }
      for (const field of ["id", "imageName", "imageTag", "commitId", "expectedVersion", "healthMode", "createdAt", "status"]) {
        if (typeof r[field] !== "string" || r[field].trim() === "") {
          console.error(`ERROR: Release entry missing required string field "${field}".`);
          process.exit(1);
        }
      }
      if (typeof r.compatible !== "boolean" || typeof r.knownGood !== "boolean" || typeof r.faulty !== "boolean") {
        console.error(`ERROR: Release "${r.id}" must define boolean compatible, knownGood, and faulty fields.`);
        process.exit(1);
      }
      if (seenIds.has(r.id)) {
        console.error(`ERROR: Duplicate release ID "${r.id}" in manifest.`);
        process.exit(1);
      }
      seenIds.add(r.id);
    }

    let target;
    if (requestedId) {
      target = manifest.releases.find((r) => r.id === requestedId);
      if (!target) {
        console.error(`ERROR: Requested release "${requestedId}" not found in manifest.`);
        process.exit(1);
      }
      if (!target.compatible) {
        console.error(`ERROR: Release "${target.id}" is marked incompatible; refusing rollback.`);
        process.exit(1);
      }
      if (!target.knownGood || target.faulty) {
        console.error(`ERROR: Release "${target.id}" is not a verified known-good release; refusing rollback.`);
        process.exit(1);
      }
    } else {
      const candidates = manifest.releases
        .filter((r) => r.compatible && r.knownGood && !r.faulty)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      target = candidates[0];
      if (!target) {
        console.error("ERROR: No compatible known-good release found in manifest.");
        process.exit(1);
      }
    }

    const tagRef = `${target.imageName}:${target.imageTag}`;
    const digestRef = (typeof target.imageDigest === "string" && /^sha256:[0-9a-f]{64}$/i.test(target.imageDigest))
      ? `${target.imageName}@${target.imageDigest}`
      : "";

    console.log([
      target.id,
      tagRef,
      digestRef,
      target.expectedVersion,
      target.commitId
    ].join("|"));
  '
)"

IFS='|' read -r TARGET_ID TARGET_TAG_REF TARGET_DIGEST_REF EXPECTED_VERSION TARGET_COMMIT <<< "${selection_output}"

# Prefer digest identity when available and present locally; fall back to validated tag.
DEPLOY_REF="${TARGET_TAG_REF}"
if [[ -n "${TARGET_DIGEST_REF}" ]]; then
  if docker image inspect "${TARGET_DIGEST_REF}" >/dev/null 2>&1; then
    DEPLOY_REF="${TARGET_DIGEST_REF}"
  elif docker image inspect "${TARGET_TAG_REF}" >/dev/null 2>&1; then
    echo "WARN: Digest ref ${TARGET_DIGEST_REF} not found locally; using tag ${TARGET_TAG_REF}." >&2
    DEPLOY_REF="${TARGET_TAG_REF}"
  else
    echo "ERROR: Target known-good image not found locally: ${TARGET_DIGEST_REF} (or ${TARGET_TAG_REF})" >&2
    exit 1
  fi
else
  if ! docker image inspect "${TARGET_TAG_REF}" >/dev/null 2>&1; then
    echo "ERROR: Target known-good image not found locally: ${TARGET_TAG_REF}" >&2
    exit 1
  fi
fi

# Capture currently deployed demo-service info (best-effort; service may be faulty).
CURRENT_VERSION="$(docker compose exec -T api wget -qO- "${DEMO_INTERNAL_URL}/version" 2>/dev/null | node -e 'try{const d=JSON.parse(require("node:fs").readFileSync(0,"utf8"));console.log(d.version||"unknown")}catch{console.log("unknown")}' || echo "unknown")"

# Capture pre-rollback PostgreSQL row-count baseline without modifying data.
snapshot_db_counts() {
  postgres_psql "$(postgres_source_database)" -c \
    "SELECT tablename || ':' || (xpath('/row/cnt/text()', query_to_xml(format('SELECT count(*) AS cnt FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text::int FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
}

record_result() {
  local result_status="$1"
  local elapsed_s="$2"
  local details="$3"
  if [[ -n "${RECORD_FILE}" ]]; then
    mkdir -p -- "$(dirname -- "${RECORD_FILE}")"
    node -e '
      const fs = require("node:fs");
      const entry = {
        timestamp: new Date().toISOString(),
        targetReleaseId: process.argv[1],
        deployedImage: process.argv[2],
        previousVersion: process.argv[3],
        expectedVersion: process.argv[4],
        status: process.argv[5],
        elapsedSeconds: Number(process.argv[6]),
        details: process.argv[7]
      };
      fs.appendFileSync(process.argv[8], JSON.stringify(entry) + "\n", "utf8");
    ' "${TARGET_ID}" "${DEPLOY_REF}" "${CURRENT_VERSION}" "${EXPECTED_VERSION}" \
      "${result_status}" "${elapsed_s}" "${details}" "${RECORD_FILE}"
  fi
}

echo "Starting ReleaseGuard rollback..."
echo "  Current demo-service version : ${CURRENT_VERSION}"
echo "  Target release ID            : ${TARGET_ID}"
echo "  Target image                 : ${DEPLOY_REF}"
echo "  Expected version             : ${EXPECTED_VERSION}"
echo "  Target commit                : ${TARGET_COMMIT}"
echo "  Timeout                      : ${TIMEOUT_SECONDS}s"

START_EPOCH="$(date +%s)"
DEADLINE=$((START_EPOCH + TIMEOUT_SECONDS))

if ! DB_BEFORE="$(snapshot_db_counts 2>/dev/null)"; then
  echo "ERROR: Pre-rollback PostgreSQL availability check failed; aborting rollback." >&2
  record_result "FAILED" "$(( $(date +%s) - START_EPOCH ))" "pre_rollback_db_unavailable"
  exit 1
fi

# Deploy known-good image using the existing Compose service definition (never down -v).
if ! DEMO_IMAGE="${DEPLOY_REF}" docker compose up -d --no-build --wait --wait-timeout "${TIMEOUT_SECONDS}" demo-service; then
  ELAPSED=$(( $(date +%s) - START_EPOCH ))
  echo "ERROR: Docker Compose failed to deploy ${DEPLOY_REF} within ${TIMEOUT_SECONDS}s." >&2
  record_result "FAILED" "${ELAPSED}" "compose_deploy_failed"
  exit 1
fi

# Poll /live, /health, and /version until verified or deadline exceeded.
VERIFIED="false"
LAST_ERR="verification_not_started"
while [[ "$(date +%s)" -le "${DEADLINE}" ]]; do
  LIVE_JSON="$(docker compose exec -T api wget -qO- "${DEMO_INTERNAL_URL}/live" 2>/dev/null || true)"
  HEALTH_JSON="$(docker compose exec -T api wget -qO- "${DEMO_INTERNAL_URL}/health" 2>/dev/null || true)"
  VERSION_JSON="$(docker compose exec -T api wget -qO- "${DEMO_INTERNAL_URL}/version" 2>/dev/null || true)"

  if [[ -z "${LIVE_JSON}" ]]; then
    LAST_ERR="live_endpoint_failed"
  elif [[ -z "${HEALTH_JSON}" ]] || ! echo "${HEALTH_JSON}" | grep -q '"status":"healthy"'; then
    LAST_ERR="health_endpoint_unhealthy"
  else
    ACTUAL_VERSION="$(echo "${VERSION_JSON}" | node -e 'try{const d=JSON.parse(require("node:fs").readFileSync(0,"utf8"));console.log(d.version||"")}catch{console.log("")}')"
    if [[ "${ACTUAL_VERSION}" != "${EXPECTED_VERSION}" ]]; then
      LAST_ERR="version_mismatch:expected=${EXPECTED_VERSION},actual=${ACTUAL_VERSION:-empty}"
    else
      VERIFIED="true"
      break
    fi
  fi
  sleep 2
done

if [[ "${VERIFIED}" != "true" ]]; then
  ELAPSED=$(( $(date +%s) - START_EPOCH ))
  echo "ERROR: Post-rollback verification failed (${LAST_ERR}) after ${ELAPSED}s." >&2
  record_result "FAILED" "${ELAPSED}" "${LAST_ERR}"
  exit 1
fi

# Verify PostgreSQL remained available and no pre-existing table rows were lost.
if ! DB_AFTER="$(snapshot_db_counts 2>/dev/null)"; then
  ELAPSED=$(( $(date +%s) - START_EPOCH ))
  echo "ERROR: Post-rollback PostgreSQL availability check failed." >&2
  record_result "FAILED" "${ELAPSED}" "post_rollback_db_unavailable"
  exit 1
fi

if ! DB_DIFF="$(BEFORE="${DB_BEFORE}" AFTER="${DB_AFTER}" node -e '
  const parse = (s) => Object.fromEntries(s.trim().split(/\r?\n/).filter(Boolean).map((l) => {
    const idx = l.lastIndexOf(":");
    return [l.slice(0, idx), Number(l.slice(idx + 1))];
  }));
  const before = parse(process.env.BEFORE || "");
  const after = parse(process.env.AFTER || "");
  for (const [table, count] of Object.entries(before)) {
    if (!(table in after)) {
      console.log(`missing_table:${table}`);
      process.exit(1);
    }
    if (after[table] < count) {
      console.log(`row_loss:${table}:${count}->${after[table]}`);
      process.exit(1);
    }
  }
  console.log("preserved");
')"; then
  ELAPSED=$(( $(date +%s) - START_EPOCH ))
  echo "ERROR: Database preservation check failed (${DB_DIFF})." >&2
  record_result "FAILED" "${ELAPSED}" "db_data_loss:${DB_DIFF}"
  exit 1
fi

ELAPSED=$(( $(date +%s) - START_EPOCH ))
record_result "SUCCESS" "${ELAPSED}" "verified"

echo "PASS: Rollback succeeded!"
echo "  Restored release : ${TARGET_ID} (${DEPLOY_REF})"
echo "  Verified version : ${EXPECTED_VERSION}"
echo "  /live & /health  : healthy"
echo "  Database state   : available and pre-existing records preserved"
echo "  Elapsed time     : ${ELAPSED}s (target: < 120s)"
exit 0
