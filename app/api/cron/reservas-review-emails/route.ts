import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidEmail } from "@/lib/email/send";
import { deliverReservationReview, reviewProviderConfigured } from "@/lib/reservas/review-delivery";
import { esperaResena } from "@/lib/reservas/review-schedule";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Cliente = { nombre?: string | null; email?: string | null };
type Reserva = { id: string; nombre_reserva: string | null; clientes_reservas: Cliente | Cliente[] | null };


export async function GET(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sb = getSupabaseAdmin();
  if (!sb) return NextResponse.json({ success: false, configured: false }, { status: 503 });
  const auth = await sb.rpc("validar_cron_reservas_review", { p_token: token });
  if (auth.error) return NextResponse.json({ success: false, configured: false }, { status: 503 });
  if (auth.data !== true) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!reviewProviderConfigured()) return NextResponse.json({ success: false, configured: false }, { status: 503 });
  const url = new URL(request.url);
  const targetDate = url.searchParams.get("date");
  const dryRun = url.searchParams.get("dryRun") === "1";
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });

  const { data: config, error: configError } = await sb.from("reservas_config")
    .select("google_review_link").eq("id", 1).single();
  const reviewLink = config?.google_review_link?.trim();
  if (configError || !reviewLink) return NextResponse.json({ success: false, configured: false }, { status: 503 });

  // La sala no siempre pulsa "Finalizar": una mesa que sigue en "Sentado"
  // la recibe igualmente, contando desde que se sentó. Con ?date= (reenvío
  // manual) no se aplica el horario de envío.
  const now = Date.now();
  const espera = esperaResena(new Date(now)) ?? (targetDate ? { finalizada: 3, sentada: 5 } : null);
  if (!espera) return NextResponse.json({ success: true, quietHours: true, sent: 0 });
  const pendientes = (estado: "Finalizada" | "Sentado", campo: "finished_at" | "seated_at", horas: number) => {
    const query = sb.from("reservas")
      .select("id, nombre_reserva, clientes_reservas!inner(nombre, email)")
      .lte(campo, new Date(now - horas * 3600000).toISOString())
      .eq("estado", estado).gt("personas", 0)
      .is("review_email_sent_at", null).is("review_email_claimed_at", null)
      .not("clientes_reservas.email", "is", null);
    return (targetDate ? query.eq("fecha", targetDate)
      : query.gte(campo, new Date(now - (horas + 21) * 3600000).toISOString()))
      .order(campo).limit(250);
  };
  const [finalizadas, sentadas] = await Promise.all([
    pendientes("Finalizada", "finished_at", espera.finalizada),
    pendientes("Sentado", "seated_at", espera.sentada),
  ]);
  if (finalizadas.error || sentadas.error) {
    return NextResponse.json({ success: false, error: "No se pudieron leer reservas" }, { status: 500 });
  }
  const data = [...(finalizadas.data ?? []), ...(sentadas.data ?? [])];

  const rows = (data as Reserva[]).flatMap((r) => {
    const cliente = Array.isArray(r.clientes_reservas) ? r.clientes_reservas[0] : r.clientes_reservas;
    const to = cliente?.email?.trim() ?? "";
    return isValidEmail(to) ? [{ to, nombre: r.nombre_reserva?.trim() || cliente?.nombre || "",
      reservaId: r.id, reviewLink }] : [];
  });
  const summary = { success: true, date: targetDate, delayMinutes: espera.finalizada * 60, candidates: rows.length, sent: 0, failed: 0, unrecorded: 0 };
  if (dryRun) return NextResponse.json({ ...summary, dryRun: true });
  for (let i = 0; i < rows.length; i += 5) {
    // Resend limita las peticiones por segundo y un envío fallido no se repite.
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    for (const result of await Promise.all(rows.slice(i, i + 5).map((r) => deliverReservationReview(sb, r)))) {
      if (result.status === "accepted") summary.sent++;
      if (result.status === "accepted_unrecorded") { summary.sent++; summary.unrecorded++; }
      if (result.status === "failed") summary.failed++;
    }
  }
  summary.success = summary.failed === 0 && summary.unrecorded === 0;
  return NextResponse.json(summary, { status: summary.success ? 200 : 502 });
}
