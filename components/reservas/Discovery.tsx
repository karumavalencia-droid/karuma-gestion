"use client";
import { useState } from "react";
import { answers } from "@/lib/marketing/discovery";

export function DiscoveryPicker({value, change,title}:{title?:string;value:string; change:(key:string)=>void}) {
  return <fieldset style={{minWidth:0, width:"100%", margin:"8px 0", padding:0, border:0}}>
    <legend style={{fontSize:13,fontWeight:600,marginBottom:6}}>{title && title+" · "}¿Cómo nos conociste? · Opcional</legend>
    <div style={{display:"flex",gap:6,overflowX:"auto",padding:"2px 2px 6px"}}>
      {Object.entries(answers).map(([key,label]) =>
        <button type="button" key={key} aria-pressed={key===value} onClick={()=>change(key===value?"":key)}
          style={{flex:"0 0 auto",maxWidth:175,minHeight:46,padding:"5px 12px",whiteSpace:"normal",
            lineHeight:"17px",fontSize:14,border:"1px solid #94a3b8",borderRadius:12,
            color:key===value?"white":"#1c3030",background:key===value?"#11655b":"white"}}>{label}</button>)}
    </div>
    {value && title && <button type="button" className="min-h-11 underline" onClick={()=>change("")}>Nuevo cliente · Borrar selección</button>}
  </fieldset>;
}

export function DiscoveryEditor({id,refresh}:{id:string;refresh:()=>void}) {
  const [value,change]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  async function save(){
    setBusy(true);
    try {
      const res=await fetch("/api/reservas/discovery-staff",{method:"POST",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({id,channel:value})});
      setMessage(res.ok?"Respuesta guardada":"No se pudo guardar. Revisa la respuesta actual.");
      refresh();
    } catch {setMessage("Comprueba la conexión y la respuesta actual.");}
    finally {setBusy(false);}
  }
  return <details className="min-w-0 text-sm">
    <summary className="cursor-pointer py-3">Registrar o corregir respuesta de sala</summary>
    <DiscoveryPicker value={value} change={v=>{change(v);setMessage("");}}/>
    <button type="button" className="min-h-11 rounded-lg bg-teal-800 px-3 text-white disabled:opacity-50" disabled={!value||busy} onClick={save}>Guardar respuesta</button>
    <span role="status"> {message}</span>
  </details>;
}
