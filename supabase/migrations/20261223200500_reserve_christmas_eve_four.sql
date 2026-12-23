CREATE FUNCTION public.reserve_20261224_four(p_cliente_id uuid,p_fecha date,p_hora_inicio time,p_servicio text,p_personas integer,p_duracion_min integer,p_notas text default null)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
declare res jsonb;
begin
if (p_fecha='2026-12-24' and p_hora_inicio='19:30' and p_servicio='cena' and p_personas in (3,4) and p_duracion_min=120 and now()<='2026-12-24 19:00+01'::timestamptz) is not true then raise exception 'NO_TABLE_AVAILABILITY'; end if;
perform pg_advisory_xact_lock(hashtextextended(p_fecha::text,0));
if not exists(select 1 from cierres_servicio where fecha=p_fecha and servicio='cena' and motivo='Solo 2 personas de 19:30 a 21:00 · mesas 2 y 6') or exists(select 1 from cierres_servicio where fecha=p_fecha and servicio='todo') then raise exception 'NO_TABLE_AVAILABILITY'; end if;
res:=public.create_online_reservation_atomic(p_cliente_id,p_fecha,p_hora_inicio,p_servicio,p_personas,p_duracion_min,p_notas);
if (res->'mesa_ids' in ('[15]'::jsonb,'[16]'::jsonb,'[17]'::jsonb)) is not true then raise exception 'NO_TABLE_AVAILABILITY'; end if;
return res;
end $$;
revoke all on function public.reserve_20261224_four(uuid,date,time,text,integer,integer,text) from public,anon,authenticated;
grant execute on function public.reserve_20261224_four(uuid,date,time,text,integer,integer,text) to service_role;