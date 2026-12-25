import type { FrenteBoard } from "@/lib/reservas/frente";

export type Result = { ok: true } | { ok: false; error: string; conflict?: boolean };
export type Load = { same: true; now: string } | { tag: string; board: FrenteBoard };

/** Todo lo que «Frente» necesita del servidor. La demo implementa lo mismo en memoria. */
export type FrenteApi = {
  load(service: string, tag: string): Promise<Load>;
  seat(id: string, ids: number[], force?: boolean): Promise<Result>;
  move(id: string, ids: number[], force?: boolean): Promise<Result>;
  finish(id: string): Promise<Result>;
  noShow(id: string): Promise<Result>;
  /** Deshacer «sentar» o «no vino»: vuelve a «confirmada». */
  unseat(id: string): Promise<Result>;
  /** Deshacer «se fue»: vuelve a la mesa con su hora de entrada original. */
  reopen(id: string, state: string): Promise<Result>;
  /** Deshacer un «sin reserva» recién sentado. */
  dropWalkIn(id: string): Promise<Result>;
  walkIn(service: string, n: number, ids: number[], waitingId?: string): Promise<Result>;
  queueAdd(service: string, day: string, n: number, name: string, phone: string): Promise<Result>;
  queueRemove(service: string, id: string): Promise<Result>;
};

async function post(url: string, body: unknown, fallback: string): Promise<Result> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(12000) });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; requiereConfirmacion?: boolean } | null;
    if (res.ok && json?.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "La sesión ha caducado. Vuelve a entrar." };
    return { ok: false, error: json?.error ?? fallback, conflict: json?.requiereConfirmacion };
  } catch {
    return { ok: false, error: "Sin respuesta. Comprueba en la lista si se ha guardado antes de repetir." };
  }
}

const CHANGED = "Algo ha cambiado en la sala. Mira la lista e inténtalo otra vez.";
const estado = (body: Record<string, unknown>) => post("/api/reservas/actualizar-estado", body, "No se pudo guardar.");
const recepcion = (service: string, body: Record<string, unknown>) => post(`/api/reservas/recepcion?service=${service}`, body, CHANGED);

export const serverApi: FrenteApi = {
  async load(service, tag) {
    const res = await fetch(`/api/reservas/frente?service=${service}&tag=${tag}`, { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!res.ok) throw new Error(String(res.status));
    return res.json() as Promise<Load>;
  },
  seat: (id, ids, force) => estado({ id, estado: "sentada", mesaIds: ids, ...(force ? { confirmarConflicto: true } : {}) }),
  move: (id, ids, force) => post("/api/reservas/actualizar", { action: "cambiar-mesa", id, mesaIds: ids, ...(force ? { confirmarConflicto: true } : {}) }, "No se pudo cambiar la mesa."),
  finish: (id) => estado({ id, estado: "finished" }),
  noShow: (id) => estado({ id, estado: "no-show" }),
  unseat: (id) => estado({ id, estado: "confirmada" }),
  reopen: (id, state) => estado({ id, estado: state === "WalkIn" ? "walkin" : "sentada", deshacer: true }),
  dropWalkIn: (id) => estado({ id, estado: "cancelada" }),
  walkIn: (service, n, ids, waitingId) => recepcion(service, { action: "seat", ids, pax: n, ...(waitingId ? { target: waitingId } : {}) }),
  queueAdd: (service, day, n, name, phone) => post("/api/reservas/lista-espera", { fecha: day, servicio: service, nombre: name, telefono: phone, personas: n, origen: "staff" }, "No se pudo añadir a la espera."),
  queueRemove: (service, id) => recepcion(service, { action: "cancel", target: id }),
};
