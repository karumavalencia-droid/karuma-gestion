-- KARUMA PLAY · Mesa contra mesa.
-- Solo números de mesa, puntos y el id aleatorio de sesión (vive en memoria del
-- móvil). Sin datos personales. Solo el servidor (service role) lee y escribe.

CREATE TABLE IF NOT EXISTS play_retos (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estado      TEXT NOT NULL DEFAULT 'espera' CHECK (estado IN ('espera','jugando','cancelado','solo')),
  semilla     INTEGER NOT NULL DEFAULT floor(random() * 1000000000)::int,  -- misma partida en los dos móviles
  mesa_a      SMALLINT,
  ses_a       TEXT NOT NULL,
  pts_a       SMALLINT NOT NULL DEFAULT 0,
  fin_a       BOOLEAN NOT NULL DEFAULT false,
  visto_a     TIMESTAMPTZ NOT NULL DEFAULT now(),
  mesa_b      SMALLINT,
  ses_b       TEXT,
  pts_b       SMALLINT NOT NULL DEFAULT 0,
  fin_b       BOOLEAN NOT NULL DEFAULT false,
  visto_b     TIMESTAMPTZ,
  empieza_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_play_retos_espera ON play_retos (visto_a) WHERE estado = 'espera';
CREATE INDEX IF NOT EXISTS idx_play_retos_fecha ON play_retos (created_at DESC);
ALTER TABLE play_retos ENABLE ROW LEVEL SECURITY;

-- El reto visto desde un jugador. Nunca devuelve la sesión del rival.
CREATE OR REPLACE FUNCTION play_reto_vista(r play_retos, p_ses TEXT) RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'id', r.id, 'estado', r.estado, 'semilla', r.semilla,
    'faltan', CASE WHEN r.empieza_at IS NULL THEN NULL ELSE round(extract(epoch FROM r.empieza_at - clock_timestamp()) * 1000) END,
    'mesaRival', CASE WHEN r.ses_a = p_ses THEN r.mesa_b ELSE r.mesa_a END,
    'ptsRival', CASE WHEN r.ses_a = p_ses THEN r.pts_b ELSE r.pts_a END,
    'finRival', CASE WHEN r.ses_a = p_ses THEN r.fin_b ELSE r.fin_a END,
    'rivalHace', round(extract(epoch FROM clock_timestamp() - CASE WHEN r.ses_a = p_ses THEN r.visto_b ELSE r.visto_a END) * 1000)
  );
$$;

-- Buscar rival. Se llama en bucle mientras se espera: también sirve de latido.
-- El bloqueo evita que dos mesas se queden esperándose la una a la otra.
CREATE OR REPLACE FUNCTION play_reto_buscar(p_ses TEXT, p_mesa SMALLINT) RETURNS JSONB
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE r play_retos;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('play_retos'));

  -- ¿Ya tengo rival? (me han aceptado, o se perdió la respuesta en la que acepté yo)
  SELECT * INTO r FROM play_retos
   WHERE estado = 'jugando' AND (ses_a = p_ses OR ses_b = p_ses) AND empieza_at > clock_timestamp()
   ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN RETURN play_reto_vista(r, p_ses); END IF;

  -- ¿Hay otra mesa esperando ahora mismo?
  SELECT * INTO r FROM play_retos
   WHERE estado = 'espera' AND ses_a <> p_ses AND visto_a > clock_timestamp() - interval '6 seconds'
     AND (mesa_a IS NULL OR p_mesa IS NULL OR mesa_a <> p_mesa)
   ORDER BY created_at LIMIT 1;
  IF FOUND THEN
    UPDATE play_retos SET estado = 'cancelado' WHERE ses_a = p_ses AND estado = 'espera';
    UPDATE play_retos SET estado = 'jugando', ses_b = p_ses, mesa_b = p_mesa, visto_b = clock_timestamp(),
           empieza_at = clock_timestamp() + interval '5 seconds'
     WHERE id = r.id RETURNING * INTO r;
    RETURN play_reto_vista(r, p_ses);
  END IF;

  -- Nadie: me quedo esperando.
  UPDATE play_retos SET visto_a = clock_timestamp()
   WHERE id = (SELECT id FROM play_retos WHERE ses_a = p_ses AND estado = 'espera' ORDER BY created_at DESC LIMIT 1)
   RETURNING * INTO r;
  IF NOT FOUND THEN
    INSERT INTO play_retos (ses_a, mesa_a) VALUES (p_ses, p_mesa) RETURNING * INTO r;
  END IF;
  RETURN play_reto_vista(r, p_ses);
