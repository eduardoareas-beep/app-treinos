#!/usr/bin/env bash
# Carrega a massa de carga num Supabase LOCAL. Recusa qualquer outro host.
#
#   npx supabase init && npx supabase start     # uma vez
#   psql "$DB_URL" -f supabase/schema.sql       # uma vez
#   load/seed/seed.sh                           # ou: load/seed/seed.sh -v personals=20 -v baleia=1200
set -euo pipefail
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
if ! [[ "$DB_URL" =~ ^postgres(ql)?://[^@/]*@(127\.0\.0\.1|localhost)(:[0-9]+)?/[A-Za-z0-9_]+$ ]]; then
  echo "DB_URL precisa apontar para localhost (sem parâmetros de query)." >&2
  exit 1
fi
exec psql "$DB_URL" "$@" -f "$(dirname "$0")/massa.sql"
