import test from "node:test";
import assert from "node:assert/strict";
import {cleanDetail,getSource,getSourceDetail} from "../lib/marketing/source";
import {bookingDetail,bookingOrigin,consent,pageView} from "../components/public/measurement";

const ad="?utm_source=chatgpt&utm_medium=paid&utm_campaign=cmp_123&utm_content=ad-456";
test("anuncio, recomendación y casos dudosos de ChatGPT quedan separados",()=>{
  assert.deepEqual(getSourceDetail(ad+"&oppref=gAAAAAb123",""),{platform:"chatgpt",traffic:"paid",method:"utm",campaign:"cmp_123",ad:"ad-456"});
  assert.equal(getSource("?oppref=gAAAAAb123",""),"ai");
  assert.deepEqual(getSourceDetail("?oppref=gAAAAAb123",""),{platform:"chatgpt",traffic:"paid",method:"click_id"});
  assert.deepEqual(getSourceDetail("?utm_source=chatgpt.com","https://chatgpt.com/"),{platform:"chatgpt",traffic:"organic",method:"utm"});
  assert.deepEqual(getSourceDetail("","https://chatgpt.com/"),{platform:"chatgpt",traffic:"unknown",method:"referrer"});
  assert.equal(getSourceDetail("?utm_source=chatgpt","")?.traffic,"unknown");
  assert.equal(getSourceDetail(ad+"&oppref=preview_mock","")?.traffic,"unknown");
  assert.equal(getSource("?oppref=preview_mock",""),"direct_unknown");
});
test("cada asistente se reconoce por etiqueta y por referencia",()=>{
  for (const [host,p] of [["gemini.google.com","gemini"],["copilot.microsoft.com","copilot"],["claude.ai","claude"],["www.perplexity.ai","perplexity"]]) {
    assert.equal(getSourceDetail("","https://"+host+"/")?.platform,p);
    assert.equal(getSourceDetail("?utm_source="+p,"")?.platform,p);
  }
  assert.equal(getSourceDetail("?gclid=abcdefghi","https://chatgpt.com/"),undefined);
  assert.equal(getSourceDetail("","https://www.google.es/"),undefined);
  assert.equal(getSource("?utm_source=constructor",""),"other");
});
test("macros sin rellenar y datos personales no se guardan",()=>{
  const d=getSourceDetail("?utm_source=chatgpt&utm_medium=paid&utm_campaign={campaign_id}&utm_content=a@b.com","");
  assert.deepEqual(d,{platform:"chatgpt",traffic:"paid",method:"utm"});
});
test("el servidor descarta detalles falsos o incoherentes",()=>{
  const ok={platform:"chatgpt",traffic:"paid",method:"utm",campaign:"1",ad:"2"};
  assert.deepEqual(cleanDetail("ai",ok),ok);
  assert.equal(cleanDetail("google_ads",ok),undefined);
  assert.equal(cleanDetail("ai",{...ok,platform:"x"}),undefined);
  assert.equal(cleanDetail("ai","chatgpt"),undefined);
  assert.equal(cleanDetail("ai",{...ok,traffic:"organic"})?.campaign,undefined);
  assert.equal(cleanDetail("ai",{...ok,campaign:"a b"})?.campaign,undefined);
});
test("el detalle sobrevive al cambio de página y respeta el consentimiento",()=>{
  const storage=new Map<string,string>();
  const api={getItem:(k:string)=>storage.get(k),setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)};
  const loc={hostname:"www.karuma.es",pathname:"/carta",origin:"https://www.karuma.es",search:ad+"&oppref=secretclick"};
  const dataLayer:unknown[]=[];
  Object.assign(globalThis,{localStorage:api,sessionStorage:api,location:loc,document:{referrer:""},window:{dataLayer}});
  assert.equal(bookingDetail(),undefined);
  consent(true);pageView();
  loc.pathname="/reservas";loc.search="";
  assert.equal(bookingOrigin(),"ai");
  assert.deepEqual(bookingDetail(),{platform:"chatgpt",traffic:"paid",method:"utm",campaign:"cmp_123",ad:"ad-456"});
  assert.doesNotMatch(JSON.stringify([...storage,dataLayer]),/secretclick/);
  // Pestaña abierta con el formato antiguo: conserva el canal, sin inventar detalle.
  storage.set("karuma.origin",Date.now()+":ai");
  assert.equal(bookingOrigin(),"ai");assert.equal(bookingDetail(),undefined);
  consent(false);assert.equal(bookingDetail(),undefined);
});
