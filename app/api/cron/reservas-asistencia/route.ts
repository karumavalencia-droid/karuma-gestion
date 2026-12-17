import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { madridNow, tocaEnviar, tokenAsistencia, type Asistencia, type Cita } from "@/lib/reservas/asistencia";
import { isTableBlockReservation } from "@/lib/reservas/helpers";
import { gmailConfigurado, sendReservationAttendanceEmail } from "@/lib/reservas/email";
import { isValidEmail } from "@/lib/email/send";
import { baseUrlPublica } from "@/lib/reservas/cliente-token";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Cliente = { nombre?: string | null; email?: string | null };
type Candidata = Cita & {
  personas: number;
  notas: string | null;
  nombre_reserva: string | null;
  clientes_reservas: Cliente | Cliente[] | null;
};

function autorizadoPorVercel(token: string): boolean {
  const secret = process.env.CRON_SECRET;
  const a = Buffer.from(token);
  const b = Buffer.from(secret ?? "");
  return Boolean(secret && a.length === b.length && timingSafeEqual(a, b));
}

export async function GET(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer (\S{16,256})$/)?.[1];
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sb = getSupabaseAdmin();
  if (!sb) return NextResponse.json({ error: "Supabase no configurado" }, { status: 503 });
  if (!autorizadoPorVercel(token)) {
    if (!/^[a-f0-9]{64}$/.test(token)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const check = await sb.rpc("validar_cron_reservas_asistencia", { p_token: token });
    if (check.error) return NextResponse.json({ error: "No se pudo validar el cron" }, { status: 503 });
    if (check.data !== true) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const gmail = gmailConfigurado();
  const resend = Boolean(process.env.RESEND_API_KEY?.trim() &&
    (process.env.RESERVAS_EMAIL_FROM?.trim() || process.env.FACTURAS_EMAIL_FROM?.trim()));
  const provider = gmail ? "gmail" : resend ? "resend" : null;
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  if (!provider) return NextResponse.json({ ok: false, dryRun, error: "Proveedor de correo no configurado" }, { status: 503 });

  const ahora = madridNow();
  if (!ahora.finDeSemana || ahora.minutos < 17 * 60 || ahora.minutos > 22 * 60) {
    return NextResponse.json({ ok: true, dryRun, provider, candidates: 0, sent: 0 });
  }

  const { data, error } = await sb.from("reservas")
    .select("id,fecha,hora_inicio,personas,notas,nombre_reserva,attendance_slot_version,clientes_reservas(nombre,email)")
    .eq("fecha", ahora.fecha).eq("servicio", "cena").in("estado", ["Confirmada", "EnEspera"])
    .is("attendance_confirmed_at", null).gt("personas", 0).order("hora_inicio").order("id").limit(1000);
  if (error) return NextResponse.json({ error: "No se pudieron leer reservas" }, { status: 503 });

  const candidatas = ((data ?? []) as unknown as Candidata[]).filter((r) =>
    !isTableBlockReservation(r) && tocaEnviar(r, ahora));
  if (dryRun) return NextResponse.json({ ok: true, dryRun, provider, candidates: candidatas.length, sent: 0 });

  let sent = 0;
  let failed = 0;
  let omitted = 0;
  async function enviar(r: Candidata) {
    const cliente = Array.isArray(r.clientes_reservas) ? r.clientes_reservas[0] : r.clientes_reservas;
    const to = cliente?.email?.trim() ?? "";
    if (!isValidEmail(to)) { omitted++; return; }

    const enlace = (action: Asistencia) => {
      const t = tokenAsistencia(r, action);
      return t ? `${baseUrlPublica()}/reservas/asistencia?${new URLSearchParams({ id: r.id, action, t })}` : null;
    };
    const confirmar = enlace("confirmar");
    const cancelar = enlace("cancelar");
    if (!confirmar || !cancelar) { failed++; return; }

    // Reclamar solo al iniciar el envío. El cron puede repetir la ejecución,
    // pero nunca invoca al proveedor dos veces para esta versión de la reserva.
    const claim = await sb!.rpc("reclamar_envio_reserva_asistencia", {
      p_id: r.id, p_version: r.attendance_slot_version,
    });
    if (claim.error) { failed++; return; }
    if (claim.data !== true) return;

    const outcome = await sendReservationAttendanceEmail({
      to, nombre: r.nombre_reserva ?? cliente?.nombre ?? "", fecha: r.fecha,
      hora: r.hora_inicio.slice(0, 5), personas: r.personas, reservaId: r.id,
      slotVersion: r.attendance_slot_version, confirmar, cancelar,
    }).catch(() => ({ sent: false as const, reason: "request_failed" as const }));
    const saved = await sb!.from("reservas_asistencia_envios")
      .update(outcome.sent ? { sent_at: new Date().toISOString() } : { failure: outcome.reason })
      .eq("reserva_id", r.id).eq("slot_version", r.attendance_slot_version);
    if (outcome.sent) sent++;
    if (!outcome.sent || saved.error) failed++;
  }

  for (let i = 0; i < candidatas.length; i += 5) await Promise.all(candidatas.slice(i, i + 5).map(enviar));
  return NextResponse.json({ ok: failed === 0, provider, candidates: candidatas.length, sent, omitted, failed },
    { status: failed ? 502 : 200 });
}
