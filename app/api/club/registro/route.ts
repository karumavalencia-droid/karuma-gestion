import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { CLUB_CONSENT_VERSION, clubRateLimited, validarRegistro } from "@/lib/club/registro";

// Alta pública en Club KARUMA desde /play. Solo inserta o actualiza el propio
// registro por teléfono; nunca devuelve datos de otros socios.
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (clubRateLimited(ip)) {
    return NextResponse.json({ error: "demasiados" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "formato" }, { status: 400 });
  }

  const v = validarRegistro(body);
  if (!v.ok) {
    // Al bot del campo trampa se le responde como si hubiera ido bien.
    if (v.error === "spam") return NextResponse.json({ ok: true });
    return NextResponse.json({ error: v.error, field: v.field }, { status: 400 });
  }

  const sb = getSupabaseAdmin();
  if (!sb) return NextResponse.json({ error: "no_configurado" }, { status: 503 });

  const d = v.data;
  const ahora = new Date().toISOString();
  // La tabla es nueva y aún no está en los tipos generados de Supabase.
  const tabla = (sb as unknown as SupabaseClient).from("club_miembros");

  const { data: existente, error: errBuscar } = await tabla
    .select("id, visitas_registradas, acepta_marketing")
    .eq("telefono", d.telefono)
    .maybeSingle();
  if (errBuscar) {
    console.error("[club] buscar", errBuscar.message);
    return NextResponse.json({ error: "servidor" }, { status: 500 });
  }

  const comunes = {
    nombre: d.nombre,
    email: d.email,
    cumple_dia: d.cumpleDia,
    cumple_mes: d.cumpleMes,
    idioma: d.idioma,
    acepta_privacidad_at: ahora,
    texto_consentimiento: CLUB_CONSENT_VERSION,
    mesa: d.mesa,
    juego: d.juego,
    baja_at: null,
  };

  if (existente) {
    // Un socio que ya existía: actualiza sus datos. El marketing solo cambia
    // si ahora lo marca; desmarcarlo aquí no borra un sí anterior (la baja de
    // comunicaciones se hace aparte, desde el enlace de cada envío).
    const marketing = d.aceptaMarketing || existente.acepta_marketing;
    const { error } = await tabla
      .update({
        ...comunes,
        acepta_marketing: marketing,
        ...(d.aceptaMarketing && !existente.acepta_marketing ? { acepta_marketing_at: ahora } : {}),
        visitas_registradas: (existente.visitas_registradas ?? 1) + 1,
      })
      .eq("id", existente.id);
    if (error) {
      console.error("[club] actualizar", error.message);
      return NextResponse.json({ error: "servidor" }, { status: 500 });
    }
    return NextResponse.json({ ok: true, nuevo: false });
  }

  const { error } = await tabla.insert({
    ...comunes,
    telefono: d.telefono,
    acepta_marketing: d.aceptaMarketing,
    acepta_marketing_at: d.aceptaMarketing ? ahora : null,
    origen: "karuma_play",
  });
  if (error) {
    console.error("[club] insertar", error.message);
    return NextResponse.json({ error: "servidor" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, nuevo: true });
}
