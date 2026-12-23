"use client";

import { CancelledBookings, useGuestHistory } from "@/components/reservas/GuestHistory";
import { fetchStaffReservation } from "@/lib/reservas/client-mutations";
import { restaurantDate } from "@/lib/reservas/view-time";
import { useMemo, useEffect, useState, useCallback, useRef } from "react";
import { Plus, Search, AlertCircle, X, CheckCircle, RefreshCw, Printer, Clock, Mail, MessageCircle } from "lucide-react";
import { ReservasNav } from "@/components/reservas/ReservasNav";
import { ResumenServicios } from "@/components/reservas/ResumenServicios";
import { TimeSlotPicker } from "@/components/reservas/TimeSlotPicker";
import {
  canMoveReservation,
  compareReservationListOrder,
  countReservedTables,
  getReservationGuests,
  getReservationService,
  isActiveReservation,
  isTableBlockReservation,
} from "@/lib/reservas/helpers";
import { syncAndLoadReservas } from "@/lib/reservas/sync";
import { setSharedServicio } from "@/lib/reservas/shared-view";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  updateEstado,
  liberarMesa,
  sentarReserva,
  desSentarReserva,
  cambiarMesas,
  mesasDisponiblesParaCambio,
  desplazarReserva,
  renombrarReserva,
  getMesasConEstado,
  slotsPlano,
  defaultHoraPlano,
  servicioActual,
  mesaLabel,
  MESAS_SEED,
  MAX_DIAS,
  loadReservas,
  saveReservas,
  storeCreatedReservation,
  addEspera,
  loadEspera,
  updateEspera,
  type MesaConEstado,
  type ReservaLocal,
  type EstadoLocal,
  type ServicioLocal,
  type MesaLocal,
  type EsperaLocal,
  type CanalLocal,
} from "@/lib/reservas/local-store";
import { Analytics } from "./Analytics";
import { MesCalendar } from "./MesCalendar";

// ─── Constants ────────────────────────────────────────────────────────────────

const ESTADO_STYLE: Record<EstadoLocal, { bg: string; text: string; label: string }> = {
  pendiente:  { bg: "bg-yellow-100",  text: "text-yellow-700",  label: "Pendiente"  },
  confirmada: { bg: "bg-emerald-100", text: "text-emerald-700", label: "Confirmada" },
  llegada:    { bg: "bg-pink-100",    text: "text-pink-800",    label: "En espera"  },
  sentada:    { bg: "bg-emerald-700", text: "text-white",       label: "En mesa"    },
  walkin:     { bg: "bg-emerald-700", text: "text-white",       label: "Walk-In"    },
  finished:   { bg: "bg-gray-100",    text: "text-gray-500",    label: "Finalizada" },
  "no-show":  { bg: "bg-gray-100",    text: "text-gray-500",    label: "No Show"    },
  cancelada:  { bg: "bg-gray-100",    text: "text-gray-400",    label: "Cancelada"  },
};
const BLOCK_ESTADO_STYLE = { bg: "bg-rose-100", text: "text-rose-700", label: "Bloqueo" };

const CANAL_LABELS: Record<CanalLocal, string> = {
  google:     "🔍 Google",
  instagram:  "📸 Instagram",
  telefono:   "📞 Teléfono",
  web:        "🌐 Web",
  presencial: "🏠 Presencial",
  otro:       "Otro",
};

function hoy() { return restaurantDate(); }
const FECHA_KEY = "karuma_shared_fecha";
function getSharedFecha() {
  if (typeof window === "undefined") return hoy();
  return localStorage.getItem(FECHA_KEY) || hoy();
}
function setSharedFecha(f: string) {
  if (typeof window !== "undefined") localStorage.setItem(FECHA_KEY, f);
}
function maxFecha() {
  const d = new Date(); d.setDate(d.getDate() + MAX_DIAS);
  return d.toISOString().split("T")[0];
}
function autoServicio(): ServicioLocal {
  return servicioActual();
}
function toMin(hora: string) { const [h, m] = hora.split(":").map(Number); return h * 60 + m; }

function canMoveLocalReservation(reserva: ReservaLocal): boolean {
  return !isTableBlockReservation(reserva) && canMoveReservation(reserva.estado);
}

function duracionBloqueoLabel(minutos?: number) {
  const total = minutos ?? 90;
  return total < 60 ? `${total} min` : `${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ""}`;
}

// Lee la lista de espera compartida (Supabase). Devuelve null si el API no responde,
// para que el llamador caiga a la copia de localStorage.
async function fetchEsperaRemota(fecha: string): Promise<EsperaLocal[] | null> {
  try {
    const res = await fetch(`/api/reservas/lista-espera?fecha=${fecha}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      entradas?: {
        id: string; fecha: string; servicio: string; nombre: string; telefono: string;
        personas: number; notas: string | null; estado: EsperaLocal["estado"]; created_at: string;
      }[];
    };
    return (data.entradas ?? []).map((e) => ({
      id: e.id,
      fecha: e.fecha,
      servicio: (e.servicio === "cena" ? "cena" : "comida") as ServicioLocal,
      nombre: e.nombre,
      telefono: e.telefono,
      personas: e.personas,
      notas: e.notas ?? "",
      creadoEn: e.created_at,
      estado: e.estado,
    }));
  } catch {
    return null;
  }
}

function canRequestReview(reserva: ReservaLocal): boolean {
  return Boolean(
    reserva.email &&
    !reserva.reviewEmailSentAt &&
    reserva.estado === "finished",
  );
}

// WhatsApp como alternativa para clientes sin email (reservas por teléfono / walk-in).
function canWhatsappReview(reserva: ReservaLocal): boolean {
  return Boolean(
    reserva.telefono &&
    reserva.estado === "finished",
  );
}

function whatsappReviewUrl(telefono: string, nombre: string, reviewLink: string): string {
  const digits = telefono.replace(/\D/g, "");
  const phone = digits.length === 9 ? `34${digits}` : digits;
  const saludo = nombre.trim() ? `Hola ${nombre.trim()}!` : "Hola!";
  const texto = `${saludo} Gracias por visitar Karuma Sushi & Grill. Si disfrutaste la experiencia, nos ayudaria mucho una resena en Google: ${reviewLink}`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(texto)}`;
}

function getMealStats(reservas: ReservaLocal[], servicio: ServicioLocal) {
  const activas = reservas.filter(
    (r) => isActiveReservation(r.estado) && getReservationService(r) === servicio && !isTableBlockReservation(r),
  );
  return {
    pax: activas.reduce((s, r) => s + getReservationGuests(r), 0),
    mesas: countReservedTables(activas),
    total: activas.length,
  };
}

// ─── Shared components ────────────────────────────────────────────────────────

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

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-semibold uppercase tracking-wider text-gray-500">
        {label}{required && <span className="ml-1 text-red-400">*</span>}
      </label>
      {children}
    </div>
  );
}

const inp = "w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-karuma-500 focus:outline-none";

