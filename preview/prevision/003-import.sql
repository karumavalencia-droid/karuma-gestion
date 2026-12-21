-- Single-day normalized export, Madrid local opening times. Fail on duplicate days.
create function public.forecast_import(p_day date, shop text, sales jsonb, dishes jsonb, receipts jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if shop is distinct from '300401626' or p_day is null or p_day<date '2026-05-01'
 or (sales->>'D_businessDate')::date is distinct from p_day
 or (sales->>'M_Order_COUNT_Orders')::int is null
 or (sales->>'M_Order_SUM_guests')::int is null
 or (sales->>'M_Order_SUM_netSales')::numeric is null
 or (sales->>'M_Order_SUM_totalGrossSales')::numeric is null
 or coalesce(jsonb_array_length(dishes),0)=0 or coalesce(jsonb_array_length(receipts),0)=0
 then raise exception 'Missing or invalid batch'; end if;
 perform pg_advisory_xact_lock(300401626,p_day-date '2026-05-01');
 if exists(select from public.sales_daily where business_date=p_day)
 or exists(select from public.dish_sales_service where business_date=p_day)
 or exists(select from public.channel_receipts where day=p_day)
 then raise exception 'Day already present, review before correction'; end if;
 if exists(select from jsonb_array_elements(dishes) x where
 (x->>'D_businessDate')::date is distinct from p_day or
 (x->>'D_openedTimeToHour')::int is null or (x->>'D_openedTimeToHour')::int not between 0 and 23
 or x->>'M_Item_SUM_netQty' is null or x->>'M_Item_SUM_netSales' is null)
 or exists(select from jsonb_array_elements(receipts) x where (x->>'day')::date is distinct from p_day)
 then raise exception 'Invalid report row'; end if;
 insert into public.sales_daily(location_id,business_date,orders,customers,net_sales,gross_sales)
 values(shop,p_day,(sales->>'M_Order_COUNT_Orders')::int,(sales->>'M_Order_SUM_guests')::int,
 (sales->>'M_Order_SUM_netSales')::numeric,(sales->>'M_Order_SUM_totalGrossSales')::numeric);
 insert into public.dish_sales_service(location_id,business_date,service,category,item_name,unit_id,qty,net_sales,source)
 select shop,p_day,case when (x->>'D_openedTimeToHour')::int<17 then 'comida' else 'cena' end,
 x->>'D_category',x->>'D_itemName',x->>'D_unitId',sum((x->>'M_Item_SUM_netQty')::numeric),
 sum((x->>'M_Item_SUM_netSales')::numeric),'211'
 from jsonb_array_elements(dishes) x group by 3,4,5,6;
 insert into public.channel_receipts(ticket,day,opened,guests,cents)
 select ticket,p_day,opened,guests,cents from jsonb_to_recordset(receipts)
 as r(ticket text,opened timestamp,guests int,cents int);
 return public.forecast_check(p_day);
end $$;
revoke all on function public.forecast_import(date,text,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.forecast_import(date,text,jsonb,jsonb,jsonb) to service_role;
