import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isReservationStaffRequest } from "@/lib/reservas/security";

export const dynamic = "force-dynamic";

const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ficha de clientes de reservas. Solo personal.
// GET            → lista de clientes (más visitas primero)
// GET ?id=<uuid> → últimas 20 reservas de ese cliente
export async function GET(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) return reply({ error: "No autorizado" }, 401);
  const sb = getSupabaseAdmin();
  if (!sb) return reply({ error: "Supabase no configurado" }, 503);
  const id = req.nextUrl.searchParams.get("id");
  if (id !== null) {
    if (!UUID.test(id)) return reply({ error: "id inválido" }, 422);
    const { data, error } = await sb
      .from("reservas")
      .select("id, fecha, hora_inicio, personas, servicio, estado, mesa_ids, notas")
      .eq("cliente_id", id)
      .order("fecha", { ascending: false })
      .limit(20);
    if (error) return reply({ error: "No se pudo leer el historial" }, 503);
    return reply({ historial: data ?? [] });
  }
  const { data, error } = await sb.from("clientes_reservas").select("*").order("visitas", { ascending: false });
  if (error) return reply({ error: "No se pudieron leer los clientes" }, 503);
  return reply({ clientes: data ?? [] });
}

// PATCH { id, vip? , bloqueado?, notas? } — solo estos tres campos.
export async function PATCH(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return reply({ error: "Origen no permitido" }, 403);
  if (!(await isReservationStaffRequest(req))) return reply({ error: "No autorizado" }, 401);
  const sb = getSupabaseAdmin();
  if (!sb) return reply({ error: "Supabase no configurado" }, 503);
  const body = (await req.json().catch(() => null)) as { id?: unknown; vip?: unknown; bloqueado?: unknown; notas?: unknown } | null;
  if (!body || typeof body.id !== "string" || !UUID.test(body.id)) return reply({ error: "id inválido" }, 422);
  const update: { vip?: boolean; bloqueado?: boolean; notas?: string | null } = {};
  if (typeof body.vip === "boolean") update.vip = body.vip;
  if (typeof body.bloqueado === "boolean") update.bloqueado = body.bloqueado;
  if (body.notas === null || typeof body.notas === "string") update.notas = typeof body.notas === "string" ? body.notas.slice(0, 1000) || null : null;
  if (!Object.keys(update).length) return reply({ error: "Nada que actualizar" }, 422);
  const { data, error } = await sb.from("clientes_reservas").update(update).eq("id", body.id).select("id");
  if (error) return reply({ error: "No se pudo guardar" }, 503);
  if (!data?.length) return reply({ error: "Cliente no encontrado" }, 404);
  return reply({ ok: true });
}
