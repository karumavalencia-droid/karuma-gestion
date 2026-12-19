CREATE OR REPLACE FUNCTION public.reclamar_envio_reserva_asistencia(p_id uuid, p_version integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  r public.reservas%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.reservas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR r.attendance_slot_version <> p_version
     OR r.estado::text NOT IN ('Confirmada', 'EnEspera')
     OR r.personas < 1
     OR r.attendance_confirmed_at IS NOT NULL
     OR (r.fecha + r.hora_inicio) AT TIME ZONE 'Europe/Madrid' NOT BETWEEN
        date_trunc('minute', statement_timestamp()) + interval '110 minutes' AND
        date_trunc('minute', statement_timestamp()) + interval '120 minutes 59 seconds' THEN
    RETURN false;
  END IF;
  INSERT INTO public.reservas_asistencia_envios (reserva_id, slot_version) VALUES (p_id, p_version)
    ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $function$;
CREATE OR REPLACE FUNCTION public.responder_reserva_asistencia(p_id uuid, p_version integer, p_accion text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  r public.reservas%ROWTYPE;
BEGIN
  IF p_accion NOT IN ('confirmar', 'cancelar') OR p_accion IS NULL THEN RETURN 'cerrada'; END IF;
  SELECT * INTO r FROM public.reservas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR r.attendance_slot_version <> p_version
     OR r.personas < 1
     OR (r.fecha + r.hora_inicio) AT TIME ZONE 'Europe/Madrid' <= statement_timestamp() THEN
    RETURN 'cerrada';
  END IF;
  IF r.estado::text = 'Cancelada' AND p_accion = 'cancelar' THEN RETURN 'cancelada'; END IF;
  IF r.estado::text NOT IN ('Confirmada', 'En espera', 'EnEspera') THEN RETURN 'cerrada'; END IF;
  IF p_accion = 'confirmar' THEN
    IF r.attendance_confirmed_at IS NULL THEN
      UPDATE public.reservas SET attendance_confirmed_at = statement_timestamp() WHERE id = p_id;
      INSERT INTO public.reservas_historial(reserva_id, accion, detalle, actor)
        VALUES (p_id, 'estado', 'Asistencia confirmada por correo', 'cliente');
    END IF;
    RETURN 'confirmada';
  END IF;
  UPDATE public.reservas SET estado = 'Cancelada', mesa_ids = '{}', attendance_confirmed_at = NULL WHERE id = p_id;
  INSERT INTO public.reservas_historial(reserva_id, accion, detalle, actor)
    VALUES (p_id, 'cancelada', 'Cancelada desde el correo de asistencia', 'cliente');
  RETURN 'cancelada';
END $function$;
DO $$ DECLARE jid bigint; BEGIN
 SELECT jobid INTO STRICT jid FROM cron.job WHERE jobname='karuma-reservas-asistencia';
 PERFORM cron.alter_job(jid, schedule := '* 8-20 * * *');
END $$;