import type { FrenteBoard } from "@/lib/reservas/frente";

export type Result = { ok: true } | { ok: false; error: string; conflict?: boolean; /** El servidor dijo claramente que no lo ha guardado. */ refused?: boolean };
export type Load = { same: true; now: string } | { tag: string; board: FrenteBoard };

/** Todo lo que «Frente» necesita del servidor. La demo implementa lo mismo en memoria. */
export type FrenteApi = {
  load(service: string, tag: string): Promise<Load>;
  seat(id: string, ids: number[], force?: boolean): Promise<Result>;
  move(id: string, ids: number[], force?: boolean): Promise<Result>;
  finish(id: string): Promise<Result>;
  noShow(id: string): Promise<Result>;
  /** Deshacer «sentar», «no vino» o «cancelar»: vuelve a «confirmada», o a «ha llegado» si `state` lo era. */
  unseat(id: string, state?: string): Promise<Result>;
  /** Deshacer «se fue»: vuelve a la mesa con su hora de entrada original. */
  reopen(id: string, state: string, force?: boolean): Promise<Result>;
  /** Deshacer «vuelve a por llegar»: recupera estado, mesa y hora de entrada. */
  reseat(id: string, state: string, ids: number[], seated: string | null): Promise<Result>;
  /** Deshacer un «sin reserva» recién sentado. */
  dropWalkIn(id: string): Promise<Result>;
  edit(id: string, change: { hora?: string; personas?: number; duracionMin?: number }): Promise<Result>;
  /** Bloquea unas mesas 90 minutos, como el botón del plano. */
  block(service: string, day: string, from: string, ids: number[]): Promise<Result>;
  walkIn(service: string, n: number, ids: number[], waitingId?: string, /** Aunque la mesa no esté libre: lo ha pedido el personal. */ forceAt?: { day: string; hora: string }): Promise<Result>;
  queueAdd(service: string, day: string, n: number, name: string, phone: string): Promise<Result>;
  queueRemove(service: string, id: string): Promise<Result>;
};

async function post(url: string, body: unknown, fallback: string): Promise<Result> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(12000) });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; requiereConfirmacion?: boolean } | null;
    if (res.ok && json?.ok) return { ok: true };
    if (res.status === 401) return { ok: false, error: "La sesión ha caducado. Vuelve a entrar." };
    return { ok: false, error: json?.error ?? fallback, conflict: json?.requiereConfirmacion, refused: res.status === 409 };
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
  async unseat(id, state) {
    const r = await estado({ id, estado: "confirmada" });
    return r.ok && state === "EnEspera" ? estado({ id, estado: "llegada" }) : r;
  },
  reopen: (id, state, force) => estado({ id, estado: state === "WalkIn" ? "walkin" : "sentada", deshacer: true, ...(force ? { confirmarConflicto: true } : {}) }),
  edit: (id, change) => post("/api/reservas/actualizar", { action: "editar", id, ...change, confirmarConflicto: true }, "No se pudo cambiar la reserva."),
  block: (service, day, from, ids) => post("/api/reservas/crear", { bloqueo: true, fecha: day, hora: from, servicio: service, duracionMin: 90, personas: 0, nombre: "Bloqueo mesa", telefono: "", notas: "", origen: "manual", forceMesaIds: ids }, "No se pudo bloquear la mesa."),
  reseat: (id, state, ids, seated) => estado({ id, estado: state === "WalkIn" ? "walkin" : "sentada", mesaIds: ids, confirmarConflicto: true, ...(seated ? { sentadaDesde: seated } : {}) }),
  dropWalkIn: (id) => estado({ id, estado: "cancelada" }),
  async walkIn(service, n, ids, waitingId, forceAt) {
    const r = await recepcion(service, { action: "seat", ids, pax: n, ...(waitingId ? { target: waitingId } : {}) });
    // Solo si el servidor lo rechazó (no si no contestó: podría haberse guardado y se duplicaría).
    if (r.ok || !r.refused || !forceAt) return r;
    return post("/api/reservas/crear", { fecha: forceAt.day, hora: forceAt.hora, servicio: service, personas: n, nombre: "Walk-In", telefono: "", notas: "", origen: "walkin", forceMesaIds: ids, confirmarConflicto: true }, CHANGED);
  },
  queueAdd: (service, day, n, name, phone) => post("/api/reservas/lista-espera", { fecha: day, servicio: service, nombre: name, telefono: phone, personas: n, origen: "staff" }, "No se pudo añadir a la espera."),
  queueRemove: (service, id) => recepcion(service, { action: "cancel", target: id }),
};
