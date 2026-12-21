begin;
-- Each worker has at most one entry per calendar day. Preserve the app's
-- current-rate calculation, including fractional days and 8-hour OT.
create or replace function public.attendance_overview(first_day date, end_exclusive date)
returns jsonb language sql stable set search_path = pg_catalog, public as $$
  with daily as (
    select e.date as "dateKey",count(*) as present,sum(e.day_fraction) as days,
      sum(coalesce(w.pay_rate,e.pay_rate_snapshot)*(e.day_fraction+e.ot_hours/8))::text as pay
    from entries e left join workers w on w.id=e.worker_id
    where e.date>=first_day and e.date<end_exclusive
    group by e.date
  )
  select jsonb_build_object(
    'workers',(select count(*) from workers where active),
    'companies',(select count(*) from companies where active),
    'daily',coalesce((select jsonb_agg(d order by d."dateKey") from daily d),'[]')
  )
$$;

-- Sum earlier entries once. Only window and sort the selected period.
create or replace function public.account_statement(pid uuid,side text,d1 date,d2 date)
returns jsonb language sql stable set search_path = pg_catalog, public as $$
with party_info as (
  select opening_date,
    case when side='Sales' and sales_removed is null then sales_open
         when side='Purchases' and purchases_removed is null then purchases_open else 0 end initial
  from parties where id=pid and deleted_at is null
), opening as (
  select coalesce((select initial from party_info where opening_date<d1),0)
    + coalesce(sum(case kind when 'Charge' then amount else -amount end),0) as amount
  from ledger_entries where party=pid and book=side and deleted_at is null
    and day<d1 and exists(select from party_info)
), movements as (
  select id,day,seq,kind,ref,method,note,case kind when 'Charge' then amount else -amount end delta
  from ledger_entries where party=pid and book=side and deleted_at is null
    and day between d1 and d2 and exists(select from party_info)
  union all
  select pid,opening_date,0,'Brought forward','','','',initial from party_info
  where opening_date between d1 and d2 and initial<>0
), running as (
  select *, (select amount from opening)+sum(delta) over(order by day,seq) bal from movements
)
select jsonb_build_object('opening',(select amount::text from opening),
  'rows',coalesce(jsonb_agg(jsonb_build_object('id',id,'day',day,'kind',kind,'ref',ref,'method',method,
  'note',note,'amount',delta::text,'balance',bal::text) order by day,seq),'[]')) from running
$$;

create or replace function public.account_detail(pid uuid,side text,d1 date,d2 date,as_of date)
returns jsonb language sql stable set search_path = pg_catalog, public as $$
select jsonb_build_object(
 'party',jsonb_build_object('id',p.id,'name',p.name,'phone',p.phone,'role',p.role,'book',side,
 'gstin',p.gstin,'address',p.address,'balance',(
   case when opening_date>as_of then 0
        when side='Sales' and sales_removed is null then sales_open
        when side='Purchases' and purchases_removed is null then purchases_open else 0 end
   + coalesce((select sum(case kind when 'Charge' then amount else -amount end)
     from ledger_entries where party=pid and book=side and day<=as_of and deleted_at is null),0))::text),
 'statement',account_statement(pid,side,d1,d2),
 'business',(select concat_ws(' · ',nullif(settings->>'company',''),nullif(settings->>'contact',''))
             from quotation_settings where id=1))
from parties p where id=pid and deleted_at is null and side in ('Sales','Purchases')
 and (role='Both' or role=case side when 'Sales' then 'Customer' else 'Supplier' end)
$$;
revoke execute on function public.attendance_overview(date,date),public.account_detail(uuid,text,date,date,date) from public,anon,authenticated;
grant execute on function public.attendance_overview(date,date),public.account_detail(uuid,text,date,date,date) to service_role;
commit;
notify pgrst,'reload schema';
