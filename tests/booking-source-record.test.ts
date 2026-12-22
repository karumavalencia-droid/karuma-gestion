import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { recordSource } from "../lib/marketing/record";

const detail={platform:"chatgpt",traffic:"paid",method:"utm",campaign:"1",ad:"2"};
type Reply=[number,object?]|"throw"|"hang";
// Cliente real de Supabase con la red simulada.
function fake(...replies:Reply[]){
  const rows:Record<string,unknown>[]=[]; let aborted=0;
  const db=createClient("https://test.supabase.co","test",{auth:{persistSession:false},global:{fetch:async(_url,init)=>{
    rows.push(JSON.parse(String(init?.body)));
    const reply=replies.shift()!;
    if(reply==="throw") throw new Error("network");
    if(reply==="hang") return new Promise((_,reject)=>init?.signal?.addEventListener("abort",()=>{aborted++;reject(new DOMException("Aborted","AbortError"))}));
    return new Response(reply[1]?JSON.stringify(reply[1]):null,{status:reply[0]});
  }}});
  return {db:db as never,rows,aborted:()=>aborted};
}
async function run(db:never,channel:unknown="ai",input:unknown=detail,limit=1500){
  const start=Date.now(); await recordSource(db,"id",channel,input,limit); return Date.now()-start;
}
const missing=(code:string)=>[400,{code,message:"x"}] as Reply;

test("guarda el detalle completo en un solo intento",async()=>{
  const f=fake([201]); await run(f.db);
  assert.deepEqual(f.rows,[{reservation_id:"id",channel:"ai",ai_platform:"chatgpt",traffic_type:"paid",attribution_method:"utm",campaign_id:"1",ad_id:"2"}]);
});
test("columnas ausentes o detalle rechazado: conserva el canal",async()=>{
  for(const code of ["PGRST204","42703","23514"]){
    const f=fake(missing(code),[201]); await run(f.db);
    assert.deepEqual(f.rows[1],{reservation_id:"id",channel:"ai"},code);
  }
});
test("no reintenta otros errores ni canales sin detalle",async()=>{
  let f=fake(missing("23505")); await run(f.db); assert.equal(f.rows.length,1);
  f=fake(missing("23514")); await run(f.db,"google_ads"); assert.deepEqual(f.rows,[{reservation_id:"id",channel:"google_ads"}]);
  f=fake(); await run(f.db,"inventado"); assert.equal(f.rows.length,0);
});
test("fallo del reintento o de red nunca llega a la reserva",async()=>{
  await run(fake(missing("PGRST204"),missing("42501")).db);
  await run(fake(missing("PGRST204"),"throw").db);
  await run(fake("throw").db);
  await recordSource({from(){throw new Error("x")}} as never,"id","ai",detail);
});
test("un solo límite de tiempo cubre intento y reintento, y cancela la petición",async()=>{
  for(const replies of [["hang"],[missing("PGRST204"),"hang"]] as Reply[][]){
    const f=fake(...replies);
    const ms=await run(f.db,"ai",detail,120);
    assert.ok(ms>=100 && ms<600,String(ms));
    assert.equal(f.aborted(),1);
  }
});
