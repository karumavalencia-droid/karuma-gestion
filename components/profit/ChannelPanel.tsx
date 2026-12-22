"use client";
import {DiscoveryReport,type DiscoveryData} from "./DiscoveryReport";
import {useEffect,useState} from "react";
import {channels} from "@/lib/marketing/source";

const names:Record<string,string>={google_ads:"Google Ads",google_maps:"Maps / ficha etiquetada",organic_search:"Búsqueda orgánica",instagram:"Instagram",facebook:"Facebook",tiktok:"TikTok",thefork:"TheFork",ai:"Asistente IA",direct_unknown:"Directo o sin referencia",other:"Otra referencia",web_unknown:"Web sin atribución",walkin:"Sin reserva",staff_unknown:"Registro de sala"};
type ChannelRow={ch:string;bookings:number;seated:number;linked:number;revenue:number|null;first_paid:number;repeats:number;repeat_cents:number|null;spend:number|null;days:number|null};
type Receipt={channel?:string|null;day:string;opened:string;table_no:number;guests:number;ticket:string;booking:string;cents:number;seated?:string};
type Data={discovery?:DiscoveryData;reconciled:boolean;cohorts:{ch:string;hosts:number;returning_hosts:number;first_cents:number|null;subsequent_cents:number|null}[];channels:ChannelRow[];sales:number|null;receiptCents:number|null;tickets:number;pending:number;review:Receipt[]|null;verified:Receipt[]|null;costs:{channel:string;first_day:string;last_day:string;cents:number}[]|null};
const eur=(c:number|null)=>c==null?"—":(c/100).toLocaleString("es-ES",{style:"currency",currency:"EUR"});
const endpoint="/api/profit/attribution";

