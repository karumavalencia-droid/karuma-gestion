"use client";
import {useState,useRef,useEffect} from "react";
import { X } from "lucide-react";
import {mesasDisponiblesParaCambio,type ReservaLocal} from "@/lib/reservas/local-store";
function Modal({ open, title, onClose, children }: {
  open: boolean; title: string; onClose: () => void; children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-6 sm:rounded-2xl"
           onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-900">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}


export type MoveHint = {from:number;to:number;reason:string};
export const hintKey = "karuma.moveHints.v1";
export function readHints(): MoveHint[] {
  try {
    const list = JSON.parse(localStorage.getItem(hintKey) || "[]");
    return Array.isArray(list) ? list.slice(0,8) : [];
  } catch { return []; }
}
function basicMove(input:string) {
  const cmd = input.toLowerCase().replace(/[零一二两三四五六七八九十]+/g, n=>{
    const digit=(s:string)=>"零一二三四五六七八九".indexOf(s.replace("两","二"));
    const [a,b]=n.split("十");
    return String(b===undefined ? digit(a) : (a?digit(a):1)*10+(b?digit(b):0));
  });
  const [action,reason=""] = cmd.split(/因为|原因是|porque|由于/);
  if (/不要|别|取消|不换|明天|昨天|后天|mañana|\bno\b|互换|交换/.test(action)) return null;
  const match=action.match(/(?:mesa\s*|第?|t)(\d+)(?:号桌?|桌|台|号|(?=\s+a\s+)).*?(?:换到|改到|转到|移到|挪到|换成|换去|换|到| a )\s*(?:la\s+)?(?:mesa\s*|t)?(\d+)/);
  return match && {from:Number(match[1]),to:Number(match[2]),reason:reason.trim()};
}

export function VoiceMove({rows,day,onPick}:{rows:ReservaLocal[];day:string;onPick:(r:ReservaLocal,id:string,h:MoveHint|null)=>void}) {
  const [open,show]=useState(false);
  const [cmd,edit]=useState("");
  const [msg,say]=useState("");
  const [hint,setHint]=useState<MoveHint|null>(null);
  const [save,remember]=useState(false);
  const [ai,setAI]=useState(false);
  const [busy,wait]=useState(false);
  const [past,setPast]=useState<MoveHint[]>([]);
  const mic=useRef<{abort:()=>void}|null>(null);
  const version=useRef(0);
  function reset(){
    version.current++; mic.current?.abort(); mic.current=null;
    setHint(null); say(""); wait(false); remember(false);
  }
  useEffect(()=>()=>{version.current++; mic.current?.abort();},[]);
  function listen(lang:string){
    reset();
    const w=window as unknown as Record<string,new()=>{lang:string;start:()=>void;abort:()=>void;onresult:(e:{results:{transcript:string}[][]})=>void;onerror:()=>void;onend:()=>void}>;
    const id=version.current;
    try {
      const API=w.SpeechRecognition||w.webkitSpeechRecognition;
      const rec=new API(); mic.current=rec; rec.lang=lang;
      rec.onresult=e=>{if(id===version.current){edit(e.results[0][0].transcript);say("");}};
      rec.onerror=()=>{if(id===version.current)say("请改用键盘听写 · Usa el dictado del teclado");};
      rec.onend=()=>{if(id===version.current)say(m=>m==="🎙 …"?"":m);};
      say("🎙 …"); rec.start();
    } catch {say("请用键盘听写 · Usa el dictado del teclado");}
  }
  async function parse(){
    reset(); const id=version.current;
    let h:(MoveHint & {suggested?:boolean})|null=basicMove(cmd);
    if(ai){
      wait(true);
      try {
        const res=await fetch("/api/reservas/voice-move",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({command:cmd,memories:past})});
        if(!res.ok) throw Error();
        h=await res.json();
      } catch {if(id===version.current)say("AI 暂不可用 · Desactiva IA y prueba con dos números");return;}
      finally {if(id===version.current)wait(false);}
    }
    if(id!==version.current)return;
    if(!h||!Number.isInteger(h.from)||!Number.isInteger(h.to)||h.from===h.to||!rows.some(r=>r.mesaIds.includes("T"+h?.from))){
      say("核对日期、餐段和桌号 · Revisa fecha, turno y mesas");return;
    }
    if(h.suggested)say("根据偏好建议 · Sugerencia según preferencias");
    setHint({from:h.from,to:h.to,reason:String(h.reason||"").slice(0,100)});
  }
  return <div className="shrink-0 no-print">
    <button className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-bold text-white" onClick={()=>{reset();edit("");setPast(readHints());show(true);}}>🎙 换桌 · Voz</button>
    <Modal open={open} title={"🎙 "+day} onClose={()=>{reset();show(false);}}>
      <div className="space-y-3 text-sm">
        <p>仅当前日期和所选餐段 · Solo fecha y turno visibles</p>
        <div className="flex gap-4">{["zh-CN","es-ES"].map(l=><button key={l} className="rounded-lg bg-gray-100 p-3" onClick={()=>listen(l)}>🎙 {l==="zh-CN"?"中文":"Español"}</button>)}</div>
        <textarea className="w-full rounded-lg border p-2 text-base" maxLength={400} value={cmd} placeholder="12桌换到17桌，因为客人想靠窗 / Mesa 12 a 17 porque prefieren ventana" onChange={e=>{reset();edit(e.target.value);}}/>
        <label className="block"><input type="checkbox" checked={ai} onChange={e=>{reset();setAI(e.target.checked);}}/> AI · 将文字和偏好发给 OpenAI，请勿说个人信息 · Enviar texto y preferencias sin datos personales a OpenAI</label>
        <button disabled={busy||!cmd.trim()} className="rounded-lg bg-black p-3 text-white" onClick={parse}>{busy?"…":"查看方案 · Ver propuesta"}</button>
        <p role="status">{msg}</p>
        {hint && <>
          <strong>T{hint.from} → T{hint.to} · 选择客人 / Elige reserva</strong>
          <input className="w-full rounded-lg border p-2" placeholder="原因 / Motivo" value={hint.reason} maxLength={100} onChange={e=>setHint({...hint,reason:e.target.value})}/>
          <label className="block"><input type="checkbox" checked={save} onChange={e=>remember(e.target.checked)}/> 成功后在此设备记住原因 · Recordar en este dispositivo</label>
          {rows.filter(r=>r.mesaIds.includes("T"+hint.from)).sort((a,b)=>a.hora.localeCompare(b.hora)).map(r=>{
            const target=mesasDisponiblesParaCambio(r.id).find(m=>m.numero===hint.to);
            const ok=target && target.capacidad>=r.personas && r.mesaIds.length===1;
            return <button key={r.id} disabled={!ok} className="block w-full rounded-lg bg-emerald-100 p-3 disabled:opacity-50" onClick={()=>{if(target){show(false);onPick(r,target.id,save&&hint.reason.trim()?hint:null);}}}>{r.hora} · {r.nombre} · {r.personas} pax → T{hint.to} {!ok&&"· 请手动检查 / Revisar"}</button>;
          })}
        </>}
        {!!past.length&&<details><summary>偏好 · Preferencias ({past.length})</summary>{past.map((h,i)=><p key={i}>T{h.from} → T{h.to} · {h.reason}</p>)}<button onClick={()=>{localStorage.removeItem(hintKey);setPast([]);reset();}}>清除 · Borrar</button></details>}
      </div>
    </Modal>
  </div>;
}
