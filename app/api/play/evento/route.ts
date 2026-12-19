import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validarEventos } from "@/lib/club/registro";
import { insertarConReintento } from "@/lib/club/escritura";

// Estadística anónima de KARUMA PLAY. Recibe lotes pequeños (sendBeacon).
// Nunca guarda datos personales: solo evento, sesión aleatoria, mesa, idioma y juego.
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = JSON.parse(await req.text());
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const eventos = validarEventos(body);
  if (eventos.length === 0) return NextResponse.json({ ok: true, guardados: 0 });

  const sb = getSupabaseAdmin() as unknown as SupabaseClient | null;
  if (!sb) return NextResponse.json({ ok: true, guardados: 0 });
  const ok = await insertarConReintento(sb, "play_eventos", eventos as unknown as Record<string, unknown>[], "eventos_lote");
  if (!ok) return NextResponse.json({ ok: false }, { status: 500 });
  return NextResponse.json({ ok: true, guardados: eventos.length });
}
