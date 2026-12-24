CREATE OR REPLACE FUNCTION public.reserve_20261224_pair(p_cliente_id uuid,p_fecha date,p_hora_inicio time,p_servicio text,p_personas integer,p_duracion_min integer,p_notas text default null)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
declare res jsonb; v_early boolean := p_hora_inicio='19:00';
begin
if (p_fecha='2026-12-24' and p_hora_inicio in ('19:00','19:30') and p_servicio='cena' and p_personas=2 and p_duracion_min=case when v_early then 90 else 75 end) is not true then raise exception 'NO_TABLE_AVAILABILITY'; end if;
if v_early and now()>'2026-12-24 18:30+01'::timestamptz then raise exception 'NO_TABLE_AVAILABILITY'; end if;
perform pg_advisory_xact_lock(hashtextextended(p_fecha::text,0));
if not exists(select 1 from cierres_servicio where fecha=p_fecha and servicio='cena' and motivo='Solo 2 personas de 19:30 a 21:00 · mesas 2 y 6') or exists(select 1 from cierres_servicio where fecha=p_fecha and servicio='todo') then raise exception 'NO_TABLE_AVAILABILITY'; end if;
res:=public.create_online_reservation_atomic(p_cliente_id,p_fecha,p_hora_inicio,p_servicio,p_personas,p_duracion_min,p_notas);
if (case when v_early then res->'mesa_ids' in ('[3]'::jsonb,'[4]'::jsonb,'[12]'::jsonb,'[18]'::jsonb,'[19]'::jsonb,'[21]'::jsonb) else res->'mesa_ids' in ('[2]'::jsonb,'[6]'::jsonb,'[18]'::jsonb,'[19]'::jsonb) end) is not true
 or exists(select 1 from reservas where fecha=p_fecha and servicio='cena' and id::text<>res->>'reservation_id' and estado<>'Cancelada' and mesa_ids && array[(res->'mesa_ids'->>0)::int] and hora_inicio<p_hora_inicio+p_duracion_min*interval '1 minute' and hora_inicio+duracion_min*interval '1 minute'>p_hora_inicio) then raise exception 'NO_TABLE_AVAILABILITY'; end if;
return res; end $$;
