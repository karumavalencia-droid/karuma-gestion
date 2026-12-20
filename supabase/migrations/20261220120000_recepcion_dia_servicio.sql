-- Recepción tras medianoche.
-- La cena termina a las 23:30 pero los últimos clientes pagan después de las 00:00.
-- El día de servicio pasa a ser (hora de Madrid − 6 h): de 00:00 a 05:59 seguimos
-- viendo la cena del día anterior en vez de un plano vacío del día siguiente.
-- Además, la versión del tablero ya no incluye la hora de captura del TPV, que cambia
-- cada ~30 s y provocaba rechazos de "Sentar" sin cambios reales. Las cuentas sí
-- cuentan: si aparece una cuenta abierta nueva, "Sentar" se rechaza y se recalcula.
create or replace function public.recepcion_estado(s text) returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
with d as (select ((now() at time zone 'Europe/Madrid') - interval '6 hours')::date dia),
base as (
select jsonb_build_object(
 'day',d.dia,'service',s,
 'start',case when s='cena' then h.cena_inicio else h.comida_inicio end,
 'last',case when s='cena' then h.cena_fin else h.comida_fin end,
 'closed',not h.activo or not(case when s='cena' then h.cena_activa else h.comida_activa end) or exists(select from cierres_servicio where fecha=d.dia and servicio in(s,'todo')),
 'durations',jsonb_build_array(c.duracion_1_2_min,c.duracion_3_4_min,c.duracion_5_6_min),
 'tables',coalesce((select jsonb_agg(jsonb_build_object('id',numero,'cap',capacidad,'near',coalesce(adjacent_mesa_ids,'{}')) order by numero) from mesas where activa and numero between 1 and 21),'[]'),
 'queue',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',nombre,'phone',telefono,'n',personas,'created',created_at,'called',avisado_at,'arrived',llegada_at,'source',origen) order by created_at,id) from lista_espera where fecha=d.dia and servicio=s and estado='esperando'),'[]'),
 'bookings',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',coalesce(nullif(r.nombre_reserva,''),cl.nombre,'Reserva'),'time',r.hora_inicio,'n',r.personas,'ids',r.mesa_ids,'state',r.estado,'duration',r.duracion_min,'seated',r.seated_at,'stage',f.fase,'marked',f.marcado,'block',r.personas=0 or coalesce(r.notas,'') like '[BLOQUEO_MESA]%') order by r.hora_inicio,r.id)
 from reservas r left join clientes_reservas cl on cl.id=r.cliente_id left join recepcion_fases f on f.reserva_id=r.id and f.marcado>=r.seated_at
 where r.fecha=d.dia and r.servicio=s and r.estado in ('Sentado','WalkIn','Confirmada','EnEspera')),'[]'),
 'pos',(select jsonb_build_object('captured',captured_at,'bills',tables_data) from karuma_pos_snapshot where id=1 and ((captured_at at time zone 'Europe/Madrid') - interval '6 hours')::date=d.dia)
) payload from d join horario_semanal h on h.dia=extract(dow from d.dia) cross join reservas_config c where c.id=1)
select payload || jsonb_build_object('version',md5(((payload - 'pos') || jsonb_build_object('bills',payload->'pos'->'bills'))::text),'now',now()) from base
$$;
create or replace function public.recepcion_accion(s text, action text, target uuid, stage text, ids int[], pax int, revision text)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare local_now timestamp := now() at time zone 'Europe/Madrid'; day_key date:=(local_now - interval '6 hours')::date; guest text:='Walk-In'; duration integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(day_key::text,0));
 if s not in ('cena','comida') then return false; end if;
 if action='phase' then
   perform 1 from reservas where id=target and fecha=day_key and servicio=s and estado in ('Sentado','WalkIn') for update;
   if not found then return false; end if;
   insert into recepcion_fases values(target,stage,now()) on conflict(reserva_id) do update set fase=excluded.fase,marcado=excluded.marcado;
   return true;
 elsif action in ('called','arrived','cancel') then
   update lista_espera set avisado_at=case when action='called' then now() else avisado_at end,
    llegada_at=case when action='arrived' then now() else llegada_at end,
    estado=case when action='cancel' then 'cancelado' else estado end
   where id=target and fecha=day_key and servicio=s and estado='esperando';
   return found;
 elsif action='seat' then
   -- Tras medianoche el turno ya ha cerrado: no se sienta a nadie con la fecha del día anterior.
   if local_now::date <> day_key then return false; end if;
   if revision is distinct from (recepcion_estado(s)->>'version') or cardinality(ids)<1 or pax not between 1 and 20 then return false; end if;
   select case when pax<=2 then duracion_1_2_min when pax<=4 then duracion_3_4_min else duracion_5_6_min end into duration from reservas_config where id=1;
   if exists(select from reservas where fecha=day_key and servicio=s and mesa_ids && ids and
     (estado in ('Sentado','WalkIn') or (estado in ('Confirmada','EnEspera') and fecha+hora_inicio < date_trunc('minute',local_now)+make_interval(mins=>duration)
       and fecha+hora_inicio+make_interval(mins=>duracion_min)>local_now))) then return false; end if;
   if target is not null then
     update lista_espera set estado='sentado' where id=target and fecha=day_key and servicio=s and personas=pax and estado='esperando' returning nombre into guest;
     if not found then return false; end if;
   end if;
   insert into reservas(fecha,hora_inicio,servicio,duracion_min,personas,mesa_ids,estado,origen,nombre_reserva,seated_at)
   values(day_key,date_trunc('minute',local_now)::time,s,duration,pax,ids,'WalkIn','walkin',guest,now());
   return true;
 end if;
 return false;
end $$;
