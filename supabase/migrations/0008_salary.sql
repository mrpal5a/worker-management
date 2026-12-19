begin;
-- A null fixed_pay inherits the last pay decision. Zero switches back to daily wages.
create table if not exists public.salary_entries (
  worker_id uuid not null references public.workers(id),
  pay_month date not null check (extract(day from pay_month)=1),
  fixed_pay numeric(14,2) check (fixed_pay >= 0),
  ot_rate numeric(14,2) check (ot_rate >= 0),
  voucher numeric(14,2) check (voucher >= 0),
  due numeric(14,2) not null default 0,
  deduction numeric(14,2) check (deduction >= 0),
  advance_note text not null default '',
  remark text not null default '',
  revision integer not null default 1 check(revision>0),
  primary key (worker_id,pay_month)
);
alter table public.salary_entries enable row level security;
revoke all on public.salary_entries from public, anon, authenticated;
grant select,insert,update on public.salary_entries to service_role;
notify pgrst, 'reload schema';
commit;
