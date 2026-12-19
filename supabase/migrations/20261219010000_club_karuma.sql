-- Club KARUMA: socios que se registran desde KARUMA PLAY (/play).
-- Solo el servidor (service role) escribe y lee esta tabla. La página pública
-- nunca consulta la base de socios: envía el formulario a /api/club/registro.

CREATE TABLE IF NOT EXISTS club_miembros (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                 TEXT NOT NULL,
  telefono               TEXT NOT NULL UNIQUE,          -- formato normalizado, p. ej. +34612345678
  email                  TEXT,
  cumple_dia             SMALLINT CHECK (cumple_dia BETWEEN 1 AND 31),
  cumple_mes             SMALLINT CHECK (cumple_mes BETWEEN 1 AND 12),
  idioma                 TEXT NOT NULL DEFAULT 'es' CHECK (idioma IN ('es', 'en', 'zh')),
  acepta_privacidad_at   TIMESTAMPTZ NOT NULL,           -- prueba del consentimiento (RGPD art. 7)
  acepta_marketing       BOOLEAN NOT NULL DEFAULT false, -- casilla separada y desmarcada por defecto
  acepta_marketing_at    TIMESTAMPTZ,
  texto_consentimiento   TEXT NOT NULL,                  -- versión del texto que vio la persona
  origen                 TEXT NOT NULL DEFAULT 'karuma_play',
  mesa                   SMALLINT,
  juego                  TEXT,
  visitas_registradas    INTEGER NOT NULL DEFAULT 1,
  baja_at                TIMESTAMPTZ,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_miembros_created ON club_miembros (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_club_miembros_cumple ON club_miembros (cumple_mes, cumple_dia);

CREATE OR REPLACE FUNCTION club_miembros_touch() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS club_miembros_updated_at ON club_miembros;
CREATE TRIGGER club_miembros_updated_at
  BEFORE UPDATE ON club_miembros
  FOR EACH ROW EXECUTE FUNCTION club_miembros_touch();

-- RLS activado sin políticas: anon y authenticated no pueden leer ni escribir.
-- El service role (API del servidor) se salta RLS.
ALTER TABLE club_miembros ENABLE ROW LEVEL SECURITY;
