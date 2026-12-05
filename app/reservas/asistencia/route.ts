import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { escapeHtml } from "@/lib/email/send";
import { esAccionAsistencia, esIdReserva, verificarTokenAsistencia } from "@/lib/reservas/asistencia";

export const dynamic = "force-dynamic";

function page(title: string, message: string, status = 200, form = "") {
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
    <title>${escapeHtml(title)} · Karuma</title>
    <body><main style="font-family:system-ui;max-width:38rem;padding:2rem;margin:auto">
      <p>Karuma Sushi &amp; Grill</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p>
      ${form}</main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function badLink() {
  return page("Enlace no válido", "Usa el enlace del último correo o llámanos al +34 676 706 776.", 404);
}

async function cargar(id: string, token: string, action: unknown) {
  if (!esIdReserva(id) || !esAccionAsistencia(action) || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return null;
  const sb = getSupabaseAdmin();
  if (!sb) return null;
  const { data } = await sb.from("reservas")
    .select("id,fecha,hora_inicio,attendance_slot_version").eq("id", id).maybeSingle();
  if (!data || !verificarTokenAsistencia(data, action, token)) return null;
  return { sb, data, action };
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get("id") ?? "";
  const token = q.get("t") ?? "";
  const record = await cargar(id, token, q.get("action"));
  if (!record) return badLink();
  const { action, data } = record;
  const title = action === "confirmar" ? "Confirmar reserva" : "Cancelar reserva";
  // Un escáner de correo puede abrir el enlace. Solo una confirmación humana
  // explícita mediante POST debe confirmar o cancelar la reserva.
  return page(title, `Reserva del ${data.fecha} a las ${data.hora_inicio.slice(0, 5)}. Pulsa el botón para guardar tu respuesta.`, 200,
    `<form action="/reservas/asistencia" method="post">
      <input type="hidden" name="id" value="${escapeHtml(data.id)}">
      <input type="hidden" name="t" value="${escapeHtml(token)}">
      <input type="hidden" name="action" value="${action}">
      <button style="font:inherit;padding:.75em 1.25em" type="submit">${title}</button>
    </form>`);
}

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const record = await cargar(String(form?.get("id") ?? ""), String(form?.get("t") ?? ""), form?.get("action"));
  if (!record) return badLink();
  const { sb, data, action } = record;
  const response = await sb.rpc("responder_reserva_asistencia", {
    p_id: data.id, p_version: data.attendance_slot_version, p_accion: action,
  });
  if (response.error) return page("No se pudo guardar", "Inténtalo de nuevo o llámanos al +34 676 706 776.", 503);
  if (response.data === "confirmada") return page("Asistencia confirmada", "¡Gracias! Te esperamos en Karuma.");
  if (response.data === "cancelada") return page("Reserva cancelada", "Gracias por avisarnos.");
  return page("Reserva no disponible", "El plazo ha terminado o esta reserva ya no admite cambios. Llámanos al +34 676 706 776.", 409);
}
