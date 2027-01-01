import type { ReservaLocal } from "./local-store";

/**
 * `visitas` ya incluye la reserva actual cuando el cliente está en mesa o ha terminado.
 * Antes de sentarse no la incluye: ahí "1" significa que ya vino otra vez.
 */
export function visitasLabel(visitas: number, estado: ReservaLocal["estado"]): { texto: string; repite: boolean } {
  const incluyeActual = estado === "sentada" || estado === "walkin" || estado === "finished";
  if (visitas - (incluyeActual ? 1 : 0) <= 0) return { texto: "Primera vez", repite: false };
  return { texto: `Ya ha venido · ${visitas} ${visitas === 1 ? "visita" : "visitas"}`, repite: true };
}
