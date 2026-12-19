import { NextRequest, NextResponse } from "next/server";
import { requireClubAdmin } from "@/lib/club/guard";

// Lista de socios para el panel (también los dados de baja, que el panel separa).
export async function GET(req: NextRequest) {
  const g = await requireClubAdmin(req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const { data, error } = await g.sb
    .from("club_miembros")
    .select("id, nombre, telefono, telefono_verificado_at, email, cumple_dia, cumple_mes, idioma, acepta_marketing, marketing_at, marketing_revocado_at, origen_primero, origen_ultimo, ultima_interaccion_at, mesa_alta, juego_alta, baja_at, created_at")
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ miembros: data ?? [] });
}

// Registro de exportaciones: quién copió qué lista y cuántos contactos.
export async function POST(req: NextRequest) {
  const g = await requireClubAdmin(req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const body = (await req.json().catch(() => ({}))) as { lista?: string; cantidad?: number };
  const lista = ["marketing", "cumple"].includes(body.lista ?? "") ? body.lista : "otra";
  const cantidad = Number.isInteger(body.cantidad) ? body.cantidad : 0;
  await g.sb.from("club_acciones").insert({ accion: "exportacion", detalle: `${lista}:${cantidad}`, actor: g.actor });
  return NextResponse.json({ ok: true });
}
