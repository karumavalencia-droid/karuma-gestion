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
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}
