import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validarFeedback } from "@/lib/club/registro";
import { insertarConReintento } from "@/lib/club/escritura";

// Respuesta anónima a "¿Cómo nos has conocido?" y "¿Es tu primera vez?".
// No se vincula con el socio.
export async function POST(req: NextRequest) {
  const v = validarFeedback(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ ok: false }, { status: 400 });
  const sb = getSupabaseAdmin() as unknown as SupabaseClient | null;
  if (!sb) return NextResponse.json({ ok: false }, { status: 503 });
  const ok = await insertarConReintento(sb, "play_feedback", v.data, "feedback");
  if (!ok) return NextResponse.json({ ok: false }, { status: 500 });
  return NextResponse.json({ ok: true });
}
