"use client";
import {useEffect,useState} from "react";
import {usePathname} from "next/navigation";
import {consent, measure, pageView, preference, publicPage} from "./measurement";

export function GoogleTagManager(){
  const path=usePathname();
  const [choice,choose]=useState<string|null>("loading");
  useEffect(()=>{
    if(!publicPage()) return;
    choose(preference());
  },[path]);
  useEffect(()=>{
    if(choice!=="yes" || !publicPage()) return;
    consent(true);
    if(!document.getElementById("karuma-google-tag-manager")){
      const layer=((window as Window & {dataLayer?:unknown[]}).dataLayer ??= []);
      layer.push({"gtm.start":Date.now(),event:"gtm.js"});
      const script=document.createElement("script");
      script.id="karuma-google-tag-manager";
      script.async=true;
      script.src="https://www.googletagmanager.com/gtm.js?id=GTM-TRSG3HFN";
      document.head.appendChild(script);
    }
    pageView();
    function click(e:MouseEvent){
      const link=e.target instanceof Element && e.target.closest("a");
      if(!link) return;
      if(link.protocol==="tel:") measure("phone_click");
      else if(link.hostname==="wa.me") measure("whatsapp_click");
      else if(link.origin===location.origin && link.pathname==="/reservas") measure("booking_cta_click");
      else if(link.hostname==="maps.app.goo.gl" || (link.hostname==="www.google.com" && link.pathname.startsWith("/maps"))) measure("directions_click");
    }
    document.addEventListener("click",click,true);
    return ()=>document.removeEventListener("click",click,true);
  },[choice,path]);
  if(choice==="loading" || !publicPage()) return null;
  function save(value:boolean){
    consent(value);
    choose(value?"yes":"no");
    if(!value && document.getElementById("karuma-google-tag-manager")) location.reload();
  }
  return choice===null ? <aside className="fixed inset-x-3 bottom-20 z-[100] mx-auto max-w-md rounded-xl border bg-white p-4 text-sm text-stone-900 shadow-xl">
    Usamos cookies de Google Analytics y Google Ads para medir visitas, consultas y reservas. Puedes reservar sin aceptarlas.
    <div className="mt-3 flex justify-around"><button type="button" className="rounded border px-5 py-2" onClick={()=>save(false)}>Rechazar</button><button type="button" className="rounded border px-5 py-2" onClick={()=>save(true)}>Aceptar</button></div>
  </aside> : <button type="button" className="block bg-white px-3 py-1 text-xs text-stone-700 underline" onClick={()=>choose(null)}>Configurar cookies</button>;
}
