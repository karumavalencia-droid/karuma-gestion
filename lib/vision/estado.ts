/**
 * Estado de KARUMA Vision que envía el equipo del restaurante.
 *
 * Solo dice qué cámaras funcionan. Nunca lleva imágenes, direcciones ni
 * contraseñas: lo que no esté en esta lista se rechaza, no se guarda.
 */
export const ESTADOS_CAMARA = [
  "conectando",
  "en_linea",
  "reintentando",
  "clave_rechazada",
  "detenida",
] as const;
export type EstadoCamara = (typeof ESTADOS_CAMARA)[number];

export type CamaraVision = {
  id: string;
  simulada: boolean;
  estado: EstadoCamara;
  imagen: boolean;
};

export type InformeVision = {
  /** false: el equipo está encendido, pero el servicio de cámaras no responde. */
  servicio: boolean;
  sano: boolean;
  version: string | null;
  camaras: CamaraVision[];
};

export type RespuestaVision =
  | { situacion: "sin_datos" }
  | { situacion: "al_dia" | "sin_noticias"; recibido: string; hace_s: number; informe: InformeVision };

export const MAX_CUERPO = 4096;
/** El equipo informa cada minuto: tres avisos perdidos ya no son casualidad. */
export const SIN_NOTICIAS_S = 200;

const MAX_CAMARAS = 8;

function esObjeto(v: unknown, claves: string[]): v is Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const propias = Object.keys(v);
  return propias.length === claves.length && claves.every((c) => propias.includes(c));
}

export function leerInforme(v: unknown): InformeVision | null {
  if (!esObjeto(v, ["servicio", "sano", "version", "camaras"])) return null;
  const { servicio, sano, version, camaras } = v;
  if (typeof servicio !== "boolean" || typeof sano !== "boolean") return null;
  if (version !== null && (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version))) return null;
  if (!Array.isArray(camaras) || camaras.length > MAX_CAMARAS) return null;
  const leidas: CamaraVision[] = [];
  for (const c of camaras as unknown[]) {
    if (!esObjeto(c, ["id", "simulada", "estado", "imagen"])) return null;
    if (typeof c.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(c.id)) return null;
    if (typeof c.simulada !== "boolean" || typeof c.imagen !== "boolean") return null;
    if (!ESTADOS_CAMARA.includes(c.estado as EstadoCamara)) return null;
    leidas.push({ id: c.id, simulada: c.simulada, estado: c.estado as EstadoCamara, imagen: c.imagen });
  }
  if (new Set(leidas.map((c) => c.id)).size !== leidas.length) return null;
  return { servicio, sano, version: version as string | null, camaras: leidas };
}

export function respuesta(
  fila: { recibido_at: string; informe: unknown } | null,
  ahora: number = Date.now(),
): RespuestaVision {
  const informe = fila && leerInforme(fila.informe);
  if (!fila || !informe) return { situacion: "sin_datos" };
  const hace_s = Math.max(0, Math.round((ahora - Date.parse(fila.recibido_at)) / 1000));
  return {
    situacion: hace_s <= SIN_NOTICIAS_S ? "al_dia" : "sin_noticias",
    recibido: fila.recibido_at,
    hace_s,
    informe,
  };
}
