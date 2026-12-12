import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidEmail } from "@/lib/email/send";
import { deliverReservationReview, reviewProviderConfigured } from "@/lib/reservas/review-delivery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Cliente = { nombre?: string | null; email?: string | null };
type Reserva = { id: string; nombre_reserva: string | null; clientes_reservas: Cliente | Cliente[] | null };

function ayerEnMadrid() {
  const local = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid",
    year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const day = new Date(`${local}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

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
  const targetDate = url.searchParams.get("date") || ayerEnMadrid();
  const dryRun = url.searchParams.get("dryRun") === "1";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });

  const { data: config, error: configError } = await sb.from("reservas_config")
    .select("google_review_link").eq("id", 1).single();
  const reviewLink = config?.google_review_link?.trim();
  if (configError || !reviewLink) return NextResponse.json({ success: false, configured: false }, { status: 503 });

  const { data, error } = await sb.from("reservas")
    .select("id, nombre_reserva, clientes_reservas!inner(nombre, email)")
    .eq("fecha", targetDate).eq("estado", "Finalizada").gt("personas", 0)
    .is("review_email_sent_at", null).is("review_email_claimed_at", null)
    .not("clientes_reservas.email", "is", null).order("id").limit(250);
  if (error) return NextResponse.json({ success: false, error: "No se pudieron leer reservas" }, { status: 500 });

  const rows = ((data ?? []) as Reserva[]).flatMap((r) => {
    const cliente = Array.isArray(r.clientes_reservas) ? r.clientes_reservas[0] : r.clientes_reservas;
    const to = cliente?.email?.trim() ?? "";
    return isValidEmail(to) ? [{ to, nombre: r.nombre_reserva?.trim() || cliente?.nombre || "",
      reservaId: r.id, reviewLink }] : [];
  });
  const summary = { success: true, date: targetDate, candidates: rows.length, sent: 0, failed: 0, unrecorded: 0 };
  if (dryRun) return NextResponse.json({ ...summary, dryRun: true });
  for (let i = 0; i < rows.length; i += 5) {
    for (const result of await Promise.all(rows.slice(i, i + 5).map((r) => deliverReservationReview(sb, r)))) {
      if (result.status === "accepted") summary.sent++;
      if (result.status === "accepted_unrecorded") { summary.sent++; summary.unrecorded++; }
      if (result.status === "failed") summary.failed++;
    }
  }
  summary.success = summary.failed === 0 && summary.unrecorded === 0;
  return NextResponse.json(summary, { status: summary.success ? 200 : 502 });
}
