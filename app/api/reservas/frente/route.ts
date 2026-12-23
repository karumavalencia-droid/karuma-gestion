import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isReservationStaffRequest } from "@/lib/reservas/security";
import { isTableBlockReservation } from "@/lib/reservas/helpers";
import type { Board } from "@/lib/reservas/dispatch";
import type { Extra } from "@/lib/reservas/frente";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

type Row = {
  id: string; notas: string | null; attendance_confirmed_at: string | null; personas: number;
  clientes_reservas: { telefono: string | null } | { telefono: string | null }[] | null;
};

// Tablero del turno de hoy para «Frente». Se consulta cada pocos segundos: si nada ha cambiado
// desde `tag`, responde solo { same, now } y no vuelve a mandar los datos de los clientes.
export async function GET(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) return reply({ error: "No autorizado" }, 401);
  const db = getSupabaseAdmin();
  if (!db) return reply({ error: "Supabase no configurado" }, 503);
  const s = req.nextUrl.searchParams.get("service");
  if (s !== "comida" && s !== "cena") return reply({ error: "Servicio no válido" }, 400);

  const { data, error } = await db.rpc("recepcion_estado" as never, { s } as never);
  if (error || !data) return reply({ error: "No se pudo leer el turno" }, 503);
  const board = data as unknown as Board;

  const { data: rows, error: extraError } = await db
    .from("reservas")
    .select("id, notas, personas, attendance_confirmed_at, clientes_reservas(telefono)")
    .eq("fecha", board.day)
    .eq("servicio", s)
    .in("estado", ["Sentado", "WalkIn", "Confirmada", "EnEspera"])
    .order("id");
  if (extraError) return reply({ error: "No se pudo leer el turno" }, 503);

  const extras: Record<string, Extra> = {};
  for (const r of (rows ?? []) as unknown as Row[]) {
    if (isTableBlockReservation(r)) continue;
    const cliente = Array.isArray(r.clientes_reservas) ? r.clientes_reservas[0] : r.clientes_reservas;
    const phone = cliente?.telefono?.trim();
    const notes = r.notas?.trim();
    if (phone || notes || r.attendance_confirmed_at)
      extras[r.id] = { ...(phone ? { phone } : {}), ...(notes ? { notes } : {}), ...(r.attendance_confirmed_at ? { confirmed: true } : {}) };
  }
  const tag = createHash("sha256").update(board.version + JSON.stringify(extras)).digest("hex").slice(0, 24);
  if (req.nextUrl.searchParams.get("tag") === tag) return reply({ same: true, now: board.now });
  return reply({ tag, board: { ...board, extras } });
}