function MesaPicker({ mesas, selected, onToggle }: {
  mesas: MesaLocal[]; selected: string[]; onToggle: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {mesas.map((m) => {
        const sel = selected.includes(m.id);
        return (
          <button key={m.id} onClick={() => onToggle(m.id)}
            className={`rounded-lg border-2 py-1.5 text-center transition-colors ${
              sel ? "border-karuma-600 bg-karuma-50 text-karuma-700 font-bold"
                  : "border-gray-200 bg-gray-50 text-gray-500 hover:border-gray-400"
            }`}>
            <p className="text-xs font-bold">T{m.numero}</p>
            <p className="text-[9px] text-gray-500">{m.capacidad}p</p>
          </button>
        );
      })}
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────


type MoveHint = {from:number;to:number;reason:string};
const hintKey = "karuma.moveHints.v1";
function readHints(): MoveHint[] {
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

function VoiceMove({rows,day,onPick}:{rows:ReservaLocal[];day:string;onPick:(r:ReservaLocal,id:string,h:MoveHint|null)=>void}) {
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
  return <div className="mb-2 no-print">
    <button className="rounded-xl bg-gray-900 px-4 py-2 text-sm text-white" onClick={()=>{reset();edit("");setPast(readHints());show(true);}}>🎙 换桌 · Cambiar mesa</button>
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

export default function ReservasPage() {
  const [reservas, setReservas] = useState<ReservaLocal[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [espera, setEspera] = useState<EsperaLocal[]>([]);

  // Mesa-panel inline state (walk-in desde el plano)
  const [mesaSel, setMesaSel] = useState<MesaConEstado | null>(null);
  const [wiInlineMesa, setWiInlineMesa] = useState<MesaConEstado | null>(null);
  const [wiInlineMesaIds, setWiInlineMesaIds] = useState<string[]>([]); // varias mesas para grupos grandes
  const [wiInlinePersonas, setWiInlinePersonas] = useState(2);
  const [wiInlineNombre, setWiInlineNombre] = useState("");
  const [wiInlineError, setWiInlineError] = useState("");

  // ── Filters ────────────────────────────────────────────────────────────────
  const [fecha, setFecha] = useState(getSharedFecha);
  type VistaServicio = "" | ServicioLocal | "dia";
  const [vistaServicio, setVistaServicio] = useState<VistaServicio>(autoServicio);
  const [estadoFiltro, setEstadoFiltro] = useState<EstadoLocal | "">("");
  const [busqueda, setBusqueda] = useState("");
  const [horaInicio, setHoraInicio] = useState("");
  const [horaFin, setHoraFin] = useState("");
  const [horaPanel, setHoraPanel] = useState(() => defaultHoraPlano(getSharedFecha(), "cena"));

  const [toast, setToast] = useState("");
  const [renameR, setRenameR] = useState<ReservaLocal | null>(null);
  const [renameName, setRenameName] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [confirmationSendingId, setConfirmationSendingId] = useState<string | null>(null);
  const [reviewSendingId, setReviewSendingId] = useState<string | null>(null);
  const [reviewLink, setReviewLink] = useState("");

  // Bloquear mesa desde el modal del plano
  const [blockInline, setBlockInline] = useState(false);
  const [blockHora, setBlockHora] = useState("");
  const [blockDuracion, setBlockDuracion] = useState(90);
  const [blockError, setBlockError] = useState("");
  const [blockSaving, setBlockSaving] = useState(false);

  // ── Nueva Reserva ──────────────────────────────────────────────────────────
  const [showNueva, setShowNueva] = useState(false);
  const [nFecha, setNFecha] = useState(hoy);
  const [nHora, setNHora] = useState(() => defaultHoraPlano(hoy(), autoServicio()));
  const [nServicio, setNServicio] = useState<ServicioLocal>(autoServicio);
  const [nPersonas, setNPersonas] = useState(2);
  const [nNombre, setNNombre] = useState("");
  const [nTelefono, setNTelefono] = useState("");
  const [nEmail, setNEmail] = useState("");
  const [nNotas, setNNotas] = useState("");
  const [nMesaIds, setNMesaIds] = useState<string[]>([]);
  const [nCanal, setNCanal] = useState<CanalLocal>("telefono");
  const [nError, setNError] = useState("");
  const [nExito, setNExito] = useState<{
    mesaIds: string[];
    nombre: string;
    fecha: string;
    hora: string;
    personas: number;
    emailSent: boolean | null;
  } | null>(null);

  // ── Walk-In ────────────────────────────────────────────────────────────────
  const [showWI, setShowWI] = useState(false);
  const [wPersonas, setWPersonas] = useState(2);
  const [wNombre, setWNombre] = useState("");
  const [wTelefono, setWTelefono] = useState("");
  const [wNotas, setWNotas] = useState("");
  const [wMesaIds, setWMesaIds] = useState<string[]>([]);
  const [wCanal, setWCanal] = useState<CanalLocal>("presencial");
  const [wError, setWError] = useState("");
  const [wExito, setWExito] = useState<{ mesaIds: string[]; personas: number } | null>(null);

  // ── Lista de espera ────────────────────────────────────────────────────────
  const [showAddEspera, setShowAddEspera] = useState(false);
  const [eNombre, setENombre] = useState("");
  const [eTelefono, setETelefono] = useState("");
  const [ePersonas, setEPersonas] = useState(2);
  const [eNotas, setENotas] = useState("");
  const [eServicio, setEServicio] = useState<ServicioLocal>(autoServicio);

  // ── Vista ──────────────────────────────────────────────────────────────────
  type PanelVista = "dia" | "mes" | "analytics";
  const [panel, setPanel] = useState<PanelVista>("dia");

  // ── Desplazar ──────────────────────────────────────────────────────────────
  const [desplazarR, setDesplazarR] = useState<ReservaLocal | null>(null);
  const [despHora, setDespHora] = useState("");
  const [despFecha, setDespFecha] = useState("");
  const [despErr, setDespErr] = useState("");

  // ── Sentar / Cambiar mesa ──────────────────────────────────────────────────
  const [seatR, setSeatR] = useState<ReservaLocal | null>(null);
  const [seatIds, setSeatIds] = useState<string[]>([]);
  const [seatErr, setSeatErr] = useState("");
  const [moveMemory,setMoveMemory]=useState<MoveHint|null>(null);
  const [changeR, setChangeR] = useState<ReservaLocal | null>(null);
  const [changeIds, setChangeIds] = useState<string[]>([]);
  const [changeErr, setChangeErr] = useState("");

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(""), 3000); };

  const selectVistaServicio = (servicio: VistaServicio) => {
    setVistaServicio(servicio);
    if (servicio === "comida" || servicio === "cena") {
      setSharedServicio(servicio);
    }
  };

  const guestBadge = useGuestHistory(fecha, reservas);
  const loadVersion = useRef(0);
  // ── Load ───────────────────────────────────────────────────────────────────
  const servicioPlano: ServicioLocal = vistaServicio === "cena" ? "cena" : "comida";

  const refreshLocal = useCallback(() => {
    const all = loadReservas().filter((r) => r.fecha === fecha);
    setReservas(all);
    setLoaded(true);
  }, [fecha]);

  const reload = useCallback(async () => {
    const version = ++loadVersion.current;
    // Espera compartida primero (Supabase); localStorage como respaldo.
    void fetchEsperaRemota(fecha).then((remota) => {
      if (version !== loadVersion.current) return;
      setEspera(remota ?? loadEspera().filter((e) => e.fecha === fecha));
    });
    return syncAndLoadReservas(fecha).then((all) => {
      if (version !== loadVersion.current) return;
      setReservas(all);
      setLoaded(true);
    }).catch(() => {
      if (version !== loadVersion.current) return;
      const all = loadReservas().filter((r) => r.fecha === fecha);
      setReservas(all);
      setLoaded(true);
    });
  }, [fecha]);

  const mesas = useMemo(() => getMesasConEstado(fecha, servicioPlano, horaPanel, [], reservas), [fecha, servicioPlano, horaPanel, reservas]);
  useEffect(() => {
    refreshLocal();
    void reload();
    return () => { loadVersion.current++; };
  }, [refreshLocal, reload]);

  useEffect(() => {
    fetch("/api/reservas/config", { cache: "no-store" })
      .then((r) => r.json())
      .then((c: { google_review_link?: string | null }) => setReviewLink(c.google_review_link?.trim() ?? ""))
      .catch(() => {});
  }, []);

  // Al abrir/cambiar de mesa, cerrar el mini-formulario de bloqueo.
  useEffect(() => {
    setBlockInline(false);
    setBlockError("");
  }, [mesaSel]);

  // Visor del plano por hora en el panel lateral.
  useEffect(() => { setHoraPanel(defaultHoraPlano(fecha, servicioPlano)); }, [fecha, servicioPlano]);

  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const ch = sb.channel("reservas_admin_sync");
    let pending: ReturnType<typeof setTimeout>;
    const schedule = () => {
      clearTimeout(pending);
      pending = setTimeout(() => { void reload(); }, 100);
    };
    for (const table of ["reservas", "mesas", "table_sessions"] as const) {
      ch.on("postgres_changes", { event: "*", schema: "public", table }, schedule);
    }
    ch.subscribe();
    return () => { clearTimeout(pending); void ch.unsubscribe(); };
  }, [reload]);

  // ── Derived stats per service ──────────────────────────────────────────────
  const statsComida = getMealStats(reservas, "comida");
  const statsCena = getMealStats(reservas, "cena");

  // ── Filters ────────────────────────────────────────────────────────────────
  const servicioFiltro: ServicioLocal | "" = vistaServicio === "dia" ? "" : vistaServicio;
  const filtradas = reservas.filter((r) => {
    if (servicioFiltro && r.servicio !== servicioFiltro) return false;
    if (estadoFiltro && r.estado !== estadoFiltro) return false;
    if (busqueda) {
      const q = busqueda.toLowerCase();
      if (!r.nombre.toLowerCase().includes(q) && !r.telefono.includes(q)) return false;
    }
    if (horaInicio && toMin(r.hora) < toMin(horaInicio)) return false;
    if (horaFin   && toMin(r.hora) > toMin(horaFin))     return false;
    return true;
  }).sort(compareReservationListOrder);

  // ── Actions ────────────────────────────────────────────────────────────────
  async function handleResendConfirmation(r: ReservaLocal) {
    if (!r.email) {
      showToast("Esta reserva no tiene email.");
      return;
    }

    setConfirmationSendingId(r.id);
    try {
      const response = await fetch("/api/reservas/reenviar-confirmacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; sentAt?: string };
      if (!response.ok || !json.ok) {
        showToast(json.error ?? "No se pudo enviar la confirmación.");
        return;
      }
      const sentAt = json.sentAt ?? new Date().toISOString();
      const nextReservas = loadReservas().map((item) =>
        item.id === r.id ? { ...item, confirmationEmailSentAt: sentAt } : item,
      );
      saveReservas(nextReservas);
      setReservas((current) => current.map((item) =>
        item.id === r.id ? { ...item, confirmationEmailSentAt: sentAt } : item,
      ));
      void reload();
      showToast(r.confirmationEmailSentAt ? "Confirmación reenviada" : "Confirmación enviada");
    } catch {
      showToast("No se pudo enviar la confirmación.");
    } finally {
      setConfirmationSendingId(null);
    }
  }

  async function handleSendReview(r: ReservaLocal) {
    if (!r.email) {
      showToast("Esta reserva no tiene email.");
      return;
    }

    setReviewSendingId(r.id);
    try {
      const response = await fetch("/api/reservas/enviar-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; alreadySent?: boolean; sentAt?: string };
      if (!response.ok || !json.ok) {
        showToast(json.error ?? "No se pudo enviar la solicitud.");
        return;
      }
      const sentAt = json.sentAt ?? new Date().toISOString();
      setReservas((current) =>
        current.map((item) => item.id === r.id ? { ...item, reviewEmailSentAt: sentAt } : item),
      );
      reload();
      showToast(json.alreadySent ? "La solicitud ya estaba enviada" : "Solicitud de reseña enviada");
    } catch {
      showToast("No se pudo enviar la solicitud.");
    } finally {
      setReviewSendingId(null);
    }
  }

  async function mutateLocal(
    mutate: () => { ok: boolean; error?: string } | void,
    request: (() => Promise<Response>) | null,
    success: string,
  ): Promise<boolean> {
    const snapshot = loadReservas();
    const result = mutate();
    if (result && !result.ok) { showToast(result.error ?? "No se pudo actualizar."); return false; }
    refreshLocal();
    try {
      if (request) {
        const response = await request();
        const json = await response.json().catch(() => ({})) as { ok?: boolean; error?: string };
        if (!response.ok || !json.ok) throw new Error(json.error ?? "No se pudo guardar el cambio.");
      }
      await reload();
      showToast(success);
      return true;
    } catch (error) {
      saveReservas(snapshot);
      refreshLocal();
      showToast(error instanceof Error ? error.message : "No se pudo guardar el cambio.");
      return false;
    }
  }

  async function submitRename() {
    if (!renameR || renameSaving) return;
    const current = renameR;
    setRenameSaving(true);
    try {
      const ok = await mutateLocal(() => renombrarReserva(current.id, renameName), current.origen ? () => fetchStaffReservation("/api/reservas/actualizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "renombrar", id: current.id, nombre: renameName.trim() }),
      }) : null, "Nombre de la reserva actualizado");
      if (ok) setRenameR(null);
    } finally {
      setRenameSaving(false);
    }
  }

  async function handleEstado(r: ReservaLocal, estado: EstadoLocal) {
    setCancelId(null);
    await mutateLocal(() => updateEstado(r.id, estado), r.origen ? () => fetchStaffReservation("/api/reservas/actualizar-estado", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id, estado }),
      }) : null, "Estado actualizado");
  }

  async function handleLiberar(r: ReservaLocal) {
    await mutateLocal(() => liberarMesa(r.id), r.origen ? () => fetchStaffReservation("/api/reservas/actualizar-estado", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id, estado: "finished" }),
      }) : null, "Mesa liberada");
  }

  async function handleDesSentar(r: ReservaLocal) {
    const res = desSentarReserva(r.id);
    if (!res.ok) { showToast(res.error); return; }
    if (r.origen) {
      // Esperar la respuesta antes de recargar: si no, la sincronización lee el
      // estado antiguo de Supabase y revierte el cambio local.
      try {
        await fetchStaffReservation("/api/reservas/actualizar-estado", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: r.id, estado: "confirmada" }),
        });
      } catch { /* sin red: el local ya está actualizado */ }
    }
    reload(); showToast("Reserva devuelta a confirmada");
  }

  function openSeat(r: ReservaLocal) { setSeatR(r); setSeatIds(r.mesaIds.length ? r.mesaIds : []); setSeatErr(""); }
  async function submitSeat() {
    if (!seatR) return;
    const current = seatR;
    const ok = await mutateLocal(() => sentarReserva(current.id, seatIds.length ? seatIds : undefined, Boolean(current.origen)), current.origen ? () => fetchStaffReservation("/api/reservas/actualizar-estado", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: current.id, estado: "sentada", mesaIds: loadReservas().find((r) => r.id === current.id)?.mesaIds.map((id) => Number(id.slice(1))) }),
      }) : null, "Cliente sentado");
    if (ok) setSeatR(null);
  }

  function openDesplazar(r: ReservaLocal) {
    setDesplazarR(r); setDespHora(r.hora); setDespFecha(r.fecha); setDespErr("");
  }
  async function submitDesplazar() {
    if (!desplazarR || !despHora) return;
    const current = desplazarR;
    const ok = await mutateLocal(() => desplazarReserva(current.id, despHora, despFecha !== current.fecha ? despFecha : undefined, Boolean(current.origen)), current.origen ? () => fetchStaffReservation("/api/reservas/actualizar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "editar",
          id: current.id,
          fecha: despFecha,
          hora: despHora,
        }),
      }) : null, "Reserva desplazada");
    if (ok) setDesplazarR(null);
  }

  function openChange(r: ReservaLocal) { setMoveMemory(null); setChangeR(r); setChangeIds([]); setChangeErr(""); }
  async function submitChange() {
    if (!changeR) return;
    if (!changeIds.length) { setChangeErr("Selecciona al menos una mesa."); return; }
    const current = changeR;
    const ok = await mutateLocal(() => cambiarMesas(current.id, changeIds), current.origen ? () => fetchStaffReservation("/api/reservas/actualizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "cambiar-mesa",
          id: current.id,
          mesaIds: changeIds.map((id) => Number(id.replace("T", ""))),
        }),
      }) : null, "Mesa actualizada");
    if (ok) {
      setChangeR(null);
      if(moveMemory && changeIds.length===1 && changeIds[0]==="T"+moveMemory.to){
        try { localStorage.setItem(hintKey,JSON.stringify([moveMemory,...readHints()].slice(0,8))); }
        catch { window.alert("换桌成功，但无法保存偏好 · Mesa cambiada sin guardar preferencia"); }
      }
      setMoveMemory(null);
    }
  }

  // ── Nueva Reserva ──────────────────────────────────────────────────────────
  function openNueva() {
    const servicio = servicioPlano;
    setNFecha(fecha); setNServicio(servicio);
    setNHora(defaultHoraPlano(fecha, servicio));
    setNError(""); setNExito(null); setShowNueva(true);
  }

  async function submitNueva() {
    setNError("");
    if (!nFecha || !nHora) { setNError("Fecha y hora son obligatorias."); return; }
    if (nPersonas < 1)     { setNError("Indica el número de personas."); return; }
    if (!nTelefono.trim()) { setNError("El teléfono es obligatorio para sincronizar la reserva."); return; }

    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: nFecha,
          hora: nHora,
          servicio: nServicio,
          personas: nPersonas,
          nombre: nNombre || "Sin nombre",
          telefono: nTelefono.trim(),
          email: nEmail.trim() || undefined,
          notas: nNotas,
          origen: "manual",
          forceMesaIds: nMesaIds.length ? nMesaIds.map((id) => Number(id.replace("T", ""))) : undefined,
        }),
      });
      const json = await response.json() as {
        ok?: boolean;
        error?: string;
        reservaId?: string;
        mesaIds?: number[];
        emailSent?: boolean;
        confirmationEmailSentAt?: string | null;
      };
      if (!response.ok || !json.ok) {
        setNError(json.error ?? "No se pudo crear la reserva.");
        return;
      }
      const mesaIds = (json.mesaIds ?? []).map((id) => `T${id}`);
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha: nFecha, hora: nHora, servicio: nServicio, personas: nPersonas,
          mesaIds, nombre: nNombre || "Sin nombre", telefono: nTelefono.trim(),
          email: nEmail.trim() || null, notas: nNotas, origen: "manual",
          confirmationEmailSentAt: json.confirmationEmailSentAt ?? null,
        });
        refreshLocal();
      }
      setNExito({
        mesaIds,
        nombre: nNombre || "Sin nombre",
        fecha: nFecha,
        hora: nHora,
        personas: nPersonas,
        emailSent: nEmail.trim() ? Boolean(json.emailSent) : null,
      });
      void reload();
    } catch {
      setNError("No se pudo crear la reserva.");
    }
  }
  function cerrarNueva() {
    setShowNueva(false); setNError(""); setNExito(null);
    setNNombre(""); setNTelefono(""); setNEmail(""); setNNotas(""); setNMesaIds([]);
    const servicio = autoServicio();
    const fechaInicial = hoy();
    setNFecha(fechaInicial); setNHora(defaultHoraPlano(fechaInicial, servicio)); setNServicio(servicio); setNPersonas(2); setNCanal("telefono");
  }

  // ── Walk-In ────────────────────────────────────────────────────────────────
  async function submitWI() {
    setWError("");
    if (wPersonas < 1) { setWError("Indica el número de personas."); return; }
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: hoy(),
          hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(),
          personas: wPersonas,
          nombre: wNombre || "Walk-In",
          telefono: wTelefono.trim(),
          notas: wNotas,
          origen: "walkin",
          forceMesaIds: wMesaIds.length ? wMesaIds.map((id) => Number(id.replace("T", ""))) : undefined,
        }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[] };
      if (!response.ok || !json.ok) {
        setWError(json.error ?? "No se pudo registrar el Walk-In.");
        return;
      }
      const mesaIds = (json.mesaIds ?? []).map((id) => `T${id}`);
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha: hoy(), hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(), personas: wPersonas, mesaIds,
          nombre: wNombre || "Walk-In", telefono: wTelefono.trim(), notas: wNotas, origen: "walkin",
        });
        refreshLocal();
      }
      setWExito({ mesaIds, personas: wPersonas });
      void reload();
    } catch {
      setWError("No se pudo registrar el Walk-In.");
    }
  }
  function cerrarWI() {
    setShowWI(false); setWError(""); setWExito(null);
    setWNombre(""); setWTelefono(""); setWNotas(""); setWPersonas(2); setWMesaIds([]); setWCanal("presencial");
  }

  // ── Bloquear mesa desde el modal del plano ─────────────────────────────────
  function openBlockInline() {
    setBlockHora(horaPanel);
    setBlockDuracion(90);
    setBlockError("");
    setBlockInline(true);
  }
  async function submitBlockMesa() {
    if (!mesaSel) return;
    setBlockSaving(true);
    setBlockError("");
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bloqueo: true,
          fecha,
          hora: blockHora || horaPanel,
          servicio: servicioPlano,
          duracionMin: blockDuracion,
          personas: 0,
          nombre: "Bloqueo mesa",
          telefono: "",
          notas: "",
          origen: "manual",
          forceMesaIds: [mesaSel.numero],
        }),
      });
      const json = (await response.json()) as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[] };
      if (!response.ok || !json.ok) {
        setBlockError(json.error ?? "No se pudo bloquear la mesa.");
        return;
      }
      const numero = mesaSel.numero;
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha, hora: blockHora || horaPanel, servicio: servicioPlano,
          personas: 0, mesaIds: (json.mesaIds ?? [numero]).map((id) => `T${id}`),
          nombre: "Bloqueo mesa", origen: "manual", duracionMin: blockDuracion, bloqueo: true,
        });
        refreshLocal();
      }
      setMesaSel(null);
      setBlockInline(false);
      void reload();
      showToast(`T${numero} bloqueada`);
    } catch {
      setBlockError("No se pudo bloquear la mesa.");
    } finally {
      setBlockSaving(false);
    }
  }

  // ── Lista de espera (Supabase compartida; localStorage como respaldo) ──────
  async function submitEspera() {
    if (!eNombre.trim()) return;
    try {
      const res = await fetch("/api/reservas/lista-espera", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha, servicio: eServicio, nombre: eNombre, telefono: eTelefono,
          personas: ePersonas, notas: eNotas, origen: "staff",
        }),
      });
      if (!res.ok) throw new Error();
    } catch {
      addEspera(fecha, eServicio, eNombre, eTelefono, ePersonas, eNotas);
    }
    setShowAddEspera(false); setENombre(""); setETelefono(""); setEPersonas(2); setENotas("");
    reload(); showToast("Añadido a lista de espera");
  }
  async function handleEsperaEstado(id: string, estado: EsperaLocal["estado"]) {
    try {
      const res = await fetch("/api/reservas/lista-espera", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, estado }),
      });
      if (!res.ok) throw new Error();
    } catch {
      updateEspera(id, estado);
    }
    reload();
  }

  async function submitInlineWalkIn() {
    if (!wiInlineMesa) return;
    if (!wiInlineMesaIds.length) { setWiInlineError("Selecciona al menos una mesa"); return; }
    setWiInlineError("");
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: hoy(),
          hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(),
          personas: wiInlinePersonas,
          nombre: wiInlineNombre || "Walk-In",
          telefono: "",
          notas: "",
          origen: "walkin",
          forceMesaIds: wiInlineMesaIds.map((id) => Number(id.replace("T", ""))),
        }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[] };
      if (!response.ok || !json.ok) {
        setWiInlineError(json.error ?? "No se pudo registrar el Walk-In.");
        return;
      }
      const label = mesaLabel(wiInlineMesaIds);
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha: hoy(), hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(), personas: wiInlinePersonas,
          mesaIds: (json.mesaIds ?? wiInlineMesaIds.map((id) => Number(id.replace("T", "")))).map((id) => `T${id}`),
          nombre: wiInlineNombre || "Walk-In", origen: "walkin",
        });
        refreshLocal();
      }
      setWiInlineMesa(null);
      setWiInlineMesaIds([]);
      setMesaSel(null);
      void reload();
      showToast(`${label} — Walk-In registrado`);
    } catch {
      setWiInlineError("No se pudo registrar el Walk-In.");
    }
  }

  const esperaActiva = espera.filter((e) => e.estado === "esperando");

  // ── Print ──────────────────────────────────────────────────────────────────
  function handlePrint() { window.print(); }

  return (
    <div className="-m-3 min-h-dvh bg-white p-4 text-gray-900 sm:-m-4 md:-m-6 md:p-6">
      <style>{`
        @media print {
          nav, button, .no-print { display: none !important; }
          .print-only { display: block !important; }
          body { background: white; color: black; }
        }
        .print-only { display: none; }
      `}</style>

      <div className="mx-auto max-w-5xl">
        <ReservasNav />
        <VoiceMove key={fecha+vistaServicio} day={fecha+" · "+vistaServicio}
          rows={reservas.filter(r=>r.fecha===fecha && (!servicioFiltro || r.servicio===servicioFiltro) && canMoveLocalReservation(r))}
          onPick={(r,id,h)=>{openChange(r);setChangeIds([id]);setMoveMemory(h);}} />

        {/* ── Panel tabs ──────────────────────────────────────────────────── */}
        <div className="mb-4 flex items-center justify-between no-print">
          <div className="flex overflow-hidden rounded-lg border border-gray-300 text-sm">
            {([["dia","📋 Día"],["mes","📅 Mes"],["analytics","📊 Analytics"]] as [PanelVista,string][]).map(([v,l]) => (
              <button key={v} onClick={() => setPanel(v)}
                className={`px-4 py-2 font-medium transition-colors ${panel === v ? "bg-karuma-600 text-white" : "bg-white text-gray-500 hover:bg-gray-50"}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint}
              className="flex items-center gap-1.5 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm text-gray-500 hover:bg-gray-50">
              <Printer className="h-4 w-4" />
            </button>
            <button onClick={() => { setENombre(""); setETelefono(""); setEPersonas(2); setENotas(""); setShowAddEspera(true); }}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold transition-colors ${
                esperaActiva.length > 0
                  ? "border-amber-400 bg-amber-50 text-amber-700"
                  : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"
              }`}>
              <Clock className="h-4 w-4" />
              {esperaActiva.length > 0 ? `Espera (${esperaActiva.length})` : "Lista de espera"}
            </button>
            <button onClick={() => setShowWI(true)}
              className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-600">
              Walk-In
            </button>
            <button onClick={openNueva}
              className="flex items-center gap-1.5 rounded-xl bg-karuma-600 px-4 py-2 text-sm font-bold text-white hover:bg-karuma-700">
              <Plus className="h-4 w-4" /> Nueva
            </button>
          </div>
        </div>

        {/* ── Panel Mes ───────────────────────────────────────────────────── */}
        {panel === "mes" && (
          <MesCalendar
            reservas={reservas.concat(
              // load all reservas for current month
              (() => { try { return JSON.parse(localStorage.getItem("karuma_reservas_v1") ?? "[]") as ReservaLocal[]; } catch { return []; } })()
                .filter((r) => !reservas.find((x) => x.id === r.id))
            )}
            fechaSeleccionada={fecha}
            onSelectFecha={(f) => { setFecha(f); setSharedFecha(f); setPanel("dia"); }}
          />
        )}

        {/* ── Panel Analytics ─────────────────────────────────────────────── */}
        {panel === "analytics" && <Analytics />}

        {panel !== "dia" && null}
        {panel === "dia" && (<>

        {/* ── Stats doble (como CoverManager) ─────────────────────────────── */}
        <div className="mb-4 grid grid-cols-2 gap-3">
          {[
            { label: "Comida", icon: "🍱", stats: statsComida, color: "amber" },
            { label: "Cena",   icon: "🍣", stats: statsCena,   color: "indigo" },
          ].map(({ label, icon, stats: s, color }) => (
            <div key={label} className={`rounded-xl border p-3 ${
              color === "amber" ? "border-amber-200 bg-amber-50" : "border-indigo-200 bg-indigo-50"
            }`}>
              <div className="flex items-center justify-between">
                <span className={`text-sm font-bold ${color === "amber" ? "text-amber-700" : "text-indigo-700"}`}>
                  {icon} {label}
                </span>
                <span className={`text-xs ${color === "amber" ? "text-amber-500" : "text-indigo-500"}`}>
                  {s.total} reservas
                </span>
              </div>
              <div className="mt-1.5 flex gap-4">
                <div>
                  <p className={`text-2xl font-black ${color === "amber" ? "text-amber-800" : "text-indigo-800"}`}>
                    {s.pax}
                  </p>
                  <p className="text-[10px] text-gray-500">pax</p>
                </div>
                <div>
                  <p className={`text-2xl font-black ${color === "amber" ? "text-amber-800" : "text-indigo-800"}`}>
                    {s.mesas}
                  </p>
                  <p className="text-[10px] text-gray-500">mesas reservadas</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Filters ─────────────────────────────────────────────────────── */}
        <div className="mb-3 flex flex-wrap gap-2 no-print">
          <button onClick={() => { setFecha(hoy()); setSharedFecha(hoy()); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold">Hoy</button>
          <input aria-label="Fecha de reservas" type="date" value={fecha}
            onChange={(e) => { setFecha(e.target.value); setSharedFecha(e.target.value); }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900" />

          {/* Vista servicio: Comida | Cena | Día completo */}
          <div className="flex overflow-hidden rounded-lg border border-gray-300 text-sm">
            {([ ["comida","🍱 Comida"],["cena","🍣 Cena"],["dia","Día completo"] ] as [VistaServicio, string][]).map(([val, lbl]) => (
              <button key={val} onClick={() => selectVistaServicio(val)}
                className={`px-3 py-2 font-medium transition-colors ${
                  vistaServicio === val ? "bg-karuma-600 text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}>
                {lbl}
              </button>
            ))}
          </div>

          {/* Búsqueda */}
          <div className="flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input placeholder="Buscar…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
              className="w-24 bg-transparent text-sm text-gray-900 focus:outline-none" />
          </div>

          {/* Filtro hora inicio */}
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-600">
            <span className="text-xs text-gray-400">H. inicio</span>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)}
              className="w-20 bg-transparent text-sm text-gray-900 focus:outline-none" />
          </div>

          {/* Filtro hora fin */}
          <div className="flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-600">
            <span className="text-xs text-gray-400">H. fin</span>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)}
              className="w-20 bg-transparent text-sm text-gray-900 focus:outline-none" />
          </div>

          <button onClick={() => reload()} className="rounded-lg border border-gray-300 bg-white p-2 text-gray-400 hover:bg-gray-50">
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {/* ── Estado chips ─────────────────────────────────────────────────── */}
        <div className="mb-4 flex flex-wrap gap-2 no-print">
          {([
            { val: "" as const,   label: "Todas"      },
            { val: "confirmada",  label: "Confirmadas" },
            { val: "pendiente",   label: "Pendientes"  },
            { val: "llegada",     label: "En espera"   },
            { val: "sentada",     label: "En mesa"     },
            { val: "walkin",      label: "Walk-In"     },
            { val: "finished",    label: "Finalizadas" },
            { val: "no-show",     label: "No Show"     },
            { val: "cancelada",   label: "Canceladas"  },
          ] as { val: EstadoLocal | ""; label: string }[]).map(({ val, label }) => {
            const filtered = val ? reservas.filter((r) => r.estado === val && (!servicioFiltro || r.servicio === servicioFiltro)) : null;
            return (
              <button key={val} onClick={() => setEstadoFiltro(val)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  estadoFiltro === val ? "bg-karuma-600 text-white" : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                }`}>
                {label}{filtered !== null && <span className="ml-1 opacity-70">{filtered.length}</span>}
              </button>
            );
          })}
        </div>

        {/* ── Print header ────────────────────────────────────────────────── */}
        <div className="print-only mb-4">
          <h1 className="text-xl font-bold">Reservas — {fecha}</h1>
          <p className="text-sm text-gray-500">
            Comida: {statsComida.mesas} mesas · {statsComida.pax} pax &nbsp;|&nbsp; Cena: {statsCena.mesas} mesas · {statsCena.pax} pax
          </p>
        </div>

        {/* ── Split: Lista + Plano ─────────────────────────────────────────── */}
        <div className="flex gap-4">
        {/* ── List (izq) ──────────────────────────────────────────────────── */}
        <div className="min-w-0 flex-1">
        {!loaded ? (
          <p className="py-12 text-center text-gray-500">Cargando…</p>
        ) : filtradas.length === 0 ? (
          <div className="py-16 text-center no-print">
            <p className="text-gray-500">No hay reservas para este filtro.</p>
            <button onClick={openNueva}
              className="mt-4 rounded-xl bg-karuma-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-karuma-700">
              + Nueva Reserva
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {filtradas.map((r) => {
              const isBlock = isTableBlockReservation(r);
              const st = isBlock ? BLOCK_ESTADO_STYLE : ESTADO_STYLE[r.estado];
              const mesa = r.origen === "online" && isActiveReservation(r.estado) && !r.mesaIds.length
                ? "Pendiente de asignar mesa" : mesaLabel(r.mesaIds);
              const isAct = isActiveReservation(r.estado);
              const canMove = canMoveLocalReservation(r);
              const canReview = !isBlock && canRequestReview(r);
              const canWhats = !isBlock && Boolean(reviewLink) && canWhatsappReview(r);
              const canConfirmationEmail = !isBlock && Boolean(r.email) && (r.estado === "pendiente" || r.estado === "confirmada");
              const confirmationSent = Boolean(r.confirmationEmailSentAt);
              const reviewSent = Boolean(r.reviewEmailSentAt);
              const showActions = !isBlock || isAct;
              return (
                <div key={r.id} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 shadow-sm">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 w-full sm:w-auto sm:flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="w-12 text-sm font-bold tabular-nums">{r.hora}</span>
                        <span className="min-w-24 flex-1 truncate font-semibold text-gray-900">{isBlock ? "Bloqueo mesa" : r.nombre || "Sin nombre"}</span>
                        <span className="text-sm font-semibold">{isBlock ? duracionBloqueoLabel(r.duracionMin) : `${r.personas} pax`}</span>
                        <span className="text-sm font-bold text-karuma-600">{mesa}</span>
                        <span className={`rounded-full px-2 py-1 text-xs font-bold ${st.bg} ${st.text}`}>{st.label}</span>
                        {isAct && !isBlock && r.attendanceConfirmedAt && (
                          <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-800">Asistencia confirmada</span>
                        )}
                        {vistaServicio === "dia" && <span className="text-xs text-gray-500">{r.servicio}</span>}
                        {guestBadge(r)}
                      </div>
                      {guestBadge(r, "details")}
                      <details className="mt-1 text-xs text-gray-500">
                        <summary className="cursor-pointer w-fit">Datos de la reserva</summary>
                        <div className="flex flex-wrap gap-3 py-1">
                          {!isBlock && <span>{r.telefono}</span>}
                        </div>
                      </details>
                      {r.notas && <p className="mt-1 text-xs italic text-gray-500">{r.notas}</p>}
                      {canConfirmationEmail && (
                        <p className={`mt-1 inline-flex items-center gap-1 text-[11px] font-semibold ${confirmationSent ? "text-emerald-600" : "text-amber-600"}`}>
                          <Mail className="h-3.5 w-3.5" />
                          {confirmationSent ? "Confirmación enviada" : "Confirmación pendiente"}
                        </p>
                      )}
                      {r.seatedAt && (
                        <p className="mt-0.5 text-[10px] text-gray-400">
                          Entrada: {new Date(r.seatedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
                          {r.finishedAt && ` · Salida: ${new Date(r.finishedAt).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`}
                        </p>
                      )}
                    </div>

                    {showActions && (
                      <div className="flex shrink-0 flex-wrap gap-1.5 no-print">
                        {isBlock && isAct && (
                          <button onClick={() => handleEstado(r, "cancelada")}
                            className="rounded-lg bg-rose-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-600">
                            Desbloquear
                          </button>
                        )}
                        {!isBlock && isAct && (
                          <>
                            {r.estado === "pendiente" && (
                              <button onClick={() => handleEstado(r, "confirmada")}
                                className="rounded-lg bg-emerald-800 px-2.5 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-700">
                                Confirmar
                              </button>
                            )}
                            {(r.estado === "confirmada" || r.estado === "pendiente") && (
                              <button onClick={() => handleEstado(r, "llegada")}
                                className="rounded-lg bg-pink-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-pink-600">
                                En espera
                              </button>
                            )}
                            {r.estado === "llegada" && (
                              <button onClick={() => openSeat(r)}
                                className="rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-600">
                                Sentar
                              </button>
                            )}
                            {(r.estado === "sentada" || r.estado === "walkin") && (
                              <button onClick={() => handleLiberar(r)}
                                className="rounded-lg bg-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-300">
                                Liberar
                              </button>
                            )}
                            <details className="relative">
                              <summary className="cursor-pointer rounded-lg border border-gray-200 px-3 py-1 text-xs font-semibold">Más</summary>
                              <div className="absolute right-0 z-20 mt-1 flex w-48 flex-col gap-2 rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
                                {(r.estado === "pendiente" || r.estado === "confirmada") && <button onClick={() => openSeat(r)} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">Sentar directamente</button>}
                            {r.estado === "sentada" && (
                              <button onClick={() => void handleDesSentar(r)}
                                className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-200">
                                Volver a confirmada
                              </button>
                            )}
                            <button onClick={() => openDesplazar(r)}
                              className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-200">
                              Desplazar
                            </button>
                            {canMove && (
                              <button onClick={() => openChange(r)}
                                className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-200">
                                Cambiar mesa
                              </button>
                            )}
                            {(r.estado === "pendiente" || r.estado === "confirmada" || r.estado === "llegada") && (
                              <button onClick={() => handleEstado(r, "no-show")}
                                className="rounded-lg bg-yellow-900 px-2.5 py-1 text-xs font-semibold text-yellow-300 hover:bg-yellow-800">
                                No Show
                              </button>
                            )}
                            {cancelId === r.id ? (
                              <>
                                <button onClick={() => handleEstado(r, "cancelada")}
                                  className="rounded-lg bg-red-700 px-2.5 py-1 text-xs font-bold text-white">¿Seguro?</button>
                                <button onClick={() => setCancelId(null)}
                                  className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-600">No</button>
                              </>
                            ) : (
                              <button onClick={() => setCancelId(r.id)}
                                className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs text-gray-500 hover:bg-gray-200">
                                Cancelar
                              </button>
                            )}
                              </div>
                            </details>
                          </>
                        )}
                        {!isBlock && (
                          <button type="button" onClick={() => { setRenameR(r); setRenameName(r.nombre); }}
                            className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700 hover:bg-gray-200">
                            Editar nombre
                          </button>
                        )}
                        {canConfirmationEmail && (
                          <button
                            onClick={() => void handleResendConfirmation(r)}
                            disabled={confirmationSendingId === r.id}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold disabled:cursor-wait disabled:bg-gray-200 disabled:text-gray-500 ${confirmationSent ? "bg-gray-100 text-gray-600 hover:bg-gray-200" : "bg-amber-100 text-amber-800 hover:bg-amber-200"}`}
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${confirmationSendingId === r.id ? "animate-spin" : ""}`} />
                            {confirmationSendingId === r.id
                              ? "Enviando"
                              : confirmationSent
                                ? "Reenviar confirmación"
                                : "Enviar confirmación"}
                          </button>
                        )}
                        {canReview && (
                          <button
                            onClick={() => void handleSendReview(r)}
                            disabled={reviewSendingId === r.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-karuma-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-karuma-700 disabled:cursor-wait disabled:bg-gray-300"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            {reviewSendingId === r.id ? "Enviando" : "Pedir reseña"}
                          </button>
                        )}
                        {canWhats && (
                          <a
                            href={whatsappReviewUrl(r.telefono, r.nombre, reviewLink)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            Reseña WhatsApp
                          </a>
                        )}
                        {!canReview && reviewSent && (
                          <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                            Reseña enviada
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>{/* end list */}

        {/* ── Plano (der) ─────────────────────────────────────────────────── */}
        <div className="hidden w-72 shrink-0 xl:block">
          <div className="sticky top-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-gray-400">Plano · {servicioPlano}</p>
              <div className="flex overflow-hidden rounded-lg border border-gray-200 text-xs">
                {(["comida","cena"] as ServicioLocal[]).map((s) => (
                  <button key={s} onClick={() => selectVistaServicio(s)}
                    className={`px-2 py-1 font-medium ${servicioPlano === s ? "bg-karuma-600 text-white" : "bg-white text-gray-400"}`}>
                    {s === "comida" ? "🍱" : "🍣"}
                  </button>
                ))}
              </div>
            </div>
            {/* Selector de hora */}
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wide text-gray-400">A las</span>
              <select value={horaPanel} onChange={(e) => setHoraPanel(e.target.value)}
                className="flex-1 rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs font-bold text-karuma-600">
                {slotsPlano(servicioPlano).map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {mesas.map((m) => {
                const colors = {
                  available: "border-gray-200 bg-white text-gray-400",
                  reserved:  "border-emerald-300 bg-emerald-100 text-emerald-900",
                  occupied:  "border-emerald-800 bg-emerald-700 text-white",
                  cleaning:  "border-gray-300 bg-gray-100 text-gray-600",
                };
                const nTurnos = m.agenda?.length ?? 0;
                // Turnos desde la franja mostrada: un walk-in ya terminado no
                // marca la mesa como reservada en franjas posteriores.
                const futuras = (m.agenda ?? []).filter((a) => a.hora >= horaPanel);
                const visualStatus = m.status === "available" && futuras.length > 0 ? "reserved" : m.status;
                const primaryReserva = m.reserva ?? futuras[0];
                const blocked = !!primaryReserva && isTableBlockReservation(primaryReserva);
                return (
                  <button key={m.id} onClick={() => setMesaSel(m)}
                    className={`relative rounded-lg border-2 p-1.5 text-center transition-all active:scale-95 ${
                      blocked ? "border-rose-300 bg-rose-100 text-rose-900" : colors[visualStatus]
                    }`}>
                    {nTurnos > 1 && (
                      <span className="absolute left-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-tinta px-0.5 text-[8px] font-bold text-white"
                        title={`${nTurnos} reservas hoy`}>{nTurnos}</span>
                    )}
                    <p className="text-xs font-black">T{m.numero}</p>
                    {m.reserva
                      ? <>
                          <p className="truncate text-[8px] font-semibold leading-tight">{blocked ? "Bloq" : m.reserva.estado === "walkin" ? `${m.reserva.hora} ${m.reserva.nombre.split(" ")[0]}` : m.reserva.nombre.split(" ")[0]}</p>
                          {!blocked && <p className="text-[7px] font-bold text-karuma-600">👥 {m.reserva.personas}p</p>}
                        </>
                      : futuras.length > 0 && <>
                          <p className={`truncate text-[8px] font-semibold leading-tight ${blocked ? "text-rose-700" : "text-emerald-700"}`}>{blocked ? "Bloq" : futuras[0].hora}</p>
                          {!blocked && <p className="text-[7px] font-bold text-emerald-700">👥 {futuras[0].personas}p</p>}
                        </>}
                  </button>
                );
              })}
            </div>
            <CancelledBookings details={r => guestBadge(r, "details")} rows={reservas} service={servicioPlano} />
            <div className="mt-2 flex gap-2 text-[10px] text-gray-400">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm border border-gray-300 bg-white"/>&nbsp;Libre</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-200"/>&nbsp;Reservada</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-200"/>&nbsp;Bloqueada</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-700"/>&nbsp;Ocupada</span>
            </div>
          </div>
        </div>
        </div>{/* end split */}

        </>)}
      </div>

      {/* Resumen de mesas hechas por servicio (esquina) */}
      <ResumenServicios reservas={reservas} />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-xl bg-tinta px-5 py-3 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* ── Mesa-plano detail modal ───────────────────────────────────────────── */}
      <Modal open={!!mesaSel && !wiInlineMesa} title={`Mesa T${mesaSel?.numero}`} onClose={() => setMesaSel(null)}>
        {mesaSel && (
          <div className="space-y-3">
            {(() => {
              const mesaBlock = mesaSel.reserva && isTableBlockReservation(mesaSel.reserva);
              return (
                <>
            <p className="text-sm text-gray-500">
              {mesaSel.capacidad} pax · {
                mesaBlock
                  ? "Bloqueada"
                  : mesaSel.status === "occupied"
                  ? "Ocupada"
                  : mesaSel.status === "reserved" || (mesaSel.agenda?.length ?? 0) > 0
                    ? "Reservada"
                    : "Libre"
              }
            </p>
            {mesaSel.reserva && (
              <div className={`rounded-xl p-3 text-sm space-y-1 ${mesaSel.status === "occupied" ? "bg-emerald-700 text-white" : mesaBlock ? "bg-rose-100 text-rose-950" : "bg-emerald-100"}`}>
                <div className="flex justify-between"><span className={mesaSel.status === "occupied" ? "text-emerald-100" : mesaBlock ? "text-rose-600" : "text-gray-500"}>{mesaBlock ? "Tipo" : "Cliente"}</span><span className="font-semibold">{mesaBlock ? "Bloqueo mesa" : mesaSel.reserva.nombre}</span></div>
                <div className="flex justify-between"><span className={mesaSel.status === "occupied" ? "text-emerald-100" : mesaBlock ? "text-rose-600" : "text-gray-500"}>{mesaSel.reserva.estado === "walkin" ? "Sentado a las" : "Hora"}</span><span>{mesaSel.reserva.hora}</span></div>
                <div className="flex justify-between"><span className={mesaSel.status === "occupied" ? "text-emerald-100" : mesaBlock ? "text-rose-600" : "text-gray-500"}>{mesaBlock ? "Duración" : "Personas"}</span><span>{mesaBlock ? duracionBloqueoLabel(mesaSel.reserva.duracionMin) : `${mesaSel.reserva.personas}`}</span></div>
              </div>
            )}
                </>
              );
            })()}
            {/* Agenda del día: varios turnos */}
            {((mesaSel.agenda?.length ?? 0) > 1 || (!mesaSel.reserva && (mesaSel.agenda?.length ?? 0) > 0)) && (
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">Reservas del día · {mesaSel.agenda!.length} turnos</p>
                <div className="space-y-1.5">
                  {mesaSel.agenda!.map((a) => (
                    <div key={a.id} className={`flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-sm ${a.id === mesaSel.reserva?.id ? "ring-2 ring-karuma-400" : "border border-gray-100"}`}>
                      <div className="flex min-w-0 items-center gap-2"><span className="font-black text-gray-900">{a.hora}</span><span className="truncate text-gray-600">{a.nombre}</span></div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`text-xs font-bold ${isTableBlockReservation(a) ? "text-gray-400" : "text-karuma-600"}`}>{isTableBlockReservation(a) ? "Bloqueo" : `👥 ${a.personas}p`}</span>
                        {canMoveLocalReservation(a) && (
                          <button
                            onClick={() => { openChange(a); setMesaSel(null); }}
                            className="rounded-lg bg-gray-100 px-2 py-1 text-[11px] font-semibold text-gray-600 hover:bg-gray-200"
                          >
                            Cambiar mesa
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {fecha === hoy() && mesaSel.status !== "occupied" &&
              !(mesaSel.status === "reserved" && mesaSel.reserva && isTableBlockReservation(mesaSel.reserva)) && (
              <button onClick={() => { setWiInlineMesa(mesaSel); setWiInlineMesaIds([mesaSel.id]); setWiInlinePersonas(mesaSel.capacidad); setWiInlineNombre(""); setWiInlineError(""); }}
                className="w-full rounded-xl bg-emerald-700 py-3 font-bold text-white hover:bg-emerald-600">
                + Walk-In directo{(mesaSel.agenda?.length ?? 0) > 0 ? " (mesa con reserva)" : ""}
              </button>
            )}
            {/* Bloquear esta mesa (con hora y duración ajustables) */}
            {mesaSel.status === "available" && !blockInline && (
              <button onClick={openBlockInline}
                className="w-full rounded-xl border border-rose-200 bg-rose-50 py-3 font-bold text-rose-700 hover:bg-rose-100">
                🔒 Bloquear T{mesaSel.numero}
              </button>
            )}
            {blockInline && (
              <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <p className="text-sm font-bold text-rose-800">Bloquear T{mesaSel.numero}</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-rose-700">Desde</span>
                    <input
                      type="time"
                      value={blockHora}
                      onChange={(e) => setBlockHora(e.target.value)}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-sm text-gray-900"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-rose-700">Duración</span>
                    <select
                      value={blockDuracion}
                      onChange={(e) => setBlockDuracion(Number(e.target.value))}
                      className="w-full rounded-lg border border-rose-200 bg-white px-2 py-1.5 text-sm text-gray-900"
                    >
                      <option value={60}>1 hora</option>
                      <option value={90}>1h 30m</option>
                      <option value={120}>2 horas</option>
                      <option value={180}>3 horas</option>
                      <option value={360}>Todo el servicio</option>
                    </select>
                  </label>
                </div>
                {blockError && <p className="text-sm font-semibold text-rose-700">{blockError}</p>}
                <div className="flex gap-2">
                  <button onClick={() => setBlockInline(false)}
                    className="flex-1 rounded-lg border border-rose-200 bg-white py-2 text-sm font-semibold text-gray-600">
                    Cancelar
                  </button>
                  <button onClick={() => void submitBlockMesa()} disabled={blockSaving}
                    className="flex-1 rounded-lg bg-rose-700 py-2 text-sm font-bold text-white hover:bg-rose-600 disabled:opacity-50">
                    {blockSaving ? "Bloqueando…" : "Bloquear"}
                  </button>
                </div>
              </div>
            )}
            {mesaSel.status === "reserved" && mesaSel.reserva && (
              <>
                {isTableBlockReservation(mesaSel.reserva) ? (
                  <button onClick={() => { handleEstado(mesaSel.reserva!, "cancelada"); setMesaSel(null); }}
                    className="w-full rounded-xl bg-rose-700 py-3 font-bold text-white hover:bg-rose-600">
                    Desbloquear mesa
                  </button>
                ) : (
                  <>
                    <button onClick={() => { openSeat(mesaSel.reserva!); setMesaSel(null); }}
                      className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
                      → Sentar
                    </button>
                    {canMoveLocalReservation(mesaSel.reserva) && (
                      <button onClick={() => { openChange(mesaSel.reserva!); setMesaSel(null); }}
                        className="w-full rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 font-bold text-emerald-800 hover:bg-emerald-100">
                        ⇄ Cambiar mesa
                      </button>
                    )}
                  </>
                )}
              </>
            )}
            {mesaSel.status === "occupied" && mesaSel.reserva && (
              <>
                <button onClick={() => { handleLiberar(mesaSel.reserva!); setMesaSel(null); }}
                  className="w-full rounded-xl bg-tinta-suave py-3 font-bold text-white hover:bg-tinta-suave">
                  ✓ Liberar mesa
                </button>
                {canMoveLocalReservation(mesaSel.reserva) && (
                  <button onClick={() => { openChange(mesaSel.reserva!); setMesaSel(null); }}
                    className="w-full rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 font-bold text-emerald-800 hover:bg-emerald-100">
                    ⇄ Cambiar mesa
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      {/* Walk-in desde plano */}
      <Modal open={!!wiInlineMesa} title={`Walk-In — ${wiInlineMesaIds.length ? mesaLabel(wiInlineMesaIds) : `T${wiInlineMesa?.numero}`}`}
        onClose={() => { setWiInlineMesa(null); setWiInlineMesaIds([]); }}>
        {wiInlineMesa && (() => {
          // Plazas de las mesas elegidas; el selector aparece cuando el grupo no
          // cabe en la mesa o ya hay varias (para poder quitar una elegida por error)
          const plazas = wiInlineMesaIds.reduce((t, id) => t + (mesas.find((m) => m.id === id)?.capacidad ?? 0), 0);
          const showPicker = wiInlinePersonas > plazas || wiInlineMesaIds.length > 1;
          return (
          <div className="space-y-4">
            {wiInlineError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{wiInlineError}</p>}
            <Field label="Personas" required>
              <div className="flex items-center gap-3">
                <button onClick={() => setWiInlinePersonas(Math.max(1, wiInlinePersonas - 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold">−</button>
                <span className="flex-1 text-center text-4xl font-black">{wiInlinePersonas}</span>
                <button onClick={() => setWiInlinePersonas(wiInlinePersonas + 1)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold">+</button>
              </div>
            </Field>
            {showPicker && (
              <Field label="Mesas (el grupo ocupa todas)">
                <div className="grid grid-cols-5 gap-1.5">
                  {mesas.filter((m) =>
                    wiInlineMesaIds.includes(m.id) ||
                    (m.status !== "occupied" && !(m.reserva && isTableBlockReservation(m.reserva)))
                  ).map((m) => {
                    const selMesa = wiInlineMesaIds.includes(m.id);
                    return (
                      <button key={m.id}
                        onClick={() => setWiInlineMesaIds((p) => p.includes(m.id) ? p.filter((x) => x !== m.id) : [...p, m.id])}
                        className={`rounded-lg border-2 px-2 py-1.5 text-center transition-colors ${
                          selMesa
                            ? "border-emerald-700 bg-emerald-100 text-emerald-900 font-bold"
                            : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400"
                        }`}>
                        <p className="text-xs font-bold">T{m.numero}</p>
                        <p className="text-[10px] text-gray-500">{m.capacidad}p</p>
                      </button>
                    );
                  })}
                </div>
                <p className={`mt-2 text-xs font-semibold ${plazas >= wiInlinePersonas ? "text-emerald-700" : "text-amber-700"}`}>
                  Capacidad seleccionada: {plazas} plazas para {wiInlinePersonas} personas{plazas < wiInlinePersonas ? " — añade otra mesa" : ""}
                </p>
              </Field>
            )}
            <Field label="Nombre (opcional)">
              <input className={inp} value={wiInlineNombre} onChange={(e) => setWiInlineNombre(e.target.value)} placeholder="Walk-In" />
            </Field>
            <button onClick={() => void submitInlineWalkIn()} className="w-full rounded-xl bg-emerald-700 py-3.5 font-black text-white hover:bg-emerald-600">
              Ocupar {wiInlineMesaIds.length ? mesaLabel(wiInlineMesaIds) : `T${wiInlineMesa.numero}`} ahora
            </button>
          </div>
          );
        })()}
      </Modal>

      {/* ── Desplazar modal ───────────────────────────────────────────────────── */}
      <Modal open={!!desplazarR} title="Desplazar reserva" onClose={() => setDesplazarR(null)}>
        {desplazarR && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{desplazarR.nombre} · {desplazarR.hora} · {desplazarR.personas} pax</p>
            {despErr && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{despErr}</p>}
            <Field label="Nueva fecha">
              <input type="date" value={despFecha} min={hoy()} max={maxFecha()}
                onChange={(e) => setDespFecha(e.target.value)} className={inp} />
            </Field>
            <Field label="Nueva hora">
              <TimeSlotPicker
                value={despHora}
                onChange={setDespHora}
                servicio={desplazarR.servicio}
                compact
              />
            </Field>
            <button onClick={submitDesplazar}
              className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
              Confirmar desplazamiento
            </button>
          </div>
        )}
      </Modal>

      {/* ── Nueva Reserva ─────────────────────────────────────────────────────── */}
      <Modal open={showNueva} title="Nueva Reserva" onClose={cerrarNueva}>
        {nExito ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <CheckCircle className="h-6 w-6 shrink-0 text-emerald-600" />
              <div>
                <p className="font-bold text-emerald-700">Reserva confirmada</p>
                <p className="text-sm text-emerald-600">{mesaLabel(nExito.mesaIds)} asignada</p>
              </div>
            </div>
            <div className="space-y-1.5 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm">
              <div className="flex justify-between"><span className="text-gray-400">Nombre</span><span className="font-semibold">{nExito.nombre}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Fecha</span><span className="font-semibold">{nExito.fecha} · {nExito.hora}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Personas</span><span className="font-semibold">{nExito.personas}</span></div>
              <div className="flex justify-between"><span className="text-gray-400">Mesa</span><span className="font-bold text-karuma-600">{mesaLabel(nExito.mesaIds)}</span></div>
              {nExito.emailSent !== null && (
                <div className="flex justify-between gap-4">
                  <span className="text-gray-400">Confirmación</span>
                  <span className={nExito.emailSent ? "font-semibold text-emerald-600" : "font-semibold text-amber-600"}>
                    {nExito.emailSent ? "Email enviado" : "Email no enviado"}
                  </span>
                </div>
              )}
            </div>
            <button onClick={cerrarNueva} className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">Cerrar</button>
          </div>
        ) : (
          <div className="space-y-4">
            {nError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                <AlertCircle className="h-4 w-4 shrink-0" /> {nError}
              </div>
            )}
            <Field label="Fecha" required>
              <input
                type="date"
                value={nFecha}
                min={hoy()}
                max={maxFecha()}
                onChange={(e) => {
                  const nextFecha = e.target.value;
                  setNFecha(nextFecha);
                  setNHora((current) =>
                    slotsPlano(nServicio).includes(current)
                      ? current
                      : defaultHoraPlano(nextFecha, nServicio),
                  );
                }}
                className={inp}
              />
            </Field>
            <Field label="Hora" required>
              <TimeSlotPicker value={nHora} onChange={setNHora} servicio={nServicio} compact />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Servicio" required>
                <select
                  value={nServicio}
                  onChange={(e) => {
                    const nextServicio = e.target.value as ServicioLocal;
                    setNServicio(nextServicio);
                    setNHora((current) =>
                      slotsPlano(nextServicio).includes(current)
                        ? current
                        : defaultHoraPlano(nFecha, nextServicio),
                    );
                  }}
                  className={inp}
                >
                  <option value="comida">🍱 Comida</option>
                  <option value="cena">🍣 Cena</option>
                </select>
              </Field>
              <Field label="Personas" required>
                <input type="number" min={1} max={20} value={nPersonas} onChange={(e) => setNPersonas(Number(e.target.value))} className={inp} />
              </Field>
            </div>
            <Field label="Nombre del cliente">
              <input placeholder="Ej. Ana García" value={nNombre} onChange={(e) => setNNombre(e.target.value)} className={inp} />
            </Field>
            <Field label="Teléfono" required>
              <input type="tel" placeholder="+34 6XX XXX XXX" value={nTelefono} onChange={(e) => setNTelefono(e.target.value)} className={inp} />
            </Field>
            <Field label="Email">
              <input type="email" placeholder="cliente@email.com" value={nEmail} onChange={(e) => setNEmail(e.target.value)} className={inp} />
            </Field>
            <Field label="Canal de captación">
              <select value={nCanal} onChange={(e) => setNCanal(e.target.value as CanalLocal)} className={inp}>
                {(Object.entries(CANAL_LABELS) as [CanalLocal, string][]).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Notas">
              <textarea rows={2} value={nNotas} onChange={(e) => setNNotas(e.target.value)} className={inp} placeholder="Alergias, celebraciones…" />
            </Field>
            <Field label="Mesa manual (opcional — auto si vacío)">
              <MesaPicker mesas={MESAS_SEED} selected={nMesaIds}
                onToggle={(id) => setNMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
            </Field>
            <button onClick={() => submitNueva()}
              className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
              Confirmar reserva
            </button>
          </div>
        )}
      </Modal>

      {/* ── Walk-In ───────────────────────────────────────────────────────────── */}
      <Modal open={showWI} title="Walk-In" onClose={cerrarWI}>
        {wExito ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-xl border border-emerald-300 bg-emerald-100 p-4">
              <CheckCircle className="h-6 w-6 shrink-0 text-emerald-700" />
              <div>
                <p className="font-bold text-emerald-900">Walk-In registrado</p>
                <p className="text-sm text-emerald-700">Mesa: {mesaLabel(wExito.mesaIds)}</p>
              </div>
            </div>
            <div className="rounded-xl bg-emerald-700 p-4 text-center text-white">
              <p className="text-4xl font-black">{mesaLabel(wExito.mesaIds)}</p>
              <p className="text-sm text-emerald-100">{wExito.personas} personas</p>
            </div>
            <button onClick={cerrarWI} className="w-full rounded-xl bg-emerald-700 py-3 font-bold text-white hover:bg-emerald-600">Cerrar</button>
          </div>
        ) : (
          <div className="space-y-4">
            {wError && (
              <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                <AlertCircle className="h-4 w-4 shrink-0" /> {wError}
              </div>
            )}
            <Field label="Personas" required>
              <div className="flex items-center gap-3">
                <button onClick={() => setWPersonas(Math.max(1, wPersonas - 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold text-gray-700 hover:bg-gray-200">−</button>
                <span className="flex-1 text-center text-4xl font-black">{wPersonas}</span>
                <button onClick={() => setWPersonas(Math.min(20, wPersonas + 1))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold text-gray-700 hover:bg-gray-200">+</button>
              </div>
            </Field>
            <Field label="Nombre (opcional)">
              <input value={wNombre} onChange={(e) => setWNombre(e.target.value)} className={inp} placeholder="Walk-In" />
            </Field>
            <Field label="Teléfono (opcional)">
              <input type="tel" value={wTelefono} onChange={(e) => setWTelefono(e.target.value)} className={inp} placeholder="+34…" />
            </Field>
            <Field label="Canal de captación">
              <select value={wCanal} onChange={(e) => setWCanal(e.target.value as CanalLocal)} className={inp}>
                {(Object.entries(CANAL_LABELS) as [CanalLocal, string][]).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Notas">
              <textarea rows={2} value={wNotas} onChange={(e) => setWNotas(e.target.value)} className={inp} />
            </Field>
            <Field label="Mesa (opcional — auto si vacío)">
              <MesaPicker mesas={MESAS_SEED} selected={wMesaIds}
                onToggle={(id) => setWMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
            </Field>
            <button onClick={() => submitWI()}
              className="w-full rounded-xl bg-emerald-700 py-3.5 text-base font-black text-white hover:bg-emerald-600">
              Asignar mesa ahora
            </button>
          </div>
        )}
      </Modal>

      {/* ── Lista de espera ───────────────────────────────────────────────────── */}
      <Modal open={showAddEspera} title="Añadir a lista de espera" onClose={() => setShowAddEspera(false)}>
        <div className="space-y-4">
          {esperaActiva.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="mb-2 text-xs font-bold text-amber-700">EN ESPERA AHORA</p>
              {esperaActiva.map((e) => (
                <div key={e.id} className="mb-2 flex items-center justify-between rounded-lg bg-white p-2.5 text-sm shadow-sm">
                  <div>
                    <p className="font-semibold">{e.nombre}</p>
                    <p className="text-xs text-gray-400">{e.personas} pax · {e.servicio} · {e.notas}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => handleEsperaEstado(e.id, "sentado")}
                      className="rounded-lg bg-emerald-600 px-2 py-1 text-xs font-bold text-white">Sentar</button>
                    <button onClick={() => handleEsperaEstado(e.id, "cancelado")}
                      className="rounded-lg bg-gray-200 px-2 py-1 text-xs text-gray-600">✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nombre" required>
              <input value={eNombre} onChange={(e) => setENombre(e.target.value)} className={inp} placeholder="Cliente" />
            </Field>
            <Field label="Teléfono">
              <input type="tel" value={eTelefono} onChange={(e) => setETelefono(e.target.value)} className={inp} placeholder="+34…" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Personas">
              <input type="number" min={1} max={20} value={ePersonas} onChange={(e) => setEPersonas(Number(e.target.value))} className={inp} />
            </Field>
            <Field label="Servicio">
              <select value={eServicio} onChange={(e) => setEServicio(e.target.value as ServicioLocal)} className={inp}>
                <option value="comida">🍱 Comida</option>
                <option value="cena">🍣 Cena</option>
              </select>
            </Field>
          </div>
          <Field label="Notas">
            <input value={eNotas} onChange={(e) => setENotas(e.target.value)} className={inp} placeholder="Alergias, preferencias…" />
          </Field>
          <button onClick={submitEspera}
            className="w-full rounded-xl bg-amber-500 py-3 font-bold text-white hover:bg-amber-400">
            Añadir a lista de espera
          </button>
        </div>
      </Modal>

      <Modal open={!!renameR} title="Editar nombre" onClose={() => { if (!renameSaving) setRenameR(null); }}>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void submitRename(); }}>
          <Field label="Nombre de esta reserva">
            <input autoFocus required maxLength={120} value={renameName} onChange={(event) => setRenameName(event.target.value)} className={inp} />
          </Field>
          <button type="submit" disabled={renameSaving || !renameName.trim()}
            className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white disabled:opacity-50">
            {renameSaving ? "Guardando…" : "Guardar nombre"}
          </button>
        </form>
      </Modal>

      {/* ── Sentar modal ──────────────────────────────────────────────────────── */}
      <Modal open={!!seatR} title="Sentar cliente" onClose={() => setSeatR(null)}>
        {seatR && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{seatR.nombre} · {seatR.personas} personas · {seatR.hora}</p>
            {seatErr && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{seatErr}</p>}
            <div>
              <p className="mb-2 text-xs text-gray-500">Selecciona mesa(s) o deja vacío para auto-asignar:</p>
              <MesaPicker mesas={MESAS_SEED} selected={seatIds}
                onToggle={(id) => setSeatIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
            </div>
            <button onClick={() => submitSeat()}
              className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
              {seatIds.length ? `Sentar en ${seatIds.join(", ")}` : "Sentar (auto)"}
            </button>
          </div>
        )}
      </Modal>

      {/* ── Cambiar mesa modal ────────────────────────────────────────────────── */}
      <Modal open={!!changeR} title="Cambiar mesa" onClose={() => setChangeR(null)}>
        {changeR && (() => {
          const disponibles = mesasDisponiblesParaCambio(changeR.id);
          const capacidad = changeIds.reduce(
            (totalCapacidad, id) => totalCapacidad + (disponibles.find((m) => m.id === id)?.capacidad ?? 0),
            0,
          );
          return (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{changeR.fecha} · {changeR.hora} · {changeR.nombre} · Mesa actual: {mesaLabel(changeR.mesaIds)} → {mesaLabel(changeIds)}</p>
            {changeErr && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{changeErr}</p>}
            {disponibles.length > 0 ? (
              <div>
                <p className="mb-2 text-xs text-gray-500">Selecciona una o varias mesas (puedes mover a cualquier mesa):</p>
                <MesaPicker mesas={disponibles} selected={changeIds}
                  onToggle={(id) => setChangeIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
                <p className={`mt-2 text-xs font-semibold ${capacidad >= changeR.personas ? "text-emerald-700" : "text-gray-500"}`}>
                  Capacidad seleccionada: {capacidad} / {changeR.personas}
                </p>
              </div>
            ) : (
              <p className="rounded-xl bg-gray-100 px-3 py-4 text-center text-sm text-gray-600">
                No hay otra mesa disponible en este momento.
              </p>
            )}
            <button onClick={() => submitChange()}
              disabled={!changeIds.length}
              className="w-full rounded-xl bg-emerald-700 py-3 font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-gray-300">
              Guardar cambio
            </button>
          </div>
          );
        })()}
      </Modal>
    </div>
  );
}
