-- Privacidad: cerrar la lectura pública de reservas y clientes.
--
-- En producción existían las políticas anon_read_reservas y anon_read_clientes_reservas
-- (SELECT con condición true) que no estaban en ningún archivo de migración. Con la clave
-- pública del navegador cualquiera podía descargar nombres, teléfonos y emails.
--
-- ORDEN DE DESPLIEGUE: aplicar SOLO después de que el código que lee estas tablas por
-- /api/reservas/dia y /api/reservas/clientes esté publicado en Vercel. Si se aplica
-- antes, Reservas / Mesa view / Hoy / Sala / Clientes dejarán de ver datos hasta el despliegue.
--
-- La web pública de reservas y todas las APIs usan service_role, que no se ve afectado.
-- La publicación supabase_realtime está vacía en producción, así que no se pierde ningún
-- evento en tiempo real con este cambio.

drop policy if exists anon_read_reservas on public.reservas;
drop policy if exists anon_read_clientes_reservas on public.clientes_reservas;
drop policy if exists anon_insert_clientes on public.clientes_reservas;

revoke select, insert, update, delete on public.reservas from anon, authenticated;
revoke select, insert, update, delete on public.clientes_reservas from anon, authenticated;
