// Restaurant calendar dates must not change at UTC midnight.
export function restaurantDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Día de servicio: hasta las 05:59 seguimos en la cena del día anterior
// (los últimos clientes pagan después de medianoche).
export const SERVICE_DAY_ROLLOVER_HOURS = 6;
export function serviceDate(now = new Date()): string {
  return restaurantDate(new Date(now.getTime() - SERVICE_DAY_ROLLOVER_HOURS * 3600_000));
}
