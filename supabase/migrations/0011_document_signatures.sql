begin;
-- Personal images must stay outside shared business settings and document JSON.
create table public.document_signatures (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  image text not null check (image like 'data:image/png;base64,%' and octet_length(image) <= 950000)
);
alter table public.document_signatures enable row level security;
revoke all on public.document_signatures from public, anon, authenticated;
grant select, insert, update, delete on public.document_signatures to service_role;
notify pgrst, 'reload schema';
commit;
