export type ReservaMutationResult = { ok: true } | { ok: false; error: string };

export async function postReservaMutation(
  url: string,
  body: Record<string, unknown>,
  fallbackError = "No se pudo sincronizar la reserva.",
): Promise<ReservaMutationResult> {
  try {
    const response = await fetchStaffReservation(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!response.ok || json.ok === false) {
      return { ok: false, error: json.error ?? fallbackError };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: fallbackError };
  }
}

/** One explicit staff confirmation per server-detected table conflict. */
export async function fetchStaffReservation(url: string, init: RequestInit): Promise<Response> {
  const response = await submitWithConflict(url, init);
  if (response.ok && url === "/api/reservas/crear") {
    const result = await response.clone().json().catch(()=>null);
    if (result?.ok && result.discoverySaved === false) {
      window.alert("Reserva creada. No se guardó el origen. Revisa la reserva antes de corregirlo.");
    }
  }
  return response;
}

async function submitWithConflict(url:string,init:RequestInit) {
  const initial = await fetch(url, init);
  if (initial.status !== 409 || typeof init.body !== "string") return initial;
  const result = await initial.clone().json().catch(() => null) as { requiereConfirmacion?: boolean; error?: string } | null;
  if (!result?.requiereConfirmacion || !window.confirm(`${result.error ?? "Conflicto de mesas"}\n\n¿Continuar sin modificar las otras reservas?`)) return initial;
  return fetch(url, {
    ...init,
    body: JSON.stringify({ ...JSON.parse(init.body), confirmarConflicto: true }),
  });
}
