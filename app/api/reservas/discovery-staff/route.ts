import type { NextRequest } from "next/server";
import { isReservationStaffRequest } from "@/lib/reservas/security";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validAnswer } from "@/lib/marketing/discovery";
import { saveDiscovery } from "@/lib/marketing/save-discovery";

export async function POST(req: NextRequest) {
  if (!await isReservationStaffRequest(req)) return new Response(null,{status:401});
  if (req.headers.get("origin") !== req.nextUrl.origin ||
      !req.headers.get("content-type")?.startsWith("application/json")) return new Response(null,{status:403});
  const body = await req.json().catch(()=>null);
  if (!validAnswer(body?.channel) || typeof body.id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(body.id)) return new Response(null,{status:400});
  const db = getSupabaseAdmin();
  if (!db) return new Response(null,{status:503});
  return new Response(null,{status:await saveDiscovery(db,body.id,body.channel,1500) ? 204 : 409});
}
