import type { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { reservationStaff } from "@/lib/reservas/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validAnswer } from "@/lib/marketing/discovery";
import { saveDiscovery } from "@/lib/marketing/save-discovery";

export async function POST(req: NextRequest) {
  const user=await reservationStaff(req);
  if (!user) return new Response(null,{status:401});
  if (req.headers.get("origin") !== req.nextUrl.origin ||
      !req.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:403});
  const body = await req.json().catch(()=>null);
  if (!validAnswer(body?.channel) || typeof body.id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(body.id)) return new Response(null,{status:400});
  const db = getSupabaseAdmin();
  if (!db) return new Response(null,{status:503});
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!user.employeeId && (!key || !user.email)) return new Response(null,{status:503});
  const actor=user.employeeId ? "employee/"+user.employeeId :
    "account/"+createHmac("sha256",key!).update("discovery-audit:"+user.email.toLowerCase()).digest("hex");
  return new Response(null,{status:await saveDiscovery(db,body.id,body.channel,1500,actor) ? 204 : 409});
}
