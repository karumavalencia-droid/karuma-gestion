-- Club KARUMA y KARUMA PLAY.
-- Todas las tablas se leen y escriben solo desde el servidor (service role).
-- RLS activado sin políticas: anon y authenticated no pueden tocarlas.

-- ── 1. Socios ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS club_miembros (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                  TEXT NOT NULL,
  telefono                TEXT NOT NULL UNIQUE,            -- E.164, p. ej. +34612345678
  telefono_verificado_at  TIMESTAMPTZ,                     -- null = el número no está verificado
  email                   TEXT,
  cumple_dia              SMALLINT CHECK (cumple_dia BETWEEN 1 AND 31),
  cumple_mes              SMALLINT CHECK (cumple_mes BETWEEN 1 AND 12),
  idioma                  TEXT NOT NULL DEFAULT 'es',
  -- Consentimiento de alta (RGPD art. 7: hay que poder demostrarlo).
  acepta_privacidad_at    TIMESTAMPTZ NOT NULL,
  privacidad_version      TEXT NOT NULL,
  -- Consentimiento comercial: casilla aparte, desmarcada por defecto.
  acepta_marketing        BOOLEAN NOT NULL DEFAULT false,
  marketing_at            TIMESTAMPTZ,
  marketing_origen        TEXT,
  marketing_version       TEXT,
  marketing_revocado_at   TIMESTAMPTZ,
  -- De dónde vino: el primero no cambia nunca; el último sí.
  origen_primero          TEXT NOT NULL CHECK (origen_primero IN ('reservation','confirmation_email','play_home','play_result','staff','other')),
  origen_ultimo           TEXT,
  ultima_interaccion_at   TIMESTAMPTZ,
  mesa_alta               SMALLINT,
  juego_alta              TEXT,
  baja_at                 TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_club_miembros_created ON club_miembros (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_club_miembros_cumple ON club_miembros (cumple_mes, cumple_dia);
CREATE INDEX IF NOT EXISTS idx_club_miembros_origen ON club_miembros (origen_primero);

CREATE OR REPLACE FUNCTION club_touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS club_miembros_updated_at ON club_miembros;
CREATE TRIGGER club_miembros_updated_at
  BEFORE UPDATE ON club_miembros
  FOR EACH ROW EXECUTE FUNCTION club_touch_updated_at();

ALTER TABLE club_miembros ENABLE ROW LEVEL SECURITY;

-- ── 2. Registro de acciones del personal sobre socios ───────────────────────
-- miembro_id queda en null si el socio se borra: el registro sigue sin datos personales.
CREATE TABLE IF NOT EXISTS club_acciones (
  id          BIGSERIAL PRIMARY KEY,
  miembro_id  UUID REFERENCES club_miembros (id) ON DELETE SET NULL,
  accion      TEXT NOT NULL CHECK (accion IN ('baja_marketing','baja','borrado','exportacion')),
  detalle     TEXT,
  actor       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE club_acciones ENABLE ROW LEVEL SECURITY;

-- ── 3. Límite de altas compartido entre instancias ──────────────────────────
-- Se guarda un hash de la IP con sal diaria, nunca la IP.
CREATE TABLE IF NOT EXISTS club_intentos (
  id          BIGSERIAL PRIMARY KEY,
  clave       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_club_intentos_clave ON club_intentos (clave, created_at DESC);
ALTER TABLE club_intentos ENABLE ROW LEVEL SECURITY;

-- ── 4. Eventos anónimos de KARUMA PLAY ──────────────────────────────────────
-- Sin teléfono, email ni nombre. sesion es un id aleatorio que vive en memoria
-- mientras la página está abierta (no se guarda en el móvil).
CREATE TABLE IF NOT EXISTS play_eventos (
  id          BIGSERIAL PRIMARY KEY,
  evento      TEXT NOT NULL CHECK (evento IN ('play_open','category_selected','game_started','round_completed','game_completed','game_exited','club_viewed','club_registered','feedback_submitted','reward_redeemed')),
  sesion      TEXT NOT NULL,
  mesa        SMALLINT,
  idioma      TEXT,
  categoria   TEXT,
  juego       TEXT,
  modo        TEXT,
  ronda       SMALLINT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_play_eventos_fecha ON play_eventos (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_play_eventos_evento ON play_eventos (evento, created_at DESC);
ALTER TABLE play_eventos ENABLE ROW LEVEL SECURITY;

-- ── 5. Respuestas anónimas "¿Cómo nos has conocido?" ────────────────────────
CREATE TABLE IF NOT EXISTS play_feedback (
  id           BIGSERIAL PRIMARY KEY,
  sesion       TEXT NOT NULL,
  mesa         SMALLINT,
  idioma       TEXT,
  conocido     TEXT CHECK (conocido IN ('tiktok','instagram','google_maps','google_search','amigos','pasando','otros')),
  primera_vez  BOOLEAN,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_play_feedback_fecha ON play_feedback (created_at DESC);
ALTER TABLE play_feedback ENABLE ROW LEVEL SECURITY;

-- ── 6. Errores de escritura de KARUMA PLAY ──────────────────────────────────
-- Si un evento o una respuesta no se pueden guardar (tras reintentar), queda
-- constancia aquí para cuadrar los datos. Sin datos personales.
CREATE TABLE IF NOT EXISTS play_errores (
  id          BIGSERIAL PRIMARY KEY,
  tipo        TEXT NOT NULL,          -- p. ej. evento_alta, eventos_lote, feedback
  detalle     TEXT,                   -- mensaje técnico recortado
  cantidad    INTEGER NOT NULL DEFAULT 1,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_play_errores_fecha ON play_errores (created_at DESC);
ALTER TABLE play_errores ENABLE ROW LEVEL SECURITY;
