export type TableBill = { table: number; guests: number; opened: string; closed: string | null; ambiguous?: boolean };

export function summarize(input: unknown) {
  if (!Array.isArray(input) || input.length > 500) throw Error("rows");
  const grouped = new Map<number, TableBill[]>();
  const valid = (time: unknown) => typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(time);
  for (const row of input) {
    const { table, guests, opened, closed } = row;
    if (!Number.isInteger(table) || table < 1 || table > 21 ||
      !Number.isInteger(guests) || guests < 1 || guests > 60 || !valid(opened) ||
      (closed !== null && (!valid(closed) || closed < opened))) throw Error("invalid");
    const list = grouped.get(table) ?? [];
    list.push({ table, guests, opened, closed });
    grouped.set(table,list);
  }
  return Array.from(grouped.values(), list => {
    list.sort((a,b) => b.opened.localeCompare(a.opened));
    const latest = list[0];
    return { ...latest, ambiguous: list.slice(1).some(r => !r.closed || r.closed > latest.opened || r.opened === latest.opened) };
  });
}
