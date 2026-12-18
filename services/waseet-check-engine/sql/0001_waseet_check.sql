create extension if not exists pgcrypto;

create type public.scan_status as enum ('queued', 'running', 'completed', 'partial', 'failed');
create type public.check_status as enum ('passed', 'warning', 'failed', 'unknown');
create type public.check_severity as enum ('critical', 'high', 'medium', 'low', 'passed');

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  report_code text not null unique,
  report_token_hash text not null unique,
  normalized_url text not null,
  domain text not null,
  status public.scan_status not null default 'queued',
  overall_score smallint check (overall_score between 0 and 100),
  performance_score smallint check (performance_score between 0 and 100),
  mobile_score smallint check (mobile_score between 0 and 100),
  seo_score smallint check (seo_score between 0 and 100),
  security_score smallint check (security_score between 0 and 100),
  ux_score smallint check (ux_score between 0 and 100),
  cta_score smallint check (cta_score between 0 and 100),
  contact_score smallint check (contact_score between 0 and 100),
  score_version text not null,
  report_version text not null,
  score_config jsonb not null,
  feature_config jsonb not null,
  source text,
  utm jsonb not null default '{}'::jsonb,
  referrer text,
  reused_from_scan_id uuid references public.scans(id),
  error_code text,
  error_message text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null
);
create index scans_domain_created_idx on public.scans (domain, created_at desc);
create index scans_status_created_idx on public.scans (status, created_at);

create table public.scan_checks (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  category text not null,
  check_key text not null,
  status public.check_status not null,
  severity public.check_severity not null,
  confidence numeric(4,3) check (confidence between 0 and 1),
  score numeric(7,3),
  max_score numeric(7,3),
  title text not null,
  description text,
  recommendation text,
  source text,
  created_at timestamptz not null default now(),
  unique (scan_id, check_key)
);

create table public.scan_metrics (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  metric_key text not null,
  metric_value jsonb not null,
  source text not null,
  measured_at timestamptz not null default now(),
  unique (scan_id, metric_key, source)
);

create table public.scan_jobs (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  provider_message_id text unique,
  idempotency_key text not null unique,
  attempt smallint not null default 0,
  status text not null,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  action text not null check (action in ('send_report', 'request_review', 'whatsapp_followup')),
  name text,
  email text,
  phone text,
  source text,
  utm jsonb not null default '{}'::jsonb,
  contact_consent boolean not null default false,
  marketing_consent boolean not null default false,
  privacy_version text not null,
  created_at timestamptz not null default now()
);
create index leads_scan_created_idx on public.leads (scan_id, created_at desc);

alter table public.scans enable row level security;
alter table public.scan_checks enable row level security;
alter table public.scan_metrics enable row level security;
alter table public.scan_jobs enable row level security;
alter table public.leads enable row level security;

-- No anon policies by design. Public reports are returned only through the API
-- after hashing and matching the opaque report token. The service role owns all writes.

create policy "admin read scans" on public.scans for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');
create policy "admin read checks" on public.scan_checks for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');
create policy "admin read metrics" on public.scan_metrics for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');
create policy "admin read jobs" on public.scan_jobs for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');
create policy "admin read leads" on public.leads for select to authenticated using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');

create or replace function public.cleanup_waseet_check_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_anonymous bigint;
  deleted_linked bigint;
  deleted_jobs bigint;
begin
  delete from public.scans s
  where s.created_at < now() - interval '30 days'
    and not exists (select 1 from public.leads l where l.scan_id = s.id);
  get diagnostics deleted_anonymous = row_count;

  delete from public.scans s
  where s.created_at < now() - interval '180 days'
    and exists (select 1 from public.leads l where l.scan_id = s.id);
  get diagnostics deleted_linked = row_count;

  delete from public.scan_jobs where updated_at < now() - interval '14 days';
  get diagnostics deleted_jobs = row_count;

  return jsonb_build_object('anonymous_reports', deleted_anonymous, 'lead_reports', deleted_linked, 'operational_jobs', deleted_jobs, 'completed_at', now());
end;
$$;

revoke all on function public.cleanup_waseet_check_data() from public, anon, authenticated;
grant execute on function public.cleanup_waseet_check_data() to service_role;
