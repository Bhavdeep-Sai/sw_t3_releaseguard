#!/usr/bin/env bash

postgres_exec() {
  docker compose exec -T postgres sh -c '
    export PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"
    exec "$@"
  ' releaseguard-postgres "$@"
}

postgres_source_database() {
  docker compose exec -T postgres sh -c 'printf "%s" "$POSTGRES_DB"'
}

postgres_database_exists() {
  local database="$1"
  local result
  result="$(postgres_psql postgres -c "SELECT 1 FROM pg_database WHERE datname = '${database}'")"
  [[ "${result}" == "1" ]]
}

postgres_psql() {
  local database="$1"
  shift
  postgres_exec sh -c '
    database="$1"
    shift
    exec psql -X -qAt --set=ON_ERROR_STOP=1 \
      --username="$POSTGRES_USER" --dbname="$database" "$@"
  ' releaseguard-psql "${database}" "$@"
}

postgres_dump() {
  local output_file="$1"
  postgres_exec sh -c '
    exec pg_dump --format=custom --no-owner --no-acl \
      --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"
  ' > "${output_file}"
}

postgres_validate_dump() {
  local backup_path="$1"
  postgres_exec sh -c 'exec pg_restore --list' releaseguard-pgrestore-list \
    < "${backup_path}" > /dev/null
}

postgres_create_database() {
  local database="$1"
  postgres_exec sh -c '
    export PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"
    exec createdb --template=template0 --maintenance-db=postgres \
      --username="$POSTGRES_USER" "$1"
  ' releaseguard-createdb "${database}"
}

postgres_restore() {
  local backup_path="$1"
  local database="$2"
  postgres_exec sh -c '
    export PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"
    exec pg_restore --format=custom --exit-on-error --no-owner --no-acl \
      --username="$POSTGRES_USER" --dbname="$1"
  ' releaseguard-pgrestore "${database}" < "${backup_path}"
}

postgres_write_manifest() {
  local output_file="$1"
  local database="$2"
  local tables
  local -a table_names
  local table
  local count
  local id_sql
  local values_sql
  local id_digest
  local values_digest

  tables="$(postgres_psql "${database}" -c \
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename")"
  if [[ -z "${tables}" ]]; then
    echo "ERROR: No public database tables were found to compare." >&2
    return 1
  fi
  mapfile -t table_names <<< "${tables}"
  : > "${output_file}"

  for table in "${table_names[@]}"; do
    [[ -z "${table}" ]] && continue
    if [[ ! "${table}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]]; then
      echo "ERROR: PostgreSQL returned an unexpected table name." >&2
      return 1
    fi

    count="$(postgres_psql "${database}" -c \
      "SELECT count(*) FROM public.\"${table}\"")"
    id_sql="COPY (SELECT COALESCE(to_jsonb(row_data)->>'id', to_jsonb(row_data)->>'key', to_jsonb(row_data)->>'tokenHash', to_jsonb(row_data)->>'migration_name', to_jsonb(row_data)::text) FROM public.\"${table}\" AS row_data ORDER BY 1) TO STDOUT"
    values_sql="COPY (SELECT to_jsonb(row_data)::text FROM public.\"${table}\" AS row_data ORDER BY to_jsonb(row_data)::text) TO STDOUT"
    id_digest="$(postgres_psql "${database}" -c "${id_sql}" | sha256sum)"
    id_digest="${id_digest%% *}"
    values_digest="$(postgres_psql "${database}" -c "${values_sql}" | sha256sum)"
    values_digest="${values_digest%% *}"

    printf '%s\t%s\t%s\t%s\n' \
      "${table}" "${count}" "${id_digest}" "${values_digest}" >> "${output_file}"
  done
}
