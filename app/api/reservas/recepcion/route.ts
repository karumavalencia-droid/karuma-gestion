import { validAnswer } from "@/lib/marketing/discovery";
import { saveDiscovery } from "@/lib/marketing/save-discovery";
import { NextRequest,NextResponse } from "next/server";
import {getSupabaseAdmin} from "@/lib/supabase/admin";
import {isReservationStaffRequest} from "@/lib/reservas/security";
import {phases,plan,type Board} from "@/lib/reservas/dispatch";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function dispatch(req:NextRequest){
 if(!await isReservationStaffRequest(req))return reply(null,401);
 const db=getSupabaseAdmin();
 if(!db)return reply(null,503);
 const s=req.nextUrl.searchParams.get("service");
 if(s!=="comida"&&s!=="cena")return reply(null,400);
 const {data,error}=await db.rpc("recepcion_estado" as never,{s} as never);
 if(error||!data)return reply(null,503);
 const board=data as unknown as Board;
 if(req.method==="GET")return reply(board);
 if(req.headers.get("origin")!==req.nextUrl.origin||!req.headers.get("content-type")?.startsWith("application/json"))return reply(null,403);
 const body=await req.json().catch(()=>null);
 if(!body||!["phase","called","arrived","cancel","seat"].includes(body.action))return reply(null,400);
 const {action,target=null,stage=null,ids=[],pax=0}=body;
 if(action==="phase"&&!Object.prototype.hasOwnProperty.call(phases,stage))return reply(null,400);
 if(action==="seat"){
   if(!Number.isInteger(pax)||pax<1||pax>20||!Array.isArray(ids))return reply(null,400);
   const p=plan(board,pax);
   const candidates=target?p.waiting.filter(w=>w.id===target&&w.n===pax).map(w=>w.pick):p.options;
   if(!candidates.some(c=>c?.ready&&JSON.stringify(c.ids)===JSON.stringify(ids)))return reply(null,409);
 }else if(!target)return reply(null,400);
 if(action==="seat" && validAnswer(body.discovery)){
   const seat=await db.rpc("recepcion_seat_id",{s,target,ids,pax,revision:board.version});
   if(!seat.error){
     if(!seat.data)return reply(null,409);
     const discoverySaved=await saveDiscovery(db,seat.data,body.discovery);
     return reply({ok:true,discoverySaved});
   }
   // Only retry when the function itself is missing, never on an ambiguous insert.
   if(!["PGRST202","42883"].includes(seat.error.code))return reply(null,503);
 }
 const result=await db.rpc("recepcion_accion" as never,{s,action,target,stage,ids,pax,revision:board.version} as never);
 return result.error?reply(null,503):result.data?reply({ok:true,discoverySaved:action==="seat" && body.discovery!==undefined?false:undefined}):reply(null,409);
}
export const GET=dispatch;
export const POST=dispatch;
