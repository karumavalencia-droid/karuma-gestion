import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidEmail } from "@/lib/email/send";
import { deliverReservationReview, reviewProviderConfigured } from "@/lib/reservas/review-delivery";
import { isReservationStaffRequest } from "@/lib/reservas/security";

export async function POST(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await req.json() as { id?: string };
  if (!id) return NextResponse.json({ error: "Falta id de reserva" }, { status: 400 });
  const sb = getSupabaseAdmin();
  if (!sb || !reviewProviderConfigured()) return NextResponse.json({ error: "Correo no configurado" }, { status: 503 });

  const { data: config } = await sb.from("reservas_config").select("google_review_link").eq("id", 1).single();
  const reviewLink = config?.google_review_link?.trim();
  if (!reviewLink) return NextResponse.json({ error: "Configura el enlace de Google Maps" }, { status: 409 });

  const { data: r, error } = await sb.from("reservas")
    .select("id, estado, personas, nombre_reserva, review_email_sent_at, review_email_claimed_at, clientes_reservas(nombre, email)")
    .eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "No se pudo leer la reserva" }, { status: 500 });
  if (!r) return NextResponse.json({ error: "Reserva no encontrada" }, { status: 404 });
  if (r.estado !== "Finalizada" || r.personas <= 0) return NextResponse.json({ error: "La visita aún no está finalizada" }, { status: 409 });
  if (r.review_email_sent_at) return NextResponse.json({ ok: true, alreadySent: true });
  const c = Array.isArray(r.clientes_reservas) ? r.clientes_reservas[0] : r.clientes_reservas;
  const to = c?.email?.trim() ?? "";
  if (!isValidEmail(to)) return NextResponse.json({ error: "Esta reserva no tiene un email válido" }, { status: 409 });

  const result = await deliverReservationReview(sb, { to, nombre: r.nombre_reserva?.trim() || c?.nombre || "", reservaId: r.id, reviewLink });
  if (result.status === "accepted") return NextResponse.json({ ok: true, sentAt: result.sentAt });
  if (result.status === "skipped") return NextResponse.json({ error: "Envío ya iniciado; no se ha enviado otro correo" }, { status: 409 });
  if (result.status === "accepted_unrecorded") return NextResponse.json({ error: "Correo aceptado; registro pendiente. No reintentar." }, { status: 502 });
  return NextResponse.json({ error: "No se pudo completar el envío. No se reintentará automáticamente." }, { status: 502 });
}
