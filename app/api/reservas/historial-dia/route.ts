import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isReservationStaffRequest } from "@/lib/reservas/security";

export async function GET(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) return new NextResponse(null, { status: 401 });
  const fecha = req.nextUrl.searchParams.get("fecha");
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return new NextResponse(null, { status: 400 });
  const sb = getSupabaseAdmin();
  if (!sb) return new NextResponse(null, { status: 503 });
  const { data, error } = await sb.rpc("reserva_historial_dia" as never, { p_fecha: fecha } as never);
  if (error) return new NextResponse(null, { status: 503 });
  const rows = (data ?? []) as { reserva_id: string }[];
  const channels = new Map<string, string>();
  if (rows.length) {
    const { data: sources } = await sb.from("booking_sources").select("reservation_id,channel")
      .in("reservation_id", rows.map(row => row.reserva_id));
    for (const source of sources ?? []) channels.set(source.reservation_id, source.channel);
  }
  return NextResponse.json(rows.map(row => ({ ...row, channel: channels.get(row.reserva_id) })), { headers: { "Cache-Control": "private, no-store" } });
}
