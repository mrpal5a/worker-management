begin;
create table public.parties (
 id uuid primary key,
 name text not null check(trim(name)<>''),
 phone text not null default '', address text not null default '', gstin text not null default '',
 company_id uuid unique references public.companies(id),
 role text not null check(role in ('Customer','Supplier','Both')),
 opening_date date not null,
 sales_open numeric(14,2) not null default 0,
 purchases_open numeric(14,2) not null default 0,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 check(role <> 'Customer' or purchases_open=0),
 check(role <> 'Supplier' or sales_open=0)
);
create unique index party_identity on public.parties(lower(trim(name)),phone);
create table public.ledger_entries (
 id uuid primary key,
 seq bigint generated always as identity unique,
 party uuid not null references public.parties(id),
 book text not null check(book in ('Sales','Purchases')),
 day date not null,
 kind text not null check(kind in ('Charge','Payment')),
 amount numeric(14,2) not null check(amount>0),
 ref text not null default '',
 method text not null default '',
 note text not null default '',
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 check((kind='Charge' and trim(ref)<>'' and method='') or
       (kind='Payment' and method in ('Cash','UPI','Bank transfer','Cheque','Other')))
);
create index ledger_period on public.ledger_entries(party,book,day,seq);
create unique index sales_number on public.ledger_entries
 ((extract(year from day - interval '3 months')),lower(trim(ref))) where book='Sales' and kind='Charge';
create unique index bill_number on public.ledger_entries
 (party,(extract(year from day - interval '3 months')),lower(trim(ref))) where book='Purchases' and kind='Charge';
create function public.check_account() returns trigger language plpgsql set search_path=public as $$
begin
 if not exists(select from parties p where p.id=new.party
 and (p.role='Both' or p.role=case new.book when 'Sales' then 'Customer' else 'Supplier' end)
 and (new.day>p.opening_date or (case new.book when 'Sales' then p.sales_open else p.purchases_open end)=0))
 then raise exception 'Invalid account or date before opening' using errcode='23514'; end if;
 return new;
end $$;
create trigger valid_account before insert on public.ledger_entries for each row execute function public.check_account();

-- One row per relationship, including inactive periods. Opening is end-of-day.
create function public.account_summary(d1 date,d2 date) returns jsonb language sql stable set search_path=public as $$
with accounts as (
 select p.*,b.* from parties p cross join lateral
 (values ('Sales',sales_open),('Purchases',purchases_open)) b(book,initial)
 where role='Both' or role=case book when 'Sales' then 'Customer' else 'Supplier' end
), totals as (
 select party,book,
 sum(case when kind='Charge' then amount else -amount end) net,
 sum(amount) filter(where day>=d1 and kind='Charge') charges,
 sum(amount) filter(where day>=d1 and kind='Payment') payments
 from ledger_entries where day<=d2 group by party,book
)
select coalesce(jsonb_agg(to_jsonb(r) order by name,book),'[]') from (
 select id,name,phone,address,gstin,role,a.book,opening_date,initial::text,
 (case when opening_date<=d2 then initial else 0 end+coalesce(net,0))::text balance,
 coalesce(charges,0)::text charges,coalesce(payments,0)::text payments
 from accounts a left join totals t on party=id and t.book=a.book
) r $$;

create function public.account_statement(pid uuid,side text,d1 date,d2 date) returns jsonb language sql stable set search_path=public as $$
with movements as (
 select day,seq,kind,ref,method,note,case kind when 'Charge' then amount else -amount end delta
 from ledger_entries where party=pid and book=side and day<=d2
 union all
 select opening_date,0,'Brought forward','','','',case side when 'Sales' then sales_open else purchases_open end
 from parties where id=pid and opening_date<=d2
), running as (
 select *,sum(delta) over(order by day,seq) bal from movements where delta<>0
)
select jsonb_build_object('opening',coalesce(sum(delta) filter(where day<d1),0)::text,
 'rows',coalesce(jsonb_agg(jsonb_build_object('day',day,'kind',kind,'ref',ref,'method',method,'note',note,
 'amount',delta::text,'balance',bal::text) order by day,seq) filter(where day>=d1),'[]')) from running $$;

alter table public.parties enable row level security;
alter table public.ledger_entries enable row level security;
revoke all on public.parties,public.ledger_entries from public,anon,authenticated,service_role;
grant select,insert on public.parties,public.ledger_entries to service_role;
revoke execute on function public.account_summary(date,date),public.account_statement(uuid,text,date,date) from public,anon,authenticated;
grant execute on function public.account_summary(date,date),public.account_statement(uuid,text,date,date) to service_role;
notify pgrst,'reload schema';
commit;