END $$;

-- Mis puntos (en vivo o finales) y el estado del rival. El resultado final no se cambia.
CREATE OR REPLACE FUNCTION play_reto_turno(p_id UUID, p_ses TEXT, p_pts SMALLINT, p_fin BOOLEAN) RETURNS JSONB
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE r play_retos;
BEGIN
  UPDATE play_retos SET
    pts_a = CASE WHEN ses_a = p_ses AND NOT fin_a THEN p_pts ELSE pts_a END,
    visto_a = CASE WHEN ses_a = p_ses THEN clock_timestamp() ELSE visto_a END,
    pts_b = CASE WHEN ses_b = p_ses AND NOT fin_b THEN p_pts ELSE pts_b END,
    visto_b = CASE WHEN ses_b = p_ses THEN clock_timestamp() ELSE visto_b END,
    fin_a = fin_a OR (ses_a = p_ses AND p_fin AND clock_timestamp() > empieza_at + interval '25 seconds'),
    fin_b = fin_b OR (ses_b = p_ses AND p_fin AND clock_timestamp() > empieza_at + interval '25 seconds')
  WHERE id = p_id AND estado = 'jugando' AND (ses_a = p_ses OR ses_b = p_ses)
  RETURNING * INTO r;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN play_reto_vista(r, p_ses);
END $$;

CREATE OR REPLACE FUNCTION play_reto_cancelar(p_ses TEXT) RETURNS VOID
LANGUAGE sql SET search_path = public AS $$
  UPDATE play_retos SET estado = 'cancelado' WHERE ses_a = p_ses AND estado = 'espera';
$$;

CREATE OR REPLACE FUNCTION play_reto_solo(p_ses TEXT, p_mesa SMALLINT, p_pts SMALLINT) RETURNS VOID
LANGUAGE sql SET search_path = public AS $$
  INSERT INTO play_retos (estado, ses_a, mesa_a, pts_a, fin_a) VALUES ('solo', p_ses, p_mesa, p_pts, true);
$$;

-- Para la portada: ¿alguien busca rival? y las mejores mesas de hoy (hora de Madrid).
CREATE OR REPLACE FUNCTION play_reto_sala(p_ses TEXT, p_mesa SMALLINT) RETURNS JSONB
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object(
    'espera', (SELECT jsonb_build_object('mesa', mesa_a) FROM play_retos
                WHERE estado = 'espera' AND ses_a <> p_ses AND visto_a > clock_timestamp() - interval '6 seconds'
                  AND (mesa_a IS NULL OR p_mesa IS NULL OR mesa_a <> p_mesa)
                ORDER BY created_at LIMIT 1),
    'marcas', (SELECT coalesce(jsonb_agg(jsonb_build_object('mesa', m.mesa, 'pts', m.pts) ORDER BY m.pts DESC, m.mesa), '[]'::jsonb)
                 FROM (SELECT mesa, max(pts) AS pts FROM (
                         SELECT mesa_a AS mesa, pts_a AS pts FROM play_retos
                          WHERE fin_a AND mesa_a IS NOT NULL AND created_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid'
                         UNION ALL
                         SELECT mesa_b, pts_b FROM play_retos
                          WHERE fin_b AND mesa_b IS NOT NULL AND created_at >= date_trunc('day', now() AT TIME ZONE 'Europe/Madrid') AT TIME ZONE 'Europe/Madrid'
                       ) t WHERE pts > 0 GROUP BY mesa ORDER BY 2 DESC, 1 LIMIT 3) m)
  );
$$;

DO $$
DECLARE f TEXT;
BEGIN
  FOR f IN SELECT p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'play\_reto\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
