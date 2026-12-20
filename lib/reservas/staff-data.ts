// Lecturas de datos de clientes para el personal. Pasan por la API (sesión de staff
// + service role) en lugar de leer las tablas con la clave pública del navegador.

export type ReservaConCliente = Record<string, unknown> & {
  clientes_reservas: { nombre: string | null; telefono: string | null; email: string | null } | null;
};

/** Reservas de un día con el cliente embebido, igual que `select("*, clientes_reservas(nombre, telefono, email)")`. */
export async function fetchReservasDelDia(fecha: string): Promise<ReservaConCliente[] | null> {
  const res = await fetch("/api/reservas/dia?fecha=" + encodeURIComponent(fecha), { cache: "no-store" });
  if (!res.ok) return null;
  const body = (await res.json()) as { reservas?: ReservaConCliente[] };
  return Array.isArray(body.reservas) ? body.reservas : null;
}
