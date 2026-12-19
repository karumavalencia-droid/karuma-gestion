import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { MARKETING_VERSION, PRIVACIDAD_VERSION, validarRegistro } from "@/lib/club/registro";
import { altaLimitada } from "@/lib/club/limite";
import { clubRegistroActivo } from "@/lib/club/config";
import { insertarConReintento } from "@/lib/club/escritura";

// Alta pública en Club KARUMA desde /play.
//
// Seguridad:
// - La respuesta es la misma tanto si el teléfono ya era socio como si no:
//   así nadie puede averiguar si un número está registrado.
// - Un teléfono que ya existe NUNCA cambia sus datos ni su consentimiento por
//   esta vía (nombre, email, cumpleaños, marketing). Solo se anota la última
//   interacción. Cambiar datos exigirá verificar el número.
// - El teléfono queda sin verificar (telefono_verificado_at = null) hasta que
//   se compruebe con un código.
export async function POST(req: NextRequest) {
  // Interruptor independiente: con el alta apagada no se guarda nada.
  if (!clubRegistroActivo()) return NextResponse.json({ error: "cerrado" }, { status: 403 });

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

  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "no_configurado" }, { status: 503 });
  // Tablas nuevas, aún fuera de los tipos generados de Supabase.
  const sb = admin as unknown as SupabaseClient;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (await altaLimitada(sb, ip)) {
    return NextResponse.json({ error: "demasiados" }, { status: 429 });
  }

  const d = v.data;
  const ahora = new Date().toISOString();

  const { data: existente, error: errBuscar } = await sb
    .from("club_miembros")
    .select("id")
    .eq("telefono", d.telefono)
    .maybeSingle();
  if (errBuscar) {
    console.error("[club] buscar", errBuscar.message);
    return NextResponse.json({ error: "servidor" }, { status: 500 });
  }

  if (existente) {
    const { error } = await sb
      .from("club_miembros")
      .update({ origen_ultimo: d.origen, ultima_interaccion_at: ahora })
      .eq("id", existente.id);
    if (error) console.error("[club] interacción", error.message);
    return NextResponse.json({ ok: true });
  }

  const { error } = await sb.from("club_miembros").insert({
    nombre: d.nombre,
    telefono: d.telefono,
    email: d.email,
    cumple_dia: d.cumpleDia,
    cumple_mes: d.cumpleMes,
    idioma: d.idioma,
    acepta_privacidad_at: ahora,
    privacidad_version: PRIVACIDAD_VERSION,
    acepta_marketing: d.aceptaMarketing,
    marketing_at: d.aceptaMarketing ? ahora : null,
    marketing_origen: d.aceptaMarketing ? d.origen : null,
    marketing_version: d.aceptaMarketing ? MARKETING_VERSION : null,
    origen_primero: d.origen,
    origen_ultimo: d.origen,
    ultima_interaccion_at: ahora,
    mesa_alta: d.mesa,
    juego_alta: d.juego,
  });
  if (error) {
    // Dos altas simultáneas del mismo número: la segunda choca con UNIQUE.
    if (error.code === "23505") return NextResponse.json({ ok: true });
    console.error("[club] insertar", error.message);
    return NextResponse.json({ error: "servidor" }, { status: 500 });
  }
  // El evento de alta lo genera el servidor y solo para socios realmente nuevos,
  // así un reenvío o un número repetido no infla la estadística.
  // Si este evento no se guarda, el socio sí queda creado: el fallo se anota en
  // play_errores y el panel compara socios nuevos con eventos de alta por día.
  await insertarConReintento(sb, "play_eventos", {
    evento: "club_registered",
    sesion: d.sesion ?? "servidor",
    mesa: d.mesa,
    idioma: d.idioma,
    juego: d.juego,
    categoria: d.origen,
  }, "evento_alta");
  return NextResponse.json({ ok: true });
}
