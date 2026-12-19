import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/guards";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

// Lista de socios para el panel: solo propietario y encargado.
export async function GET(req: NextRequest) {
  const user = await getSessionUser(req);
  if (!user || user.employeeId || !["owner", "manager"].includes(user.role)) {
    return NextResponse.json({ error: "Solo propietario y encargado" }, { status: 403 });
  }
  const sb = getSupabaseAdmin();
  if (!sb) return NextResponse.json({ error: "Supabase no configurado" }, { status: 503 });

  const { data, error } = await (sb as unknown as SupabaseClient)
    .from("club_miembros")
    .select("id, nombre, telefono, email, cumple_dia, cumple_mes, idioma, acepta_marketing, mesa, juego, visitas_registradas, created_at")
    .is("baja_at", null)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ miembros: data ?? [] });
}
