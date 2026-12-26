#!/bin/bash
# Base Postgres jetable qui imite Supabase (rôles, auth.users, auth.uid) puis charge schema.sql.
set -e
B=/usr/lib/postgresql/16/bin; D=/tmp/pg-appli; ICI=$(cd "$(dirname "$0")" && pwd)
su postgres -c "$B/pg_ctl -D $D stop -m immediate" >/dev/null 2>&1 || true
rm -rf $D; mkdir $D; chown postgres $D
su postgres -c "$B/initdb -D $D -A trust >/dev/null; $B/pg_ctl -D $D -o '-p 5544 -k /tmp' -l $D/log -w start" >/dev/null
P="psql -h /tmp -p 5544 -U postgres -v ON_ERROR_STOP=1 -q"
$P <<'S'
create role anon nologin; create role authenticated nologin;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, mdp text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
grant usage on schema public to anon, authenticated;
create publication supabase_realtime;
S
$P -f "${SCHEMA:-$ICI/../supabase/schema.sql}"
