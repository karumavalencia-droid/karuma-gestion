import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Inserta filas con un reintento. Si falla dos veces, lo anota en play_errores
 * (y en el log de Vercel) para poder cuadrar los datos después.
 * Nunca lanza: un fallo de estadística no debe romper la respuesta al cliente.
 */
export async function insertarConReintento(
  sb: SupabaseClient,
  tabla: string,
  filas: Record<string, unknown> | Record<string, unknown>[],
  tipoError: string,
): Promise<boolean> {
  const cantidad = Array.isArray(filas) ? filas.length : 1;
  let ultimo = "";
  for (let intento = 0; intento < 2; intento++) {
    const { error } = await sb.from(tabla).insert(filas);
    if (!error) return true;
    ultimo = error.message;
    if (intento === 0) await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`[play] fallo al guardar ${tipoError} (${cantidad})`, ultimo);
  const { error } = await sb.from("play_errores").insert({ tipo: tipoError, detalle: ultimo.slice(0, 300), cantidad });
  if (error) console.error("[play] tampoco se pudo anotar el error", error.message);
  return false;
}
