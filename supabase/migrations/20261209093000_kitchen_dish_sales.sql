create table if not exists public.kitchen_dish_sales (
  location_id text not null,
  business_date date not null,
  dishes jsonb not null check (jsonb_typeof(dishes) = 'array'),
  primary key (location_id, business_date)
);

alter table public.kitchen_dish_sales enable row level security;
revoke all on public.kitchen_dish_sales from anon, authenticated;
grant select, insert, update on public.kitchen_dish_sales to service_role;