export function ChannelPanel({month}:{month:string}){
 const [data,setData]=useState<Data|null>(null);
 const [message,setMessage]=useState("");
 const [version,bump]=useState(0);
 const [saving,setSaving]=useState(false);
 const [filter,search]=useState("");
 useEffect(()=>{
   const abort=new AbortController();
   setData(null);
   setMessage("");
   fetch(endpoint+"?mes="+encodeURIComponent(month),{cache:"no-store",signal:abort.signal})
    .then(async r=>{if(!r.ok)throw Error();const v=await r.json();if(!abort.signal.aborted)setData(v)})
    .catch(()=>{if(!abort.signal.aborted)setMessage("No se pudo consultar la atribución.")});
   return ()=>abort.abort();
 },[month,version]);
 async function save(values:object){
   if(saving)return;
   setSaving(true);
   try {
     const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(values)});
     if(!res.ok)throw Error();
     bump(v=>v+1);
   }catch{setMessage("No se guardó. Comprueba las fechas, solapamientos y la vigencia del ticket.")}
   finally{setSaving(false)}
 }
 const days=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
 const total=data?.channels.reduce((n,r)=>n+(r.revenue??0),0)??0;
 return <section className="space-y-3 rounded-xl border bg-white p-4 text-sm">
  <div className="flex justify-between"><h2 className="font-semibold">Origen y ventas verificadas · {month}</h2><button type="button" onClick={()=>bump(v=>v+1)}>Actualizar canales</button></div>
  {message && <p role="alert">{message}</p>}
  {data ? <>
    {data.discovery ? <DiscoveryReport data={data.discovery} names={names} eur={eur}/> : <p>Desglose de origen no disponible.</p>}
    <p className="rounded-lg bg-amber-50 p-3">Criterio histórico de los informes siguientes. El informe de canales puede incluir bloqueos como reservas. Tanto canales como cohortes cuentan las ausencias (NoShow) con hora de entrada registrada como visitas, incluso para ventas y repetición. A y B excluyen bloqueos y no cuentan esas visitas ni sus ventas.</p>
    <p>{data.tickets} tickets importados · {eur(data.receiptCents)} de {eur(data.sales)} en cierres · Vinculado {eur(total)} · Diferencia con cierres {eur(data.sales==null?null:data.sales-total)}</p>
    <div className="overflow-auto"><table className="w-full whitespace-nowrap text-right [&_td]:p-2 [&_th]:p-2">
      <thead><tr>{["Canal","Reservas¹","Sentadas","Vinculadas","Venta neta","Repetidas","Venta repetida","Gasto parcial o total","Primeras pagadas","Coste / primera²"].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{data.channels.map(r=><tr key={r.ch} className="border-t"><td>{names[r.ch]??r.ch}</td><td>{r.bookings??"—"}</td><td>{r.seated??"—"}</td><td>{r.linked??"—"}</td><td>{eur(r.revenue)}</td><td>{["walkin","staff_unknown"].includes(r.ch)?"—":r.repeats??"—"}</td><td>{eur(r.repeat_cents)}</td><td>{eur(r.spend)}</td><td>{r.first_paid??"—"}</td><td>{eur(r.days===days && r.first_paid>0 && r.linked===r.seated && r.spend!=null && data.reconciled && data.receiptCents===data.sales ? r.spend/r.first_paid : null)}</td></tr>)}</tbody>
    </table></div>
    <p className="text-xs text-gray-600">¹ Por fecha de servicio, incluye canceladas y entradas sin reserva. Canal: primer origen identificable en la misma pestaña durante 30 minutos; un anuncio pulsado después no lo sustituye. Repetición según titular con visita web anterior registrada. Los importes repetidos ya están incluidos en ventas.</p>
    <p className="text-xs text-gray-600">² Gasto del mes / titulares web con primera visita registrada y ticket positivo. Solo con gasto de todo el mes, cierres conciliados y todas las visitas del canal verificadas. No mide clientes individuales ni ventas incrementales. — indica datos insuficientes.</p>
    {!data.reconciled && <p role="alert">Faltan tickets o hay diferencias con los cierres diarios. Coste de adquisición pendiente.</p>}
    <details><summary className="cursor-pointer">Retención por canal de primera visita web registrada</summary>
      <p>Primeras visitas de este mes y regresos en días posteriores hasta hoy. Solo ventas verificadas. No sumar al total mensual.</p>
      {data.cohorts.map(c=><p key={c.ch}>{names[c.ch]} · {c.hosts} titulares · {c.returning_hosts} regresaron · Primera compra {eur(c.first_cents)} · Compras posteriores {eur(c.subsequent_cents)}</p>)}
    </details>
    {data.review?.some(r=>r.channel) && <div className="rounded border border-amber-300 bg-amber-50 p-3">
      <strong>Posibles ventas por canal · sin verificar</strong>
      <p>Coincidencias por mesa, personas y hora. No computan como ventas ni adquisiciones hasta su verificación.</p>
      {channels.map(ch=>{
        const matches=data.review?.filter(r=>r.channel===ch)??[];
        return matches.length ? <button className="mr-3 underline" type="button" key={ch} onClick={e=>{
          search(names[ch]);
          const details=e.currentTarget.parentElement?.nextElementSibling;
          if(details instanceof HTMLDetailsElement) details.open=true;
        }}>{names[ch]} · {matches.length} · {eur(matches.reduce((n,r)=>n+r.cents,0))}</button>:null;
      })}
    </div>}
    <details><summary className="cursor-pointer">Conciliar · {data.pending} propuestas sin contabilizar · {data.verified?.length??0} verificadas</summary>
      <p>Comprueba el ticket original y la reserva. Coincidencia única por mesa, fecha, personas y apertura ±15 min. No vincules cuentas divididas, anuladas o con devoluciones.</p>
      <input className="my-2 rounded border p-2" placeholder="Canal, fecha, ticket o reserva" value={filter} onChange={e=>search(e.target.value)}/>
      <div className="max-h-80 overflow-auto">{[...(data.review??[]),...(data.verified??[])].filter(r=>[r.ticket,r.booking,r.day,names[r.channel??""]??""].some(s=>s.toLowerCase().includes(filter.toLowerCase()))).map(r=><div key={r.ticket} className="flex flex-wrap justify-between gap-2 border-t py-2">
        <span className="break-all">{r.channel && <strong>{names[r.channel]} · </strong>}{r.day} · Mesa {r.table_no} · {r.guests} pax · {r.opened.slice(11,16)} · {eur(r.cents)}<br/>POS {r.ticket} · Reserva {r.booking} {r.seated?.slice(11,16)}</span>
        <button disabled={saving} className="text-teal-800 underline" onClick={()=>{if(window.confirm((r.seated?"¿Confirmar vínculo verificado? ":"¿Desvincular? ")+r.ticket))void save({action:r.seated?"verify":"undo",ticket:r.ticket,booking:r.booking})}}>{r.seated?"Confirmar":"Desvincular"}</button>
      </div>)}</div>
    </details>
    <details><summary className="cursor-pointer">Inversión por canal · no se suma de nuevo a gastos</summary>
      {data.costs?.map(c=><p key={c.channel+c.first_day}>{names[c.channel]} · {c.first_day} – {c.last_day} · {eur(c.cents)}</p>)}
      <form className="my-2 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const cents=Math.round(Number(f.get("euros"))*100);if(window.confirm("Registrar "+f.get("channel")+" "+eur(cents)+" "+f.get("first")+" – "+f.get("last")+" sin solapar periodos?"))void save({action:"spend",first:f.get("first"),last:f.get("last"),channel:f.get("channel"),cents})}}>
      <select aria-label="Canal" name="channel">{channels.map(c=><option key={c} value={c}>{names[c]}</option>)}</select>
      {["first","last"].map(k=><input key={k} aria-label={k==="first"?"Inicio":"Fin"} required type="date" name={k} min={month+"-01"} max={month+"-"+days}/>)}
      <input className="w-28 border" aria-label="Euros" placeholder="EUR" name="euros" type="number" step=".01" min="0" required/><button disabled={saving}>Registrar</button></form>
    </details>
  </>:!message && <p>Cargando canales…</p>}
 </section>;
}
