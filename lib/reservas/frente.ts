// Reglas de «Frente»: qué toca hacer ahora con cada grupo. Sin acceso a datos, para poder probarlas.
import { groups, minutes, plan, type Board, type Booking } from "@/lib/reservas/dispatch";

export type Extra = { phone?: string; notes?: string; confirmed?: boolean };
export type FrenteBoard = Board & { extras: Record<string, Extra> };
export type Mesa = ReturnType<typeof plan>["cards"][number];

/** Minutos de retraso a partir de los que se pregunta «¿ha venido?». */
export const LATE_MIN = 20;
/** Minutos por encima de lo previsto a partir de los que se pregunta «¿se fue?». */
export const OVERDUE_MIN = 15;
/** Antelación con la que se avisa de que la mesa asignada no va a estar libre. */
export const TABLE_CHECK_MIN = 60;

export const isSeated = (r: Booking) => r.state === "Sentado" || r.state === "WalkIn";

/** Mesas (o uniones) donde cabe el grupo sin pisar a nadie entre `from` y `from + duration`. La mejor, primero. */
export function freeTables(b: Board, n: number, from: number, duration: number, exceptId?: string): number[][] {
  const p = plan({ ...b, queue: [], bookings: b.bookings.filter((r) => r.id !== exceptId) }, n);
  const card = new Map(p.cards.map((c) => [c.id, c]));
  return groups(b.tables)
    .map((g) => g.map((t) => card.get(t.id)!))
    .filter((g) => {
      const seats = g.reduce((v, t) => v + t.cap, 0);
      if (seats < n || g.some((t) => seats - t.cap >= n)) return false;
      if (g.some((t) => t.conflict || (from <= p.now && (t.current || (t.bill && !t.bill.closed))))) return false;
      return !g.some((t) => t.spans.some((s) => s.from < from + duration && s.to > from));
    })
    .sort((a, c) => a.length - c.length || a.reduce((v, t) => v + t.cap, 0) - c.reduce((v, t) => v + t.cap, 0) || a[0].id - c[0].id)
    .map((g) => g.map((t) => t.id).sort((x, y) => x - y));
}

export type TableIssue = { kind: "none" | "busy"; by?: Booking; until?: number; better?: number[] };

/** ¿La mesa asignada estará libre a su hora? Si no, propone otra. */
export function tableIssue(b: Board, r: Booking, cards: Mesa[], now: number): TableIssue | null {
  if (isSeated(r) || r.block) return null;
  const at = Math.max(now, minutes(r.time));
  if (!r.ids.length) return { kind: "none", better: freeTables(b, r.n, at, r.duration, r.id)[0] };
  if (minutes(r.time) - now > TABLE_CHECK_MIN) return null;
  const blocking = cards.find((c) => r.ids.includes(c.id) && c.current && c.current.id !== r.id && c.predicted > at);
  if (!blocking) return null;
  return { kind: "busy", by: blocking.current, until: blocking.predicted, better: freeTables(b, r.n, at, r.duration, r.id)[0] };
}

export type Review =
  | { kind: "late"; booking: Booking; minutes: number }
  | { kind: "overdue"; booking: Booking; minutes: number }
  | { kind: "paid"; booking: Booking; minutes: number };

export type FrenteView = {
  now: number;
  cards: Mesa[];
  review: Review[];
  arriving: { booking: Booking; issue: TableIssue | null }[];
  seated: { booking: Booking; since: number; until: number }[];
  waiting: ReturnType<typeof plan>["waiting"];
};

export function frenteView(b: Board): FrenteView {
  const p = plan(b, 2);
  const review: Review[] = [];
  const arriving: FrenteView["arriving"] = [];
  const seated: FrenteView["seated"] = [];
  for (const r of b.bookings) {
    if (r.block) continue;
    if (!isSeated(r)) {
      const late = p.now - minutes(r.time);
      if (r.state === "Confirmada" && late >= LATE_MIN) review.push({ kind: "late", booking: r, minutes: late });
      else arriving.push({ booking: r, issue: tableIssue(b, r, p.cards, p.now) });
      continue;
    }
    const card = p.cards.find((c) => r.ids.includes(c.id) && c.current?.id === r.id);
    const since = card ? card.seated : minutes(r.time);
    const until = since + r.duration;
    if (card?.source.startsWith("Cierre TPV")) review.push({ kind: "paid", booking: r, minutes: Math.max(0, p.now - (card.end - 5)) });
    else if (p.now - until >= OVERDUE_MIN && !(r.stage && r.stage !== "normal")) review.push({ kind: "overdue", booking: r, minutes: p.now - since });
    else seated.push({ booking: r, since, until: card?.predicted || until });
  }
  const order = { paid: 0, late: 1, overdue: 2 };
  review.sort((a, c) => order[a.kind] - order[c.kind] || c.minutes - a.minutes);
  arriving.sort((a, c) => minutes(a.booking.time) - minutes(c.booking.time));
  seated.sort((a, c) => a.until - c.until);
  return { now: p.now, cards: p.cards, review, arriving, seated, waiting: p.waiting };
}
