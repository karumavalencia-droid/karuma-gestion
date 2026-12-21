begin;
select public.forecast_import('2026-05-04','300401626','{"D_businessDate":"2026-05-04","M_Order_COUNT_Orders":2,"M_Order_SUM_guests":100,"M_Order_SUM_netSales":2000,"M_Order_SUM_totalGrossSales":2000}','[{"D_businessDate":"2026-05-04","D_openedTimeToHour":16,"D_category":"--","D_itemName":"BUFFET TEST","D_unitId":"x","M_Item_SUM_netQty":50,"M_Item_SUM_netSales":1000},{"D_businessDate":"2026-05-04","D_openedTimeToHour":17,"D_category":"--","D_itemName":"BUFFET TEST","D_unitId":"x","M_Item_SUM_netQty":45,"M_Item_SUM_netSales":1000}]','[{"ticket":"fixture16","day":"2026-05-04","opened":"2026-05-04 16:00","guests":50,"cents":100000},{"ticket":"fixture17","day":"2026-05-04","opened":"2026-05-04 17:00","guests":50,"cents":100000}]');
do $$ begin
 if (public.forecast_check('2026-05-04')->'issues') ? 'guest_gap' then raise exception 'Unexpected gap at 5 percent'; end if;
 begin
 update public.forecast_runs set model_version='test' where false;
 raise exception 'Update allowed';
 exception when raise_exception then if sqlerrm <> 'Immutable forecast' then raise; end if; end;
 begin
 delete from public.forecast_lines where false;
 raise exception 'Delete allowed';
 exception when raise_exception then if sqlerrm <> 'Immutable forecast' then raise; end if; end;
end $$;
update public.dish_sales_service set qty=44 where business_date='2026-05-04' and service='cena' and item_name='BUFFET TEST';
select public.forecast_check('2026-05-04');
do $$ begin
 if not ((public.forecast_check('2026-05-04')->'issues') ? 'guest_gap') then raise exception 'Expected gap'; end if;
end $$;
rollback;