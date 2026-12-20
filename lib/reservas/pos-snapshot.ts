export type TableBill = { table: number; guests: number; opened: string; closed: string | null; ambiguous?: boolean };

// Hora del TPV (HH:MM:SS) en segundos del día de servicio. Las horas 00:00–05:59
// pertenecen a la cena que empezó el día anterior (24:00–29:59).
const AFTER_MIDNIGHT_SEC = 6 * 3600;
export function serviceSeconds(time: string): number {
  const s = Number(time.slice(0, 2)) * 3600 + Number(time.slice(3, 5)) * 60 + Number(time.slice(6, 8));
  return s < AFTER_MIDNIGHT_SEC ? s + 86400 : s;
}

export function summarize(input: unknown) {
  if (!Array.isArray(input) || input.length > 500) throw Error("rows");
  const grouped = new Map<number, TableBill[]>();
  const valid = (time: unknown) => typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time);
  for (const row of input) {
    const { table, guests, opened, closed } = row;
    if (!Number.isInteger(table) || table < 1 || table > 21 ||
      !Number.isInteger(guests) || guests < 1 || guests > 60 || !valid(opened) ||
      (closed !== null && (!valid(closed) || serviceSeconds(closed) < serviceSeconds(opened)))) throw Error("invalid");
    const list = grouped.get(table) ?? [];
    list.push({ table, guests, opened, closed });
    grouped.set(table,list);
  }
  return Array.from(grouped.values(), list => {
    list.sort((a,b) => serviceSeconds(b.opened) - serviceSeconds(a.opened));
    const latest = list[0];
    const latestOpened = serviceSeconds(latest.opened);
    return { ...latest, ambiguous: list.slice(1).some(r =>
      !r.closed || serviceSeconds(r.closed) > latestOpened || serviceSeconds(r.opened) === latestOpened) };
  });
}
