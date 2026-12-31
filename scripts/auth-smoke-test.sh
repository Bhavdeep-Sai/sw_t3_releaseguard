#!/usr/bin/env bash
# Repeatable end-to-end authentication smoke test through Nginx.
# Uses a disposable test user and a temporary cookie jar deleted on exit.
# Never prints passwords or session cookie values.

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
TIMEOUT_SECONDS="${TIMEOUT_SECONDS:-5}"
UNIQUE_ID="$(date +%s)-$$"
TEST_NAME="Smoke Test User"
TEST_EMAIL="rg-smoke-${UNIQUE_ID}@example.com"
TEST_PASSWORD="SmokeTestPass-${UNIQUE_ID}!"
COOKIE_JAR="$(mktemp)"
trap 'rm -f "${COOKIE_JAR}"' EXIT

assert_status() {
  local label="$1"
  local expected="$2"
  local actual="$3"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "FAIL: ${label} returned HTTP ${actual} (expected ${expected})" >&2
    exit 1
  fi
  echo "PASS: ${label} -> HTTP ${actual}"
}

echo "Running ReleaseGuard auth smoke test against ${BASE_URL}..."

# 1. Infrastructure endpoints remain reachable without auth
assert_status "GET /api/health" "200" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/api/health")"
assert_status "GET /api/ready" "200" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/api/ready")"

# 2. Frontend SPA routes return HTTP 200 on direct request / refresh
assert_status "GET /login" "200" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/login")"
assert_status "GET /register" "200" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/register")"

# 3. Unauthenticated protected routes must reject with 401
assert_status "GET /api/auth/me (unauthenticated)" "401" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/api/auth/me")"
assert_status "GET /api/status (unauthenticated)" "401" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" "${BASE_URL}/api/status")"

# 4. Register disposable test user
reg_status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" \
  -X POST "${BASE_URL}/api/auth/register" \
  -H "Origin: ${BASE_URL}" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"${TEST_NAME}\",\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}")"
assert_status "POST /api/auth/register (new user)" "201" "${reg_status}"

# 5. Duplicate registration must reject with 409
dup_status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" \
  -X POST "${BASE_URL}/api/auth/register" \
  -H "Origin: ${BASE_URL}" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"${TEST_NAME}\",\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}")"
assert_status "POST /api/auth/register (duplicate)" "409" "${dup_status}"

# 6. Invalid credentials must reject with 401
bad_login="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -o /dev/null -w "%{http_code}" \
  -X POST "${BASE_URL}/api/auth/login" \
  -H "Origin: ${BASE_URL}" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"wrong-password-12345\"}")"
assert_status "POST /api/auth/login (invalid password)" "401" "${bad_login}"

# 7. Valid login sets HttpOnly cookie and returns 200
login_status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -c "${COOKIE_JAR}" -o /dev/null -w "%{http_code}" \
  -X POST "${BASE_URL}/api/auth/login" \
  -H "Origin: ${BASE_URL}" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${TEST_EMAIL}\",\"password\":\"${TEST_PASSWORD}\"}")"
assert_status "POST /api/auth/login (valid credentials)" "200" "${login_status}"

# 8. Authenticated /api/auth/me returns 200 with Cache-Control: no-store
me_headers="$(mktemp)"
me_body="$(mktemp)"
me_status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -b "${COOKIE_JAR}" -D "${me_headers}" -o "${me_body}" -w "%{http_code}" "${BASE_URL}/api/auth/me")"
assert_status "GET /api/auth/me (authenticated)" "200" "${me_status}"
if ! grep -qi "cache-control:.*no-store" "${me_headers}"; then
  echo "FAIL: /api/auth/me response missing Cache-Control: no-store header" >&2
  rm -f "${me_headers}" "${me_body}"
  exit 1
fi
echo "PASS: /api/auth/me includes Cache-Control: no-store"
if ! grep -q "${TEST_EMAIL}" "${me_body}"; then
  echo "FAIL: /api/auth/me response did not return registered user email" >&2
  rm -f "${me_headers}" "${me_body}"
  exit 1
fi
echo "PASS: /api/auth/me returns authenticated user identity"
rm -f "${me_headers}" "${me_body}"

# 8b. Authenticated GET /api/status returns 200 with demo-service monitoring data
status_body="$(mktemp)"
status_code="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -b "${COOKIE_JAR}" -o "${status_body}" -w "%{http_code}" "${BASE_URL}/api/status")"
assert_status "GET /api/status (authenticated)" "200" "${status_code}"
if ! grep -q "demo-service" "${status_body}"; then
  echo "FAIL: /api/status response did not include demo-service" >&2
  rm -f "${status_body}"
  exit 1
fi
echo "PASS: /api/status returns monitored demo-service"
rm -f "${status_body}"

# 9. Logout clears session
logout_status="$(curl -sS --max-time "${TIMEOUT_SECONDS}" -b "${COOKIE_JAR}" -c "${COOKIE_JAR}" -o /dev/null -w "%{http_code}" \
  -X POST "${BASE_URL}/api/auth/logout" \
  -H "Origin: ${BASE_URL}" \
  -H "Content-Type: application/json" \
  -d '{}')"
assert_status "POST /api/auth/logout" "200" "${logout_status}"

# 10. Post-logout /api/auth/me must reject with 401
assert_status "GET /api/auth/me (after logout)" "401" "$(curl -sS --max-time "${TIMEOUT_SECONDS}" -b "${COOKIE_JAR}" -o /dev/null -w "%{http_code}" "${BASE_URL}/api/auth/me")"

echo "RESULT: PASSED (full-stack auth smoke test succeeded)"
