-- KARUMA Vision: último estado de las cámaras (una sola fila, sin historial).
-- No contiene imágenes. Solo lo lee y escribe el servidor con service_role.
create table if not exists public.vision_estado (
  id smallint primary key default 1 check (id = 1),
  recibido_at timestamptz not null default now(),
  informe jsonb not null
);
alter table public.vision_estado enable row level security;
revoke all on public.vision_estado from anon, authenticated, public;
grant select, insert, update on public.vision_estado to service_role;
