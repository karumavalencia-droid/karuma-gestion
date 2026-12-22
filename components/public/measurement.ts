import { cleanDetail, getSource, getSourceDetail, validSource } from "@/lib/marketing/source";
const paths = ["/", "/web", "/en", "/restaurante", "/carta", "/contacto", "/grupos", "/reservas"];
type Action = "phone_click" | "whatsapp_click" | "booking_cta_click" | "directions_click" | "reservation_completed" | "karuma_page_view";
const seen = new Set<string>();
let last = "";
let allowed = false;
const key = "karuma.measurement";
export function publicPage() {
  return ["www.karuma.es","karuma.es"].includes(location.hostname) && paths.includes(location.pathname);
}
export function preference() {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function consent(value:boolean) {
  allowed = value;
  if (!value) {
    last="";
    try { sessionStorage.removeItem("karuma.origin"); } catch {}
  }
  try { localStorage.setItem(key, value ? "yes":"no"); } catch {}
}
function layer(){
  return ((window as Window & {dataLayer?:unknown[]}).dataLayer ??= []);
}
function tag(...args:unknown[]) {
  // Google reads gtag commands as an Arguments object.
  void args;
  // eslint-disable-next-line prefer-rest-params
  layer().push(arguments);
}
// First identifiable touch in this tab, capped at 30 minutes.
export function bookingOrigin(){
  try {
    if (!allowed || preference()!=="yes" || !publicPage()) return undefined;
    const channel = getSource(location.search,document.referrer);
    const now = Date.now();
    const [stamp,old] = (sessionStorage.getItem("karuma.origin") || "").split(":");
    if (validSource(old) && now>=Number(stamp) && now-Number(stamp)<1800000 &&
        (old!=="direct_unknown" || channel==="direct_unknown")) return old;
    const d = getSourceDetail(location.search,document.referrer);
    sessionStorage.setItem("karuma.origin",[now,channel,...(d ? [d.platform,d.traffic,d.method,d.campaign||"",d.ad||""] : [])].join(":"));
    return channel;
  } catch { return undefined; }
}
// Detalle guardado junto al canal en el mismo primer contacto; nunca se mezcla con otra visita.
export function bookingDetail(){
  const channel = bookingOrigin();
  if (channel!=="ai") return undefined;
  try {
    const [,,platform,traffic,method,campaign,ad] = (sessionStorage.getItem("karuma.origin") || "").split(":");
    return cleanDetail(channel,{platform,traffic,method,campaign,ad});
  } catch { return undefined; }
}
const tags: Record<string,[string,string]> = {
  google_ads:["google","cpc"], google_maps:["google_maps","organic"],
  instagram:["instagram","referral"], facebook:["facebook","referral"],
  tiktok:["tiktok","referral"], thefork:["thefork","referral"],
  ai:["ai_assistant","referral"], organic_search:["search","organic"]
};
export function measure(event:Action){
  try {
    if (!allowed || !publicPage() || preference()==="no") return;
    const path = location.pathname;
    const params = new URLSearchParams(location.search);
    const fields: Record<string,string> = {page_location: location.origin+path, page_referrer:""};
    for (const k of ["utm_source","utm_medium","utm_campaign","utm_content"]) {
      const value = params.get(k) || "";
      fields[k] = /^[a-z0-9_-]{1,80}$/i.test(value) ? value : "";
    }
    const source = bookingOrigin();
    if (source && tags[source] && !fields.utm_source) {
      [fields.utm_source,fields.utm_medium]=tags[source];
    }
    // The deployed GTM v4 route filter excludes /grupos.
    if(path==="/grupos"){
      const id="G-RS4BBR1MKV";
      if(event==="karuma_page_view") {
        const settings={allow_google_signals:false,allow_ad_personalization_signals:false,...fields};
        tag("config",id,{...settings,send_page_view:false});
        tag("config","AW-18139769854",{...settings,send_page_view:true});
      }
      tag("event",event==="karuma_page_view"?"page_view":event,{...fields,campaign_source:fields.utm_source,campaign_medium:fields.utm_medium,send_to:id});
    } else layer().push({...fields,event});
  } catch { /* Measurement must not interrupt a booking. */ }
}
export function pageView(){
  if(!allowed || !publicPage() || last===location.pathname) return;
  last=location.pathname;
  measure("karuma_page_view");
}
export function confirmed(data:{ok?:boolean; reservaId?:string; duplicate?:boolean}){
  if(!allowed || location.pathname!=="/reservas" || !data.ok || data.duplicate || !data.reservaId || seen.has(data.reservaId)) return;
  seen.add(data.reservaId);
  measure("reservation_completed");
}
