import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { validAnswer } from "./discovery";

// Always called after creation, outside the reservation transaction.
export async function saveDiscovery(db: SupabaseClient<Database>, id: string, value: unknown, limit = 180) {
  if (!validAnswer(value)) return false;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const write = async () => {
      const {data,error} = await db.rpc("discovery_staff",{p_id:id,p_channel:value})
        .abortSignal(controller.signal);
      return !error && data === true;
    };
    return await Promise.race([write(), new Promise<false>(resolve => {
      timer = setTimeout(() => { resolve(false); controller.abort(); }, limit);
    })]);
  } catch { return false; }
  finally { clearTimeout(timer); }
}
