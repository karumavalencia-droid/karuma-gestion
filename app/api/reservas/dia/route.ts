import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isReservationStaffRequest } from "@/lib/reservas/security";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// Reservas de un día con nombre, teléfono y email del cliente. Solo personal.
export async function GET(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) return reply({ error: "No autorizado" }, 401);
  const fecha = req.nextUrl.searchParams.get("fecha") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return reply({ error: "Fecha inválida" }, 422);
  const sb = getSupabaseAdmin();
  if (!sb) return reply({ error: "Supabase no configurado" }, 503);
  const { data, error } = await sb
    .from("reservas")
    .select("*, clientes_reservas(nombre, telefono, email)")
    .eq("fecha", fecha);
  if (error) return reply({ error: "No se pudieron leer las reservas" }, 503);
  if (!data?.length) return reply({ reservas: [] });
  const sent = new Set<string>();
  // A reminder lookup failure must never hide the day's bookings.
  for (let i = 0; i < data.length; i += 80) {
    const { data: deliveries, error: deliveryError } = await sb
      .from("reservas_asistencia_envios")
      .select("reserva_id, slot_version, sent_at")
      .in("reserva_id", data.slice(i, i + 80).map(r => r.id))
      .not("sent_at", "is", null);
    if (deliveryError) console.warn("No se pudieron leer los recordatorios", deliveryError.code);
    for (const row of deliveries ?? []) {
      if (row.sent_at) sent.add(row.reserva_id + ":" + row.slot_version);
    }
  }
  return reply({ reservas: data.map(r => ({
    ...r, attendance_reminder_sent: sent.has(r.id + ":" + r.attendance_slot_version),
  })) });
}
