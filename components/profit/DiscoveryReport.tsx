import { answers, aiLabel } from "@/lib/marketing/discovery";

type Counts = {bookings:number; seated:number};
export type DiscoveryData = {
  answers: (Counts & {answer:string|null; pax:number})[];
  clicks: (Counts & {ch:string; detail:boolean; ai_platform:string|null; traffic_type:string|null; revenue:number|null; spend:number|null})[];
};

export function DiscoveryReport({data,names,eur}:{data:DiscoveryData;names:Record<string,string>;eur:(v:number|null)=>string}) {
  const total=data.answers.reduce((n,r)=>n+r.bookings,0);
  const responses=data.answers.reduce((n,r)=>n+(r.answer?r.bookings:0),0);
  const rate=total?(100*responses/total).toLocaleString("es-ES",{maximumFractionDigits:1})+" %":"—";
  const style="w-full whitespace-nowrap text-right [&_td]:p-2 [&_th]:p-2 [&_tr]:border-b";
  return <section className="space-y-3">
    <p>Dos vistas de las mismas reservas. No sumar A y B. Incluyen cancelaciones y entradas sin reserva, excluyen bloqueos. Cancelaciones y ausencias no cuentan como visitas.</p>
    <h3 className="font-bold">A · ¿Cómo nos conociste? · Respuestas {responses}/{total} ({rate})</h3>
    <div className="overflow-auto"><table className={style}>
      <thead><tr><th>Respuesta</th><th>Reservas</th><th>En mesa</th><th>Personas en mesa</th></tr></thead>
      <tbody>{[...Object.keys(answers),null].map(key=>{
        const row=data.answers.find(r=>r.answer===key);
        return <tr key={key??"none"}><td>{key?answers[key]:"Sin respuesta"}</td><td>{row?.bookings??0}</td><td>{row?.seated??0}</td><td>{row?.pax??0}</td></tr>;
      })}</tbody>
    </table></div>
    <h3 className="font-bold">B · Llegó desde</h3>
    <div className="overflow-auto"><table className={style}>
      <thead><tr><th>Canal</th><th>Reservas</th><th>En mesa</th><th>Venta verificada</th><th>Gasto</th></tr></thead>
      <tbody>{data.clicks.map(r=><tr key={[r.ch,r.detail,r.ai_platform,r.traffic_type].join("/")} className={r.detail?"text-teal-800":""}>
        <td>{r.detail?"↳ "+aiLabel(r.ai_platform,r.traffic_type):r.ch==="ai"?"IA · Total":names[r.ch]??r.ch}</td>
        <td>{r.bookings}</td><td>{r.seated}</td><td>{eur(r.revenue)}</td><td>{eur(r.detail?null:r.spend)}</td>
      </tr>)}</tbody>
    </table></div>
    <p>↳ Incluido en IA total. Gasto por canal, sin reparto por plataforma. Solo tickets verificados. — Sin datos suficientes.</p>
  </section>;
}
