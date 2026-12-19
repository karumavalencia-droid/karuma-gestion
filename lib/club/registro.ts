// Validación del alta en Club KARUMA desde KARUMA PLAY.
// Sin dependencias de servidor: se usa en la API y en los tests.

export const CLUB_IDIOMAS = ["es", "en", "zh"] as const;
export type ClubIdioma = (typeof CLUB_IDIOMAS)[number];

/** Cambia esta versión cada vez que cambie el texto legal del formulario. */
export const CLUB_CONSENT_VERSION = "club-karuma-v1-2026-12";

export const CLUB_JUEGOS = ["probable", "impostor", "trivia", "ronda"] as const;

export interface ClubRegistroInput {
  nombre: string;
  telefono: string;
  email: string | null;
  cumpleDia: number | null;
  cumpleMes: number | null;
  idioma: ClubIdioma;
  aceptaMarketing: boolean;
  mesa: number | null;
  juego: string | null;
}

export type ClubValidation =
  | { ok: true; data: ClubRegistroInput }
  | { ok: false; error: string; field?: string };

const DIAS_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Normaliza un teléfono a formato E.164. Un número español de 9 cifras
 * (empieza por 6, 7, 8 o 9) recibe +34; uno con prefijo internacional se deja.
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

  const mesaN = entero(b.mesa);
  const mesa = mesaN !== null && !Number.isNaN(mesaN) && mesaN >= 1 && mesaN <= 99 ? mesaN : null;
  const juego = CLUB_JUEGOS.includes(b.juego as (typeof CLUB_JUEGOS)[number]) ? (b.juego as string) : null;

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
      mesa,
      juego,
    },
  };
}

// Límite simple por IP en memoria (igual que el de fichajes): frena abusos
// obvios; no sustituye a un límite compartido entre instancias.
const VENTANA_MS = 10 * 60 * 1000;
const MAX_ALTAS = 5;
const g = globalThis as typeof globalThis & { __karumaClubAltas?: Map<string, number[]> };

export function clubRateLimited(key: string, now = Date.now()): boolean {
  const store = (g.__karumaClubAltas ??= new Map<string, number[]>());
  const recientes = (store.get(key) ?? []).filter((t: number) => now - t < VENTANA_MS);
  if (recientes.length >= MAX_ALTAS) {
    store.set(key, recientes);
    return true;
  }
  recientes.push(now);
  store.set(key, recientes);
  return false;
}
