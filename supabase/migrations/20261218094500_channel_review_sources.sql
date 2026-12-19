-- Keep the source of the first observed online visit separate from subsequent booking channels.
create or replace function public.channel_cohorts(p_start date,p_end date)
returns jsonb language sql stable security invoker set search_path='' as $$
with visits as (
 select r.cliente_id,r.id,r.fecha,b.channel,t.cents,
 row_number() over(partition by r.cliente_id order by r.fecha,r.seated_at,r.id) seq
 from public.reservas r left join public.booking_sources b on b.reservation_id=r.id
 left join public.channel_receipts t on t.reservation_id=r.id and t.day=r.fecha and t.verified_at is not null
 where r.cliente_id is not null and r.origen='online' and r.seated_at is not null and r.estado<>'Cancelada'
), customers as (
 select f.cliente_id,coalesce(f.channel,'web_unknown') ch,
 f.cents first_sale,count(v.id) returns_count,sum(v.cents) return_revenue
 from visits f left join visits v on v.cliente_id=f.cliente_id and v.seq>1 and v.fecha>f.fecha
 where f.seq=1 and f.fecha>=p_start and f.fecha<p_end
 group by f.cliente_id,f.channel,f.cents
), cohort as (
 select ch,count(*) hosts,count(*) filter(where returns_count>0) returning_hosts,
 sum(first_sale) first_cents,sum(return_revenue) subsequent_cents
 from customers group by ch
)
select public.channel_report(p_start,p_end)||jsonb_build_object(
 'cohorts',coalesce((select jsonb_agg(c order by ch) from cohort c),'[]'::jsonb),
 'reconciled', not exists(
   select 1 from
   (select business_date d,round(net_sales*100) cents from public.sales_daily where location_id='karuma-valencia' and business_date>=p_start and business_date<p_end) s
   full join (select day d,sum(cents) cents from public.channel_receipts where day>=p_start and day<p_end group by day) t using(d)
   where s.cents is null or t.cents is null or s.cents<>t.cents),
 'review',(select jsonb_agg(to_jsonb(v)||jsonb_build_object('channel',b.channel) order by b.channel nulls last,v.opened desc)
 from public.channel_review v left join public.booking_sources b on b.reservation_id=v.booking
 where v.day>=p_start and v.day<p_end))
$$;
revoke all on function public.channel_cohorts(date,date) from public,anon,authenticated;
grant execute on function public.channel_cohorts(date,date) to service_role;
