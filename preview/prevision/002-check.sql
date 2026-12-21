create function public.forecast_check(p_day date) returns jsonb
language sql stable security invoker set search_path='' as $$
with s as (
 select count(*) n,max(customers) guests,max(net_sales) sales,max(orders) orders
 from public.sales_daily where business_date=p_day
), d as (
 select sum(qty) filter(where item_name ilike 'BUFFET%') buffet,
 sum(net_sales) amount,count(distinct service) services,
 count(distinct location_id) locations
 from public.dish_sales_service where business_date=p_day
), r as (
 select sum(guests) tickets,count(*) cnt,count(guests) known
 from public.channel_receipts where day=p_day
), b as (
 select count(*) bookings from public.reservas where fecha=p_day
)
select jsonb_build_object('day',p_day,'customers',guests,'buffet',buffet,'receiptGuests',tickets,
 'sales',sales,'dishSales',amount,'services',services,'bookings',nullif(bookings,0),
 'issues',array_remove(array[
 case when p_day is null or p_day<date '2026-05-01' then 'invalid_day' end,
 case when n<>1 or guests is null or guests<=0 or sales is null or orders is null then 'sales' end,
 case when services<>2 or locations<>1 or buffet is null or amount is null then 'dishes' end,
 case when tickets is null or cnt<>known or cnt<>orders then 'receipts' end,
 case when bookings=0 then 'reservations_unverified' end,
 case when amount<>sales then 'net_sales' end,
 case when abs(guests-buffet)>guests*0.05 or abs(guests-tickets)>guests*0.05
 or abs(tickets-buffet)>guests*0.05 then 'guest_gap' end
 ],null))
from s,d,r,b
$$;
revoke all on function public.forecast_check(date) from public,anon,authenticated;
grant execute on function public.forecast_check(date) to service_role;
