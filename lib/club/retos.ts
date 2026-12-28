// Mesa contra mesa: partida y validación. Sin dependencias de servidor.

import { mesaValida } from "./registro";

export const RETO_MS = 30_000;
export const RETO_CELDAS = 12;
export const RETO_MAX = 120;

export type Pieza = { id: number; celda: number; tipo: "sushi" | "oro" | "bomba"; sale: number; dura: number };
export const PUNTOS: Record<Pieza["tipo"], number> = { sushi: 1, oro: 3, bomba: -2 };

/** Misma semilla = mismas piezas en los dos móviles: la partida es justa. */
export function crearPartida(semilla: number): Pieza[] {
  let s = semilla >>> 0;
  const azar = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const libre = new Array<number>(RETO_CELDAS).fill(0);
  const out: Pieza[] = [];
  for (let t = 300, id = 0; t < RETO_MS - 900; id++) {
    const k = t / RETO_MS; // cada vez más rápido
    const dura = Math.round(1400 - 450 * k);
    const huecos = libre.flatMap((hasta, c) => (hasta <= t ? [c] : []));
    const celda = huecos[Math.floor(azar() * huecos.length)];
    const r = azar();
    out.push({ id, celda, tipo: r < 0.18 ? "bomba" : r < 0.28 ? "oro" : "sushi", sale: Math.round(t), dura });
    libre[celda] = t + dura + 150;
    t += 640 - 260 * k;
  }
  return out;
}

export type PeticionReto =
  | { accion: "sala"; sesion: string; mesa: number | null }
  | { accion: "buscar"; sesion: string; mesa: number | null }
  | { accion: "salir"; sesion: string; mesa: number | null }
  | { accion: "solo"; sesion: string; mesa: number | null; pts: number }
  | { accion: "turno"; sesion: string; id: string; pts: number; fin: boolean };

const SESION = /^[a-z0-9]{8,40}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function validarReto(body: unknown): PeticionReto | null {
  const r = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (typeof r.sesion !== "string" || !SESION.test(r.sesion)) return null;
  const sesion = r.sesion;
  const mesa = mesaValida(r.mesa);
  if (r.accion === "sala" || r.accion === "buscar" || r.accion === "salir") return { accion: r.accion, sesion, mesa };
  const pts = r.pts;
  if (typeof pts !== "number" || !Number.isInteger(pts) || pts < 0 || pts > RETO_MAX) return null;
  if (r.accion === "solo") return { accion: "solo", sesion, mesa, pts };
  if (r.accion === "turno" && typeof r.id === "string" && UUID.test(r.id)) return { accion: "turno", sesion, id: r.id, pts, fin: r.fin === true };
  return null;
}
