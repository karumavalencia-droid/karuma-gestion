import { createHash } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const VENTANA_MIN = 10;
const MAX_ALTAS = 5;

/** Hash de la IP con sal diaria: permite limitar sin guardar la IP. */
export function claveIp(ip: string, ahora = new Date()): string {
  const dia = ahora.toISOString().slice(0, 10);
  const sal = process.env.CLUB_HASH_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY || "karuma";
  return createHash("sha256").update(`${sal}:${dia}:${ip}`).digest("hex").slice(0, 32);
}

/**
 * Límite de altas compartido entre todas las instancias de Vercel, guardado en
 * Supabase. Si la consulta falla, deja pasar (mejor un alta de más que bloquear
 * a un cliente de verdad) y lo deja en el log.
 */
export async function altaLimitada(sb: SupabaseClient, ip: string): Promise<boolean> {
  const clave = claveIp(ip);
  const desde = new Date(Date.now() - VENTANA_MIN * 60_000).toISOString();
  const tabla = sb.from("club_intentos");
  const { count, error } = await tabla.select("id", { count: "exact", head: true }).eq("clave", clave).gte("created_at", desde);
  if (error) {
    console.error("[club] límite", error.message);
    return false;
  }
  if ((count ?? 0) >= MAX_ALTAS) return true;
  await tabla.insert({ clave });
  // Limpieza: los intentos de más de un día ya no sirven.
  await sb.from("club_intentos").delete().lt("created_at", new Date(Date.now() - 86_400_000).toISOString());
  return false;
}
