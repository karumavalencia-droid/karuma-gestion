import assert from "node:assert/strict";
import test from "node:test";
import { ofertaNavidad, ofertaNochevieja } from "../lib/reservas/turno-navidad";
import type { Mesa, Reserva, ReservasConfig } from "../lib/reservas/types";

const cap: Record<number, number> = { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 7: 4, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2, 13: 4, 14: 4, 15: 4, 16: 4, 17: 4, 18: 2, 19: 2, 20: 4, 21: 2 };
const pares = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [8, 9], [9, 10], [10, 11], [12, 13], [17, 18], [18, 19], [19, 20]];
const mesas = Object.entries(cap).map(([n, capacidad]) => ({
  id: +n, numero: +n, capacidad, activa: true, combinable: +n !== 21,
  adjacent_mesa_ids: pares.filter((p) => p.includes(+n)).map(([a, b]) => (a === +n ? b : a)),
})) as unknown as Mesa[];
const config = { reservas_online_activas: true, max_personas_online: 12, turno_gap_min: 0, capacidad_online_pct: 70, duracion_1_2_min: 90, duracion_3_4_min: 120, duracion_5_6_min: 135 } as ReservasConfig;
const r = (hora_inicio: string, duracion_min: number, personas: number, mesa_ids: number[], origen = "online") =>
  ({ id: hora_inicio + mesa_ids, fecha: "2026-12-25", servicio: "comida", estado: "Confirmada", origen, mesa_ids, hora_inicio, duracion_min, personas }) as unknown as Reserva;
// Reservas reales del 25/12 (sin datos de clientes)
const dia = [
  r("13:00", 90, 3, [15]), r("13:30", 90, 3, [16]), r("13:30", 90, 3, [20]), r("13:30", 135, 6, [8, 9, 10]),
  r("14:00", 75, 1, [1]), r("14:00", 90, 3, [14], "manual"), r("14:00", 75, 2, [2]), r("14:00", 135, 5, [6, 7]),
  r("14:30", 105, 7, [3, 4, 5], "manual"), r("14:45", 105, 9, [17, 18, 19], "manual"),
  r("15:00", 135, 6, [12, 13], "manual"), r("15:00", 120, 4, [20], "manual"), r("15:00", 90, 2, [11]),
];
const antes = Date.parse("2026-12-24T18:00:00+01:00");
const o = (p: number, rs = dia, hora = "13:00", ahora = antes, fecha = "2026-12-25") =>
  ofertaNavidad(mesas, rs, config, fecha, "comida", hora, p, ahora)?.hasta ?? null;

test("Navidad 13:00: cada grupo recibe la hora límite de su mesa", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((p) => o(p)), [null, null, null, null, "15:00", "15:00", "14:45", "14:45", null]);
});
test("Navidad 13:00: con 12+13 ocupadas se usan 17/18, y nunca dos veces", () => {
  const con13 = [...dia, r("13:00", 120, 4, [13])];
  assert.deepEqual([4, 6, 8].map((p) => o(p, con13)), ["14:45", "14:45", "14:45"]);
  const lleno = [...con13, r("13:00", 105, 4, [17])];
  assert.deepEqual([4, 6, 8].map((p) => o(p, lleno)), [null, null, null]);
});
test("Navidad: solo ese día, a las 13:00 y hasta las 12:30", () => {
  assert.equal(o(6, dia, "13:15"), null);
  assert.equal(o(6, dia, "13:00", antes, "2026-12-26"), null);
  assert.equal(o(6, dia, "13:00", Date.parse("2026-12-25T12:31:00+01:00")), null);
});

test("Nochevieja 20:00: solo 2 personas, solo mesas 6 y 21, hasta las 20:05", () => {
  const n = (h: string, d: number, p: number, m: number[], estado = "Confirmada") =>
    ({ ...r(h, d, p, m), fecha: "2026-12-31", servicio: "cena", estado }) as Reserva;
  const base = [
    n("19:30", 120, 4, [1, 2]), n("19:19", 120, 4, [3, 4]), n("19:00", 90, 2, [5]), n("19:30", 135, 5, [6, 7], "Finalizada"),
    n("21:00", 105, 9, [8, 9, 10, 11]), n("20:00", 75, 2, [12]), n("19:00", 105, 5, [17, 18]), n("19:15", 90, 2, [19]),
    n("21:30", 75, 2, [6]), n("21:45", 75, 2, [21]),
  ];
  const t = Date.parse("2026-12-31T19:50:00+01:00");
  const f = (rs = base, hora = "20:00", p = 2, fecha = "2026-12-31", ahora = t) => ofertaNochevieja(mesas, rs, config, fecha, "cena", hora, p, ahora);
  assert.equal(f(), true);
  assert.equal(f([...base, n("20:00", 90, 2, [6])]), true);
  assert.equal(f([...base, n("20:00", 90, 2, [6]), n("20:00", 90, 2, [21])]), false);
  assert.deepEqual([f(base, "20:15"), f(base, "20:00", 3), f(base, "20:00", 2, "2027-01-01"), f(base, "20:00", 2, "2026-12-31", t + 16 * 60_000)], [false, false, false, false]);
});
