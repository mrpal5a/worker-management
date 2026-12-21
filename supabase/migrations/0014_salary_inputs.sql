begin;
create index if not exists salary_month_idx on public.salary_entries(pay_month);
create index if not exists salary_latest_decision on public.salary_entries(worker_id,pay_month desc)
 where fixed_pay is not null;
create index if not exists payments_month_idx on public.advance_payments(paid_on);
create or replace function public.salary_inputs(period_start date)
returns jsonb language sql stable set search_path=pg_catalog,public as $$
with prior as (
  select distinct on (worker_id) * from salary_entries
  where pay_month<period_start and fixed_pay is not null
  order by worker_id,pay_month desc
), decisions as (
  select * from salary_entries where pay_month=period_start
  union all select * from prior
), principal as (
  select worker_id,sum(principal) as total from advances
  where created_at < ((period_start+interval '1 month') at time zone 'Asia/Kolkata')
  group by worker_id
), paid as (
  select a.worker_id,sum(p.amount) as total from advance_payments p
  join advances a on a.id=p.advance_id
  where p.paid_on>=period_start and p.paid_on<period_start+interval '1 month'
  group by a.worker_id
), amounts as (
  select worker_id,coalesce(principal.total,0)::text as principal,
    coalesce(paid.total,0)::text as repaid
  from principal full join paid using(worker_id)
)
select jsonb_build_object(
  'history',coalesce((select jsonb_agg(d) from decisions d),'[]'),
  'amounts',coalesce((select jsonb_object_agg(worker_id,to_jsonb(a)-'worker_id') from amounts a),'{}')
)
$$;
revoke execute on function public.salary_inputs(date) from public,anon,authenticated;
grant execute on function public.salary_inputs(date) to service_role;
commit;
notify pgrst,'reload schema';
