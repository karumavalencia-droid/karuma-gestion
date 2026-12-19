// Configuración de KARUMA PLAY y Club KARUMA.

/** Mesas reales del comedor (3 filas de 7). Fuera de 1–21 la mesa se trata como desconocida. */
export const MESAS_TOTAL = 21;

/**
 * Interruptor del alta en Club KARUMA, independiente de los juegos.
 * Apagado por defecto: solo se activa con KARUMA_CLUB_REGISTRO=on en el entorno
 * (Vercel → Settings → Environment Variables), cuando la información de
 * privacidad (razón social, CIF y email de derechos) esté completa.
 * Con el alta apagada, los juegos, la encuesta y la estadística siguen igual.
 */
export function clubRegistroActivo(): boolean {
  return process.env.KARUMA_CLUB_REGISTRO === "on";
}
