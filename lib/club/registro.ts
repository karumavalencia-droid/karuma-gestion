// Validación del alta en Club KARUMA y de los datos anónimos de KARUMA PLAY.
// Sin dependencias de servidor: se usa en las API y en los tests.

import { MESAS_TOTAL } from "./config";

export const CLUB_IDIOMAS = ["es", "en", "zh", "fr", "it", "de", "ru", "ar"] as const;
export type ClubIdioma = (typeof CLUB_IDIOMAS)[number];

/** Cambia estas versiones cada vez que cambie el texto legal correspondiente. */
export const PRIVACIDAD_VERSION = "club-privacidad-v1-2026-12";
export const MARKETING_VERSION = "club-marketing-v1-2026-12";

export const CLUB_ORIGENES = ["reservation", "confirmation_email", "play_home", "play_result", "staff", "other"] as const;
export type ClubOrigen = (typeof CLUB_ORIGENES)[number];
/** Orígenes que puede enviar la página pública /play. */
const ORIGENES_PLAY: ClubOrigen[] = ["play_home", "play_result"];

export const PLAY_JUEGOS = ["probable", "impostor", "trivia", "ronda", "palillos", "duelo", "blaster", "wasabi", "noterias", "mesas"] as const;

export interface ClubRegistroInput {
  nombre: string;
  telefono: string;
  email: string | null;
  cumpleDia: number | null;
  cumpleMes: number | null;
  idioma: ClubIdioma;
  aceptaMarketing: boolean;
  origen: ClubOrigen;
  mesa: number | null;
  juego: string | null;
  sesion: string | null;
}

export type ClubValidation =
  | { ok: true; data: ClubRegistroInput }
  | { ok: false; error: string; field?: string };

const DIAS_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Normaliza un teléfono a E.164. Un móvil español de 9 cifras (6, 7, 8 o 9)
 * recibe +34; uno con prefijo internacional se deja como está.
 */
export function normalizarTelefono(raw: string): string | null {
  const limpio = raw.replace(/[\s().-]/g, "");
  let num = limpio.startsWith("00") ? `+${limpio.slice(2)}` : limpio;
  if (/^[6789]\d{8}$/.test(num)) num = `+34${num}`;
  if (!/^\+[1-9]\d{7,14}$/.test(num)) return null;
  if (num.startsWith("+34") && !/^\+34[6789]\d{8}$/.test(num)) return null;
  return num;
}

function texto(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
}

function entero(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : NaN;
}

/** Número de mesa válido (1–21) o null = mesa desconocida. Nunca bloquea el juego. */
export function mesaValida(v: unknown): number | null {
  if (typeof v === "string" && !/^\d{1,2}$/.test(v.trim())) return null;
  const n = entero(typeof v === "string" ? v.trim() : v);
  return n !== null && !Number.isNaN(n) && n >= 1 && n <= MESAS_TOTAL ? n : null;
}

function corto(v: unknown, re: RegExp): string | null {
  return typeof v === "string" && re.test(v) ? v : null;
}

const SESION_RE = /^[a-z0-9]{8,40}$/;

