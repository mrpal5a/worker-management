begin;
create table if not exists public.estimate_areas (
 id uuid primary key default gen_random_uuid(),
 company_id uuid not null references public.companies(id),
 name text not null check(length(trim(name)) between 1 and 120)
);
create unique index if not exists estimate_area_name on public.estimate_areas(company_id,lower(name));
create table if not exists public.estimate_units (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 80),
 dimensions text[] not null check(cardinality(dimensions) between 0 and 8),
 factor text not null default '1' check(factor::numeric>0)
);
create unique index if not exists estimate_unit_name on public.estimate_units(lower(name));
insert into public.estimate_units(name,dimensions,factor) values
('Nos','{}','1'),('Metre','{"Length (m)"}','1'),('Metre from mm','{"Length (mm)"}','0.001'),
('m²','{"Length (m)","Width (m)"}','1'),('m³','{"Length (m)","Width (m)","Height (m)"}','1'),
('Kg','{"Weight (kg)"}','1'),('Kg from section','{"Length (mm)","Kg per metre"}','0.001')
on conflict do nothing;
create table if not exists public.estimates (
 id uuid primary key,
 owner_id uuid not null references public.profiles(id),
 company_id uuid not null references public.companies(id),
 work_month date not null check(extract(day from work_month)=1),
 document jsonb not null check(jsonb_typeof(document)='object'),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
create index if not exists estimates_month on public.estimates(owner_id,company_id,work_month);
alter table public.estimates enable row level security;
alter table public.estimate_units enable row level security;
alter table public.estimate_areas enable row level security;
revoke all on public.estimates,public.estimate_units,public.estimate_areas from public,anon,authenticated;
grant select,insert,update on public.estimates,public.estimate_units,public.estimate_areas to service_role;
notify pgrst, 'reload schema';
commit;
