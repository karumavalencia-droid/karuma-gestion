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
  return reply({ reservas: data ?? [] });
}
