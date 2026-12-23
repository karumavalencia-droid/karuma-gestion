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
  const mic=useRef<{abort:()=>void;stop:()=>void}|null>(null);
  const [active,setActive]=useState(false);
  const box=useRef<HTMLTextAreaElement>(null);
  const version=useRef(0);
  function reset(){
    version.current++; mic.current?.abort(); mic.current=null;
    setActive(false); setHint(null); say(""); wait(false); remember(false);
  }
  useEffect(()=>()=>{version.current++; mic.current?.abort();},[]);
  const denied="麦克风或语音识别被拒绝，请检查 Safari 网站权限 · Revisa permisos de Safari";
  const fallback="点「键盘听写」，再按键盘上的麦克风 · Usa el micrófono del teclado";
  async function testMic(){
    reset(); const id=version.current;
    setActive(true); say("正在请求麦克风权限 · Solicitando permiso…");
    const timer=setTimeout(()=>{if(id===version.current){reset();say("未收到权限响应 · Sin respuesta");}},12000);
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const ok=stream.getAudioTracks().some(t=>t.readyState==="live"&&!t.muted);
      stream.getTracks().forEach(t=>t.stop());
      if(id===version.current)say(ok?"麦克风可打开。点中文开始说话 · Micrófono disponible":"没有可用音轨 · Sin audio");
    } catch(e){
      if(id===version.current)say(e instanceof Error && e.name==="NotAllowedError"?denied:"麦克风无法打开 · "+(e instanceof Error?e.name:"Error"));
    } finally {clearTimeout(timer);if(id===version.current)setActive(false);}
  }
  function listen(lang:string){
    reset(); edit("");
    const w=window as unknown as Record<string,new()=>{lang:string;interimResults:boolean;start:()=>void;stop:()=>void;abort:()=>void;onstart:()=>void;onresult:(e:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void;onerror:(e:{error:string})=>void;onend:()=>void}>;
    const id=version.current;
    let heard="";
    let timer:ReturnType<typeof setTimeout>;
    function finish(message:string){
      if(id!==version.current)return;
      reset();say(message);
    }
    const done=()=>finish(heard?"请核对文字，再查看方案 · Revisa el texto":"没有识别到文字 · "+fallback);
    try {
      const API=w.SpeechRecognition||w.webkitSpeechRecognition;
      if(!API){say(fallback);return;}
      const rec=new API(); rec.lang=lang; rec.interimResults=true;
      const stop=()=>{
        clearTimeout(timer);
        say("正在识别 · Procesando…");
        timer=setTimeout(done,3000);
        try{rec.stop();}catch{done();}
      };
      mic.current={stop,abort:()=>{clearTimeout(timer);try{rec.abort();}catch{}}};
      rec.onstart=()=>{if(id===version.current)say("正在听，请说话 · Escuchando…");};
      rec.onresult=e=>{
        if(id!==version.current)return;
        heard=Array.from(e.results,r=>r[0].transcript).join(" ").trim();
        edit(heard.slice(0,400));
      };
      rec.onerror=e=>finish(["not-allowed","service-not-allowed"].includes(e.error)?denied:
        e.error==="audio-capture"?"无法采集声音，请点测试麦克风 · Prueba el micrófono":
        "识别失败 ("+e.error+") · "+fallback);
      rec.onend=done;
      setActive(true);say("正在启动，请允许使用麦克风 · Iniciando…");
      timer=setTimeout(stop,15000);
      rec.start();
    } catch {finish(fallback);}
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
    setHint({from:h.from,to:h.to,reason:String(h.reason||"").trim().toLowerCase()===cmd.trim().toLowerCase()?"":String(h.reason||"").slice(0,100)});
  }
  return <div className="shrink-0 no-print">
    <button className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-bold text-white" onClick={()=>{reset();edit("");setPast(readHints());show(true);}}>🎙 换桌 · Voz</button>
    <Modal open={open} title={"🎙 "+day} onClose={()=>{reset();show(false);}}>
      <div className="space-y-3 text-sm">
        <p>仅当前日期和所选餐段 · Solo fecha y turno visibles</p>
        <div className="flex gap-4">{["zh-CN","es-ES"].map(l=><button key={l} disabled={active} className="rounded-lg bg-gray-100 p-3" onClick={()=>listen(l)}>🎙 {l==="zh-CN"?"中文":"Español"}</button>)}</div>
        <p role="status" className="font-bold text-teal-800">{msg}</p>
        {active?<button className="rounded-lg bg-red-600 p-3 text-white" onClick={()=>mic.current?mic.current.stop():reset()}>■ 停止 · Parar</button>:
          <div className="flex flex-wrap gap-3 text-teal-800">
            <button onClick={testMic}>测试麦克风 · Probar micro</button>
            <button onClick={()=>{reset();box.current?.focus();say(fallback);}}>键盘听写 · Dictado</button>
          </div>}
        <textarea ref={box} className="w-full rounded-lg border p-2 text-base" maxLength={400} value={cmd} placeholder="12桌换到17桌，因为客人想靠窗 / Mesa 12 a 17 porque prefieren ventana" onChange={e=>{reset();edit(e.target.value);}}/>
        <label className="block"><input type="checkbox" checked={ai} onChange={e=>{reset();setAI(e.target.checked);}}/> AI · 将文字和偏好发给 OpenAI，请勿说个人信息 · Enviar texto y preferencias sin datos personales a OpenAI</label>
        <button disabled={active||busy||!cmd.trim()} className="block rounded-lg bg-black p-3 text-white" onClick={parse}>{busy?"…":"查看方案 · Ver propuesta"}</button>
        
        {hint && <>
          <p className="font-bold">T{hint.from} → T{hint.to} · 尚未换桌 / Pendiente de confirmar</p>
          <input className="w-full rounded-lg border p-2" placeholder="换桌原因（可选） / Motivo opcional" value={hint.reason} maxLength={100} onChange={e=>setHint({...hint,reason:e.target.value})}/>
          <label className="block"><input type="checkbox" checked={save} onChange={e=>remember(e.target.checked)}/> 只保存偏好，换桌请点下方按钮 · Recordar motivo en este dispositivo</label>
          {rows.filter(r=>r.mesaIds.includes("T"+hint.from)).sort((a,b)=>a.hora.localeCompare(b.hora)).map(r=>{
            const target=mesasDisponiblesParaCambio(r.id).find(m=>m.numero===hint.to);
            const problem=r.mesaIds.length!==1?"涉及拼桌，请手动换桌 · Mesas unidas":!target?"目标桌不可选 · Mesa no disponible":target.capacidad<r.personas?"座位不足 · Capacidad insuficiente":"";
            const ok=!problem;
            return <button key={r.id} disabled={!ok} className="block w-full rounded-xl bg-teal-700 p-3 font-bold text-white disabled:bg-amber-100 disabled:text-amber-900" onClick={()=>{if(target){show(false);onPick(r,target.id,save&&hint.reason.trim()?hint:null);}}}>{r.hora} · {r.nombre} · {r.personas} pax → T{hint.to} <span className="block mt-1">{problem||"下一步 · Revisar cambio →"}</span></button>;
          })}
        </>}
        {!!past.length&&<details><summary>偏好 · Preferencias ({past.length})</summary>{past.map((h,i)=><p key={i}>T{h.from} → T{h.to} · {h.reason}</p>)}<button onClick={()=>{localStorage.removeItem(hintKey);setPast([]);reset();}}>清除 · Borrar</button></details>}
      </div>
    </Modal>
  </div>;
}
