import { esFestivo, esTarifaEspecial } from "@/lib/reservas/festivos";

export const PRECIO_FIN_DE_SEMANA = "26,50 €";

// Precio acordado para estas dos comidas de 2026; no se repite en años futuros.
export function esComidaEspecial2026(fecha: string): boolean {
  return fecha === "2026-12-24" || fecha === "2026-12-31";
}

// Precio del buffet por persona según día y hora (regla de Karuma):
// Mediodía de lunes a viernes (13:00–17:00) → 19,90 €. Noche de lunes a jueves → 24,90 €.
// Viernes noche, sábado, domingo y festivos (nacionales, autonómicos y locales de València) → 26,50 €.
// Nochebuena y Nochevieja (cena), Navidad y Año Nuevo (todo el día) → 29,90 €.
export function precioBuffetCentimos(fecha: string, hora: string, festivoAdicional = false): number {
  if (!fecha || !hora) return 2490;
  const dow = new Date(fecha + "T12:00:00").getDay(); // 0=Dom … 6=Sáb
  const [h, m] = hora.split(":").map(Number);
  const mediodia = h * 60 + m < 17 * 60;
  if (esTarifaEspecial(fecha, mediodia)) return 2990;
  if (mediodia && esComidaEspecial2026(fecha)) return 2490;
  if (dow === 0 || dow === 6 || (dow === 5 && !mediodia) || esFestivo(fecha) || festivoAdicional) return 2650;
  return mediodia ? 1990 : 2490;
}

export function precioBuffet(fecha: string, hora: string): string {
  return (precioBuffetCentimos(fecha, hora) / 100).toFixed(2).replace(".", ",") + " €";
}
