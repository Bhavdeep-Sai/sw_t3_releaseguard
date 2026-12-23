#!/usr/bin/env bash
# ReleaseGuard Phase 1 (F1) health and readiness verification script.
# Verifies frontend (/), backend API liveness (/api/health), and real PostgreSQL
# readiness (/api/ready) through Nginx with bounded timeouts.
# Exits 0 ONLY when every check passes.

set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:8080}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-5}"
FAILURES=0

check_frontend() {
  local status body
  body="$(mktemp)"
  status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o "${body}" -w "%{http_code}" "${BASE_URL}/" || echo "000")"
  if [[ "${status}" == "200" ]] && grep -qi "ReleaseGuard" "${body}"; then
    echo "PASS: Frontend root (${BASE_URL}/) returned HTTP ${status} with ReleaseGuard HTML"
  else
    echo "FAIL: Frontend root (${BASE_URL}/) returned HTTP ${status} (expected 200 with ReleaseGuard HTML)" >&2
    FAILURES=$((FAILURES + 1))
  fi
  rm -f "${body}"
}

check_api_health() {
  local status body
  body="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -w "\n%{http_code}" "${BASE_URL}/api/health" || printf "\n000")"
  status="$(echo "${body}" | tail -n1)"
  local payload
  payload="$(echo "${body}" | sed '$d')"

  if [[ "${status}" == "200" ]] && echo "${payload}" | grep -q '"status":"healthy"'; then
    echo "PASS: API health (${BASE_URL}/api/health) returned HTTP 200 (healthy)"
  else
    echo "FAIL: API health (${BASE_URL}/api/health) returned HTTP ${status}; body=${payload}" >&2
    FAILURES=$((FAILURES + 1))
  fi
}

check_api_ready() {
  local status body
  body="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -w "\n%{http_code}" "${BASE_URL}/api/ready" || printf "\n000")"
  status="$(echo "${body}" | tail -n1)"
  local payload
  payload="$(echo "${body}" | sed '$d')"

  if [[ "${status}" == "200" ]] \
    && echo "${payload}" | grep -q '"status":"ready"' \
    && echo "${payload}" | grep -q '"database":"connected"'; then
    echo "PASS: API readiness (${BASE_URL}/api/ready) returned HTTP 200 (ready, database connected)"
  else
    echo "FAIL: API readiness (${BASE_URL}/api/ready) returned HTTP ${status}; body=${payload}" >&2
    FAILURES=$((FAILURES + 1))
  fi
}

echo "Running ReleaseGuard health checks against ${BASE_URL} (timeout: ${TIMEOUT_SECONDS}s)..."
check_frontend
check_api_health
check_api_ready

if [[ "${FAILURES}" -gt 0 ]]; then
  echo "RESULT: FAILED (${FAILURES} check(s) failed)" >&2
  exit 1
fi

echo "RESULT: PASSED (all checks succeeded)"
exit 0
