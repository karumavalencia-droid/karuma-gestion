-- Ejecutar solo después de comprobar el build de www.karuma.es, las dos
-- migraciones de asistencia/nombre y el correo transaccional de producción.
-- El filtro dentro del endpoint usa Europe/Madrid y calcula allí el envío
-- exacto. Esta ventana UTC amplia funciona en verano y en invierno.
SELECT cron.schedule('karuma-reservas-asistencia', '* 16-21 * * 5,6', $job$
  SELECT net.http_get(
    url := 'https://www.karuma.es/api/cron/reservas-asistencia',
    headers := jsonb_build_object('Authorization', 'Bearer ' || decrypted_secret),
    timeout_milliseconds := 55000
  )
  FROM vault.decrypted_secrets WHERE name = 'reservas_asistencia_cron_secret';
$job$);

-- Desactivar (si es necesario): SELECT cron.unschedule('karuma-reservas-asistencia');
-- Seguimiento: cron.job_run_details comprueba el lanzador; función/Runtime
-- Logs o net._http_response comprueban HTTP. La tabla de envíos comprueba
-- los resultados sin leer correos o nombres:
-- SELECT count(*) FILTER (WHERE sent_at IS NOT NULL) AS enviados,
--        count(*) FILTER (WHERE failure IS NOT NULL) AS fallidos,
--        count(*) FILTER (WHERE sent_at IS NULL AND failure IS NULL) AS retenidos
-- FROM public.reservas_asistencia_envios WHERE claimed_at > now() - interval '24 hours';
