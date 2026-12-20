import assert from "node:assert/strict";
import test from "node:test";
import { hh, minutes, plan, type Board } from "../lib/reservas/dispatch";
import { summarize } from "../lib/reservas/pos-snapshot";
import { serviceDate } from "../lib/reservas/view-time";

test("una cuenta cerrada después de medianoche es válida", () => {
  const [bill] = summarize([{ table: 5, guests: 4, opened: "22:30:00", closed: "00:05:00" }]);
  assert.equal(bill.closed, "00:05:00");
  assert.equal(bill.ambiguous, false);
});

test("sigue rechazando un cierre anterior a la apertura dentro del mismo turno", () => {
  assert.throws(() => summarize([{ table: 5, guests: 2, opened: "21:00:00", closed: "20:30:00" }]));
});

test("la cuenta abierta tras medianoche es la más reciente de la mesa", () => {
  const [bill] = summarize([
    { table: 3, guests: 2, opened: "22:00:00", closed: "23:40:00" },
    { table: 3, guests: 2, opened: "00:15:00", closed: null },
  ]);
  assert.equal(bill.opened, "00:15:00");
  assert.equal(bill.ambiguous, false);
});

test("las horas de madrugada se cuentan como continuación de la cena", () => {
  assert.equal(minutes("00:10:00"), 24 * 60 + 10);
  assert.ok(minutes("00:10:00") > minutes("23:30:00"));
  assert.equal(minutes("13:00:00"), 13 * 60);
  assert.equal(hh(24 * 60 + 10), "00:10");
});

test("el día de servicio no cambia a medianoche", () => {
  // 00:30 en Madrid (invierno, UTC+1) del 21 de diciembre sigue siendo la cena del 20.
  assert.equal(serviceDate(new Date("2026-12-20T23:30:00Z")), "2026-12-20");
  assert.equal(serviceDate(new Date("2026-12-21T05:30:00Z")), "2026-12-21");
});

test("el plano de las 00:08 usa el cierre del TPV de las 00:05", () => {
  const board: Board = {
    service: "cena", day: "2026-12-20", now: "2026-12-20T23:08:00Z", version: "v", closed: false,
    start: "19:00", last: "22:15", durations: [75, 90, 105],
    tables: [{ id: 5, cap: 4, near: [] }],
    bookings: [{ id: "a", name: "Mesa", time: "22:30:00", n: 4, ids: [5], state: "Sentado", duration: 90,
      seated: "2026-12-20T21:30:00Z", stage: null, marked: null, block: false }],
    queue: [],
    pos: { captured: "2026-12-20T23:07:30Z", bills: [{ table: 5, guests: 4, opened: "22:31:00", closed: "00:05:00" }] },
  };
  const card = plan(board, 2).cards[0];
  assert.equal(card.source, "Cierre TPV · verificar");
  assert.equal(card.predicted, 24 * 60 + 10);
  assert.equal(card.due, false);
});