export function validarRegistro(body: unknown): ClubValidation {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  // Campo trampa: los humanos no lo ven, los bots suelen rellenarlo.
  if (texto(b.web, 200)) return { ok: false, error: "spam" };

  const nombre = texto(b.nombre, 60);
  if (nombre.length < 2) return { ok: false, error: "nombre", field: "nombre" };

  const telefono = normalizarTelefono(texto(b.telefono, 30));
  if (!telefono) return { ok: false, error: "telefono", field: "telefono" };

  const emailRaw = texto(b.email, 120).toLowerCase();
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailRaw)) {
    return { ok: false, error: "email", field: "email" };
  }

  const cumpleDia = entero(b.cumpleDia);
  const cumpleMes = entero(b.cumpleMes);
  if ((cumpleDia === null) !== (cumpleMes === null)) return { ok: false, error: "cumple", field: "cumple" };
  if (cumpleDia !== null && cumpleMes !== null) {
    if (Number.isNaN(cumpleDia) || Number.isNaN(cumpleMes) || cumpleMes < 1 || cumpleMes > 12 || cumpleDia < 1 || cumpleDia > DIAS_MES[cumpleMes - 1]) {
      return { ok: false, error: "cumple", field: "cumple" };
    }
  }

  // RGPD: aceptar la política es obligatorio; en España el consentimiento
  // propio solo vale desde los 14 años (LOPDGDD art. 7).
  if (b.aceptaPrivacidad !== true) return { ok: false, error: "privacidad", field: "privacidad" };
  if (b.mayor14 !== true) return { ok: false, error: "edad", field: "edad" };

  const idioma = CLUB_IDIOMAS.includes(b.idioma as ClubIdioma) ? (b.idioma as ClubIdioma) : "es";
  const origen = ORIGENES_PLAY.includes(b.origen as ClubOrigen) ? (b.origen as ClubOrigen) : "play_home";
  const juego = PLAY_JUEGOS.includes(b.juego as (typeof PLAY_JUEGOS)[number]) ? (b.juego as string) : null;

  return {
    ok: true,
    data: {
      nombre,
      telefono,
      email: emailRaw || null,
      cumpleDia: cumpleDia ?? null,
      cumpleMes: cumpleMes ?? null,
      idioma,
      aceptaMarketing: b.aceptaMarketing === true,
      origen,
      mesa: mesaValida(b.mesa),
      juego,
      sesion: corto(b.sesion, SESION_RE),
    },
  };
}

// ── Eventos y respuestas anónimas de KARUMA PLAY ────────────────────────────
export const PLAY_EVENTOS = [
  "play_open", "category_selected", "game_started", "round_completed", "game_completed",
  "game_exited", "club_viewed", "club_registered", "feedback_submitted", "reward_redeemed",
] as const;
export const PLAY_CONOCIDO = ["tiktok", "instagram", "google_maps", "google_search", "amigos", "pasando", "otros"] as const;

const PALABRA_RE = /^[a-z_]{2,24}$/;

export interface PlayEvento {
  evento: string; sesion: string; mesa: number | null; idioma: string | null;
  categoria: string | null; juego: string | null; modo: string | null; ronda: number | null;
}

/** Valida un lote de eventos. Descarta los que no cumplan, sin fallar el lote. */
const EVENTOS_SERVIDOR = ["club_registered", "reward_redeemed"];

export function validarEventos(body: unknown): PlayEvento[] {
  const lista = (body as { eventos?: unknown })?.eventos;
  if (!Array.isArray(lista)) return [];
  const out: PlayEvento[] = [];
  for (const e of lista.slice(0, 30)) {
    const r = (e && typeof e === "object" ? e : {}) as Record<string, unknown>;
    // club_registered y reward_redeemed solo los escribe el servidor.
    const evento = PLAY_EVENTOS.includes(r.evento as (typeof PLAY_EVENTOS)[number]) && !EVENTOS_SERVIDOR.includes(r.evento as string) ? (r.evento as string) : null;
    const sesion = corto(r.sesion, SESION_RE);
    if (!evento || !sesion) continue;
    const ronda = entero(r.ronda);
    out.push({
      evento, sesion,
      mesa: mesaValida(r.mesa),
      idioma: corto(r.idioma, /^[a-z]{2}$/),
      categoria: corto(r.categoria, PALABRA_RE),
      juego: corto(r.juego, PALABRA_RE),
      modo: corto(r.modo, PALABRA_RE),
      ronda: ronda !== null && !Number.isNaN(ronda) && ronda >= 0 && ronda <= 99 ? ronda : null,
    });
  }
  return out;
}

export function validarFeedback(body: unknown):
  | { ok: true; data: { sesion: string; mesa: number | null; idioma: string | null; conocido: string | null; primera_vez: boolean | null } }
  | { ok: false } {
  const r = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const sesion = corto(r.sesion, SESION_RE);
  const conocido = PLAY_CONOCIDO.includes(r.conocido as (typeof PLAY_CONOCIDO)[number]) ? (r.conocido as string) : null;
  const primera_vez = typeof r.primeraVez === "boolean" ? r.primeraVez : null;
  if (!sesion || (conocido === null && primera_vez === null)) return { ok: false };
  return { ok: true, data: { sesion, mesa: mesaValida(r.mesa), idioma: corto(r.idioma, /^[a-z]{2}$/), conocido, primera_vez } };
}
