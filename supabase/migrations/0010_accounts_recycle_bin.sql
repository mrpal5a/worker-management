begin;
alter table public.parties add column deleted_at timestamptz,
 add column sales_removed timestamptz, add column purchases_removed timestamptz;
alter table public.ledger_entries add column deleted_at timestamptz;
create index removed_entries on public.ledger_entries(deleted_at) where deleted_at is not null;
create index removed_parties on public.parties(deleted_at) where deleted_at is not null;

-- Keep document numbers and company links reserved during recovery.
-- A deleted party hides its children without changing their own retention clocks.
create or replace function public.check_account() returns trigger language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
begin
 if not exists(select from parties p where p.id=new.party and p.deleted_at is null
 and (p.role='Both' or p.role=case new.book when 'Sales' then 'Customer' else 'Supplier' end)
 and (new.day>p.opening_date or (case new.book when 'Sales' then p.sales_open else p.purchases_open end)=0) for share)
 then raise exception 'Invalid account or date before opening' using errcode='23514'; end if;
 return new;
end $$;

-- One row per relationship, including inactive periods. Opening is end-of-day.
create or replace function public.account_summary(d1 date,d2 date) returns jsonb language sql stable set search_path=public as $$
with accounts as (
 select p.*,b.* from parties p cross join lateral
 (values ('Sales',case when sales_removed is null then sales_open else 0 end),('Purchases',case when purchases_removed is null then purchases_open else 0 end)) b(book,initial)
 where deleted_at is null and (role='Both' or role=case book when 'Sales' then 'Customer' else 'Supplier' end)
), totals as (
 select party,book,
 sum(case when kind='Charge' then amount else -amount end) net,
 sum(amount) filter(where day>=d1 and kind='Charge') charges,
 sum(amount) filter(where day>=d1 and kind='Payment') payments
 from ledger_entries where deleted_at is null and day<=d2 group by party,book
)
select coalesce(jsonb_agg(to_jsonb(r) order by name,book),'[]') from (
 select id,name,phone,address,gstin,role,a.book,opening_date,initial::text,
 (case when opening_date<=d2 then initial else 0 end+coalesce(net,0))::text balance,
 coalesce(charges,0)::text charges,coalesce(payments,0)::text payments
 from accounts a left join totals t on party=id and t.book=a.book
) r $$;

create or replace function public.account_statement(pid uuid,side text,d1 date,d2 date) returns jsonb language sql stable set search_path=public as $$
with movements as (
 select id,day,seq,kind,ref,method,note,case kind when 'Charge' then amount else -amount end delta
 from ledger_entries where deleted_at is null and exists(select from parties where id=pid and deleted_at is null) and party=pid and book=side and day<=d2
 union all
 select id,opening_date,0,'Brought forward','','','',case side when 'Sales' then sales_open else purchases_open end
 from parties where id=pid and deleted_at is null and (case side when 'Sales' then sales_removed else purchases_removed end) is null and opening_date<=d2
), running as (
 select *,sum(delta) over(order by day,seq) bal from movements where delta<>0
)
select jsonb_build_object('opening',coalesce(sum(delta) filter(where day<d1),0)::text,
 'rows',coalesce(jsonb_agg(jsonb_build_object('id',id,'day',day,'kind',kind,'ref',ref,'method',method,'note',note,
 'amount',delta::text,'balance',bal::text) order by day,seq) filter(where day>=d1),'[]')) from running $$;

create function public.account_bin() returns jsonb language sql stable set search_path=public as $$
with items as (
 select id,name,'Party' as target,role as detail,deleted_at,false as blocked from parties
 union all
 select e.id,p.name,'Entry',concat_ws(' · ',e.book,e.day,e.kind,nullif(e.ref,''),nullif(e.method,''),'INR '||e.amount),e.deleted_at,p.deleted_at is not null
 from ledger_entries e join parties p on p.id=e.party where e.deleted_at is not null
 union all
 select id,name,b.target,'Opening balance · '||opening_date||' · INR '||b.amount,b.removed,deleted_at is not null
 from parties cross join lateral (values ('Sales',sales_open,sales_removed),('Purchases',purchases_open,purchases_removed)) b(target,amount,removed)
)
select coalesce(jsonb_agg(to_jsonb(i) order by deleted_at desc),'[]') from
 (select *,deleted_at+interval '720 hours' as expires from items where deleted_at>now()-interval '720 hours') i
$$;

create function public.change_account_bin(actor uuid,item uuid,target text,restore boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
 stamp timestamptz := case when restore then null else now() end;
 cutoff timestamptz := now()-interval '720 hours';
 parent uuid := item;
begin
 if not exists(select from public.profiles where id=actor and active and role='admin') then raise exception 'Forbidden'; end if;
 if target='Entry' then select party into parent from public.ledger_entries where id=item; end if;
 perform from public.parties where id=parent and (target='Party' or deleted_at is null) for update;
 if not found then raise exception 'Party unavailable'; end if;
 if target='Entry' then
  update public.ledger_entries set deleted_at=stamp where id=item and
   (case when restore then deleted_at>cutoff else deleted_at is null end);
 elsif target='Party' then
  update public.parties set deleted_at=stamp where id=item and
   (case when restore then deleted_at>cutoff else deleted_at is null end);
 elsif target='Sales' then
  update public.parties set sales_removed=stamp where id=item and sales_open<>0 and
   (case when restore then sales_removed>cutoff else sales_removed is null end);
 elsif target='Purchases' then
  update public.parties set purchases_removed=stamp where id=item and purchases_open<>0 and
   (case when restore then purchases_removed>cutoff else purchases_removed is null end);
 else raise exception 'Invalid target';
 end if;
 if not found then raise exception 'Already changed or expired'; end if;
end $$;

create function public.purge_account_bin() returns void language plpgsql set search_path='' as $$
declare cutoff timestamptz:=now()-interval '720 hours';
begin
 delete from public.ledger_entries where deleted_at<=cutoff or party in
   (select id from public.parties where deleted_at<=cutoff);
 delete from public.parties where deleted_at<=cutoff;
 update public.parties set sales_open=0,sales_removed=null where sales_removed<=cutoff;
 update public.parties set purchases_open=0,purchases_removed=null where purchases_removed<=cutoff;
end $$;
revoke execute on function public.account_bin(),public.change_account_bin(uuid,uuid,text,boolean),public.purge_account_bin() from public,anon,authenticated,service_role;
grant execute on function public.account_bin(),public.change_account_bin(uuid,uuid,text,boolean) to service_role;
create extension if not exists pg_cron;
select cron.schedule('purge-accounts-bin','7 * * * *','select public.purge_account_bin()');
notify pgrst,'reload schema';
commit;
