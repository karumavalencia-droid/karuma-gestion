import test from "node:test";
import assert from "node:assert/strict";
import { reservaDentroDeHorario } from "../lib/reservas/horario-publico";
import { precioBuffet, precioBuffetCentimos } from "../lib/reservas/precio";
import type { ReservasConfig } from "../lib/reservas/types";

const config = {
  comida_inicio: "13:00:00",
  comida_fin: "15:30:00",
  cena_inicio: "19:00:00",
  cena_fin: "22:15:00",
} as ReservasConfig;

test("lunch last seating is 15:30 for every party duration", () => {
  assert.equal(reservaDentroDeHorario("15:30", "comida", 90, config), true);
  assert.equal(reservaDentroDeHorario("15:45", "comida", 90, config), false);
  assert.equal(reservaDentroDeHorario("15:15", "comida", 120, config), true);
  assert.equal(reservaDentroDeHorario("15:30", "comida", 120, config), true);
  assert.equal(reservaDentroDeHorario("15:30", "comida", 150, config), true);
  assert.equal(reservaDentroDeHorario("15:45", "comida", 150, config), false);
  assert.equal(reservaDentroDeHorario("15:00", "comida", 120, config), true);
  assert.equal(reservaDentroDeHorario("14:30", "comida", 150, config), true);
});

test("dinner starts at 19:00 and last pass is 22:15", () => {
  assert.equal(reservaDentroDeHorario("18:45", "cena", 90, config), false);
  assert.equal(reservaDentroDeHorario("19:00", "cena", 90, config), true);
  assert.equal(reservaDentroDeHorario("22:00", "cena", 90, config), true);
  assert.equal(reservaDentroDeHorario("22:00", "cena", 120, config), true);
  assert.equal(reservaDentroDeHorario("22:00", "cena", 150, config), true);
  assert.equal(reservaDentroDeHorario("22:15", "cena", 90, config), true);
  assert.equal(reservaDentroDeHorario("22:30", "cena", 90, config), false);
});


test("group and public booking rates agree, with special services overriding a holiday checkbox", () => {
  const cases = [
    ["2026-12-24", "13:00", 2490], ["2026-12-24", "19:00", 2990],
    ["2026-12-25", "13:00", 2990], ["2026-12-25", "19:00", 2990],
    ["2026-12-31", "13:00", 2490], ["2026-12-31", "19:00", 2990],
    ["2027-01-01", "13:00", 2990], ["2027-01-01", "19:00", 2990],
    ["2026-12-16", "13:00", 1990], ["2026-12-16", "19:00", 2490],
    ["2026-12-18", "19:00", 2650], ["2026-12-19", "13:00", 2650],
    ["2027-01-06", "13:00", 2650], ["2027-12-24", "13:00", 1990], ["2027-12-31", "13:00", 1990],
  ] as const;
  for (const [date, hour, cents] of cases) {
    assert.equal(precioBuffetCentimos(date, hour), cents, date + " " + hour);
    assert.equal(precioBuffet(date, hour), (cents / 100).toFixed(2).replace(".", ",") + " €");
    if (cents === 2990) assert.equal(precioBuffetCentimos(date, hour, true), cents);
  }
  assert.equal(precioBuffetCentimos("2026-12-16", "13:00", true), 2650);
  assert.equal(precioBuffetCentimos("2026-12-24", "15:30", true), 2490);
  assert.equal(precioBuffetCentimos("2026-12-31", "15:30", true), 2490);
});
