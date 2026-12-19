begin;

create table if not exists public.quotations (
  id uuid primary key,
  owner_id uuid not null references public.profiles(id),
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quotations_owner_created on public.quotations(owner_id,created_at,id);

create table if not exists public.quotation_settings (
  id integer primary key check (id = 1),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  revision integer not null default 1 check (revision > 0)
);

alter table public.quotations enable row level security;
alter table public.quotation_settings enable row level security;
revoke all on public.quotations, public.quotation_settings from public, anon, authenticated;
grant select, insert, update on public.quotations, public.quotation_settings to service_role;

notify pgrst, 'reload schema';
commit;
