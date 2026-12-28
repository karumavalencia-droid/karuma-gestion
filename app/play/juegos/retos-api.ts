// Llamadas de Mesa contra mesa. Devuelven null si falla la red o el servidor.
import { mesaActual, sesionActual } from "../track";

export type Marca = { mesa: number; pts: number };
export type Sala = { espera: { mesa: number | null } | null; marcas: Marca[] };
export type Reto = {
  id: string; estado: string; semilla: number; faltan: number | null;
  mesaRival: number | null; ptsRival: number; finRival: boolean; rivalHace: number | null;
};

export async function pedirReto<R>(p: Record<string, unknown>): Promise<R | null> {
  try {
    const r = await fetch("/api/play/reto", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...p, sesion: sesionActual(), mesa: mesaActual() }),
      keepalive: p.accion === "salir",
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    return ((await r.json()) as { data: R | null }).data;
  } catch {
    return null;
  }
}
