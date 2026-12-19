create table public.karuma_pos_snapshot (
 id integer primary key check(id=1),
 captured_at timestamptz not null,
 tables_data jsonb not null check(jsonb_typeof(tables_data)='array')
);
alter table public.karuma_pos_snapshot enable row level security;
revoke all on public.karuma_pos_snapshot from public, anon, authenticated;
grant select,insert,update on public.karuma_pos_snapshot to service_role;
create function public.save_karuma_pos_snapshot(at_time timestamptz, entries jsonb)
returns boolean language sql security invoker set search_path='' as $$
 with up as (
 insert into public.karuma_pos_snapshot as old (id,captured_at,tables_data) values(1,at_time,entries)
 on conflict (id) do update set captured_at=excluded.captured_at,tables_data=excluded.tables_data
 where old.captured_at < excluded.captured_at returning 1)
 select exists(select from up)
$$;
revoke all on function public.save_karuma_pos_snapshot(timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.save_karuma_pos_snapshot(timestamptz,jsonb) to service_role;
