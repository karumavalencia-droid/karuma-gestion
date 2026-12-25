// Turno inventado para probar «Frente» sin tocar la base de datos. Nombres y teléfonos ficticios.
import { minutes, hh, clock, type Booking } from "@/lib/reservas/dispatch";
import type { Extra, FrenteBoard } from "@/lib/reservas/frente";
import type { FrenteApi, Result } from "@/lib/reservas/frente-api";
import { isSeated } from "@/lib/reservas/frente";

const DAY = "2027-01-16";
const START = Date.parse(`${DAY}T20:40:00+01:00`);
const at = (h: string) => new Date(Date.parse(`${DAY}T${h}:00+01:00`)).toISOString();
const dur = (n: number) => (n <= 2 ? 75 : n <= 4 ? 90 : 105);
const CAP: Record<number, number> = { 7: 4, 13: 4, 14: 4, 15: 4, 16: 4, 17: 4, 20: 4 };
const NEAR: Record<number, number[]> = { 1: [2], 2: [1, 3], 3: [2, 4], 4: [3, 5], 5: [4, 6], 6: [5, 7], 7: [6], 8: [9], 9: [8, 10], 10: [9, 11], 11: [10], 12: [13], 13: [12], 17: [18], 18: [17, 19], 19: [18, 20], 20: [19] };

export function demoApi(): FrenteApi {
  const opened = Date.now();
  const now = () => new Date(START + Date.now() - opened).toISOString();
  let seq = 0;
  let rev = 1;
  const mk = (name: string, time: string, n: number, ids: number[], seated?: string, walkin = false): Booking => ({
    id: `d${++seq}`, name, time: `${time}:00`, n, ids, state: seated ? (walkin ? "WalkIn" : "Sentado") : "Confirmada",
    duration: dur(n), seated: seated ? at(seated) : null, stage: null, marked: null, block: false,
  });
  let bookings: Booking[] = [
    mk("Lucía P.", "19:00", 2, [1], "19:02"), mk("Walk-In", "19:05", 2, [5], "19:05", true),
    mk("Marcos R.", "19:15", 4, [7], "19:18"), mk("Familia Gil", "19:30", 4, [13], "19:33"),
    mk("Walk-In", "19:50", 2, [9], "19:50", true), mk("Irene S.", "20:00", 2, [18], "20:04"),
    mk("Carlos M.", "20:15", 4, [15], "20:16"), mk("Elena V.", "20:15", 2, [3]),
    mk("Pablo T.", "20:45", 2, [5]), mk("Nuria F.", "20:45", 4, [16]), mk("Andrés L.", "21:00", 3, [7]),
    mk("Sofía B.", "21:15", 6, []), mk("Jorge H.", "21:30", 2, [10]), mk("Clara D.", "21:45", 4, [14]),
  ];
  const extras: Record<string, Extra> = {
    d8: { phone: "600 000 008" }, d9: { phone: "600 000 009", confirmed: true }, d10: { phone: "600 000 010", notes: "Cumpleaños" },
    d11: { phone: "600 000 011", confirmed: true }, d12: { phone: "600 000 012", notes: "Alergia al marisco" }, d13: { phone: "600 000 013" }, d14: { phone: "600 000 014" },
  };
  let queue: FrenteBoard["queue"] = [];
  const done = (): Result => { rev++; return { ok: true }; };
  const wait = () => new Promise((r) => setTimeout(r, 250));
  const busy = (ids: number[], id?: string) => bookings.some((r) => r.id !== id && isSeated(r) && r.ids.some((x) => ids.includes(x)));
  const CONFLICT: Result = { ok: false, conflict: true, error: "La mesa sigue ocupada." };
  const patch = (id: string, change: Partial<Booking>) => { bookings = bookings.map((r) => (r.id === id ? { ...r, ...change } : r)); return done(); };
  const gone = new Map<string, Booking>();
  const back = (id: string, change: Partial<Booking>, force = false) => {
    const r = bookings.find((x) => x.id === id) ?? gone.get(id);
    if (!r) return { ok: false, error: "Ya no se puede deshacer." } as Result;
    if (!force && change.state !== "Confirmada" && busy(r.ids, id)) return CONFLICT;
    bookings = [...bookings.filter((x) => x.id !== id), { ...r, ...change }].sort((a, b) => minutes(a.time) - minutes(b.time));
    return done();
  };
  const drop = (id: string) => { const r = bookings.find((x) => x.id === id); if (r) gone.set(id, r); bookings = bookings.filter((r) => r.id !== id); return done(); };

  return {
    async load(service, tag) {
      const key = `${service}-${rev}`;
      if (tag === key) return { same: true, now: now() };
      const cena = service === "cena";
      const captured = new Date(Date.parse(now()) - 20000).toISOString();
      return { tag: key, board: {
        service, day: DAY, now: now(), version: key, closed: false, start: cena ? "19:00" : "13:00", last: cena ? "22:15" : "15:30",
        durations: [75, 90, 105], tables: Array.from({ length: 21 }, (_, i) => ({ id: i + 1, cap: CAP[i + 1] ?? 2, near: NEAR[i + 1] ?? [] })),
        bookings: cena ? bookings : [], queue: cena ? queue : [], extras,
        pos: cena ? { captured, bills: [{ table: 13, guests: 4, opened: "19:34:00", closed: "20:37:00" }] } : null,
      } };
    },
    async seat(id, ids, force) { await wait(); if (busy(ids, id) && !force) return CONFLICT; return patch(id, { ids, state: "Sentado", seated: now() }); },
    async move(id, ids, force) {
      await wait();
      const me = bookings.find((r) => r.id === id)!;
      const from = isSeated(me) ? clock(now()) : minutes(me.time);
      if (!force && bookings.some((r) => r.id !== id && isSeated(r) && r.ids.some((x) => ids.includes(x)) && clock(r.seated!) + r.duration > from)) return CONFLICT; return patch(id, { ids }); },
    async finish(id) { await wait(); return drop(id); },
    async noShow(id) { await wait(); return drop(id); },
    async unseat(id, state) { await wait(); return back(id, { state: state === "EnEspera" ? state : "Confirmada", seated: null }, true); },
    async reopen(id, _state, force) { await wait(); return back(id, {}, force); },
    async edit(id, c) { await wait(); return patch(id, { ...(c.hora ? { time: `${c.hora}:00` } : {}), ...(c.personas ? { n: c.personas, duration: c.duracionMin ?? dur(c.personas) } : {}) }); },
    async block(_s, _d, from, ids) { await wait(); bookings = [...bookings, { ...mk("Bloqueo mesa", from, 0, ids), duration: 90, block: true }]; return done(); },
    async reseat(id, state, ids, seated) { await wait(); return patch(id, { state, ids, seated }); },
    async dropWalkIn(id) { await wait(); return drop(id); },
    async walkIn(_s, n, ids, waitingId, forceAt) {
      await wait();
      if (!forceAt && busy(ids)) return CONFLICT;
      const q = queue.find((x) => x.id === waitingId);
      queue = queue.filter((x) => x.id !== waitingId);
      const t = hh(clock(now()));
      bookings = [...bookings, { ...mk(q?.name ?? "Walk-In", t, n, ids, "00:00", true), seated: now() }].sort((a, b) => minutes(a.time) - minutes(b.time));
      return done();
    },
    async queueAdd(_s, _d, n, name, phone) { await wait(); queue = [...queue, { id: `q${++seq}`, name, phone, n, created: now(), called: null, arrived: null, source: "staff" }]; return done(); },
    async queueRemove(_s, id) { await wait(); queue = queue.filter((x) => x.id !== id); return done(); },
  };
}
