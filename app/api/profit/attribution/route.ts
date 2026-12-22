import { NextRequest, NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth/owner-guard";
import { isAdminSession } from "@/lib/auth/admin-session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { validSource } from "@/lib/marketing/source";
import { monthRange } from "@/lib/profit/report";

export const dynamic = "force-dynamic";
function reply(data: unknown, status=200) {
  return NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}
async function run(req: NextRequest) {
  const guard = await requireOwner(req);
  if ("response" in guard) return guard.response;
  if (!isAdminSession(guard.user)) return reply({error:"Acceso restringido"},403);
  const db = getSupabaseAdmin();
  if (!db) return reply({error:"Sin conexión"},503);
  if (req.method==="GET") {
    const range = monthRange(req.nextUrl.searchParams.get("mes") || "");
    if (!range) return reply({error:"Mes inválido"},400);
    const {data,error} = await db.rpc("channel_cohorts",{p_start:range.start,p_end:range.end});
    if (error) return reply({error:"Informe no disponible"},503);
    if (!data || typeof data !== "object") return reply(data);
    try {
      const extra = await db.rpc("discovery_month",{p_start:range.start,p_end:range.end})
        .abortSignal(AbortSignal.timeout(2500));
      return reply({...data, discovery:extra.data});
    } catch { return reply(data); }
  }
  if (req.headers.get("origin")!==req.nextUrl.origin || !req.headers.get("content-type")?.startsWith("application/json")) return reply({},403);
  const input = await req.json().catch(()=>null);
  if (!input) return reply({},400);
  const {ticket,booking,action,channel,first,last,cents}=input;
  if (action==="spend") {
    if (!validSource(channel) || ![first,last].every(d=>typeof d==="string" && /^20\d\d-\d\d-\d\d$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d)) ||
      first>last || first.slice(0,7)!==last.slice(0,7) || !Number.isSafeInteger(cents) || cents<0 || cents>2147483647) return reply({},400);
    const {data,error}=await db.rpc("channel_spend",{p_channel:channel,p_first:first,p_last:last,p_cents:cents});
    return error || !data ? reply({error:"Periodo ya registrado o inválido"},409) : reply({ok:true});
  }
  if (!["verify","undo"].includes(action) || typeof ticket!=="string" || !/^\d{26}$/.test(ticket) ||
      typeof booking!=="string" || !/^[0-9a-f-]{36}$/.test(booking)) return reply({},400);
  const {data,error}=await db.rpc("channel_verify",{p_ticket:ticket,p_id:booking,p_undo:action==="undo"});
  return error || !data ? reply({error:"Revisa los datos actuales"},409) : reply({ok:true});
}
export {run as GET,run as POST};
