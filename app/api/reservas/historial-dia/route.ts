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
  const sources = new Map<string,object>();
  const responses = new Map<string,object>();
  for (let i=0;i<rows.length;i+=75) {
    const ids=rows.slice(i,i+75).map(row=>row.reserva_id);
    const [clicks,discovery]=await Promise.all([
      sb.from("booking_sources").select("reservation_id,channel,ai_platform,traffic_type").in("reservation_id",ids),
      sb.from("booking_discovery").select("reservation_id,channel,answered_by").in("reservation_id",ids),
    ]);
    for (const row of clicks.data ?? []) sources.set(row.reservation_id,row);
    for (const row of discovery.data ?? []) responses.set(row.reservation_id,{answer:row.channel,by:row.answered_by});
    if (discovery.error?.code==="42703" || discovery.error?.code==="PGRST204") {
      const legacy=await sb.from("booking_discovery").select("reservation_id,channel").in("reservation_id",ids);
      for (const row of legacy.data ?? []) responses.set(row.reservation_id,{answer:row.channel,by:"guest"});
    }
  }
  return NextResponse.json(rows.map(row => ({ ...row, ...sources.get(row.reserva_id), ...responses.get(row.reserva_id) })),
    { headers: { "Cache-Control": "private, no-store" } });
}
