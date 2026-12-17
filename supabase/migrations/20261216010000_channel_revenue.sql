create table public.booking_sources (
 reservation_id uuid primary key references public.reservas on delete cascade,
 channel text not null check(channel in ('google_ads','google_maps','organic_search','instagram','facebook','tiktok','thefork','ai','other','direct_unknown')),
 recorded_at timestamptz not null default now()
);
create table public.channel_costs (
 channel text not null, first_day date not null, last_day date not null,
 cents integer not null check(cents>=0), primary key(channel,first_day,last_day),
 check(last_day>=first_day and date_trunc('month',first_day::timestamp)=date_trunc('month',last_day::timestamp))
);
create table public.channel_receipts (
 ticket text primary key, day date not null, opened timestamp not null, table_no int,
 guests int not null, cents int not null,
 reservation_id uuid unique references public.reservas on delete set null,
 verified_at timestamptz,
 check(opened::date between day and day+1)
);
create index channel_receipts_day on public.channel_receipts(day);
alter table public.booking_sources enable row level security;
alter table public.channel_costs enable row level security;
alter table public.channel_receipts enable row level security;
revoke all on public.booking_sources, public.channel_costs, public.channel_receipts from public,anon,authenticated;
grant select,insert on public.booking_sources, public.channel_costs, public.channel_receipts to service_role;
grant update(reservation_id,verified_at) on public.channel_receipts to service_role;

-- A suggestion is never a sale. Require a unique candidate in both directions.
create view public.channel_review with (security_invoker=true) as
with possible as (
 select t.ticket,t.day,t.opened,t.table_no,t.guests,t.cents,r.id as booking,
 (r.seated_at at time zone 'Europe/Madrid') seated,
 count(*) over(partition by t.ticket) nt,count(*) over(partition by r.id) nr
 from public.channel_receipts t join public.reservas r on r.fecha=t.day and r.personas=t.guests
 join public.mesas m on r.mesa_ids=array[m.id] and m.numero=t.table_no
 where t.cents>0 and t.reservation_id is null and r.seated_at is not null and r.estado<>'Cancelada'
 and abs(extract(epoch from (t.opened-(r.seated_at at time zone 'Europe/Madrid'))))<=900
 and not exists(select from public.channel_receipts x where x.reservation_id=r.id)
)
select ticket,day,opened,table_no,guests,cents,booking,seated from possible where nt=1 and nr=1;
revoke all on public.channel_review from public,anon,authenticated;
grant select on public.channel_review to service_role;

create function public.channel_verify(p_ticket text,p_id uuid,p_undo boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if p_undo then
  update public.channel_receipts set reservation_id=null,verified_at=null
   where ticket=p_ticket and reservation_id=p_id;
 else
  update public.channel_receipts t set reservation_id=p_id,verified_at=now()
   where t.ticket=p_ticket and t.reservation_id is null and exists
   (select from public.channel_review v where v.ticket=p_ticket and v.booking=p_id);
 end if;
 return found;
end $$;

create function public.channel_report(p_start date,p_end date)
returns jsonb language sql stable security invoker set search_path='' as $$
with visits as (
 select r.id,r.fecha,r.cliente_id,r.seated_at,r.estado,r.personas,
 coalesce(b.channel,case r.origen when 'online' then 'web_unknown' when 'walkin' then 'walkin' else 'staff_unknown' end) ch,
 r.seated_at is not null and r.estado<>'Cancelada' attended
 from public.reservas r left join public.booking_sources b on b.reservation_id=r.id
 where r.fecha<p_end and r.origen in ('online','manual','telefono','walkin')
), history as (
 select v.id,row_number() over(partition by v.cliente_id order by v.fecha,v.seated_at,v.id) seq
 from visits v where attended and cliente_id is not null and ch not in ('staff_unknown','walkin')
), totals as (
 select ch,count(*) bookings,count(*) filter(where attended) seated,
 count(*) filter(where attended and t.ticket is not null) linked,
 sum(t.cents) filter(where attended) revenue,
 count(*) filter(where seq=1 and t.cents>0) first_paid,
 count(*) filter(where seq>1) repeats,sum(t.cents) filter(where seq>1) repeat_cents
 from visits v left join history h on v.id=h.id
 left join public.channel_receipts t on t.reservation_id=v.id and t.day=v.fecha and t.verified_at is not null
 where v.fecha>=p_start group by ch
), costs as (
 select channel ch,sum(cents) spend,sum(last_day-first_day+1) days
 from public.channel_costs where first_day>=p_start and last_day<p_end group by channel
)
select jsonb_build_object('channels',coalesce((select jsonb_agg(z order by z.ch) from
 (select * from totals full join costs using(ch)) z),'[]'::jsonb),
 'sales',(select round(sum(net_sales)*100) from public.sales_daily where location_id='karuma-valencia' and business_date>=p_start and business_date<p_end),
 'tickets',(select count(*) from public.channel_receipts where day>=p_start and day<p_end),
 'receiptCents',(select sum(cents) from public.channel_receipts where day>=p_start and day<p_end),
 'costs',(select jsonb_agg(c) from public.channel_costs c where first_day>=p_start and last_day<p_end),
 'pending',(select count(*) from public.channel_review where day>=p_start and day<p_end),
 'review',(select jsonb_agg(z) from (select * from public.channel_review where day>=p_start and day<p_end order by day desc,opened,ticket limit 30) z),
 'verified',(select jsonb_agg(z) from (select ticket,day,opened,table_no,guests,cents,reservation_id booking from public.channel_receipts
 where day>=p_start and day<p_end and reservation_id is not null order by verified_at desc) z))
$$;
revoke all on function public.channel_verify(text,uuid,boolean),public.channel_report(date,date) from public,anon,authenticated;
grant execute on function public.channel_verify(text,uuid,boolean),public.channel_report(date,date) to service_role;

create function public.channel_spend(p_channel text,p_first date,p_last date,p_cents integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_channel));
 if exists(select from public.channel_costs where channel=p_channel and first_day<=p_last and last_day>=p_first)
 then return false; end if;
 insert into public.channel_costs values(p_channel,p_first,p_last,p_cents);
 return true;
end $$;
revoke all on function public.channel_spend(text,date,date,integer) from public,anon,authenticated;
grant execute on function public.channel_spend(text,date,date,integer) to service_role;
