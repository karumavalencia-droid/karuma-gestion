import { validAnswer } from "@/lib/marketing/discovery";
import { surveyToken } from "@/lib/marketing/survey";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const body = await req.json().catch(()=>null);
  const token = body?.token;
  if (typeof token !== "string" || token.length>120 || !validAnswer(body.channel))
    return new Response(null,{status:400});
  const [id, expiry] = token.split(".");
  if (!(Number(expiry)>Date.now()) || token!==surveyToken(id, Number(expiry)))
    return new Response(null,{status:403});
  const db = getSupabaseAdmin();
  if (!db) return new Response(null,{status:503});
  const result = await db.rpc("discovery_guest",{p_id:id,p_channel:body.channel});
  if (!result.error) return new Response(null,{status:result.data===true?204:503});
  // Phase 1 has no staff answers. Its insert-only survey remains usable before migration.
  if (!["PGRST202","42883"].includes(result.error.code)) return new Response(null,{status:503});
  const {error} = await db.from("booking_discovery").insert({reservation_id:id,channel:body.channel});
  return new Response(null,{status:error && error.code!=="23505" ? 503 : 204});
}
