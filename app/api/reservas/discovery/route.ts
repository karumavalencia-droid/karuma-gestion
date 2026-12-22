import { surveyToken } from "@/lib/marketing/survey";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

export async function POST(req: Request) {
  const body = await req.json().catch(()=>null);
  const token = body?.token;
  if (typeof token !== "string" || token.length>120 || !["maps","search","ai","ai_known","instagram","tiktok","friends","street","returning","other"].includes(body.channel))
    return new Response(null,{status:400});
  const [id, expiry] = token.split(".");
  if (!(Number(expiry)>Date.now()) || token!==surveyToken(id, Number(expiry)))
    return new Response(null,{status:403});
  const db = getSupabaseAdmin();
  if (!db) return new Response(null,{status:503});
  const {error} = await db.from("booking_discovery").insert({reservation_id:id,channel:body.channel});
  return new Response(null,{status:error && error.code!=="23505" ? 503 : 204});
}
