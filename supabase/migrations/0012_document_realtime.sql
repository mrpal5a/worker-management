-- Publish document changes to the server-side Realtime subscriber.
-- Existing RLS and grants stay in place. No client table access is added.
begin;
do $$
declare
  relation_name text;
begin
  if not exists (select from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach relation_name in array array[
    'quotations','quotation_settings','estimates','estimate_areas','estimate_units'
  ] loop
    if not exists (
      select from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename=relation_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I',relation_name);
    end if;
  end loop;
end $$;
commit;
