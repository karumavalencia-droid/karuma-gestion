-- Preview only. Do not apply the dish source bootstrap to production.
create table public.dish_sales_service(
 location_id text not null, business_date date not null, service text not null check(service in ('comida','cena')),
 category text not null,item_name text not null,unit_id text not null,qty numeric not null,net_sales numeric not null,
 source text not null,synced_at timestamptz not null default now(),
 primary key(location_id,business_date,service,category,item_name,unit_id));
create table public.forecast_runs(
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 business_date date not null check(business_date >= date '2026-05-01'),
 model_version text not null, booked_comida int check(booked_comida>=0), booked_cena int check(booked_cena>=0),
 snapshot jsonb not null, request_key text unique not null);
create table public.forecast_lines(
 run_id uuid references public.forecast_runs, service text check(service in ('comida','cena','day')),
 metric text, prediction numeric, low numeric, high numeric,
 status text not null check(status in ('ok','pending')),
 check(status='pending' or prediction is not null),
 check((low is null and high is null) or (prediction is not null and low is not null and high is not null and low<=prediction and prediction<=high)),
 primary key(run_id,service,metric));
create table public.actuals_daily(
 business_date date check(business_date>=date '2026-05-01'), service text check(service in ('comida','cena','day')), metric text,
 actual numeric, status text not null check(status in ('ok','missing','suspect','stockout')),
 check((status='missing')=(actual is null)), observed_at timestamptz not null default now(),
 primary key(business_date,service,metric));
create table public.forecast_eval(
 run_id uuid,service text,metric text,actual numeric not null,error numeric not null,
 error_rate numeric generated always as (error/nullif(actual,0)) stored,
 traffic_error numeric, consumption_error numeric,
 primary key(run_id,service,metric),foreign key(run_id,service,metric) references public.forecast_lines);
create table public.menu_rules(
 item_name text,legacy_name text,starts date,ends date,service text check(service in ('comida','cena')),
 weekdays int[] not null,paid boolean not null,category text not null,similar_item text,expensive boolean not null default false,
 check(ends>=starts),primary key(item_name,starts,service));
create function public.reject_forecast_change() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Immutable forecast'; end $$;
revoke all on function public.reject_forecast_change() from public,anon,authenticated;
alter table public.dish_sales_service enable row level security;
revoke all on public.dish_sales_service from public,anon,authenticated,service_role;
grant select,insert,update on public.dish_sales_service to service_role;

alter table public.forecast_runs enable row level security;
revoke all on public.forecast_runs from public,anon,authenticated,service_role;
grant select,insert on public.forecast_runs to service_role;
create trigger immutable before update or delete or truncate on public.forecast_runs for each statement execute function public.reject_forecast_change();
alter table public.forecast_lines enable row level security;
revoke all on public.forecast_lines from public,anon,authenticated,service_role;
grant select,insert on public.forecast_lines to service_role;
create trigger immutable before update or delete or truncate on public.forecast_lines for each statement execute function public.reject_forecast_change();
alter table public.actuals_daily enable row level security;
revoke all on public.actuals_daily from public,anon,authenticated,service_role;
grant select,insert,update on public.actuals_daily to service_role;

alter table public.forecast_eval enable row level security;
revoke all on public.forecast_eval from public,anon,authenticated,service_role;
grant select,insert,update on public.forecast_eval to service_role;

alter table public.menu_rules enable row level security;
revoke all on public.menu_rules from public,anon,authenticated,service_role;
grant select,insert,update on public.menu_rules to service_role;

