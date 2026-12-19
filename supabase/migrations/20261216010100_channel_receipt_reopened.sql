alter table public.channel_receipts drop constraint channel_receipts_check, add constraint channel_receipts_date_range check (opened::date between day-31 and day+1);
