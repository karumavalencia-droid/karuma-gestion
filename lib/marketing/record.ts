import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { cleanDetail, validSource } from "@/lib/marketing/source";

type SourceRow = Database["public"]["Tables"]["booking_sources"]["Insert"];

// Guarda el origen de una reserva YA creada. Nunca lanza y nunca tarda más de `limit` ms en total
// (incluido el reintento): se puede perder una estadística, no retrasar la confirmación al cliente.
export async function recordSource(db: SupabaseClient<Database>, reservationId: string, channel: unknown, input: unknown, limit = 1500) {
  if (!validSource(channel)) return;
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = async () => {
    const base: SourceRow = { reservation_id: reservationId, channel };
    const detail = cleanDetail(channel, input);
    const insert = (row: SourceRow) => db.from("booking_sources").insert(row).abortSignal(stop.signal);
    let { error } = await insert(detail ? {
      ...base, ai_platform: detail.platform, traffic_type: detail.traffic, attribution_method: detail.method,
      campaign_id: detail.campaign ?? null, ad_id: detail.ad ?? null,
    } : base);
    // Columnas nuevas ausentes (migración pendiente) o detalle rechazado: al menos se conserva el canal.
    if (detail && error && !stop.signal.aborted && ["PGRST204", "42703", "23514"].includes(error.code)) {
      ({ error } = await insert(base));
    }
    return error ? error.code || "error" : undefined;
  };
  try {
    const failure = await Promise.race([
      save().catch(() => "exception"),
      new Promise<string>(resolve => { timer = setTimeout(() => { resolve("timeout"); stop.abort(); }, limit); }),
    ]);
    if (failure) console.warn("booking attribution unavailable", failure);
  } finally { clearTimeout(timer); }
}
