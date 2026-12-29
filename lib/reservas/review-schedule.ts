/**
 * Horas de espera antes de pedir la reseña, según la hora de Madrid.
 * De 11 a 23 h: 3 h después de finalizar o 5 h después de sentarse.
 * De 23 a 24 h: se adelanta lo pendiente de la noche (mesa finalizada, o
 * sentada hace hora y media). De 0 a 11 h no se envía; sale a las 11.
 */
export function esperaResena(ahora: Date): { finalizada: number; sentada: number } | null {
  const hora = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23",
  }).format(ahora));
  if (hora < 11) return null;
  return hora === 23 ? { finalizada: 0, sentada: 1.5 } : { finalizada: 3, sentada: 5 };
}
