import type { ReservaLocal } from "./local-store";

export function attendanceLabel(r: ReservaLocal) {
  if (r.estado !== "confirmada" || r.type === "table_block" || r.type === "walk_in") return null;
  if (r.attendanceConfirmedAt) return { label: "Asistencia confirmada", color: "bg-emerald-100 text-emerald-800" };
  if (r.attendanceReminderSent) return { label: "Pendiente de confirmación", color: "bg-amber-100 text-amber-900" };
  return { label: "Reservada", color: "bg-gray-100 text-gray-700" };
}
