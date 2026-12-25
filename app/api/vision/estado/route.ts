/**
 * Estado de las cámaras (KARUMA Vision).
 *
 *  GET   lo lee la página /vision. Solo sesión de Admin.
 *  POST  lo envía el equipo del restaurante cada minuto, con su clave.
 *
 * Ninguna de las dos acepta ni devuelve imágenes.
 */
import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { esDispositivo } from "@/lib/vision/dispositivo";
import { leerInforme, MAX_CUERPO, respuesta } from "@/lib/vision/estado";

export const dynamic = "force-dynamic";

const responder = (valor: unknown, status = 200) =>
  NextResponse.json(valor, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: NextRequest) {
  const denegado = await requireAdmin(request);
  if (denegado) return denegado;
  const db = getSupabaseAdmin();
  if (!db) return responder({ error: "Base de datos no configurada" }, 503);
  const { data, error } = await db
    .from("vision_estado")
    .select("recibido_at, informe")
    .eq("id", 1)
    .maybeSingle();
  // PGRST205: la tabla aún no existe. El módulo está desplegado pero sin activar.
  if (error?.code === "PGRST205") return responder(respuesta(null));
  if (error) {
    console.error("[vision] error leyendo el estado:", error.message);
    return responder({ error: "Error consultando el estado" }, 503);
  }
  return responder(respuesta(data));
}

export async function POST(request: NextRequest) {
  if (!esDispositivo(request.headers.get("authorization"))) return responder({ error: "No autorizado" }, 401);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CUERPO) return responder({ error: "Demasiado grande" }, 413);
  const texto = await request.text();
  if (texto.length > MAX_CUERPO) return responder({ error: "Demasiado grande" }, 413);
  let informe;
  try {
    informe = leerInforme(JSON.parse(texto));
  } catch {
    informe = null;
  }
  if (!informe) return responder({ error: "Informe no válido" }, 422);
  const db = getSupabaseAdmin();
  if (!db) return responder({ error: "Base de datos no configurada" }, 503);
  // La hora la pone el servidor: el reloj del equipo puede estar mal.
  const { error } = await db
    .from("vision_estado")
    .upsert({ id: 1, recibido_at: new Date().toISOString(), informe });
  if (error) {
    console.error("[vision] error guardando el estado:", error.message);
    return responder({ error: "Error guardando el estado" }, 503);
  }
  return responder({ ok: true });
}
