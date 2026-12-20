// Restaurant calendar dates must not change at UTC midnight.
export function restaurantDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Día de servicio: hasta las 05:59 (hora de Madrid) seguimos en la cena del día anterior
// (los últimos clientes pagan después de medianoche). Se calcula con la hora local,
// no restando horas transcurridas, para no desfasarse en los cambios de horario.
export const SERVICE_DAY_ROLLOVER_HOURS = 6;
const madridParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
});
export function serviceDate(now = new Date()): string {
  const part = (type: string) => Number(madridParts.formatToParts(now).find((p) => p.type === type)?.value);
  const [y, m, d, h] = [part("year"), part("month"), part("day"), part("hour")];
  const day = new Date(Date.UTC(y, m - 1, d - (h < SERVICE_DAY_ROLLOVER_HOURS ? 1 : 0)));
  return day.toISOString().slice(0, 10);
}
