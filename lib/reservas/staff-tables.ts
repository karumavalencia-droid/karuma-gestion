import { isTableBlockReservation, normalizeReservationStatus } from "./helpers";
import { mesasOcupadasEnSlot } from "./disponibilidad";
import type { Reserva } from "./types";

export function staffTableIds(value: unknown): number[] | null {
  if (!Array.isArray(value) || !value.length || !value.every((id) => Number.isInteger(id) && id > 0)) return null;
  return [...new Set(value)];
}

export function staffTableConflicts(
  reservas: Reserva[], fecha: string, servicio: Reserva["servicio"], hora: string, duracion: number,
  ids: number[], excludeId?: string, seatingNow = false, requestedBlock = false,
): boolean {
  const relevant = reservas.filter((r) => r.id !== excludeId && r.fecha === fecha && r.servicio === servicio);
  const occupancies = mesasOcupadasEnSlot(
    seatingNow ? relevant.filter(isTableBlockReservation) : relevant, fecha, hora, duracion, 0, servicio, requestedBlock,
  );
  if (seatingNow) {
    for (const r of relevant) {
      const status = normalizeReservationStatus(r.estado);
      if (status === "sentado" || status === "walkin") r.mesa_ids.forEach((id) => occupancies.add(id));
    }
  }
  return ids.some((id) => occupancies.has(id));
}
