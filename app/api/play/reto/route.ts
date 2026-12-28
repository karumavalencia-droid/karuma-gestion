import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validarReto } from "@/lib/club/retos";

// Mesa contra mesa. El móvil pregunta cada segundo; el emparejamiento es
// atómico en la base de datos (play_reto_buscar). Sin datos personales.
export async function POST(req: NextRequest) {
  const p = validarReto(await req.json().catch(() => null));
  if (!p) return NextResponse.json({ ok: false }, { status: 400 });
  const sb = getSupabaseAdmin() as unknown as SupabaseClient | null;
  if (!sb) return NextResponse.json({ ok: false }, { status: 503 });

  const { data, error } =
    p.accion === "sala" ? await sb.rpc("play_reto_sala", { p_ses: p.sesion, p_mesa: p.mesa })
    : p.accion === "buscar" ? await sb.rpc("play_reto_buscar", { p_ses: p.sesion, p_mesa: p.mesa })
    : p.accion === "salir" ? await sb.rpc("play_reto_cancelar", { p_ses: p.sesion })
    : p.accion === "solo" ? await sb.rpc("play_reto_solo", { p_ses: p.sesion, p_mesa: p.mesa, p_pts: p.pts })
    : await sb.rpc("play_reto_turno", { p_id: p.id, p_ses: p.sesion, p_pts: p.pts, p_fin: p.fin });
  if (error) return NextResponse.json({ ok: false }, { status: 503 });
  return NextResponse.json({ ok: true, data: data ?? null }, { headers: { "Cache-Control": "no-store" } });
}
