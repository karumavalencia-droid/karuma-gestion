import { asignarMesa } from "./disponibilidad";
import type { Mesa, Reserva, ReservasConfig } from "./types";

// Excepción única: 25/12/2026 a las 13:00. Mesas libres solo hasta la siguiente reserva:
// 12+13 hasta las 15:00 (5–6 pers.) y 17/18/19 hasta las 14:45 (3–8 pers.).
// Solo se ofrece cuando la duración normal no cabe. Mismas reglas que reserve_20261225_1300 en la base de datos.
export type OfertaNavidad = { hasta: string; duracion: number };

const OPCIONES: { min: number; max: number; mesas: string; duracion: number; hasta: string }[] = [
  { min: 3, max: 4, mesas: "17", duracion: 105, hasta: "14:45" },
  { min: 5, max: 6, mesas: "12,13", duracion: 120, hasta: "15:00" },
  { min: 5, max: 6, mesas: "17,18", duracion: 105, hasta: "14:45" },
  { min: 7, max: 8, mesas: "17,18,19", duracion: 105, hasta: "14:45" },
];
const LIMITE = Date.parse("2026-12-25T12:30:00+01:00");

export function ofertaNavidad(
  mesas: Mesa[], reservas: Reserva[], config: ReservasConfig,
  fecha: string, servicio: string, hora: string, personas: number, ahora = Date.now(),
): OfertaNavidad | null {
  if (fecha !== "2026-12-25" || servicio !== "comida" || hora.slice(0, 5) !== "13:00") return null;
  if (!config.reservas_online_activas || ahora > LIMITE) return null;
  const asignar = (duracion: number) =>
    asignarMesa(mesas, reservas, fecha, "13:00", duracion, personas, config, "comida");
  if (asignar(personas <= 4 ? config.duracion_3_4_min : config.duracion_5_6_min)) return null;
  for (const o of OPCIONES) {
    if (personas < o.min || personas > o.max) continue;
    if (asignar(o.duracion)?.sort((a, b) => a - b).join() === o.mesas) return { hasta: o.hasta, duracion: o.duracion };
  }
  return null;
}

// Excepción única: 31/12/2026 a las 20:00. La cena está completa en la web, pero las mesas 6 y 21
// quedan libres hasta las 21:30 para 2 personas. El trigger guard_cena_20261231 aplica la misma regla.
export const NOCHEVIEJA_HASTA = "21:30";
const NOCHEVIEJA_LIMITE = Date.parse("2026-12-31T20:05:00+01:00");

export function ofertaNochevieja(
  mesas: Mesa[], reservas: Reserva[], config: ReservasConfig,
  fecha: string, servicio: string, hora: string, personas: number, ahora = Date.now(),
): boolean {
  if (fecha !== "2026-12-31" || servicio !== "cena" || hora.slice(0, 5) !== "20:00" || personas !== 2) return false;
  if (!config.reservas_online_activas || config.duracion_1_2_min !== 90 || ahora > NOCHEVIEJA_LIMITE) return false;
  const ids = asignarMesa(mesas, reservas, fecha, "20:00", 90, 2, config, "cena");
  return ids?.length === 1 && [6, 21].includes(ids[0]);
}
