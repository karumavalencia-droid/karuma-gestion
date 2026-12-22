// Run with Node 24 from repository root. No network or database credentials needed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {stripTypeScriptTypes}=require('node:module');
const {DatabaseSync}=require('node:sqlite');
const sql=fs.readFileSync('supabase/migrations/20261222030000_discovery_staff.sql','utf8');
const read=p=>fs.readFileSync(p,'utf8');
const modules={};
function load(path){
  if(modules[path])return modules[path];
  if(path.startsWith("node:")||path==="crypto")return require(path);
  const code=stripTypeScriptTypes(read(path+'.ts'))
    .replace(/import\s*\{([^}]+)\}\s*from "([^"]+)";/g,(_,keys,name)=>'const {' +keys+'}=load("'+name.replace(/^@\//,'').replace(/^\.\//,'lib/marketing/')+'");')
    .replace(/export (async )?function (\w+)/g,'const $2 = exports.$2 = $1function $2')
    .replace(/export const (\w+)\s*=/g,'const $1 = exports.$1 =');
  const out={};
  new Function('exports','load','process',code)(out,load,{env:{SUPABASE_SERVICE_ROLE_KEY:"test-only"}});
  return modules[path]=out;
}
let staff=false, fail="",id=0;
const database=new DatabaseSync(':memory:');
database.exec(`create table reservas(id text primary key,fecha text,origen text,personas int,notas text,estado text,seated_at text);
create table booking_discovery(reservation_id text primary key,channel text,answered_by text default 'guest',recorded_at text);
create table booking_sources(reservation_id text,channel text,ai_platform text,traffic_type text);
create table channel_receipts(reservation_id text,day text,cents int,verified_at text);
create table channel_costs(channel text,first_day text,last_day text,cents int);`);
database.function('btrim',s=>s.trim());
database.function('now',()=>1);
const sqlite=s=>s.replaceAll('public.','').replaceAll('::text','');
const upsert=database.prepare(sqlite(sql.match(/insert into public.booking_discovery[^;]+/)[0]).replaceAll('p_id',':id').replaceAll('p_channel',':channel'));
const guestWrite=database.prepare(sqlite(sql.split("create function public.discovery_guest")[1].match(/insert into public.booking_discovery[^;]+/)[0]).replaceAll("p_id",":id").replaceAll("p_channel",":channel"));
const row=()=>String(++id).padStart(36,'0');
const answer=k=>database.prepare('select channel from booking_discovery where reservation_id=?').get(k)?.channel;
const db={
  from(table){
    const chain={select(){return this},eq(){return this},update(){return this},maybeSingle(){return {data:table==='clientes_reservas'?{id:1}:null}},
      data:table==='mesas'?[{id:1}]:[],single(){return {data:table==='reservas_config'?{reservas_online_activas:true,duracion_1_2_min:75}:{id:this.id}}},
      insert(r){
        if(table==='booking_discovery'){
          if(answer(r.reservation_id))return {error:{code:'23505'}};
          database.prepare('insert into booking_discovery(reservation_id,channel) values(?,?)').run(r.reservation_id,r.channel);
        }else if(table==='reservas'){
          this.id=row();
          database.prepare('insert into reservas values(?,?,?,?,?,?,?)').run(this.id,r.fecha,r.origen,r.personas,r.notas,r.estado,r.seated_at);
        }else throw Error(table);
        return this;
      }};
    return chain;
  },
  rpc(name,args){
    if(name==='create_online_reservation_atomic')return {data:{reservation_id:row(),mesa_ids:[1]}};
    if(name==="discovery_guest"){
      guestWrite.run({id:args.p_id,channel:args.p_channel});
      return {data:true};
    }
    if(name==="discovery_edit")assert.equal(args.p_actor,"employee/42");
    else assert.equal(name,"discovery_staff");
    return {abortSignal(){
      if(fail==='slow')return new Promise(()=>{});
      if(fail==='error')throw Error('offline');
      return {data:upsert.run({id:args.p_id,channel:args.p_channel}).changes===1};
    }};
  }
};
Object.assign(modules,{
 'next/server':{NextResponse:Response},'lib/auth/session':{verifyActiveSessionToken:()=>staff?{role:'manager',employeeId:'42'}:null},
 'lib/supabase/admin':{getSupabaseAdmin:()=>db},
 'lib/reservas/disponibilidad':{MAX_RESERVATION_HOLD_MIN:150,isForcedDinnerSlot:()=>true},
 'lib/reservas/email':{sendReservationConfirmationEmail:async()=>({sent:true})},
 'lib/reservas/config':{isValidOnlinePartySize:()=>true},'lib/reservas/horario-publico':{},
 'lib/reservas/staff-tables':{staffTableIds:i=>i,staffTableConflicts:()=>false},
 'lib/reservas/historial':{registrarEvento(){},actorPersonal(){}}
});
const post=(api,body)=>load('app/api/reservas/'+api+'/route').POST({json:async()=>body,cookies:{get(){}},nextUrl:{origin:'test'},headers:new Headers({origin:'test','content-type':'application/json'})});
const book=(origen,discovery,extra={})=>post('crear',{origen,discovery,fecha:'2026-12-01',hora:'19:00',servicio:'cena',personas:2,telefono:'000',email:'a@example.org',...origen==='online'?{}:{forceMesaIds:[1]},...extra}).then(r=>r.json());
test('Web:拒绝 Cookie、跳过、签名回答和重试',async()=>{
 const measurement=load('components/public/measurement');
 measurement.consent(false);
 assert.equal(measurement.bookingOrigin(),undefined);
 assert.equal(measurement.bookingDetail(),undefined);
 assert(load('lib/reservas/security').isPublicReservationApiRequest('/api/reservas/discovery','POST'));
 const skipped=await book('online','street');
 assert(skipped.ok && skipped.survey);
 assert.equal(answer(skipped.reservaId),undefined);
 const guest=await book('online');
 const submit=(channel,token=guest.survey)=>post('discovery',{channel,token});
 assert.equal((await submit('ai','bad')).status,403);
 assert.equal((await submit('ai_known')).status,204);
 assert.equal((await submit('maps')).status,204);
 assert.equal(answer(guest.reservaId),'ai_known');
});
test('Staff: auth, optional selection, edits and guest protection',async()=>{
 const edit=(id,channel)=>post('discovery-staff',{id,channel}).then(r=>r.status);
 assert.equal(await edit(row(),'search'),401);
 assert.equal((await post('crear',{origen:'manual',discovery:'ai'})).status,401);
 staff=true;
 for(const origin of ['telefono','manual','walkin']){
   for(const choice of [undefined,'instagram','constructor']){
     const r=await book(origin,choice);
     assert(r.ok);
     assert.equal(answer(r.reservaId),choice==='instagram'?choice:undefined);
     assert.equal(await edit(r.reservaId,'bad'),400);
     assert.equal(await edit(r.reservaId,'search'),204);
     assert.equal(answer(r.reservaId),'search');
     database.prepare("update booking_discovery set answered_by='guest' where reservation_id=?").run(r.reservaId);
     assert.equal(await edit(r.reservaId,'ai'),409);
     assert.equal(answer(r.reservaId),'search');
   }
 }
 const block=await book('manual','ai',{bloqueo:true});
 assert(block.ok);assert.equal(answer(block.reservaId),undefined);
 assert.equal(await edit(block.reservaId,'street'),409);
});
test('Booking survives failed or stalled attribution',{timeout:1500},async()=>{
 staff=true;
 for(fail of ['error','slow']){
   const start=Date.now(),r=await book('walkin','maps');
   assert.equal(r.discoverySaved,false);assert(r.ok && Date.now()-start<1100);assert.equal(answer(r.reservaId),undefined);
 }
 fail='';
});
test('Monthly SQL CTEs in SQLite: excludes blocks, absent/cancelled visits and unverified sales, spends once',()=>{
 database.exec(`insert into reservas values
 ('a','2026-11-01','online',3,null,'Finalizada','x'),
 ('b','2026-11-01','online',4,null,'Cancelada','x'),
 ('c','2026-11-01','online',5,null,'NoShow','x'),
 ('d','2026-11-01','manual',1,'[BLOQUEO_MESA]','Confirmada',null),
 ('e','2026-11-01','online',2,null,'Sentado','x');
 insert into booking_sources values ('a','ai','chatgpt','paid'),('b','ai',null,null),('c','ai','gemini','organic'),('e','ai','chatgpt','paid');
 insert into booking_discovery(reservation_id,channel) values ('a','street');
 insert into channel_receipts values ('a','2026-11-01',4000,'x'),('b','2026-11-01',5000,'x'),('e','2026-11-01',2500,null);
 insert into channel_costs values ('ai','2026-11-01','2026-11-30',9000);`);
 const query=sqlite(sql.slice(sql.indexOf('with visits'),sql.indexOf('select jsonb_build_object'))).replaceAll('p_start',"'2026-11-01'").replaceAll('p_end',"'2026-12-01'");
 const rows=table=>database.prepare(query+' select * from '+table).all();
 const a=rows('answers'),b=rows('combined');
 assert.equal(a.find(r=>!r.answer).bookings,3);
 assert.equal(a.reduce((n,r)=>n+r.pax,0),5);
 assert.equal(b.reduce((n,r)=>n+r.spend,0),9000);
 assert.equal(b.find(r=>!r.detail).revenue,4000);
 assert.equal(b.find(r=>!r.detail).seated,2);
 assert.equal(b.find(r=>r.ai_platform==='gemini').revenue,null);
 assert.equal(b.filter(r=>r.detail).length,3);
});
test('Reception: seat, waiting list, empty choice, migration pending and denied session',async()=>{
 const source=read('app/api/reservas/recepcion/route.ts').replace(/^import .*$/gm,'').replace(/export const /g,'const ');
 const route=new Function('NextResponse','getSupabaseAdmin','isReservationStaffRequest','plan','validAnswer','saveDiscovery',stripTypeScriptTypes(source)+';return POST;');
 const calls=[];
 let missing=false;
 const service={...db,rpc(name,args){
   calls.push(name);
   if(name==='recepcion_estado')return {data:{version:'v'}};
   if(name==='recepcion_seat_id')return missing?{error:{code:'PGRST202'}}:{data:'a'};
   if(name==='recepcion_accion')return {data:true};
   return db.rpc(name,args);
 }};
 const pick={ids:[1],ready:true};
 const handler=route(Response,()=>service,()=>staff,()=>({options:[pick],waiting:[{id:'q',n:2,pick}]}),load('lib/marketing/discovery').validAnswer,load('lib/marketing/save-discovery').saveDiscovery);
 const seat=(discovery,target)=>handler({method:'POST',headers:new Headers({origin:'test','content-type':'application/json'}),nextUrl:{origin:'test',searchParams:new URLSearchParams('service=cena')},json:async()=>({action:'seat',ids:[1],pax:2,discovery,target})});
 staff=false;assert.equal((await seat('ai')).status,401);assert.equal(calls.length,0);
 staff=true;
 for(const target of [undefined,'q']){
   calls.length=0;assert.equal((await seat(undefined,target)).status,200);
   assert.deepEqual(calls,['recepcion_estado','recepcion_accion']);
   calls.length=0;assert.equal((await seat('ai',target)).status,200);
   assert.deepEqual(calls,['recepcion_estado','recepcion_seat_id','discovery_staff']);
 }
 missing=true;calls.length=0;assert.equal((await (await seat('ai')).json()).discoverySaved,false);
 assert.deepEqual(calls,['recepcion_estado','recepcion_seat_id','recepcion_accion']);
});
test('Report: owner and admin session guards run before queries',async()=>{
 const src=read('app/api/profit/attribution/route.ts').replace(/^import .*$/gm,'').replace('export const','const').replace('export {run as GET,run as POST};','');
 const route=new Function('NextResponse','requireOwner','isAdminSession','getSupabaseAdmin','monthRange',stripTypeScriptTypes(src)+';return run;');
 const calls=[];
 for(const role of ['manager','owner-limited','owner']){
   const run=route(Response,()=>role==='manager'?{response:new Response(null,{status:403})}:{user:role},u=>u==='owner',()=>({rpc(name){calls.push(name);return {data:{},abortSignal(){return {data:{}}}}}}),()=>({start:'2026-11-01',end:'2026-12-01'}));
   const res=await run({method:'GET',nextUrl:new URL('https://example.org/?mes=2026-11')});
   assert.equal(res.status,role==='owner'?200:403);
   assert.equal(calls.length,role==='owner'?2:0);
 }
});
test('Guest supersedes staff once, further edits denied',async()=>{
 staff=true;
 const r=await book('online');
 database.prepare("insert into reservas values(?,'2026-12-01','online',2,null,'Confirmada',null)").run(r.reservaId);
 assert.equal((await post('discovery-staff' ,{id:r.reservaId,channel:'maps'})).status,204);
 assert.equal(answer(r.reservaId),'maps');
 for(const channel of ['ai','street'])assert.equal((await post('discovery',{channel,token:r.survey})).status,204);
 assert.equal(answer(r.reservaId),'ai');
 assert.equal((await post('discovery-staff',{id:r.reservaId,channel:'other'})).status,409);
});
test('Voice reads current selection, cancellation clears door and walk-in, failure visible',()=>{
 const sala=read('app/dashboard/sala/page.tsx'),door=read('app/dashboard/recepcion/page.tsx');
 assert.match(sala,/quickSourceRef.current=value/);
 assert.match(sala,/discovery: quickSourceRef.current/);
 assert.match(sala,/if \(!p .*setWalkSource\(""/);
 assert.match(door,/else setAnswers.*target\|\|"door"/);
 assert.match(door,/result.discoverySaved===false/);
 assert.match(read('lib/reservas/client-mutations.ts'),/result.discoverySaved === false/);
});
test('Protected audit and explicit historical criteria',()=>{
 assert.match(sql,/discovery_edits enable row level security/);
 assert.match(sql,/values\(p_id,p_actor,previous,p_channel\)/);
 assert.match(read('components/profit/ChannelPanel.tsx'),/canales como cohortes.*NoShow/);
});
