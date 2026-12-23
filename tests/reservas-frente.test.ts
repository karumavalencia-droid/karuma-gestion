import test from "node:test";
import assert from "node:assert/strict";
import { demoApi } from "../lib/reservas/frente-demo";
import { freeTables, frenteView, type FrenteBoard } from "../lib/reservas/frente";
import { isReservationStaffPath, isPublicReservationApiRequest } from "../lib/reservas/security";

const load = async (api = demoApi()) => { const r = await api.load("cena", ""); assert.ok("board" in r); return r.board; };
const byName = (b: FrenteBoard, n: string) => b.bookings.find((r) => r.name === n)!;

test("Frente y su API son solo para personal", () => {
  assert.equal(isReservationStaffPath("/dashboard/frente"), true);
  assert.equal(isReservationStaffPath("/api/reservas/frente"), true);
  assert.equal(isPublicReservationApiRequest("/api/reservas/frente", "GET"), false);
});

test("pregunta por retrasos, mesas pasadas de tiempo y mesas pagadas; cada grupo sale una sola vez", async () => {
  const b = await load();
  const v = frenteView(b);
  const kind = (n: string) => v.review.find((x) => x.booking.name === n)?.kind;
  assert.equal(kind("Elena V."), "late");
  assert.equal(kind("Lucía P."), "overdue");
  assert.equal(kind("Familia Gil"), "paid");
  const all = [...v.review.map((x) => x.booking.id), ...v.arriving.map((x) => x.booking.id), ...v.seated.map((x) => x.booking.id)];
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, b.bookings.length);
});

test("avisa si la mesa asignada no estará libre y propone otra válida", async () => {
  const b = await load();
  const v = frenteView(b);
  const pablo = v.arriving.find((x) => x.booking.name === "Pablo T.")!;
  assert.equal(pablo.issue?.kind, "busy");
  assert.ok(pablo.issue?.better && !pablo.issue.better.includes(5));
  const sofia = v.arriving.find((x) => x.booking.name === "Sofía B.")!;
  assert.equal(sofia.issue?.kind, "none");
  const seats = sofia.issue!.better!.reduce((s, id) => s + b.tables.find((t) => t.id === id)!.cap, 0);
  assert.ok(seats >= 6);
});

test("las mesas propuestas no pisan otras reservas ni mesas ocupadas", async () => {
  const b = await load();
  const v = frenteView(b);
  for (const n of [1, 2, 4, 6]) for (const ids of freeTables(b, n, v.now, 90))
    for (const id of ids) {
      const c = v.cards.find((x) => x.id === id)!;
      assert.equal(c.current, undefined);
      assert.ok(!c.spans.some((s) => s.from < v.now + 90 && s.to > v.now));
    }
});

test("sentar en una mesa ocupada da conflicto; al liberarla, funciona", async () => {
  const api = demoApi();
  const b = await load(api);
  const pablo = byName(b, "Pablo T.");
  const first = await api.seat(pablo.id, [5]);
  assert.equal(!first.ok && first.conflict, true);
  await api.finish(b.bookings.find((r) => r.ids.includes(5) && r.state === "WalkIn")!.id);
  assert.deepEqual(await api.seat(pablo.id, [5]), { ok: true });
});
