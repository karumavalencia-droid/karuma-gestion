begin;
alter table public.booking_discovery add column answered_by text not null default 'guest'
 check (answered_by in ('guest','staff'));

-- Atomic conflict guard. Service callers cannot update guest answers via this function.
create function public.discovery_staff(p_id uuid,p_channel text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into public.booking_discovery as d(reservation_id,channel,answered_by)
 select r.id,p_channel,'staff' from public.reservas r
 where r.id=p_id and r.personas>0 and btrim(coalesce(r.notas,'')) not like '[BLOQUEO!_MESA]%' escape '!'
 on conflict(reservation_id) do update set channel=excluded.channel,recorded_at=now()
 where d.answered_by='staff';
 return found;
end $$;

-- Guest retries are idempotent. Only a staff response may be replaced.
create function public.discovery_guest(p_id uuid,p_channel text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 insert into public.booking_discovery as d(reservation_id,channel,answered_by)
 values(p_id,p_channel,'guest')
 on conflict(reservation_id) do update set channel=excluded.channel,answered_by='guest',recorded_at=now()
 where d.answered_by='staff';
 return true;
end $$;

create table public.discovery_edits (
 reservation_id uuid not null references public.reservas(id) on delete cascade,
 changed_at timestamptz not null default clock_timestamp(),
 actor_id text not null,
 old_channel text,
 new_channel text not null
);
alter table public.discovery_edits enable row level security;
revoke all on public.discovery_edits from public,anon,authenticated;

create function public.discovery_edit(p_id uuid,p_channel text,p_actor text) returns boolean
language plpgsql security definer set search_path='' as $$
declare previous text;
begin
 if nullif(btrim(p_actor),'') is null then return false; end if;
 perform 1 from public.reservas where id=p_id for update;
 if not found then return false; end if;
 select channel into previous from public.booking_discovery where reservation_id=p_id for update;
 if not public.discovery_staff(p_id,p_channel) then return false; end if;
 if previous is distinct from p_channel then
   insert into public.discovery_edits(reservation_id,actor_id,old_channel,new_channel)
   values(p_id,p_actor,previous,p_channel);
 end if;
 return true;
end $$;

-- Same seat checks as recepcion_accion, returning the inserted id without matching by time/table.
create function public.recepcion_seat_id(s text,target uuid,ids int[],pax int,revision text)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare created_id uuid; local_now timestamp := now() at time zone 'Europe/Madrid'; day_key date:=local_now::date; guest text:='Walk-In'; duration integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(day_key::text,0));
 if s not in ('cena','comida') then return null; end if;
   if revision is distinct from (recepcion_estado(s)->>'version') or cardinality(ids)<1 or pax not between 1 and 20 then return null; end if;
   select case when pax<=2 then duracion_1_2_min when pax<=4 then duracion_3_4_min else duracion_5_6_min end into duration from reservas_config where id=1;
   if exists(select from reservas where fecha=day_key and servicio=s and mesa_ids && ids and
     (estado in ('Sentado','WalkIn') or (estado in ('Confirmada','EnEspera') and fecha+hora_inicio < date_trunc('minute',local_now)+make_interval(mins=>duration)
       and fecha+hora_inicio+make_interval(mins=>duracion_min)>local_now))) then return null; end if;
   if target is not null then
     update lista_espera set estado='sentado' where id=target and fecha=day_key and servicio=s and personas=pax and estado='esperando' returning nombre into guest;
     if not found then return null; end if;
   end if;
   insert into reservas(fecha,hora_inicio,servicio,duracion_min,personas,mesa_ids,estado,origen,nombre_reserva,seated_at)
   values(day_key,date_trunc('minute',local_now)::time,s,duration,pax,ids,'WalkIn','walkin',guest,now()) returning id into created_id;
 return created_id;
end $$;

-- Keep channel_report and channel_cohorts intact. Group cost separately from visits.
create function public.discovery_month(p_start date,p_end date) returns jsonb
language sql stable security invoker set search_path='' as $$
with visits as (
 select r.personas,d.channel answer,b.ai_platform,b.traffic_type,
 coalesce(b.channel,case r.origen when 'online' then 'web_unknown' when 'walkin' then 'walkin' else 'staff_unknown' end) ch,
 r.seated_at is not null and r.estado not in ('Cancelada','NoShow') attended,t.cents
 from public.reservas r
 left join public.booking_discovery d on d.reservation_id=r.id
 left join public.booking_sources b on b.reservation_id=r.id
 left join public.channel_receipts t on t.reservation_id=r.id and t.day=r.fecha and t.verified_at is not null
 where r.fecha>=p_start and r.fecha<p_end and r.origen in ('online','manual','telefono','walkin')
 and r.personas>0 and btrim(coalesce(r.notas,'')) not like '[BLOQUEO!_MESA]%' escape '!'
), answers as (
 select answer,count(*) bookings,count(*) filter(where attended) seated,
 coalesce(sum(personas) filter(where attended),0) pax from visits group by answer
), clicks as (
 select ch,null::text ai_platform,null::text traffic_type,false detail,
 count(*) bookings,count(*) filter(where attended) seated,sum(cents) filter(where attended) revenue
 from visits group by ch
 union all
 select ch,ai_platform,traffic_type,true,count(*),count(*) filter(where attended),sum(cents) filter(where attended)
 from visits where ch='ai' group by ch,ai_platform,traffic_type
), costs as (
 select channel ch,sum(cents) spend from public.channel_costs
 where first_day>=p_start and last_day<p_end group by channel
), combined as (
 select ch,ai_platform,traffic_type,coalesce(detail,false) detail,
 coalesce(bookings,0) bookings,coalesce(seated,0) seated,revenue,spend
 from (select * from clicks where not detail) totals full join costs using(ch)
 union all select *,null from clicks where detail
)
select jsonb_build_object('answers',coalesce((select jsonb_agg(a) from answers a),'[]'::jsonb),
 'clicks',coalesce((select jsonb_agg(c order by ch,detail,ai_platform,traffic_type) from combined c),'[]'::jsonb))
$$;

revoke all on function public.discovery_guest(uuid,text), public.discovery_edit(uuid,text,text), public.discovery_staff(uuid,text), public.discovery_month(date,date),
 public.recepcion_seat_id(text,uuid,int[],int,text) from public,anon,authenticated;
grant execute on function public.discovery_guest(uuid,text), public.discovery_edit(uuid,text,text), public.discovery_staff(uuid,text), public.discovery_month(date,date),
 public.recepcion_seat_id(text,uuid,int[],int,text) to service_role;
commit;
