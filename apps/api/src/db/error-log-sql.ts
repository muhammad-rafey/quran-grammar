/** Kept apart from `quran_grammar`, which holds only study content and is replaced by every sync. */
export const ERROR_LOG_SCHEMA = 'quran_grammar_logs';
export const ERROR_LOG_ROLE = 'quran_grammar_logger';
/** Reports older than this are deleted; the privacy policy (core/src/legal.ts) states the number. */
export const ERROR_LOG_DAYS = 90;
const maxRows = 20_000;

/**
 * The error log: one table, a summary view, and one function that is all the API's role may use.
 * Safe to run again. The password comes from the psql variable :logger_password.
 */
export function postgresErrorLogSql(): string {
  const s = ERROR_LOG_SCHEMA;
  return `-- Run as postgres, e.g.: psql -v logger_password='…' -f error-log.sql
begin;
create schema if not exists ${s};
revoke all on schema ${s} from public;

create table if not exists ${s}.errors (
  id uuid primary key,
  received_at timestamptz not null default now(),
  occurred_at timestamptz not null,
  kind text not null,
  platform text not null,
  app_version text not null,
  system text not null,
  device text,
  screen text,
  area text,
  message text not null,
  stack text
);
create index if not exists errors_received_at on ${s}.errors (received_at desc);
-- No policy: only the owner (postgres, Supabase Studio) and the function below reach the rows.
alter table ${s}.errors enable row level security;
comment on table ${s}.errors is
  'Crashes and errors from the Quran Grammar app, website and API. No personal data. Kept ${ERROR_LOG_DAYS} days.';

-- One line per distinct problem, most recent first. Numbers in a message do not split a problem.
create or replace view ${s}.error_summary with (security_invoker = true) as
select
  max(received_at) as last_seen,
  min(received_at) as first_seen,
  count(*) as reports,
  platform,
  kind,
  area,
  regexp_replace(message, '[0-9]+', '#', 'g') as problem,
  array_agg(distinct app_version) as app_versions,
  (array_agg(screen order by received_at desc))[1] as last_screen,
  (array_agg(id order by received_at desc))[1] as last_id
from ${s}.errors
group by platform, kind, area, problem
order by last_seen desc;

-- pg_temp has to be named, and last: otherwise Postgres looks for types in the caller's temporary
-- schema first, and a role that may only call this function could run its own code as the owner.
create or replace function ${s}.record_errors(reports jsonb) returns void
language sql security definer set search_path = pg_catalog, pg_temp as $$
  insert into ${s}.errors
    (id, occurred_at, kind, platform, app_version, system, device, screen, area, message, stack)
  select r.id, r.at, r.kind, r.platform, r."appVersion", r.system, r.device, r.screen, r.area,
    r.message, r.stack
  from jsonb_to_recordset(reports) as r(
    id uuid, at timestamptz, kind text, platform text, "appVersion" text, system text,
    device text, screen text, area text, message text, stack text)
  on conflict (id) do nothing;
  delete from ${s}.errors where received_at < now() - interval '${ERROR_LOG_DAYS} days';
  -- A flood of reports must not fill the disk.
  delete from ${s}.errors where id in (
    select id from ${s}.errors order by received_at desc offset ${maxRows});
$$;
revoke all on function ${s}.record_errors(jsonb) from public;

do $$ begin
  if not exists (select from pg_roles where rolname = '${ERROR_LOG_ROLE}') then
    create role ${ERROR_LOG_ROLE} login;
  end if;
end $$;
alter role ${ERROR_LOG_ROLE} with login password :'logger_password';
alter role ${ERROR_LOG_ROLE} set statement_timeout = '5s';
grant usage on schema ${s} to ${ERROR_LOG_ROLE};
grant execute on function ${s}.record_errors(jsonb) to ${ERROR_LOG_ROLE};
commit;
`;
}
