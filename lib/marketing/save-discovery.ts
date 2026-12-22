import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { validAnswer } from "./discovery";

// Always called after creation, outside the reservation transaction.
export async function saveDiscovery(db: SupabaseClient<Database>, id: string, value: unknown, limit = 650, actor?: string) {
  if (!validAnswer(value)) return false;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const write = async () => {
      const args={p_id:id,p_channel:value};
      const rpc=actor ? db.rpc("discovery_edit",{...args,p_actor:actor}) : db.rpc("discovery_staff",args);
      const {data,error} = await rpc.abortSignal(controller.signal);
      return !error && data === true;
    };
    return await Promise.race([write(), new Promise<false>(resolve => {
      timer = setTimeout(() => { resolve(false); controller.abort(); }, limit);
    })]);
  } catch { return false; }
  finally { clearTimeout(timer); }
}
