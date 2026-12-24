-- Excepción única: 25/12/2026 13:00. Mesas 12+13 hasta 15:00; 17/18/19 hasta 14:45.
CREATE OR REPLACE FUNCTION public.reserve_20261225_1300(p_cliente_id uuid,p_fecha date,p_hora_inicio time,p_servicio text,p_personas integer,p_duracion_min integer,p_notas text default null)
RETURNS jsonb LANGUAGE plpgsql SET search_path=public,pg_temp AS $$
declare res jsonb; v_mesas jsonb;
begin
v_mesas := case
  when p_personas in (3,4) and p_duracion_min=105 then '[17]'::jsonb
  when p_personas in (5,6) and p_duracion_min=120 then '[12, 13]'::jsonb
  when p_personas in (5,6) and p_duracion_min=105 then '[17, 18]'::jsonb
  when p_personas in (7,8) and p_duracion_min=105 then '[17, 18, 19]'::jsonb end;
if v_mesas is null or (p_fecha='2026-12-25' and p_hora_inicio='13:00' and p_servicio='comida' and now()<='2026-12-25 12:30+01'::timestamptz) is not true then raise exception 'NO_TABLE_AVAILABILITY'; end if;
perform pg_advisory_xact_lock(hashtextextended(p_fecha::text,0));
if exists(select 1 from cierres_servicio where fecha=p_fecha and servicio in ('comida','todo')) then raise exception 'NO_TABLE_AVAILABILITY'; end if;
res:=public.create_online_reservation_atomic(p_cliente_id,p_fecha,p_hora_inicio,p_servicio,p_personas,p_duracion_min,p_notas);
if (res->'mesa_ids'=v_mesas) is not true then raise exception 'NO_TABLE_AVAILABILITY'; end if;
return res; end $$;
REVOKE ALL ON FUNCTION public.reserve_20261225_1300(uuid,date,time,text,integer,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_20261225_1300(uuid,date,time,text,integer,integer,text) TO service_role;
