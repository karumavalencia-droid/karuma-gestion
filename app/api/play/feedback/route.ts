import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validarFeedback } from "@/lib/club/registro";

// Respuesta anónima a "¿Cómo nos has conocido?" y "¿Es tu primera vez?".
// No se vincula con el socio.
export async function POST(req: NextRequest) {
  const v = validarFeedback(await req.json().catch(() => null));
  if (!v.ok) return NextResponse.json({ ok: false }, { status: 400 });
  const sb = getSupabaseAdmin() as unknown as SupabaseClient | null;
  if (!sb) return NextResponse.json({ ok: false }, { status: 503 });
  const { error } = await sb.from("play_feedback").insert(v.data);
  if (error) {
    console.error("[play] feedback", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
