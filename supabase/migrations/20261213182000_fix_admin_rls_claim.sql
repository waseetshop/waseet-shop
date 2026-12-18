drop policy if exists "admin read scans" on public.scans;
drop policy if exists "admin read checks" on public.scan_checks;
drop policy if exists "admin read metrics" on public.scan_metrics;
drop policy if exists "admin read jobs" on public.scan_jobs;
drop policy if exists "admin read leads" on public.leads;

create policy "admin read scans" on public.scans
for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');

create policy "admin read checks" on public.scan_checks
for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');

create policy "admin read metrics" on public.scan_metrics
for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');

create policy "admin read jobs" on public.scan_jobs
for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');

create policy "admin read leads" on public.leads
for select to authenticated
using ((auth.jwt() -> 'app_metadata' ->> 'app_role') = 'waseet_admin');
