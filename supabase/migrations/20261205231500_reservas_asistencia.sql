-- El recordatorio de asistencia y sus respuestas no alteran reservas históricas.
ALTER TABLE public.reservas ADD COLUMN IF NOT EXISTS attendance_confirmed_at timestamptz;
ALTER TABLE public.reservas ADD COLUMN IF NOT EXISTS attendance_slot_version integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.reservas_asistencia_envios (
  reserva_id uuid NOT NULL REFERENCES public.reservas(id) ON DELETE CASCADE,
  slot_version integer NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  failure text,
  PRIMARY KEY (reserva_id, slot_version)
);
ALTER TABLE public.reservas_asistencia_envios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reservas_asistencia_envios FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.reservas_asistencia_envios TO service_role;

-- Cambiar de fecha/hora invalida enlaces anteriores, incluso si luego se vuelve a la hora vieja.
CREATE OR REPLACE FUNCTION public.reset_reserva_asistencia_on_change()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (OLD.fecha, OLD.hora_inicio, OLD.servicio, OLD.cliente_id)
      IS DISTINCT FROM (NEW.fecha, NEW.hora_inicio, NEW.servicio, NEW.cliente_id) THEN
    NEW.attendance_slot_version := OLD.attendance_slot_version + 1;
    NEW.attendance_confirmed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reservas_reset_asistencia ON public.reservas;
CREATE TRIGGER reservas_reset_asistencia BEFORE UPDATE ON public.reservas
FOR EACH ROW EXECUTE FUNCTION public.reset_reserva_asistencia_on_change();

-- Autorizar la llamada de Supabase Cron sin duplicar secretos en Vercel.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'reservas_asistencia_cron_secret') THEN
    PERFORM vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'reservas_asistencia_cron_secret',
      'Autoriza únicamente el cron de confirmación de asistencia');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.validar_cron_reservas_asistencia(p_token text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'reservas_asistencia_cron_secret' AND decrypted_secret = p_token);
$$;
-- El rol service_role no necesita lectura directa de Vault.
ALTER FUNCTION public.validar_cron_reservas_asistencia(text) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.validar_cron_reservas_asistencia(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.validar_cron_reservas_asistencia(text) TO service_role;

-- Fila bloqueada + versión y estado comparados antes de actuar. El historial y
-- el cambio se guardan en la misma transacción; no se toca otra reserva.
CREATE OR REPLACE FUNCTION public.responder_reserva_asistencia(
  p_id uuid, p_version integer, p_accion text
) RETURNS text LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r public.reservas%ROWTYPE;
BEGIN
  IF p_accion NOT IN ('confirmar', 'cancelar') OR p_accion IS NULL THEN RETURN 'cerrada'; END IF;
  SELECT * INTO r FROM public.reservas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR r.attendance_slot_version <> p_version OR r.servicio <> 'cena'
     OR r.personas < 1 OR extract(isodow FROM r.fecha) NOT IN (5,6)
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
END $$;
REVOKE ALL ON FUNCTION public.responder_reserva_asistencia(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.responder_reserva_asistencia(uuid, integer, text) TO service_role;

CREATE OR REPLACE FUNCTION public.reclamar_envio_reserva_asistencia(p_id uuid, p_version integer)
RETURNS boolean LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r public.reservas%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.reservas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR r.attendance_slot_version <> p_version OR r.servicio <> 'cena'
     OR r.estado::text NOT IN ('Confirmada', 'EnEspera')
     OR r.personas < 1 OR extract(isodow FROM r.fecha) NOT IN (5,6)
     OR r.attendance_confirmed_at IS NOT NULL
     OR (r.fecha + r.hora_inicio) AT TIME ZONE 'Europe/Madrid' NOT BETWEEN
        date_trunc('minute', statement_timestamp()) + interval '50 minutes' AND
        date_trunc('minute', statement_timestamp()) + interval '60 minutes 59 seconds' THEN
    RETURN false;
  END IF;
  INSERT INTO public.reservas_asistencia_envios (reserva_id, slot_version) VALUES (p_id, p_version)
    ON CONFLICT DO NOTHING;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.reclamar_envio_reserva_asistencia(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reclamar_envio_reserva_asistencia(uuid, integer) TO service_role;
