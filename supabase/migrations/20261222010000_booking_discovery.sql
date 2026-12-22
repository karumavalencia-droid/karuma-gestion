create table public.booking_discovery (
 reservation_id uuid primary key references public.reservas(id) on delete cascade,
 channel text not null check(channel in ('maps','search','ai','instagram','tiktok','friends','street','returning','other')),
 recorded_at timestamptz not null default now()
);
alter table public.booking_discovery enable row level security;
revoke all on public.booking_discovery from anon, authenticated, public;
grant select,insert on public.booking_discovery to service_role;