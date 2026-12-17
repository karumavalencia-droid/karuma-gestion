-- T28 (database id 64) is the same physical table as the new T21.
-- Reuse id 21 so staff client table numbers and operational IDs agree.
-- Keep inactive id 64 and historical allocations intact.
DO $migration$
DECLARE
  first_day date := (now() AT TIME ZONE 'Europe/Madrid')::date;
  booking_day date;
  horizon integer;
  gap integer;
BEGIN
  PERFORM set_config('lock_timeout', '3s', true);
  SELECT dias_max_antelacion, COALESCE(turno_gap_min, 30) INTO STRICT horizon, gap
    FROM public.reservas_config WHERE id = 1;

  -- Serialize the online booking window using the same locks as the public RPC.
  FOR booking_day IN SELECT first_day + day FROM generate_series(0, GREATEST(COALESCE(horizon, 30), 0)) AS g(day)
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(booking_day::text, 0));
  END LOOP;
  LOCK TABLE public.mesas, public.reservas IN SHARE ROW EXCLUSIVE MODE;

  IF NOT EXISTS (SELECT 1 FROM public.mesas WHERE id = 21 AND numero = 21)
     OR NOT EXISTS (SELECT 1 FROM public.mesas WHERE id = 64 AND numero = 28)
     OR EXISTS (SELECT 1 FROM public.mesas WHERE id = 28) THEN
    RAISE EXCEPTION 'Unexpected table layout; verify T21 and legacy T28 before migration';
  END IF;

  -- Do not merge two distinct, overlapping active allocations silently.
  IF EXISTS (
    SELECT 1
    FROM public.reservas a
    JOIN public.reservas b
      ON b.fecha = a.fecha AND b.servicio = a.servicio AND b.id > a.id
    WHERE a.fecha >= first_day
      AND a.estado IN ('Confirmada', 'EnEspera', 'Sentado', 'WalkIn')
      AND b.estado IN ('Confirmada', 'EnEspera', 'Sentado', 'WalkIn')
      AND a.mesa_ids && ARRAY[21, 28, 64] AND b.mesa_ids && ARRAY[21, 28, 64]
      AND (a.mesa_ids && ARRAY[28, 64] OR b.mesa_ids && ARRAY[28, 64])
      AND a.fecha + a.hora_inicio < b.fecha + b.hora_inicio + make_interval(
        mins => CASE WHEN b.personas = 0 THEN b.duracion_min + gap ELSE LEAST(b.duracion_min + gap, 150) END)
      AND b.fecha + b.hora_inicio < a.fecha + a.hora_inicio + make_interval(
        mins => CASE WHEN a.personas = 0 THEN a.duracion_min + gap ELSE LEAST(a.duracion_min + gap, 150) END)
  ) THEN
    RAISE EXCEPTION 'Overlapping T21/T28 allocations require staff review';
  END IF;

  UPDATE public.mesas dst
  SET capacidad = src.capacidad, zona = src.zona, combinable = src.combinable,
      pos_x = src.pos_x, pos_y = src.pos_y, ancho = src.ancho, alto = src.alto,
      forma = src.forma, adjacent_mesa_ids = src.adjacent_mesa_ids, activa = true
  FROM public.mesas src
  WHERE dst.id = 21 AND src.id = 64 AND src.activa AND NOT dst.activa;
  UPDATE public.mesas SET activa = false WHERE id = 64 AND activa
    AND EXISTS (SELECT 1 FROM public.mesas WHERE id = 21 AND activa);
  IF NOT EXISTS (SELECT 1 FROM public.mesas WHERE id = 21 AND activa)
     OR EXISTS (SELECT 1 FROM public.mesas WHERE id = 64 AND activa) THEN
    RAISE EXCEPTION 'Exactly one active table after reconciliation is required';
  END IF;

  WITH moved AS (
    UPDATE public.reservas r
    SET mesa_ids = ARRAY(
      SELECT CASE WHEN x IN (28, 64) THEN 21 ELSE x END AS mesa
      FROM unnest(r.mesa_ids) WITH ORDINALITY AS old(x, n)
      GROUP BY 1
      ORDER BY min(n)
    ), updated_at = now()
    WHERE fecha >= first_day AND estado IN ('Confirmada', 'EnEspera', 'Sentado', 'WalkIn')
      AND mesa_ids && ARRAY[28, 64]
    RETURNING id
  )
  INSERT INTO public.reservas_historial(reserva_id, accion, detalle, actor)
  SELECT id, 'mesa', 'T28 → T21 (misma mesa física; renumeración)', 'sistema'
  FROM moved;
END
$migration$;
