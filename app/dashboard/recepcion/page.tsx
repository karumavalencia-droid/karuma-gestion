"use client";
import { DiscoveryPicker } from "@/components/reservas/Discovery";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {ReservasNav} from "@/components/reservas/ReservasNav";
import {clock,hh,label,minutes,phases,plan,type Board,type Choice} from "@/lib/reservas/dispatch";

const button="min-h-10 rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-800 active:scale-95 disabled:opacity-40";
const primary="min-h-10 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-40";
const box="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm";
function estimate(c:Choice|undefined,now:number) {
 if(!c)return "Sin hueco · revisar";
 if(c.ready)return "Disponible ahora";
 const wait=c.at-now;
 return hh(c.at)+" · "+Math.max(1,wait-5)+"–"+(wait+5)+" min";
}
export default function Reception(){
 const [service,setService]=useState("comida");
 const [data,setData]=useState<Board|null>(null);
 const [n,setN]=useState(2);
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const picker=(id:string)=><DiscoveryPicker title={id==="door"?"Walk-in":"Lista de espera"} value={answers[id]||""} change={v=>setAnswers(old=>({...old,[id]:v}))}/>;
 const [name,setName]=useState(""),[phone,setPhone]=useState("");
 const [form,setForm]=useState(false),[selected,select]=useState("");
 const [busy,setBusy]=useState(false),[offline,setOffline]=useState(false),[notice,setNotice]=useState("");
 const sequence=useRef(0),working=useRef(false);
 const url="/api/reservas/recepcion?service="+service;
 useEffect(()=>{const h=clock(new Date().toISOString());if(h>=1020)setService("cena")},[]);
 const reload=useCallback(async()=>{
   const request=++sequence.current;
   try{
    const response=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(9000)});
    if(!response.ok)throw Error();
    const board:Board=await response.json();
    if(sequence.current===request){setData(board);setOffline(false)}
   }catch{if(sequence.current===request)setOffline(true)}
 },[url]);
 useEffect(()=>{
   void reload();
   const refresh=()=>{if(!document.hidden)void reload()};
   const timer=setInterval(refresh,15000);
   document.addEventListener("visibilitychange",refresh);
   return ()=>{sequence.current++;clearInterval(timer);document.removeEventListener("visibilitychange",refresh)};
 },[reload]);
 const b=data?.service===service?data:null;
 const p=useMemo(()=>b?plan(b,n):null,[b,n]);
 async function send(payload:Record<string,unknown>,message:string,to=url){
   if(working.current||offline)return;
   working.current=true;setBusy(true);setNotice("");
   try{
    const response=await fetch(to,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
    const result=await response.json();
    if(!response.ok||!result.ok)throw Error();
    if(payload.action==="seat")setAnswers(old=>({...old,[String(payload.target||"door")]:""}));
    setNotice(result.discoverySaved===false?"Reserva creada. No se guardó el origen. Revisa la reserva antes de corregirlo.":message);select("");
    if(to!==url){setForm(false);setName("");setPhone("")}
   }catch{setNotice("Comprueba los cambios antes de repetir. No se pudo confirmar la operación.")}
   finally{await reload();working.current=false;setBusy(false)}
 }
 async function finish(id:string,ids:number[]){
   if(!window.confirm(label(ids)+" · ¿Han salido y todas las mesas están limpias?"))return;
   await send({id,estado:"finished"},"Mesa liberada","/api/reservas/actualizar-estado");
 }
 function seat(c:Choice,pax:number,target?:string){
   if(window.confirm((p?.unassigned.length?"Hay reservas sin mesa. Confirma la disponibilidad. ":"")+"¿Sentar ahora a "+pax+" en "+label(c.ids)+"? Comprueba que esté libre y limpia."))
     void send({action:"seat",ids:c.ids,pax,target,discovery:answers[target||"door"]||undefined},"En mesa · "+label(c.ids));
   else setAnswers(old=>({...old,[target||"door"]:""}));
 }
 const best=p?.options[0];
 const live=p?.cards.find(t=>t.current?.id===selected)?.current;
 const disabled=busy||offline;
 const later=best&&p?Math.ceil(Math.max(p.now+1,best.at)/15)*15:0;
 const allowLater=best&&p&&later<=p.last&&later+p.duration<=best.next;
 const seatsNow=p?.cards.filter(c=>!c.conflict&&!c.predicted&&!c.spans.some(i=>i.from<p.now+75&&i.to>p.now)).reduce((a,c)=>a+c.cap,0);
 return <main className="tema-fijo-claro min-h-screen bg-[#f7f4ed] p-3 text-stone-900 sm:p-5">
 <div className="mx-auto max-w-7xl space-y-3">
 <ReservasNav/>
 <header className="flex flex-wrap items-center justify-between gap-2">
 <div><h1 className="text-2xl font-black">Recepción</h1>
 <p className="text-sm">{b?.day} · {p&&hh(p.now)} Madrid · {offline?"Sin conexión":p?.fresh?"TPV · lectura hace "+Math.round(p.age)+" s":"TPV sin datos recientes · estimación manual"}</p></div>
 <div className="flex gap-2">{["comida","cena"].map(s=><button key={s} disabled={busy} className={s===service?primary:button} onClick={()=>{setAnswers({});setService(s);select("");setForm(false);setNotice("")}}>{s==="comida"?"Comida":"Cena"}</button>)}<button className={button} onClick={()=>void reload()}>Actualizar</button></div>
 </header>
 {notice&&<button role="status" onClick={()=>setNotice("")} className="sticky top-1 z-10 w-full rounded-xl bg-stone-900 p-3 text-white">{notice} ×</button>}
 {offline&&<p className="rounded-xl bg-red-100 p-3 font-bold">Datos sin actualizar. No uses estas estimaciones hasta recuperar la conexión.</p>}
 {!offline&&(!p||!b)&&<p>Cargando el turno…</p>}
 {p&&b&&!offline&&<>
 <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
 {[
 ["En mesa",b.bookings.filter(r=>["Sentado","WalkIn"].includes(r.state)).reduce((v,r)=>v+r.n,0)+" p"],
 ["En espera",p.waiting.reduce((v,r)=>v+r.n,0)+" p"],
 ["Libres en 15 / 30 min",[15,30].map(m=>p.cards.filter(t=>t.predicted>0&&!t.conflict&&t.predicted<=p.now+m&&(!t.next||minutes(t.next.time)>t.predicted)).length).join(" / ")],
 ["Llegan en 30 min",p.upcoming.reduce((a,r)=>a+r.n,0)+" p"],
 ["Mesas en riesgo",p.cards.filter(t=>t.risk).length],
 ["Plazas libres 75 min",b.closed||p.now<p.start||p.now>p.last?0:seatsNow]
 ].map(([k,v])=><div key={k} className={box}><p className="text-xs text-stone-600">{k}</p><strong className="text-xl">{v}</strong></div>)}
 </div>
 {!!p.unassigned.length&&<Link className="block rounded-xl bg-amber-100 p-2" href="/dashboard/reservas">Sin mesa · revisar antes de ofrecer sitio: {p.unassigned.map(r=>r.time.slice(0,5)+" · "+r.n+"p").join(" / ")}</Link>}
 <section className={box}>
 <div className="flex flex-wrap items-center gap-2"><b>¿Cuántos sois?</b>{[1,2,3,4,5,6].map(i=><button disabled={busy} className={(n===i?primary:button)+" min-w-12"} key={i} onClick={()=>{setAnswers(old=>({...old,door:""}));setN(i)}}>{i}</button>)}
 <select aria-label="Grupos" className={button} value={n>6?n:0} onChange={e=>{setAnswers(old=>({...old,door:""}));setN(+e.target.value)}}><option value={0} disabled>7+</option>{Array.from({length:14},(_,i)=><option key={i} value={i+7}>{i+7}</option>)}</select>
 <span className="text-sm">{p.duration} min · hasta las {hh(p.last)}</span></div>
 {picker("door")}
 <div className="my-3 grid gap-2 sm:grid-cols-3">{p.options.slice(0,3).map((c,i)=><div key={label(c.ids)} className={"rounded-xl p-3 "+(i?"bg-stone-100":"bg-emerald-50")}>
 <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-lg">{label(c.ids)}</strong>{c.ready&&<button className={primary} disabled={disabled} onClick={()=>seat(c,n)}>Sentar</button>}</div>
 <p className="font-bold">{estimate(c,p.now)}</p><p className="text-sm">{Number.isFinite(c.next)?"Siguiente compromiso "+hh(c.next):"Sin turno posterior"}</p></div>)}</div>
 <p className="font-semibold">{b.closed?"Turno cerrado":!best?"Sin hueco seguro. Revisa el plano.":best.ready?"Podemos sentaros ahora.": "La espera estimada es de "+Math.max(1,best.at-p.now-5)+" a "+(best.at-p.now+5)+" minutos. Podéis volver sobre las "+hh(best.at)+"."}</p>
 <p className="mb-2 text-xs text-stone-600">Orientativo. La cola no bloquea la web. Confirma la mesa con el equipo antes de sentar.</p>
 <div className="flex flex-wrap gap-2"><button disabled={disabled||b.closed} className={button} onClick={()=>setForm(!form)}>+ Añadir a la espera</button>
 {allowLater&&best&&<Link className={button} href={"/dashboard/mesa-view?recepcion="+b.day+"&turno="+service+"&hora="+hh(later)+"&pax="+n+"&mesas="+best.ids.join(",")}>Reservar a las {hh(later)}</Link>}
 <Link className={button} href="/dashboard/mesa-view">Plano manual</Link></div>
 {form&&<form className="mt-3 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();void send({fecha:b.day,servicio:service,nombre:name,telefono:phone,personas:n,origen:"staff"},"Añadido a la espera","/api/reservas/lista-espera")}}>
 <input required maxLength={80} className={button} placeholder="Nombre" value={name} onChange={e=>setName(e.target.value)}/><input required type="tel" className={button} maxLength={20} placeholder="Teléfono" value={phone} onChange={e=>setPhone(e.target.value)}/><button className={primary} disabled={disabled||!name.trim()||!phone.trim()}>Registrar · {n}p</button></form>}
 </section>
<section className={box}>
 <h2 className="font-bold">Espera · {p.waiting.length} grupos</h2>
 {p.waiting.map((q,i)=><div key={q.id} className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
 <div className="mr-auto"><strong>{i+1}. {q.name} · {q.n}p</strong> · {q.source==="online"?"Web":"Puerta"} · {Math.max(0,Math.floor((Date.parse(b.now)-Date.parse(q.created))/60000))} min
 <p>{q.pick&&label(q.pick.ids)+" · "}{estimate(q.pick,p.now)}</p></div>
 <a className={button} href={"tel:"+q.phone.replace(/[^+0-9]/g,"")}>Llamar</a>
 {!q.arrived&&<button className={button} disabled={disabled} onClick={()=>void send({action:q.called?"arrived":"called",target:q.id},q.called?"En recepción":"Aviso registrado")}>{q.called?"Marcar llegada":"Marcar avisado"}</button>}
 {q.arrived&&<strong>En puerta</strong>}
 {q.pick?.ready&&picker(q.id)}
 {q.pick?.ready&&<button disabled={disabled} className={primary} onClick={()=>seat(q.pick!,q.n,q.id)}>Sentar</button>}
 <button className={button} disabled={disabled} onClick={()=>{if(window.confirm("¿Quitar a "+q.name+" de la cola?"))void send({action:"cancel",target:q.id},"Retirado de la cola")}}>Quitar</button>
 </div>)}</section>
 <div className="flex flex-wrap justify-between gap-2"><h2 className="font-bold">Plano · salida estimada</h2><span className="text-sm">Verde ≤15 min · Ámbar ≤30 min · Azul &gt;30 min · Rojo revisar</span></div>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{p.cards.map(t=>{
   const left=t.predicted-p.now;
   const color=t.risk?"bg-red-100 border-red-400":!t.predicted?t.ongoing?"bg-stone-200":"bg-white":left<=15?"bg-emerald-100":left<=30?"bg-amber-100":"bg-sky-100";
   return <button key={t.id} disabled={!t.current||disabled} onClick={()=>select(t.current!.id)} className={"rounded-xl border p-2 text-left text-sm "+color}>
   <strong className="text-xl">T{t.id}</strong> · {t.cap} pl.
   <p className="font-bold">{t.conflict?"Revisar":t.due?"Tiempo agotado":t.predicted?"~"+hh(t.predicted)+" · "+left+" min":t.ongoing?"Reservada":"Libre"}</p>
   {t.current&&<p className="truncate font-semibold">{t.current.name}</p>}
   {t.current&&<p>{t.current.n}p · {Math.max(0,p.now-t.seated)} min en mesa</p>}
   {t.risk&&<p className="text-xs font-bold text-red-800">Revisar antes de sentar</p>}
   {t.source&&<p>{t.source}</p>}
   {t.next&&<p className="font-bold">{t.next.block?"Bloqueo":"Sig."} {t.next.time.slice(0,5)} {t.next.block?"":t.next.n+"p"}</p>}
   {t.bill&&<p className="text-xs">TPV {t.bill.guests}p · {t.bill.ambiguous?"Revisar":t.bill.closed?"Cierre "+t.bill.closed.slice(0,5):"Sin cierre"}</p>}
   </button>
 })}</div>
 {live&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
 <section className={box+" max-h-full max-w-md overflow-auto"}><h2 className="mb-3 text-lg font-bold">{label(live.ids)} · {live.n}p · {live.name}</h2>
 <div className="grid grid-cols-2 gap-2">{Object.entries(phases).map(([stage,[title,mins]])=><button key={stage} className={button} disabled={disabled} onClick={()=>void send({action:"phase",target:live.id,stage},"Estimación actualizada")}>{title}{mins?" · "+mins+" min":""}</button>)}</div>
 <button className={primary+" mt-3 w-full"} disabled={disabled} onClick={()=>void finish(live.id,live.ids)}>Mesa limpia · liberar</button>
 <button className={button+" mt-2 w-full"} onClick={()=>select("")}>Volver</button></section></div>}
 </>}
 </div></main>
}
