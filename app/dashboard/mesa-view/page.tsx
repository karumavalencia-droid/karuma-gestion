"use client";
import { asistenciaTic, attendanceLabel } from "@/lib/reservas/attendance-label";
import { VoiceMove, type MoveHint, hintKey, readHints } from "@/components/reservas/VoiceMove";

import { PosStrip } from "@/components/reservas/PosStrip";
import { CancelledBookings, useGuestHistory } from "@/components/reservas/GuestHistory";
import { fetchStaffReservation, postReservaMutation } from "@/lib/reservas/client-mutations";
import { restaurantDate } from "@/lib/reservas/view-time";
import Link from "next/link";
import dynamicImport from "next/dynamic";
import { Mic as VoiceIcon } from "lucide-react";
import { useMemo, useState, useEffect, useCallback, useRef, type MouseEvent, type PointerEvent } from "react";
import { usePathname } from "next/navigation";
import { X, Users, Clock, Plus, ArrowRightLeft, Lock } from "lucide-react";
import { ReservasNav } from "@/components/reservas/ReservasNav";
import { KarumaLogo } from "@/components/brand/KarumaLogo";
import { TimeSlotPicker } from "@/components/reservas/TimeSlotPicker";
import {
  canMoveReservation,
  countReservedTables,
  getReservationGuests,
  getReservationService,
  isActiveReservation,
  isTableBlockReservation,
  nombreDePila,
  tableCardFollowUps,
} from "@/lib/reservas/helpers";
import { syncAndLoadReservas, mapEstadoSb } from "@/lib/reservas/sync";
import { setSharedServicio } from "@/lib/reservas/shared-view";
import { getSupabaseClient } from "@/lib/supabase/client";
import {
  getMesasConEstado,
  sentarReserva,
  desSentarReserva,
  liberarMesa,
  cambiarMesas,
  choquesAlMover,
  updateEstado,
  editReserva,
  mesaLabel,
  mesasDisponiblesParaCambio,
  esReservaIntercambiable,
  reservasParaIntercambio,
  intercambiarReservas,
  slotsPlano,
  defaultHoraPlano,
  servicioActual,
  duracionReserva,
  loadReservas,
  saveReservas,
  storeCreatedReservation,
  asignarMesa,
  MESAS_SEED,
  type MesaConEstado,
  type MesaLocal,
  type ReservaLocal,
  type ServicioLocal,
} from "@/lib/reservas/local-store";

// ─── Status config ────────────────────────────────────────────────────────────

const STATUS_STYLE = {
  available: { bg: "bg-white",        border: "border-gray-200",    badge: "bg-gray-100 text-gray-500",       label: "Libre"     },
  reserved:  { bg: "bg-emerald-100",  border: "border-emerald-300", badge: "bg-white/70 text-emerald-800",     label: "" },
  occupied:  { bg: "bg-emerald-700",  border: "border-emerald-800", badge: "bg-emerald-950/60 text-white",    label: "Ocupada"   },
  cleaning:  { bg: "bg-gray-100",     border: "border-gray-300",    badge: "bg-gray-200 text-gray-600",       label: "Limpieza"  },
};
const BLOCKED_STYLE = {
  bg: "bg-rose-100",
  border: "border-rose-300",
  badge: "bg-rose-700 text-white",
  label: "Bloqueada",
};

const ESTADO_CORTO: Record<string, string> = {
  pendiente: "Pendiente", confirmada: "Reservada", llegada: "En espera",
  sentada: "En mesa", walkin: "Walk-In", finished: "Finalizada",
  "no-show": "No Show", cancelada: "Cancelada",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hoy() { return restaurantDate(); }
const VoiceFloat = dynamicImport(() => import("@/components/reservas/FrentePage").then(m => m.VoiceFloat), { ssr: false });
const VoiceDrawer = dynamicImport(() => import("@/components/reservas/FrentePage").then(m => m.VoiceDrawer), { ssr: false });

function autoServicio(): ServicioLocal { return servicioActual(); }
function fechaLarga(f: string): string {
  const s = new Date(f + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);  // "Domingo, 22 de junio"
}
const SERVICIO_LABEL: Record<ServicioLocal, string> = { comida: "Comida", cena: "Cena" };
const FECHA_KEY = "karuma_shared_fecha";
function getSharedFecha() {
  if (typeof window === "undefined") return hoy();
  return localStorage.getItem(FECHA_KEY) || hoy();
}
function setSharedFecha(f: string) {
  if (typeof window !== "undefined") localStorage.setItem(FECHA_KEY, f);
}
function duracion(seatedAt: string | undefined, fecha: string, hora: string) {
  if (!seatedAt) return "";
  const start = new Date(seatedAt);
  const reference = new Date(`${fecha}T${hora}:00`);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(reference.getTime())) return "—";
  const mins = Math.max(0, Math.floor((reference.getTime() - start.getTime()) / 60_000));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h ${mins % 60}m`;
}
function duracionBloqueoLabel(minutos?: number) {
  const total = minutos ?? 90;
  return total < 60 ? `${total} min` : `${Math.floor(total / 60)}h${total % 60 ? ` ${total % 60}m` : ""}`;
}
function canMoveLocalReservation(reserva: ReservaLocal): boolean {
  return !isTableBlockReservation(reserva) && canMoveReservation(reserva.estado) && reserva.mesaIds.length > 0;
}
function getMealStats(reservas: ReservaLocal[], servicio: ServicioLocal) {
  const activas = reservas.filter(
    (r) => isActiveReservation(r.estado) && getReservationService(r) === servicio && !isTableBlockReservation(r),
  );
  return {
    mesas: countReservedTables(activas),
    pax: activas.reduce((sum, r) => sum + getReservationGuests(r), 0),
  };
}
function suggestWalkInMesas(personas: number): string[] {
  const hora = new Date().toTimeString().slice(0, 5);
  const servicio = autoServicio();
  const fecha = hoy();
  const mesas = MESAS_SEED;
  const result: string[] = [];
  let capacidadTotal = 0;
  let personasRestantes = personas;

  while (personasRestantes > 0) {
    const sugerida = asignarMesa(personasRestantes, fecha, hora, servicio);
    if (!sugerida || sugerida.length === 0) break;
    const mesaId = sugerida[0];
    if (result.includes(mesaId)) break;
    result.push(mesaId);
    const capacidad = mesas.find((m) => m.id === mesaId)?.capacidad ?? 0;
    capacidadTotal += capacidad;
    personasRestantes = Math.max(0, personas - capacidadTotal);
  }

  return result;
}
// ─── Modal shell ──────────────────────────────────────────────────────────────

function Modal({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-t-2xl bg-white p-6 shadow-2xl sm:rounded-2xl"
           onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

// ─── Mesa picker ──────────────────────────────────────────────────────────────

function MesaPicker({ mesas, selectedIds, onToggle }: { mesas: MesaLocal[]; selectedIds: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1.5">
      {mesas.map((m) => {
        const sel = selectedIds.includes(m.id);
        return (
          <button key={m.id} onClick={() => onToggle(m.id)}
            className={`rounded-lg border-2 px-2 py-1.5 text-center transition-colors ${
              sel ? "border-karuma-600 bg-karuma-50 text-karuma-700 font-bold"
                  : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400"
            }`}>
            <p className="text-xs font-bold">T{m.numero}</p>
            <p className="text-[10px] text-gray-500">{m.capacidad}p</p>
          </button>
        );
      })}
    </div>
  );
}

const inp = "w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5 text-sm focus:border-karuma-500 focus:outline-none";

// ─── Main component ───────────────────────────────────────────────────────────

// Reglas del plano compacto para tablet. Se aplican por tamaño de pantalla (p = "")
// y de forma forzada en /tablet (p = ".mesa-force-tablet"), sin duplicar el CSS.
function tabletRules(p: string): string {
  return `
          ${p}.mesa-page {
            height: 100%;
            min-height: 0;
            overflow: hidden;
            padding: 0.75rem;
          }
          ${p} .mesa-page-inner {
            display: flex;
            height: 100%;
            max-width: none;
            flex-direction: column;
          }
          ${p} .mesa-tablet-hide {
            display: none !important;
          }
          ${p} .mesa-tablet-toolbar {
            display: flex !important;
          }
          ${p} .mesa-grid {
            min-height: 0;
            flex: 1 1 0%;
            overflow-y: auto;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            grid-template-rows: repeat(5, minmax(min-content, 1fr));
            gap: 0.5rem;
          }
          ${p} .mesa-card {
            min-width: 0;
            min-height: min-content;
            border-radius: 0.9rem;
            padding: 0.5rem 0.4rem;
          }
          ${p} .mesa-card-status {
            right: 0.4rem;
            top: 0.4rem;
            padding: 0.1rem 0.35rem;
            font-size: 0.625rem;
          }
          ${p} .mesa-card-number {
            font-size: 1.35rem;
            line-height: 1.3;
          }
          ${p} .mesa-card-detail {
            margin-top: 0.3rem;
          }
          ${p} .mesa-card-detail-name {
            font-size: 0.82rem;
            line-height: 1.15rem;
          }
          ${p} .mesa-card-detail-meta {
            font-size: 0.72rem;
            line-height: 1rem;
          }
          ${p} .mesa-card-next {
            margin-top: 0.3rem;
            padding: 0.15rem 0.25rem;
            font-size: 0.8125rem;
            letter-spacing: -0.02em;
            line-height: 1.1rem;
          }
          ${p} .mesa-status-full {
            display: none;
          }
          ${p} .mesa-status-compact {
            display: inline;
          }
`;
}

export default function MesaViewPage() {
  // /tablet: plano a pantalla completa del día de hoy, sin menús (para la tablet del local).
  const pathname = usePathname();
  const isTablet = pathname === "/tablet";
  // En /panel y /tablet la lista no saca al usuario hacia las páginas del ERP.
  const fueraDelErp = isTablet || pathname.startsWith("/panel");
  const [fecha, setFecha]       = useState(() => (isTablet ? hoy() : getSharedFecha()));
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [turnoOpen, setTurnoOpen] = useState(false);
  // En el móvil las mesas quedan muy abajo: al abrir la voz se bajan a la vista.
  const gridRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!voiceOpen || !window.matchMedia("(max-width: 767px)").matches) return;
    const timer = setTimeout(() => gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(timer);
  }, [voiceOpen]);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("voz") === "1") { setFecha(hoy()); setSharedFecha(hoy()); setVoiceOpen(true); } }, []);
  const [servicio, setServicio] = useState<ServicioLocal>(autoServicio);
  const [horaPlano, setHoraPlano] = useState(() => defaultHoraPlano(getSharedFecha(), autoServicio()));
  const [reservas, setReservas]   = useState<ReservaLocal[]>([]);
  const [tick, setTick]         = useState(0);
  const [toast, setToast]       = useState("");

  // Selected mesa detail modal
  const [sel, setSel] = useState<MesaConEstado | null>(null);
  const [focusReservaId, setFocusReservaId] = useState<string | null>(null); // turno enfocado dentro de la mesa

  // Walk-In modal
  const [wiMesa, setWiMesa]         = useState<MesaConEstado | null>(null);
  const [wiPersonas, setWiPersonas] = useState(2);
  const [wiNombre, setWiNombre]     = useState("");
  const [wiTelefono, setWiTelefono] = useState("");
  const [wiNotas, setWiNotas]       = useState("");
  const [wiError, setWiError]       = useState("");
  const [wiOk, setWiOk]             = useState(false);
  const [wiGeneral, setWiGeneral]   = useState(false); // true = opened from top bar (sin mesa de partida)
  const [wiMesaIds, setWiMesaIds]   = useState<string[]>([]); // mesas del walk-in (varias para grupos grandes)

  // Nueva Reserva modal
  const [showNueva, setShowNueva]     = useState(false);
  const [nNombre, setNNombre]         = useState("");
  const [nTelefono, setNTelefono]     = useState("");
  const [nEmail, setNEmail]           = useState("");
  const [nPersonas, setNPersonas]     = useState(2);
  const [nHora, setNHora]             = useState(() => defaultHoraPlano(getSharedFecha(), autoServicio()));
  const [nServicio, setNServicio]     = useState<ServicioLocal>(autoServicio);
  const [nMesaIds, setNMesaIds]       = useState<string[]>([]);
  const [nNotas, setNNotas]           = useState("");
  const [nError, setNError]           = useState("");
  const [nSubmitting, setNSubmitting] = useState(false);
  const nSubmittingRef = useRef(false);
  const nIdempotencyKeyRef = useRef(crypto.randomUUID());

  // Bloquear mesa modal
  const [showBlock, setShowBlock] = useState(false);
  const [bFecha, setBFecha] = useState(getSharedFecha);
  const [bHora, setBHora] = useState(() => defaultHoraPlano(getSharedFecha(), autoServicio()));
  const [bServicio, setBServicio] = useState<ServicioLocal>(autoServicio);
  const [bDuracion, setBDuracion] = useState(90);
  const [bMesaIds, setBMesaIds] = useState<string[]>([]);
  const [bNotas, setBNotas] = useState("");
  const [bError, setBError] = useState("");

  // Seat modal
  const [seatReserva, setSeatReserva] = useState<ReservaLocal | null>(null);
  const [seatMesaIds, setSeatMesaIds] = useState<string[]>([]);
  const [seatError, setSeatError]     = useState("");

  // Move occupied party to another available table
  const [moveMemory,setMoveMemory]=useState<MoveHint|null>(null);
  const [moveReserva, setMoveReserva] = useState<ReservaLocal | null>(null);
  const [moveMesaIds, setMoveMesaIds] = useState<string[]>([]);
  const [moveError, setMoveError]     = useState("");

  // Intercambiar mesa entre dos reservas
  const [swapReserva, setSwapReserva] = useState<ReservaLocal | null>(null);
  const [swapError, setSwapError]     = useState("");

  // Mover con pulsación larga
  const press = useRef<{ timer?: ReturnType<typeof setTimeout>; fired: boolean; x: number; y: number }>({ fired: false, x: 0, y: 0 });
  const [drag, setDrag] = useState<ReservaLocal | null>(null);
  const [clash, setClash] = useState<{ r: ReservaLocal; mesaId: string; choques: ReservaLocal[]; ids: string[]; canUndo: boolean } | null>(null);
  const [undoMove, setUndoMove] = useState<{ r: ReservaLocal; volver: string[]; antes: string[] } | null>(null);
  useEffect(() => { setDrag(null); setClash(null); setUndoMove(null); }, [fecha, servicio]);
  useEffect(() => {
    if (!undoMove) return;
    const id = setTimeout(() => setUndoMove(null), 10_000);
    return () => clearTimeout(id);
  }, [undoMove]);
  useEffect(() => { const p = press.current; return () => clearTimeout(p.timer); }, []);

  // Cancel confirm
  const [cancelR, setCancelR] = useState<ReservaLocal | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [savingAsistencia, setSavingAsistencia] = useState(false);
  const [cancelError, setCancelError] = useState("");

  // Edit (personas + hora + mesa) inline en el modal de detalle
  const [directEdit, setDirectEdit] = useState<ReservaLocal | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editing, setEditing]           = useState(false);
  const [guest, setGuest] = useState({ nombre: "", telefono: "", notas: "" });
  const [editPersonas, setEditPersonas] = useState(2);
  const [editHora, setEditHora]         = useState("");
  const [editMesaIds, setEditMesaIds]   = useState<string[]>([]);
  const [editError, setEditError]       = useState("");

  const guestBadge = useGuestHistory(fecha, reservas);
  const loadVersion = useRef(0);
  // ── Load ─────────────────────────────────────────────────────────────────────
  // Mientras se guarda un cambio de mesa ya pintado, releer enseñaría la mesa vieja.
  const savingTables = useRef(0);
  const reload = useCallback(() => {
    if (savingTables.current) return;
    const version = ++loadVersion.current;
    syncAndLoadReservas(fecha).then((all) => {
      if (version !== loadVersion.current) return;
      setReservas(all);
    }).catch(() => {
      if (version !== loadVersion.current) return;
      setReservas(loadReservas().filter((r) => r.fecha === fecha));

    });
  }, [fecha]);

  // Voz: el plano cambia al momento; la recarga que sigue confirma o corrige.
  const predict = useCallback((changes: { id: string; ids: number[]; state: string }[]) => {
    loadVersion.current++;
    const byId = new Map(changes.map((c) => [c.id, c]));
    setReservas((all) => all.map((r) => {
      const c = byId.get(r.id);
      if (!c) return r;
      const estado = mapEstadoSb(c.state as Parameters<typeof mapEstadoSb>[0]);
      const enMesa = estado === "sentada" || estado === "walkin";
      return { ...r, estado, mesaIds: c.ids.map((n) => `T${n}`), seatedAt: enMesa ? r.seatedAt ?? new Date().toISOString() : estado === "confirmada" ? undefined : r.seatedAt };
    }));
  }, []);

  const refreshLocal = useCallback(() => {
    const all = loadReservas().filter((r) => r.fecha === fecha);
    setReservas(all);
  }, [fecha]);

  // El guardado en segundo plano puede acabar con otro día ya en pantalla: usa siempre las funciones del día visible.
  const live = useRef({ reload, refreshLocal });
  live.current = { reload, refreshLocal };

  const mesas = useMemo(() => getMesasConEstado(fecha, servicio, horaPlano, [], reservas), [fecha, servicio, horaPlano, reservas]);
  useEffect(() => {
    refreshLocal();
    void reload();
    return () => { loadVersion.current++; };
  }, [refreshLocal, reload]);

  // Al cambiar fecha o servicio, recolocar el visor del plano en su hora por defecto
  useEffect(() => { setHoraPlano(defaultHoraPlano(fecha, servicio)); }, [fecha, servicio]);

  // En el teléfono no hay selector de franja: el plano sigue solo a la hora actual.
  useEffect(() => {
    if (isTablet) return;
    const seguir = () => {
      if (!document.hidden && window.matchMedia("(max-width: 767px)").matches && fecha === hoy()) {
        // Pasada la última franja se queda en la última, no vuelve a la apertura.
        const slots = slotsPlano(servicio), hora = new Date().toTimeString().slice(0, 5);
        setHoraPlano(slots.filter((x) => x <= hora).pop() ?? slots[0]);
      }
    };
    seguir();
    const id = setInterval(seguir, 60_000);
    document.addEventListener("visibilitychange", seguir);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", seguir); };
  }, [fecha, servicio, isTablet]);

  // Realtime
  useEffect(() => {
    const sb = getSupabaseClient();
    if (!sb) return;
    const ch = sb.channel("mesa_view_sync");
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

  // /tablet no tiene selector de fecha: si queda abierta de un día para otro (o el
  // dispositivo vuelve de reposo), pasa sola al día actual.
  useEffect(() => {
    if (!isTablet) return;
    const alDiaActual = () => setFecha((f) => (f === hoy() ? f : hoy()));
    const id = setInterval(alDiaActual, 60_000);
    document.addEventListener("visibilitychange", alDiaActual);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", alDiaActual); };
  }, [isTablet]);

  // Auto-refresh 60s
  useEffect(() => {
    const id = setInterval(() => { setTick((t) => t + 1); reload(); }, 60_000);
    return () => clearInterval(id);
  }, [reload]);

  // Auto-suggest tables when person count changes in general walk-in
  useEffect(() => {
    if (wiGeneral && wiMesa && Object.keys(wiMesa).length === 0) {
      setWiMesaIds(suggestWalkInMesas(wiPersonas));
    }
  }, [wiPersonas, wiGeneral, wiMesa]);

  void tick;

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(""), 3000); };
  const selectServicio = (nextServicio: ServicioLocal) => {
    setServicio(nextServicio);
    setSharedServicio(nextServicio);
  };

  // ── Stats ─────────────────────────────────────────────────────────────────────
  const total     = mesas.length;
  const mesasOcupadas = mesas.filter((m) => m.status === "occupied");
  const ocupadas = mesasOcupadas.length;
  // Una reserva puede ocupar varias mesas, pero sus comensales cuentan una sola vez.
  const personasPorReserva = new Map<string, number>();
  for (const { reserva } of mesasOcupadas) {
    if (reserva) personasPorReserva.set(reserva.id, reserva.personas ?? 0);
  }
  const personasSentadas = Array.from(personasPorReserva.values()).reduce((sum, pax) => sum + pax, 0);
  const bloqueadas = mesas.filter((m) => (m.agenda ?? []).some((r) => isTableBlockReservation(r))).length;
  const reservadas = mesas.filter((m) =>
    (m.status === "reserved" && m.reserva && !isTableBlockReservation(m.reserva)) ||
    (m.status === "available" && (m.agenda ?? []).some((r) => !isTableBlockReservation(r))),
  ).length;
  const libres    = mesas.filter((m) => m.status === "available" && (m.agenda?.length ?? 0) === 0).length;
  // Nº total de reservas del servicio (todos los turnos del día), para el estado vacío
  const reservasDia = mesas.reduce((n, m) => n + (m.agenda?.length ?? 0), 0);
  const statsComida = getMealStats(reservas, "comida");
  const statsCena = getMealStats(reservas, "cena");

  // ── Walk-In ──────────────────────────────────────────────────────────────────
  function openWalkIn(m: MesaConEstado) {
    setWiMesa(m); setWiPersonas(m.capacidad); setWiNombre(""); setWiTelefono("");
    setWiNotas(""); setWiError(""); setWiOk(false); setWiGeneral(false); setWiMesaIds([m.id]);
  }
  function openWalkInGeneral() {
    setWiMesa({} as MesaConEstado); setWiPersonas(2); setWiNombre(""); setWiTelefono("");
    setWiNotas(""); setWiError(""); setWiOk(false); setWiGeneral(true); setWiMesaIds(suggestWalkInMesas(2));
  }
  async function submitWalkIn() {
    if (!wiMesaIds.length) { setWiError("Selecciona al menos una mesa"); return; }
    setWiError("");
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: hoy(),
          hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(),
          personas: wiPersonas,
          nombre: wiNombre || "Walk-In",
          telefono: wiTelefono.trim(),
          notas: wiNotas,
          origen: "walkin",
          forceMesaIds: wiMesaIds.map((id) => Number(id.replace("T", ""))),
        }),
      });
      const json = await response.json() as {
        ok?: boolean;
        error?: string;
        reservaId?: string;
        mesaIds?: number[];
        emailSent?: boolean;
      };
      if (!response.ok || !json.ok) {
        setWiError(json.error ?? "No se pudo registrar el Walk-In.");
        return;
      }
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha: hoy(), hora: new Date().toTimeString().slice(0, 5),
          servicio: autoServicio(), personas: wiPersonas,
          mesaIds: (json.mesaIds ?? wiMesaIds.map((id) => Number(id.replace("T", "")))).map((id) => `T${id}`),
          nombre: wiNombre || "Walk-In", telefono: wiTelefono.trim(), notas: wiNotas, origen: "walkin",
        });
        refreshLocal();
      }
      setWiOk(true); void reload(); showToast(`${mesaLabel(wiMesaIds)} — Walk-In registrado`);
    } catch {
      setWiError("No se pudo registrar el Walk-In.");
    }
  }
  function closeWalkIn() { setWiMesa(null); setWiOk(false); setWiError(""); setWiGeneral(false); setWiMesaIds([]); }

  // ── Nueva Reserva ────────────────────────────────────────────────────────────
  function openNueva() {
    nSubmittingRef.current = false;
    nIdempotencyKeyRef.current = crypto.randomUUID();
    setNSubmitting(false);
    setNNombre(""); setNTelefono(""); setNEmail(""); setNPersonas(2);
    setNHora(defaultHoraPlano(fecha, servicio)); setNServicio(servicio); setNMesaIds([]);
    setNNotas(""); setNError(""); setShowNueva(true);
  }
  // Primera franja del plano en la que la mesa quedará libre tras su ocupación actual.
  function horaTrasOcupacion(m: MesaConEstado): string | null {
    const occ = (m.agenda ?? []).find((r) => r.estado === "sentada" || r.estado === "walkin");
    if (!occ) return null;
    const [h, mm] = occ.hora.split(":").map(Number);
    let fin = h * 60 + mm + (occ.duracionMin ?? duracionReserva(occ.personas));
    if (occ.fecha === hoy()) {
      const now = new Date();
      fin = Math.max(fin, now.getHours() * 60 + now.getMinutes());
    }
    return slotsPlano(servicio).find((s) => {
      const [sh, sm] = s.split(":").map(Number);
      return sh * 60 + sm >= fin;
    }) ?? null;
  }

  // Nueva reserva pre-rellenada para una mesa concreta. Si la mesa está ocupada
  // (walk-in / sentada), sugiere la primera hora en la que quedará libre.
  function openNuevaParaMesa(m: MesaConEstado) {
    nSubmittingRef.current = false;
    nIdempotencyKeyRef.current = crypto.randomUUID();
    setNSubmitting(false);
    setNNombre(""); setNTelefono(""); setNEmail(""); setNPersonas(Math.min(m.capacidad, 2));
    setNHora(m.status === "occupied" ? (horaTrasOcupacion(m) ?? horaPlano) : horaPlano);
    setNServicio(servicio); setNMesaIds([m.id]);
    setNNotas(""); setNError(""); setShowNueva(true);
  }
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get("recepcion") !== hoy()) return;
    const turn = params.get("turno");
    const time = params.get("hora") ?? "";
    const ids = (params.get("mesas") ?? "").split(",").map(Number);
    const pax = Number(params.get("pax"));
    if ((turn !== "cena" && turn !== "comida") || !slotsPlano(turn).includes(time) ||
        !Number.isInteger(pax) || pax < 1 || pax > 20 || ids.some(id => !Number.isInteger(id) || id<1 || id>21)) return;
    setFecha(hoy()); setSharedFecha(hoy()); setServicio(turn);
    setNHora(time); setNServicio(turn); setNMesaIds(ids.map(id => "T"+id)); setNPersonas(pax);
    setShowNueva(true);
    window.history.replaceState(window.history.state, "", location.pathname);
  }, []);

  async function submitNueva() {
    // useRef closes the tiny gap before React applies the disabled state, so a
    // fast double click cannot start a second request.
    if (nSubmittingRef.current) return;
    if (!nNombre.trim()) { setNError("El nombre es obligatorio"); return; }
    if (!nTelefono.trim()) { setNError("El teléfono es obligatorio para sincronizar la reserva."); return; }
    nSubmittingRef.current = true;
    setNSubmitting(true);
    setNError("");
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: nNombre.trim(),
          telefono: nTelefono.trim(),
          email: nEmail.trim() || undefined,
          personas: nPersonas,
          fecha,
          hora: nHora,
          servicio: nServicio,
          notas: nNotas.trim(),
          origen: "manual",
          idempotencyKey: nIdempotencyKeyRef.current,
          forceMesaIds: nMesaIds.length ? nMesaIds.map((id) => Number(id.replace("T", ""))) : undefined,
        }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[]; emailSent?: boolean };
      if (!response.ok || !json.ok) {
        setNError(json.error ?? "No se pudo crear la reserva.");
        return;
      }
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha, hora: nHora, servicio: nServicio, personas: nPersonas,
          mesaIds: (json.mesaIds ?? []).map((id) => `T${id}`), nombre: nNombre.trim(),
          telefono: nTelefono.trim(), email: nEmail.trim() || null, notas: nNotas.trim(), origen: "manual",
        });
        refreshLocal();
      }
      setShowNueva(false);
      void reload();
      showToast(
        nEmail.trim() && !json.emailSent
          ? "Reserva creada, pero no se pudo enviar la confirmación"
          : "Reserva creada",
      );
    } catch {
      setNError("No se pudo crear la reserva.");
    } finally {
      nSubmittingRef.current = false;
      setNSubmitting(false);
    }
  }
  function toggleNMesa(id: string) {
    setNMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  }

  // ── Bloquear mesa ───────────────────────────────────────────────────────────
  function openBlock(m?: MesaConEstado) {
    setBFecha(fecha);
    setBServicio(servicio);
    setBHora(horaPlano);
    setBDuracion(90);
    setBMesaIds(m ? [m.id] : []);
    setBNotas("");
    setBError("");
    setShowBlock(true);
  }
  function toggleBMesa(id: string) {
    setBMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id]);
  }
  async function submitBlock() {
    if (!bMesaIds.length) { setBError("Selecciona al menos una mesa."); return; }
    setBError("");
    try {
      const response = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bloqueo: true,
          fecha: bFecha,
          hora: bHora,
          servicio: bServicio,
          duracionMin: bDuracion,
          personas: 0,
          nombre: "Bloqueo mesa",
          telefono: "",
          notas: bNotas.trim(),
          origen: "manual",
          forceMesaIds: bMesaIds.map((id) => Number(id.replace("T", ""))),
        }),
      });
      const json = await response.json() as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[]; emailSent?: boolean };
      if (!response.ok || !json.ok) {
        setBError(json.error ?? "No se pudo bloquear la mesa.");
        return;
      }
      const destino = mesaLabel(bMesaIds);
      if (json.reservaId) {
        storeCreatedReservation({
          id: json.reservaId, fecha: bFecha, hora: bHora, servicio: bServicio, personas: 0,
          mesaIds: (json.mesaIds ?? bMesaIds.map((id) => Number(id.replace("T", "")))).map((id) => `T${id}`),
          nombre: "Bloqueo mesa", notas: bNotas.trim(), origen: "manual",
          duracionMin: bDuracion, bloqueo: true,
        });
        refreshLocal();
      }
      setShowBlock(false);
      void reload();
      showToast(`${destino} bloqueada`);
    } catch {
      setBError("No se pudo bloquear la mesa.");
    }
  }

  // ── Liberar ──────────────────────────────────────────────────────────────────
  function handleLiberar(r: ReservaLocal) {
    liberarMesa(r.id);
    refreshLocal();
    if (r.origen) {
      void fetchStaffReservation("/api/reservas/actualizar-estado", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r.id, estado: "finished" }),
      }).then(() => reload());
    }
    setSel(null); showToast("Mesa liberada");
  }

  // ── Des-sentar (volver a confirmada) ─────────────────────────────────────────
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
    setSel(null); refreshLocal(); void reload(); showToast("Reserva devuelta a confirmada");
  }

  // ── Asistencia: el cliente ha dicho por teléfono que viene ───────────────────
  async function handleAsistencia(r: ReservaLocal, confirmada: boolean) {
    if (savingAsistencia) return;
    setSavingAsistencia(true);
    try {
      const response = await fetchStaffReservation("/api/reservas/actualizar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "asistencia", id: r.id, confirmada }),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) { showToast(result.error || "No se pudo guardar. Inténtalo otra vez."); return; }
      setReservas((all) => all.map((x) => x.id === r.id ? { ...x, attendanceConfirmedAt: confirmada ? new Date().toISOString() : null } : x));
      setSel(null);
      showToast(confirmada ? `✓ ${r.nombre}: confirmada` : `${r.nombre}: confirmación quitada`);
      void reload();
    } catch {
      showToast("No se pudo guardar. Inténtalo otra vez.");
    } finally {
      setSavingAsistencia(false);
    }
  }

  // ── Cancelar ─────────────────────────────────────────────────────────────────
  function closeCancel() {
    if (cancelling) return;
    setCancelR(null);
    setCancelError("");
  }

  async function handleCancelar(r: ReservaLocal) {
    if (cancelling) return;
    setCancelling(true);
    setCancelError("");
    try {
      if (r.origen) {
        const response = await fetchStaffReservation("/api/reservas/actualizar-estado", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: r.id, estado: "cancelada" }),
        });
        const result = await response.json();
        if (!response.ok || result?.ok !== true) {
          setCancelError(result?.error || "No se pudo cancelar. Actualiza el plano.");
          return;
        }
      }
      updateEstado(r.id, "cancelada");
      refreshLocal();
      setCancelR(null);
      setDirectEdit(null);
      setEditing(false);
      setSel(null);
      showToast(isTableBlockReservation(r) ? "Mesa desbloqueada" : "Reserva cancelada");
      if (r.origen) void reload();
    } catch {
      setCancelError("No se pudo confirmar la cancelación. Actualiza el plano.");
    } finally {
      setCancelling(false);
    }
  }

  // ── Editar (personas + hora + mesa) ───────────────────────────────────────────
  function openEdit(r: ReservaLocal) {
    setGuest({ nombre: r.nombre, telefono: r.telefono || "", notas: r.notas || "" });
    setEditPersonas(r.personas);
    setEditHora((r.hora || "").slice(0, 5));
    setEditMesaIds(r.mesaIds);
    setEditError("");
    setEditing(true);
  }
  function editFromList(r: ReservaLocal) {
    setDirectEdit(r);
    openEdit(r);
  }

  function renderEdit(focusR: ReservaLocal) {
    const saveButton = (
      <button type="button" disabled={savingEdit} onClick={() => submitEdit(focusR)}
      className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
      {focusR.estado === "cancelada" ? "Guardar sin reactivar" : "Guardar cambios"}
    </button>
    );
    return (
              <>
                <div className="mb-1 text-sm font-semibold text-gray-500">{focusR.nombre} · {focusR.hora} · {focusR.personas}p</div>
                {saveButton}
                {["pendiente", "confirmada", "llegada"].includes(focusR.estado) && !isTableBlockReservation(focusR) && (
                  <button type="button" disabled={savingEdit} onClick={() => setCancelR(focusR)}
                    className="w-full rounded-xl border border-red-300 bg-red-50 py-3 font-bold text-red-700 hover:bg-red-100">
                    Cancelar reserva
                  </button>
                )}
                {editError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{editError}</p>}
                <fieldset disabled={savingEdit} className="min-w-0 space-y-2 text-sm font-semibold text-gray-600">
                  <label className="block">Nombre
                    <input className={inp} maxLength={120} autoComplete="off" value={guest.nombre}
                      onChange={e => setGuest({ ...guest, nombre: e.target.value })} />
                  </label>
                  <label className="block">Teléfono
                    <input className={inp} type="tel" maxLength={32} placeholder="+34…" autoComplete="off" value={guest.telefono}
                      onChange={e => setGuest({ ...guest, telefono: e.target.value })} />
                  </label>
                  {guest.telefono.trim() !== focusR.telefono
                    ? <p className="text-xs">Se usará la ficha del nuevo teléfono. El correo anterior no se copiará.</p>
                    : <p className="break-all font-normal">Email · {focusR.email || "Sin correo"}</p>}
                  <label className="block">Notas
                    <textarea className={inp} rows={2} value={guest.notas}
                      onChange={e => setGuest({ ...guest, notas: e.target.value })} />
                  </label>
                </fieldset>
                <div className="space-y-4 rounded-xl bg-gray-50 p-4">
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-gray-500">Personas</p>
                    <div className="flex items-center gap-3">
                      <button onClick={() => setEditPersonas((p) => Math.max(1, p - 1))}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-gray-700 shadow-sm active:scale-95">−</button>
                      <span className="flex-1 text-center text-3xl font-black text-gray-900">{editPersonas}</span>
                      <button onClick={() => setEditPersonas((p) => p + 1)}
                        className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-gray-700 shadow-sm active:scale-95">+</button>
                    </div>
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-gray-500">Hora</p>
                    <TimeSlotPicker
                      value={editHora}
                      onChange={setEditHora}
                      servicio={focusR.servicio}
                      compact
                    />
                  </div>
                  <div>
                    <p className="mb-1.5 text-xs font-bold text-gray-500">Mesa · actual: {focusR.mesaIds.length ? mesaLabel(focusR.mesaIds) : "Sin mesa"}</p>
                    <MesaPicker mesas={mesasList} selectedIds={editMesaIds}
                      onToggle={(id) => setEditMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
                  </div>
                </div>
                {focusR.estado === "cancelada" && (
                  <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
                    <p>Reserva cancelada. Para recuperarla, selecciona mesa y reactívala.</p>
                    <button disabled={savingEdit || !editMesaIds.length} onClick={() => submitEdit(focusR, true)}
                      className="w-full rounded-xl bg-emerald-800 py-3 font-bold text-white disabled:opacity-50">
                      Reactivar y guardar
                    </button>
                  </div>
                )}
                {saveButton}
                <button disabled={savingEdit} onClick={() => { setDirectEdit(null); setEditing(false); setEditError(""); }}
                  className="w-full rounded-xl border border-gray-200 py-2.5 text-sm text-gray-600 hover:bg-gray-50">
                  Volver
                </button>
              </>
    );
  }

  async function submitEdit(r: ReservaLocal, restore = false) {
    if (savingEdit) return;
    setSavingEdit(true);
    try {
      await saveExisting(r, restore);
    } finally {
      setSavingEdit(false);
    }
  }

  async function saveExisting(r: ReservaLocal, restore: boolean) {
    setEditError("");
    const mesaCambiada = editMesaIds.length > 0 &&
      (editMesaIds.length !== r.mesaIds.length || editMesaIds.some((id) => !r.mesaIds.includes(id)));
    const snapshot = loadReservas();
    const nombre = guest.nombre.trim();
    const telefono = guest.telefono.trim();
    if (!nombre) return setEditError("Indica el nombre.");
    if (!telefono && r.telefono) return setEditError("Indica el teléfono.");
    const changes = {
      ...(nombre !== r.nombre || telefono !== r.telefono ? { nombre } : {}),
      ...(telefono !== r.telefono ? { telefono } : {}),
      ...(guest.notas !== r.notas ? { notas: guest.notas } : {}),
      ...(editPersonas !== r.personas ? { personas: editPersonas } : {}),
      ...(editHora !== r.hora.slice(0, 5) ? { hora: editHora } : {}),
    };
    if (!restore && !mesaCambiada && !Object.keys(changes).length) {
      setEditing(false);
      setDirectEdit(null);
      return;
    }
    const res = editReserva(r.id, {
      ...changes,
      ...(mesaCambiada ? { mesaIds: editMesaIds } : {}),
    }, Boolean(r.origen));
    if (!res.ok) { setEditError(res.error); return; }
    refreshLocal();
    if (r.origen) {
      const response = await fetchStaffReservation("/api/reservas/actualizar", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "editar", id: r.id, reactivar: restore, desdeCancelada: r.estado === "cancelada", ...changes,
          ...(mesaCambiada ? { mesaIds: editMesaIds.map((id) => Number(id.replace("T", ""))) } : {}),
        }),
      }).catch(() => null);
      const data = await response?.json().catch(() => null) as { ok?: boolean; error?: string } | null | undefined;
      if (!response?.ok || !data?.ok) {
        saveReservas(snapshot); refreshLocal(); void reload();
        setEditError(data?.error ?? "No se pudo guardar el cambio.");
        return;
      }
      void reload();
    }
    if (restore) {
      saveReservas(loadReservas().map(item => item.id === r.id ? { ...item, estado: "confirmada" as const } : item));
      refreshLocal();
    }
    setDirectEdit(null);
    setEditing(false); setSel(null); showToast(restore ? "Reserva reactivada" : "Reserva actualizada");
  }

  // ── Sentar ───────────────────────────────────────────────────────────────────
  function openSeat(r: ReservaLocal) {
    setSeatReserva(r); setSeatMesaIds(r.mesaIds.length ? r.mesaIds : []); setSeatError("");
  }
  async function submitSeat() {
    if (!seatReserva) return;
    const snapshot = loadReservas();
    const res = sentarReserva(seatReserva.id, seatMesaIds.length ? seatMesaIds : undefined, Boolean(seatReserva.origen));
    if (!res.ok) { setSeatError(res.error); return; }
    refreshLocal();
    if (seatReserva.origen) {
      const response = await fetchStaffReservation("/api/reservas/actualizar-estado", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: seatReserva.id, estado: "sentada", mesaIds: loadReservas().find((r) => r.id === seatReserva.id)?.mesaIds.map((id) => Number(id.slice(1))) }),
      }).catch(() => null);
      const data = await response?.json().catch(() => null) as { ok?: boolean; error?: string } | null | undefined;
      if (!response?.ok || !data?.ok) {
        saveReservas(snapshot); refreshLocal(); void reload();
        setSeatError(data?.error ?? "No se pudo guardar el cambio.");
        return;
      }
      void reload();
    }
    setSeatReserva(null); setSel(null); showToast("Mesa ocupada");
  }

  // ── Cambiar mesa ─────────────────────────────────────────────────────────────
  function openMove(r: ReservaLocal) {
    setMoveMemory(null);
    setMoveReserva(r);
    setMoveMesaIds([]);
    setMoveError("");
  }
  /** Guarda en segundo plano un cambio de mesas ya pintado; si falla, devuelve cada reserva a su mesa. */
  async function saveTables(before: ReservaLocal[], body: Record<string, unknown> | null): Promise<string | null> {
    if (!body) return null;
    loadVersion.current++;
    savingTables.current++;
    const result = await postReservaMutation("/api/reservas/actualizar", body, "No se pudo guardar el cambio.");
    savingTables.current--;
    if (!result.ok) {
      const old = new Map(before.map((r) => [r.id, r.mesaIds]));
      saveReservas(loadReservas().map((r) => old.has(r.id) ? { ...r, mesaIds: old.get(r.id)! } : r));
      live.current.refreshLocal();
    }
    live.current.reload();
    return result.ok ? null : result.error;
  }
  const tableNumbers = (ids: string[]) => ids.map((id) => Number(id.replace("T", "")));

  async function submitMove() {
    if (!moveReserva) return;
    const r = moveReserva, ids = moveMesaIds, memory = moveMemory;
    const res = cambiarMesas(r.id, ids);
    if (!res.ok) { setMoveError(res.error); return; }
    refreshLocal();
    setMoveMemory(null); setMoveReserva(null); setSel(null);
    showToast(`Cliente trasladado a ${mesaLabel(ids)}`);
    const error = await saveTables([r], r.origen ? { action: "cambiar-mesa", id: r.id, mesaIds: tableNumbers(ids) } : null);
    if (error) {
      setToast(""); setMoveReserva(r); setMoveMesaIds(ids); setMoveMemory(memory); setMoveError(error);
      return;
    }
    if (memory && ids.length === 1 && ids[0] === "T" + memory.to) {
      try { localStorage.setItem(hintKey, JSON.stringify([memory, ...readHints()].slice(0, 8))); }
      catch { window.alert("换桌成功，但无法保存偏好 · Mesa cambiada sin guardar preferencia"); }
    }
  }

  // ── Intercambiar mesa entre dos reservas ─────────────────────────────────────
  function openSwap(r: ReservaLocal) {
    setSwapReserva(r);
    setSwapError("");
  }
  async function submitSwap(b: ReservaLocal, a = swapReserva) {
    if (!a) return;
    const res = intercambiarReservas(a.id, b.id);
    if (!res.ok) { setSwapReserva(a); setSwapError(res.error); return; }
    refreshLocal();
    setSwapReserva(null); setSel(null);
    showToast(`Mesas intercambiadas: ${mesaLabel(a.mesaIds)} ↔ ${mesaLabel(b.mesaIds)}`);
    const error = await saveTables([a, b],
      a.origen && b.origen ? { action: "intercambiar", id: a.id, otraId: b.id }
        : a.origen ? { action: "cambiar-mesa", id: a.id, mesaIds: tableNumbers(b.mesaIds) }
        : b.origen ? { action: "cambiar-mesa", id: b.id, mesaIds: tableNumbers(a.mesaIds) } : null);
    if (error) { setToast(""); setSwapReserva(a); setSwapError(error); }
  }

  // ── Mover con pulsación larga: mantener pulsada una mesa y tocar la nueva ────
  function soltarPulsacion() {
    clearTimeout(press.current.timer);
  }
  function handlePressStart(e: PointerEvent) {
    soltarPulsacion();
    press.current.fired = false;
    if (drag || !e.isPrimary || e.button !== 0) return;
    const id = (e.target as Element).closest<HTMLElement>("[data-turno]")?.dataset.turno;
    if (!(e.target as Element).closest(".mesa-card")) return;
    press.current.x = e.clientX;
    press.current.y = e.clientY;
    press.current.timer = setTimeout(() => {
      press.current.fired = true;
      const r = loadReservas().find((x) => x.id === id);
      if (!r || !canMoveLocalReservation(r)) { showToast("Esta mesa no tiene una reserva que mover"); return; }
      navigator.vibrate?.(40);
      setUndoMove(null);
      setDrag(r);
    }, 500);
  }
  function handlePressMove(e: PointerEvent) {
    if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) soltarPulsacion();
  }
  /** Antes que los clics de las tarjetas: anula el de la pulsación larga y, en modo mover, elige la mesa. */
  function handleGridClick(e: MouseEvent) {
    soltarPulsacion();
    const fired = press.current.fired;
    press.current.fired = false;
    if (!fired && !drag) return;
    e.stopPropagation();
    if (fired || !drag) return;
    const mesa = mesas.find((m) => m.id === (e.target as Element).closest<HTMLElement>(".mesa-card")?.dataset.mesa);
    if (mesa) pickTarget(drag.id, mesa);
  }
  function pickTarget(id: string, mesa: MesaConEstado) {
    const r = loadReservas().find((x) => x.id === id);
    setDrag(null);
    if (!r || !canMoveLocalReservation(r)) { showToast("Esta reserva ya no se puede mover"); return; }
    if (r.mesaIds.includes(mesa.id)) return;
    const choques = choquesAlMover(r.id, mesa.id);
    if (choques.length) { setClash({ r, mesaId: mesa.id, choques, ids: [mesa.id], canUndo: true }); return; }
    const capacidad = MESAS_SEED.find((m) => m.id === mesa.id)?.capacidad ?? 0;
    if (capacidad < r.personas) { openMove(r); setMoveMesaIds([mesa.id]); return; }
    void quickMove(r, [mesa.id], true);
  }
  /** ¿Cabe el grupo en esas mesas sin pisar a nadie más que a la reserva con la que se intercambia? */
  function cabeSinChocar(r: ReservaLocal, ids: string[], salvo: string) {
    const plazas = MESAS_SEED.reduce((n, m) => n + (ids.includes(m.id) ? m.capacidad : 0), 0);
    return plazas >= r.personas && ids.every((id) => choquesAlMover(r.id, id).every((x) => x.id === salvo));
  }
  async function quickMove(r: ReservaLocal, ids: string[], canUndo: boolean) {
    setUndoMove(null);
    // Quien ya compartía hora en la mesa de origen antes de mover no impide deshacer.
    const antes = r.mesaIds.flatMap((id) => choquesAlMover(r.id, id).map((x) => x.id));
    const res = cambiarMesas(r.id, ids);
    if (!res.ok) { showToast(res.error); return; }
    refreshLocal();
    showToast(`${nombreDePila(r.nombre)}: ${mesaLabel(r.mesaIds)} → ${mesaLabel(ids)}`);
    const error = await saveTables([r], r.origen ? { action: "cambiar-mesa", id: r.id, mesaIds: tableNumbers(ids) } : null);
    if (error) { setToast(""); openMove(r); setMoveMesaIds(ids); setMoveError(error); return; }
    if (canUndo) setUndoMove({ r: { ...r, mesaIds: ids }, volver: r.mesaIds, antes });
  }
  function deshacerMover({ r, volver, antes }: NonNullable<typeof undoMove>) {
    setUndoMove(null);
    for (const mesaId of volver) {
      const nuevos = choquesAlMover(r.id, mesaId).filter((x) => !antes.includes(x.id));
      if (nuevos.length) { setClash({ r, mesaId, choques: nuevos, ids: volver, canUndo: false }); return; }
    }
    void quickMove(r, volver, false);
  }

  function handleMesaClick(m: MesaConEstado) {
    const agenda = m.agenda ?? [];
    // Siempre abre el detalle de la mesa. Si está libre ofrece todas las
    // acciones: nueva reserva, bloquear y (solo hoy) sentar un walk-in.
    setEditing(false);
    setEditError("");
    setFocusReservaId(m.reserva?.id ?? agenda[0]?.id ?? null);
    setSel(m);
  }

  // Tocar un turno concreto dentro de la tarjeta abre ese turno, no el primero.
  function handleTurnoClick(e: MouseEvent, m: MesaConEstado, reservaId: string) {
    e.stopPropagation();
    handleMesaClick(m);
    setFocusReservaId(reservaId);
  }

  const mesasList: MesaLocal[] = MESAS_SEED;

  // Plazas de las mesas elegidas para el walk-in; el selector de mesas aparece
  // en modo general, cuando el grupo supera el límite de plazas seleccionadas
  // y mientras haya varias mesas (para poder quitar una elegida por error)
  const wiPlazas = wiMesaIds.reduce((t, id) => t + (mesasList.find((m) => m.id === id)?.capacidad ?? 0), 0);
  const wiShowPicker = wiGeneral || wiPersonas > wiPlazas || wiMesaIds.length > 1;

  // Arriba los que aún no están en la mesa, por hora: quien ya llega tarde sale
  // el primero de la lista. Los que ya están sentados van al final.
  const arrivalGroup = (r: ReservaLocal) => r.estado === "sentada" || r.estado === "walkin" ? 1 : 0;
  const lista = reservas.filter(r => r.fecha === fecha && getReservationService(r) === servicio &&
    isActiveReservation(r.estado) && !isTableBlockReservation(r))
    .sort((a, b) => arrivalGroup(a) - arrivalGroup(b) || a.hora.localeCompare(b.hora));
  const voiceButton = fecha === hoy() ? <button type="button" onClick={() => setVoiceOpen(true)} className="no-print inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white"><VoiceIcon className="h-4 w-4" />语音 · Voz</button> : <VoiceMove key={fecha+servicio} day={fecha+" · "+servicio}
    rows={reservas.filter(r=>r.fecha===fecha && getReservationService(r)===servicio && canMoveLocalReservation(r))}
    onPick={(r,id,h)=>{openMove(r);setMoveMesaIds([id]);setMoveMemory(h);}} />;
  const listaButton = (
    <button type="button" popoverTarget="lista-turno"
      className="shrink-0 rounded-lg bg-gray-900 px-3 py-2 text-sm font-bold text-white">
      ☰ Lista
    </button>
  );

  const pendientes = lista.filter(r => !r.mesaIds.length);
  const sinMesa = pendientes.length;

  return (
    <div className={`mesa-page min-h-full bg-[#f7f3ec] p-4 text-gray-900 md:p-6${isTablet ? " mesa-force-tablet" : ""}`}>
      <style>{`
        @media (min-width: 768px) and (max-width: 1535px) {
${tabletRules("")}
        }
        @media (min-width: 768px) and (max-width: 1535px) and (orientation: landscape) {
          .mesa-page { padding: 5px; height: 100%; max-height: 100dvh; }
          .mesa-page .mesa-tablet-toolbar { gap: 5px; margin-bottom: 5px; padding: 5px; }
          .mesa-page .mesa-grid {
            grid-template-columns: repeat(7, minmax(0, 1fr));
            grid-template-rows: repeat(3, minmax(0, 1fr));
            gap: 5px;
            flex: 1 1 0px;
          }
          .mesa-page .mesa-card {
            min-height: 0;
            overflow: auto;
            padding: 5px;
            border-radius: 12px;
          }
          .mesa-page .mesa-card-status { position: absolute; top: 5px; right: 4px; line-height: 14px; padding: 1px 3px; }
          .mesa-page .mesa-card-number { font-size: 19px; line-height: 22px; }
          .mesa-page .mesa-card-detail { margin-top: 2px; }
          .mesa-page .mesa-card-detail-name, .mesa-page .mesa-card-next > span:first-child {
            display: -webkit-box;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            white-space: normal;
            overflow-wrap: anywhere;
            overflow: hidden;
            line-height: 15px;
          }
          .mesa-page .mesa-card-detail-meta { gap: 3px; line-height: 14px; flex-wrap: wrap; }
          .mesa-page .mesa-card-next { margin-top: 3px; padding: 2px 4px; font-size: 13px; line-height: 15px; }
        }
        ${isTablet ? `${tabletRules(".mesa-force-tablet")}
        @media (orientation: landscape) {
          .mesa-force-tablet .mesa-grid {
            grid-template-columns: repeat(7, minmax(0, 1fr));
            grid-template-rows: repeat(3, minmax(0, 1fr));
          }
        }` : ""}
      `}</style>
      <div className="mesa-page-inner mx-auto max-w-5xl">
        <div className="mesa-tablet-hide">
          <div className="flex items-start gap-2">
            {listaButton} {voiceButton}
            <div className="min-w-0 flex-1"><ReservasNav /></div>
          </div>
        </div>

        <aside id="lista-turno" popover="auto" aria-label="Lista de reservas"
          className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-80 max-w-[92vw] overflow-y-auto overscroll-contain bg-white text-gray-900 shadow-2xl">
          <div className="sticky top-0 border-b bg-white p-3">
            <div className="flex items-center justify-between">
              <button type="button" popoverTarget="lista-turno" popoverTargetAction="hide"
                className="flex items-center gap-2 rounded-lg bg-gray-900 px-3 py-2 text-sm font-bold text-white">
                <X size={16}/> Lista
              </button>
              {!fueraDelErp && <Link href="/dashboard/reservas" className="text-sm font-bold underline">Lista completa</Link>}
              {fueraDelErp && !isTablet && <Link href="/panel/reservas" className="text-sm font-bold underline">Lista completa</Link>}
            </div>
            <p className="mt-3 text-sm font-semibold">{fechaLarga(fecha)} · {SERVICIO_LABEL[servicio]}</p>
            <p className="text-sm">{lista.length} reservas · {lista.reduce((sum,r) => sum + getReservationGuests(r), 0)} pax</p>
            {/* En el teléfono no está la cabecera: con todas las mesas reservadas, este es el sitio para añadir otra. */}
            {!isTablet && <button type="button" onClick={() => { document.getElementById("lista-turno")?.hidePopover(); openNueva(); }}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-1 rounded-lg bg-karuma-600 text-sm font-bold text-white md:hidden">
              <Plus size={16}/> Nueva reserva
            </button>}
          </div>
          {!lista.length && <p className="p-4">Sin reservas activas en este turno.</p>}
          {lista.map(r => {
            const mesa = mesas.find(m => m.reserva?.id === r.id || m.agenda?.some(a => a.id === r.id));
            return (
              <button key={r.id} type="button"
                className="block w-full border-b px-4 py-3 text-left text-sm enabled:hover:bg-gray-100"
                onClick={e => {
                  e.currentTarget.closest("aside")?.hidePopover();
                  if (!mesa || !r.mesaIds.length) return editFromList(r);
                  handleMesaClick(mesa);
                  setFocusReservaId(r.id);
                }}>
                <span className="flex justify-between font-bold">
                  <span>{r.hora} · {getReservationGuests(r)} pax</span>
                  <span>{r.mesaIds.length ? mesaLabel(r.mesaIds) : "Sin mesa"}</span>
                </span>
                <span className="block break-words">{r.nombre} · <span className={`rounded px-1 text-sm font-semibold ${attendanceLabel(r)?.color ?? (r.estado === "cancelada" ? "bg-red-100 text-red-800" : "")}`}>{attendanceLabel(r)?.label ?? ESTADO_CORTO[r.estado] ?? r.estado}</span></span>
                {guestBadge(r)}
                {guestBadge(r, "details")}
              </button>
            );
          })}
          <CancelledBookings details={r => <>{guestBadge(r, true)}{guestBadge(r, "details")}</>}
            rows={reservas.filter(r => r.fecha === fecha)}
            service={servicio}
            onEdit={r => {
              document.getElementById("lista-turno")?.hidePopover();
              editFromList(r);
            }}
          />
          {!fueraDelErp && (
            <div className="flex justify-around gap-2 p-4 text-sm underline">
              <Link href="/dashboard/frente">Frente (nuevo)</Link>
              <Link href="/dashboard/recepcion">Recepción</Link>
              <Link href="/dashboard/sala">Sala</Link>
              <Link href="/dashboard/hoy">Hoy</Link>
            </div>
          )}
        </aside>

        {sinMesa > 0 && (
          <div className="mb-2 max-h-[32vh] shrink-0 divide-y divide-amber-300 overflow-auto rounded-xl bg-amber-100 px-3 text-sm font-bold text-amber-900">
            {pendientes.map(r => {
              const phone = (r.telefono || "").trim();
              const digits = phone.replace(/\D/g, "");
              const international = phone.startsWith("+") || digits.startsWith("00");
              const number = international ? digits.replace(/^00/, "") :
                /^[6789]\d{8}$/.test(digits) ? "34" + digits : digits;
              const valid = /^\+?[\d\s().-]+$/.test(phone) && /^[1-9]\d{6,14}$/.test(number);
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
                  <button type="button" className="min-h-11 min-w-0 flex-auto break-words text-left underline" onClick={() => editFromList(r)}>
                    Sin mesa · {r.hora} · {r.nombre} · {r.personas}p · Editar
                  </button>
                  {valid ? (
                    <>
                      <a className="inline-flex min-h-11 items-center rounded-lg bg-white px-2 text-blue-800 underline"
                        href={"tel:+" + number} aria-label={"Llamar a " + r.nombre + " " + phone}>
                        ☎ {phone}
                      </a>
                      <a className="inline-flex min-h-11 items-center rounded-lg bg-emerald-800 px-3 text-white"
                        href={"https://wa.me/" + number} target="_blank" rel="noopener noreferrer"
                        aria-label={"WhatsApp · " + r.nombre}>WhatsApp</a>
                    </>
                  ) : <span className="break-all">{phone || "Sin teléfono"}</span>}
                </div>
              );
            })}
          </div>
        )}

        {/* Vista compacta para tablet: controles esenciales + las 21 mesas */}
        <div className="mesa-tablet-toolbar mb-2 hidden shrink-0 flex-wrap items-center gap-2 rounded-2xl border border-white/80 bg-white p-2.5 shadow-sm">
          {listaButton} {voiceButton}
          <div className="mr-auto min-w-[8rem]">
            <p className="text-base font-black leading-tight text-gray-900">Plano de mesas</p>
            <p className="truncate text-[11px] font-medium text-gray-500">{fechaLarga(fecha)} · Vista a las {horaPlano}</p>
          </div>
          {!isTablet && (
            <>
              <button onClick={() => { setFecha(hoy()); setSharedFecha(hoy()); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold">Hoy</button>
              <input aria-label="Fecha del plano" type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setSharedFecha(e.target.value); }}
                className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs font-semibold text-gray-700 focus:border-karuma-500 focus:outline-none" />
            </>
          )}
          <div className="flex overflow-hidden rounded-lg border border-gray-300">
            {(["comida", "cena"] as const).map((s) => (
              <button key={s} onClick={() => selectServicio(s)}
                className={`px-3 py-2 text-xs font-bold transition-colors ${
                  servicio === s ? "bg-karuma-600 text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}>
                {s === "comida" ? "🍱 Comida" : "🍣 Cena"}
              </button>
            ))}
          </div>
          <select value={horaPlano} onChange={(e) => setHoraPlano(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-xs font-black text-karuma-700 focus:border-karuma-500 focus:outline-none">
            {slotsPlano(servicio).map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <div className="flex items-center gap-1 text-[11px] font-bold">
            <span className="rounded-full bg-gray-100 px-2 py-1 text-gray-600">{total} total</span>
            <span className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-800">{reservadas} reservadas</span>
            <span className="rounded-full bg-rose-100 px-2 py-1 text-rose-800">{bloqueadas} bloqueadas</span>
            <span className="rounded-full bg-emerald-700 px-2 py-1 text-white">{ocupadas} ocupadas</span>
            <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-800">Comida {statsComida.mesas}M/{statsComida.pax}P</span>
            <span className="rounded-full bg-indigo-100 px-2 py-1 text-indigo-800">Cena {statsCena.mesas}M/{statsCena.pax}P</span>
          </div>
          <button onClick={() => openBlock()}
            className="flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100">
            <Lock className="h-3.5 w-3.5" /> Bloquear
          </button>
          <button onClick={openWalkInGeneral}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50">
            🚶 Walk-In
          </button>
          <button onClick={openNueva}
            className="flex items-center gap-1 rounded-lg bg-karuma-600 px-3 py-2 text-xs font-bold text-white hover:bg-karuma-700">
            <Plus className="h-3.5 w-3.5" /> Nueva
          </button>
        </div>

        {/* ── Encabezado: tarea principal + acciones ─────────────────────────── */}
        <div className="mesa-tablet-hide mb-5 max-md:hidden rounded-[1.5rem] border border-white/70 bg-white px-5 py-5 shadow-[0_20px_60px_rgba(15,23,42,0.08)]">
          <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="w-44 sm:w-52">
              <KarumaLogo tone="dark" />
            </div>
            <h1 className="mt-3 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">Plano de mesas</h1>
            <p className="mt-1 text-sm text-gray-500">{fechaLarga(fecha)} · {SERVICIO_LABEL[servicio]} · cambia fecha, servicio o franja para ver disponibilidad real</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={() => openBlock()}
              className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 transition-colors hover:bg-rose-100">
              <Lock className="h-4 w-4" /> Bloquear mesa
            </button>
            <button onClick={openWalkInGeneral}
              className="flex items-center gap-2 rounded-2xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 transition-colors hover:bg-gray-50">
              🚶 Walk-In
            </button>
            <button onClick={openNueva}
              className="flex items-center gap-2 rounded-2xl bg-karuma-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-karuma-700">
              <Plus className="h-4 w-4" /> Nueva reserva
            </button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-gray-600">
            <span className="rounded-full bg-gray-50 px-3 py-1 font-semibold">Toca una mesa libre para reservar o sentar un walk-in</span>
            <span className="rounded-full bg-gray-50 px-3 py-1 font-semibold">Las mesas con agenda muestran su siguiente turno</span>
          </div>
        </div>
        </div>

        {/* Teléfono: fecha, servicio y reservas en una sola línea; las mesas suben. */}
        <div className="mesa-tablet-hide mb-3 flex items-stretch gap-2 md:hidden">
          <label className="relative flex min-h-12 shrink-0 items-center rounded-lg border border-gray-300 bg-white px-3 text-sm font-bold text-gray-800">
            {fecha && new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`))}
            <input aria-label="Fecha del plano" type="date" value={fecha}
              onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* el navegador lo abre solo */ } }}
              onChange={(e) => { if (!e.target.value) return; setFecha(e.target.value); setSharedFecha(e.target.value); }}
              className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0" />
          </label>
          {fecha !== hoy() && <button onClick={() => { setFecha(hoy()); setSharedFecha(hoy()); }} className="shrink-0 rounded-lg border border-gray-300 bg-white px-2 text-xs font-bold">Hoy</button>}
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-gray-300">
            {([["comida", "Comida", statsComida], ["cena", "Cena", statsCena]] as const).map(([s, label, stats]) => (
              <button key={s} onClick={() => selectServicio(s)} aria-pressed={servicio === s}
                className={`min-w-0 flex-1 px-1 py-1 leading-tight ${servicio === s ? "bg-karuma-600 text-white" : "bg-white text-gray-700"}`}>
                <span className="block text-sm font-bold">{label}</span>
                <span className="block text-[11px] font-semibold">{stats.mesas} mesas · {stats.pax} pax</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Controles: fecha + servicio ────────────────────────────────────── */}
        <div className="mesa-tablet-hide mb-4 max-md:hidden flex flex-wrap items-center gap-2">
          <button onClick={() => { setFecha(hoy()); setSharedFecha(hoy()); }} className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs font-semibold">Hoy</button>
          <input aria-label="Fecha del plano" type="date" value={fecha} onChange={(e) => { setFecha(e.target.value); setSharedFecha(e.target.value); }}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 focus:border-karuma-500 focus:outline-none" />
          <div className="flex overflow-hidden rounded-lg border border-gray-300">
            {(["comida", "cena"] as const).map((s) => (
              <button key={s} onClick={() => selectServicio(s)}
                className={`px-5 py-2 text-sm font-semibold transition-colors ${
                  servicio === s ? "bg-karuma-600 text-white" : "bg-white text-gray-500 hover:bg-gray-50"
                }`}>
                {s === "comida" ? "🍱 Comida" : "🍣 Cena"}
              </button>
            ))}
          </div>
        </div>

        {/* ── Estadística por servicio ──────────────────────────────────────── */}
        <div className="mesa-tablet-hide mb-4 max-md:hidden grid grid-cols-2 gap-3">
          {[
            { label: "Comida", icon: "🍱", stats: statsComida, tone: "amber" },
            { label: "Cena", icon: "🍣", stats: statsCena, tone: "indigo" },
          ].map(({ label, icon, stats, tone }) => (
            <div
              key={label}
              className={`rounded-[1.25rem] border bg-white p-4 shadow-sm ${
                tone === "amber" ? "border-amber-200" : "border-indigo-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <p className={`text-sm font-black ${tone === "amber" ? "text-amber-700" : "text-indigo-700"}`}>
                  {icon} {label}
                </p>
                <p className="text-xs font-semibold text-gray-400">Reservas activas</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div>
                  <p className={`text-3xl font-black leading-none ${tone === "amber" ? "text-amber-800" : "text-indigo-800"}`}>
                    {stats.mesas}
                  </p>
                  <p className="mt-1 text-xs font-medium text-gray-500">mesas reservadas</p>
                </div>
                <div>
                  <p className={`text-3xl font-black leading-none ${tone === "amber" ? "text-amber-800" : "text-indigo-800"}`}>
                    {stats.pax}
                  </p>
                  <p className="mt-1 text-xs font-medium text-gray-500">pax</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Eje de tiempo: estado del plano por franja */}
        <div className="mesa-tablet-hide mb-4 max-md:hidden rounded-[1.25rem] border border-gray-200 bg-white p-4 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">
              Estado del plano a las <span className="text-base font-black text-karuma-600">{horaPlano}</span>
            </p>
            <button onClick={() => setHoraPlano(defaultHoraPlano(fecha, servicio))}
              className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-600 transition-colors hover:bg-gray-200">
              {fecha === hoy() ? "● Ahora" : "↻ Apertura"}
            </button>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {slotsPlano(servicio).map((t) => {
              const esAhora = fecha === hoy() && t === defaultHoraPlano(fecha, servicio);
              return (
                <button key={t} onClick={() => setHoraPlano(t)}
                  className={`relative shrink-0 rounded-lg px-3 py-1.5 text-sm font-bold transition-colors ${
                    horaPlano === t ? "bg-karuma-600 text-white"
                      : "border border-gray-200 bg-white text-gray-500 hover:bg-gray-50"
                  }`}>
                  {t}
                  {esAhora && horaPlano !== t && (
                    <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-karuma-500 ring-2 ring-white" title="Ahora" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Teléfono: los mismos números en una línea; «bloqueadas» solo si hay alguna. */}
        <p className="mesa-tablet-hide mb-2 flex items-center justify-between gap-1 whitespace-nowrap text-[11px] font-semibold text-gray-600 min-[380px]:text-xs md:hidden">
          {[["mesas", total, "bg-gray-800"], ["libres", libres, "bg-gray-300"], ["reserv.", reservadas, "bg-emerald-300"], ["ocup.", ocupadas, "bg-emerald-700"],
            ...(bloqueadas ? [["bloq.", bloqueadas, "bg-rose-400"] as const] : [])].map(([label, val, dot]) => (
            <span key={label} className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${dot}`} /><b className="text-gray-900">{val}</b> {label}</span>
          ))}
        </p>

        {/* ── Tarjetas de estado (mismos colores que el plano = leyenda) ─────── */}
        <div className="mesa-tablet-hide mb-3 max-md:hidden grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3">
          {[
            { label: "Total",      val: total,      bar: "bg-gray-800",    num: "text-gray-900"    },
            { label: "Libres",     val: libres,     bar: "bg-gray-300",    num: "text-gray-700"    },
            { label: "Reservadas", val: reservadas, bar: "bg-emerald-300", num: "text-emerald-700" },
            { label: "Bloqueadas", val: bloqueadas, bar: "bg-rose-400",    num: "text-rose-700" },
            { label: "Ocupadas",   val: ocupadas,   bar: "bg-emerald-700", num: "text-emerald-800" },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
              <span className={`h-9 w-1.5 shrink-0 rounded-full ${s.bar}`} />
              <div className="min-w-0">
                <p className={`text-2xl font-black leading-none ${s.num}`}>{s.val}</p>
                <p className="mt-1 text-xs font-medium text-gray-400">{s.label}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mesa-tablet-hide mb-4 max-md:hidden text-xs text-gray-500">
          Toca una mesa libre para {fecha === hoy() ? "reservar, registrar un walk-in o bloquearla" : "reservar o bloquear la mesa"} · una mesa reservada u ocupada para abrir su detalle.
        </p>

        {reservasDia > 0 && (
          <div className="mesa-tablet-hide mb-4 max-md:hidden rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm">
            <span className="font-bold text-gray-900">{reservasDia}</span> turnos en agenda para esta franja · revisa las mesas con más de un turno para evitar cruces.
          </div>
        )}

        {/* Estado vacío: sin reservas en el servicio */}
        {reservasDia === 0 && (
          <div className="mesa-tablet-hide mb-4 max-md:hidden flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gray-300 bg-gray-50/70 px-5 py-6 text-center sm:flex-row sm:justify-between sm:text-left">
            <div>
              <p className="text-base font-bold text-gray-900">Aún no hay reservas para {servicio === "comida" ? "la comida" : "la cena"}</p>
              <p className="mt-0.5 text-sm text-gray-500">Las {total} mesas están libres. Crea la primera reserva o registra un walk-in para empezar.</p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button onClick={() => openBlock()}
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-100">
                Bloquear mesa
              </button>
              <button onClick={openWalkInGeneral}
                className="rounded-2xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50">
                🚶 Walk-In
              </button>
              <button onClick={openNueva}
                className="rounded-2xl bg-karuma-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-karuma-700">
                + Nueva reserva
              </button>
            </div>
          </div>
        )}

        {fecha === hoy() && <PosStrip service={servicio} />}
        {/* Plano: cuadrícula de mesas */}
        <div ref={gridRef} onPointerDown={handlePressStart} onPointerMove={handlePressMove} onPointerUp={soltarPulsacion}
          onPointerCancel={soltarPulsacion} onPointerLeave={soltarPulsacion} onClickCapture={handleGridClick} onContextMenu={(e) => e.preventDefault()}
          className="mesa-grid grid select-none [-webkit-touch-callout:none] scroll-mt-20 grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {mesas.map((m) => {
            const r = m.reserva;
            const agenda = m.agenda ?? [];
            // "Próx" = siguiente turno desde la franja mostrada (los pasados,
            // p. ej. un walk-in ya terminado, no cuentan como próximos).
            const futuras = m.status === "available" ? agenda.filter((a) => a.hora >= horaPlano) : [];
            const proxima = futuras[0];
            const shownReserva = r ?? proxima;
            const isBlocked = !!shownReserva && isTableBlockReservation(shownReserva);
            const visualStatus = proxima ? "reserved" : m.status;
            const st = isBlocked ? BLOCKED_STYLE : STATUS_STYLE[visualStatus];
            const occupied = m.status === "occupied";
            const turns = agenda.filter((a) => isActiveReservation(a.estado))
              .sort((a, b) => a.hora.localeCompare(b.hora));
            const followUps = tableCardFollowUps(agenda, shownReserva, horaPlano);
            const nextGuest = followUps.find((a) => !isTableBlockReservation(a));
            const nextBlock = followUps.find(isTableBlockReservation);
            const showBlock = nextBlock && (!nextGuest || nextBlock.hora <= nextGuest.hora);
            return (
              <button key={m.id} data-mesa={m.id} data-turno={(shownReserva ?? agenda[0])?.id} onClick={() => handleMesaClick(m)}
                className={`mesa-card ${drag?.mesaIds.includes(m.id) ? "ring-4 ring-karuma-600" : ""} relative rounded-2xl border-2 p-3.5 text-left transition-all hover:shadow-md active:scale-95 ${st.bg} ${st.border}`}>
                {(visualStatus !== "reserved" || isBlocked) && <span className={`mesa-card-status block w-fit ml-auto mb-1 rounded-full px-2 py-0.5 text-xs font-bold ${st.badge}`}>
                  <span className="mesa-status-full">
                    {proxima ? `${isBlocked ? "Bloq" : "Próx"} ${proxima.hora}` : st.label}
                  </span>
                  <span className="mesa-status-compact hidden">
                    {proxima ? `${isBlocked ? "Bloq" : "Próx"} ${proxima.hora}` : isBlocked ? "Bloq" : m.status === "occupied" ? "Ocupada" : m.status === "cleaning" ? "Limpieza" : "Libre"}
                  </span>
                </span>}
                <p className={`mesa-card-number text-2xl font-black ${occupied ? "text-white" : "text-gray-900"}`}>T{m.numero}</p>
                {turns.length >= 3 ? (
                  <span className="block space-y-1">
                    {turns.map((turn) => (
                      <span key={turn.id} data-turno={turn.id} onClick={(e) => handleTurnoClick(e, m, turn.id)} className={`mesa-card-next block rounded-lg px-1.5 py-0.5 text-sm font-bold tabular-nums [overflow-wrap:anywhere] ${isTableBlockReservation(turn) ? "bg-rose-50 text-rose-950" : "bg-white text-emerald-950"}`}>
                        {/* Una sola línea: hora, nombre de pila y personas (nombre completo al tocar la mesa). */}
                        {turn.hora} {isTableBlockReservation(turn) ? "Bloqueada" : <>{asistenciaTic(turn)}{nombreDePila(turn.nombre)}{" "}<span className="whitespace-nowrap">{turn.personas}p</span></>}
                        {occupied && r?.id === turn.id && <span className="block text-xs">En mesa · {duracion(r.seatedAt, fecha, horaPlano)}</span>}
                      </span>
                    ))}
                  </span>
                ) : (
                  <>
                <div className="flex items-center gap-1.5">
                  {!nextGuest && agenda.length > 1 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold text-white ${occupied ? "bg-white/20" : "bg-tinta"}`}
                      title={`${agenda.length} reservas hoy`}>
                      {agenda.length} turnos
                    </span>
                  )}
                </div>
                {m.status === "occupied" && r && (
                  <div className="mesa-card-detail mt-2 space-y-1">
                    <p className="mesa-card-detail-name truncate text-base font-bold text-white">{nombreDePila(r.nombre)}</p>
                    <div className="mesa-card-detail-meta flex items-center gap-1.5 text-sm font-semibold text-emerald-100">
                      <Users className="h-4 w-4" />{r.personas}
                      <Clock className="ml-1.5 h-4 w-4" />{r.estado === "walkin" ? `${r.hora} · ${duracion(r.seatedAt, fecha, horaPlano)}` : duracion(r.seatedAt, fecha, horaPlano)}
                    </div>
                  </div>
                )}
                {m.status === "reserved" && r && isTableBlockReservation(r) && (
                  <div className="mesa-card-detail mt-2 space-y-0.5">
                    <p className="mesa-card-detail-name truncate text-base font-bold text-rose-800">Bloqueo mesa</p>
                    <p className="mesa-card-detail-meta text-sm font-semibold text-rose-700">{r.hora} · {duracionBloqueoLabel(r.duracionMin)}</p>
                  </div>
                )}
                {m.status === "reserved" && r && !isTableBlockReservation(r) && (
                  <div className="mesa-card-detail mt-2 space-y-0.5">
                    <p className="mesa-card-detail-name truncate text-base font-bold text-emerald-700">{asistenciaTic(r)}{nombreDePila(r.nombre)}</p>
                    <p className="mesa-card-detail-meta text-sm font-semibold text-emerald-600">{r.hora} {r.personas && `· ${r.personas}p`}</p>
                  </div>
                )}
                {m.status === "available" && (
                  proxima
                    ? <div className="mesa-card-detail mt-2 space-y-0.5">
                        <p className={`mesa-card-detail-name truncate text-base font-bold ${isTableBlockReservation(proxima) ? "text-rose-800" : "text-emerald-900"}`}>
                          {isTableBlockReservation(proxima) ? "Bloqueo mesa" : asistenciaTic(proxima) + nombreDePila(proxima.nombre)}
                        </p>
                        <p className={`mesa-card-detail-meta truncate text-sm font-semibold ${isTableBlockReservation(proxima) ? "text-rose-700" : "text-emerald-700"}`} title={agenda.map((a) => `${a.hora} ${a.nombre}`).join(" · ")}>
                          {isTableBlockReservation(proxima) ? "Bloqueada · " : ""}{proxima.hora}{!isTableBlockReservation(proxima) && proxima.personas ? ` · ${proxima.personas}p` : ""}
                        </p>
                      </div>
                    : <p className="mesa-card-detail mesa-card-detail-meta mt-2 text-sm text-gray-400">{fecha === hoy() ? "+ Walk-In · Reservar" : "+ Reservar · Bloquear"}</p>
                )}
                {showBlock && (
                  <p className={`mt-1 text-xs font-semibold ${occupied ? "text-white" : "text-rose-900"}`}>
                    Próx. bloqueo · {nextBlock.hora}
                  </p>
                )}
                {/* Turno siguiente: siempre debajo del actual o primero. */}
                {nextGuest && (
                  <span data-turno={nextGuest.id} onClick={(e) => handleTurnoClick(e, m, nextGuest.id)}
                    className={`mesa-card-next relative mt-2 block w-full max-w-full rounded-lg after:absolute after:-inset-1.5 after:content-[''] px-1.5 py-0.5 text-sm font-bold tabular-nums ${occupied ? "bg-white text-emerald-950" : "bg-emerald-50 text-emerald-950 ring-1 ring-emerald-300"}`}
                    title={followUps.filter((a) => !isTableBlockReservation(a)).map((a) => `${a.nombre} · ${a.hora} · ${a.personas} pers.`).join(" / ")}>
                    <span className="block [overflow-wrap:anywhere]">{nextGuest.hora} {asistenciaTic(nextGuest)}{nombreDePila(nextGuest.nombre)}{" "}<span className="whitespace-nowrap">{nextGuest.personas}p</span></span>
                  </span>
                )}
                  </>
                )}
              </button>
            );
          })}
        </div>

        {ocupadas > 0 && (
          <div className="mesa-tablet-hide mt-5 rounded-2xl border border-gray-200 bg-white px-4 py-3 text-sm shadow-sm">
            <span className="font-bold text-gray-900">
              {personasSentadas}
            </span>{" "}personas sentadas ·{" "}
            <span className="font-bold text-emerald-800">{ocupadas}</span> mesas ocupadas
          </div>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-xl bg-tinta px-5 py-3 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* ── Mover con pulsación larga ─────────────────────────────────────────── */}
      {(drag || undoMove) && (
        <div role="status" className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-gray-900 px-4 py-3 text-white shadow-2xl">
          {drag ? <>
            <span className="min-w-0 text-sm">
              <b className="block">{nombreDePila(drag.nombre)} · {drag.hora} · {drag.personas}p · {mesaLabel(drag.mesaIds)}</b>
              Toca la mesa nueva
            </span>
            <button type="button" onClick={() => setDrag(null)} className="min-h-11 shrink-0 rounded-xl border border-white/40 px-4 text-sm font-bold">Cancelar</button>
          </> : undoMove && <>
            <b className="min-w-0 text-sm">{nombreDePila(undoMove.r.nombre)} está en {mesaLabel(undoMove.r.mesaIds)}</b>
            <button type="button" onClick={() => deshacerMover(undoMove)} className="min-h-11 shrink-0 rounded-xl border border-white/40 px-4 text-sm font-bold">↩ Deshacer</button>
          </>}
        </div>
      )}
      <Modal open={!!clash} onClose={() => setClash(null)}>
        {clash && (() => {
          const { r, mesaId, choques, ids, canUndo } = clash;
          const otra = choques.length === 1 && esReservaIntercambiable(r) && esReservaIntercambiable(choques[0]) &&
            !choques[0].mesaIds.some((id) => r.mesaIds.includes(id)) &&
            cabeSinChocar(r, choques[0].mesaIds, choques[0].id) && cabeSinChocar(choques[0], r.mesaIds, r.id) ? choques[0] : null;
          return (
            <div className="space-y-3">
              <h2 className="text-lg font-black text-gray-900">{mesaLabel([mesaId])} no está libre a esa hora</h2>
              <p className="text-sm text-gray-600">Mover: {r.nombre} · {r.hora} · {r.personas}p · {mesaLabel(r.mesaIds)}</p>
              {choques.map((c) => <p key={c.id} className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
                {isTableBlockReservation(c) ? "Bloqueo mesa" : `${c.nombre} · ${c.personas}p`} · {c.hora} · {mesaLabel(c.mesaIds)}
              </p>)}
              {/* La decisión del personal manda: se puede mover aunque la mesa esté ocupada o reservada. */}
              <button type="button" onClick={() => { setClash(null); void quickMove(r, ids, canUndo); }} className="w-full rounded-xl bg-karuma-600 px-3 py-3 font-bold text-white">
                Mover a {mesaLabel(ids)} igualmente
              </button>
              {otra && <button type="button" onClick={() => { setClash(null); void submitSwap(otra, r); }} className="w-full rounded-xl bg-emerald-700 px-3 py-3 font-bold text-white">
                Intercambiar: {nombreDePila(r.nombre)} a {mesaLabel(otra.mesaIds)}, {nombreDePila(otra.nombre)} a {mesaLabel(r.mesaIds)}
              </button>}
              <button type="button" onClick={() => { setClash(null); openMove(r); }} className="w-full rounded-xl border border-gray-200 py-3 text-sm font-semibold text-gray-700">Elegir otras mesas</button>
              <button type="button" onClick={() => setClash(null)} className="w-full py-2 text-sm font-semibold text-gray-500">Volver</button>
            </div>
          );
        })()}
      </Modal>

      {/* ── Detail modal ──────────────────────────────────────────────────────── */}
      {voiceOpen && !turnoOpen && fecha === hoy() && <VoiceFloat key={servicio} turno={servicio} onExit={() => setVoiceOpen(false)} onList={() => setTurnoOpen(true)} onChanged={reload} onPredict={predict} />}
      {turnoOpen && fecha === hoy() && <VoiceDrawer key={servicio} turno={servicio} onExit={() => { setTurnoOpen(false); reload(); }} />}
      <Modal open={!!directEdit && !cancelR} onClose={() => {
        if (!savingEdit) { setDirectEdit(null); setEditing(false); }
      }}>
        {directEdit && <div className="space-y-3">
          <h2 className="text-xl font-bold">{directEdit.estado === "cancelada" ? "Editar reserva cancelada" : "Editar reserva"}</h2>
          {renderEdit(directEdit)}
        </div>}
      </Modal>
      <Modal open={!!sel && !cancelR} onClose={() => { setSel(null); setEditing(false); setEditError(""); }}>
        {sel && (() => {
          const agenda = sel.agenda ?? [];
          const focusR = agenda.find((a) => a.id === focusReservaId) ?? sel.reserva ?? agenda[0] ?? null;
          const focusOcc = !!focusR && (focusR.estado === "sentada" || focusR.estado === "walkin");
          const focusBlock = !!focusR && isTableBlockReservation(focusR);
          const focusCanMove = !!focusR && canMoveLocalReservation(focusR);
          return (
          <div className="space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-2xl font-black text-gray-900">T{sel.numero}</h2>
                <p className="text-sm text-gray-500">{sel.capacidad} personas · {sel.zona}</p>
              </div>
              <button onClick={() => { setSel(null); setEditing(false); setEditError(""); }} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Agenda del día: toca un turno para verlo o editarlo */}
            {!editing && agenda.length > 1 && (
              <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">
                  Reservas del día · {agenda.length} turnos
                </p>
                <div className="space-y-1.5">
                  {agenda.map((a) => {
                    const actual = a.id === focusR?.id;
                    return (
                      <button key={a.id} onClick={() => setFocusReservaId(a.id)}
                        className={`flex w-full items-center justify-between rounded-lg bg-white px-2.5 py-2 text-sm transition-all ${actual ? "ring-2 ring-karuma-400" : "border border-gray-100 hover:bg-gray-50"}`}>
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-black text-gray-900">{a.hora}</span>
                          <span className="truncate text-gray-600">{a.nombre}</span>
                        </div>
                        <span className="shrink-0 text-xs text-gray-400">
                          {isTableBlockReservation(a) ? "Bloqueo" : `${a.personas}p`} · {attendanceLabel(a)?.label ?? ESTADO_CORTO[a.estado] ?? a.estado}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── Edit mode (personas + hora) ───────────────────────────────── */}
            {editing && focusR && (
              renderEdit(focusR)
            )}

            {/* ── Turno enfocado: info + acciones ───────────────────────────── */}
            {!editing && focusR && (
              <>
                <div className={`rounded-xl p-4 space-y-2 text-sm ${focusOcc ? "bg-emerald-700 text-white" : focusBlock ? "bg-rose-100 text-rose-950" : "bg-emerald-100"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={focusOcc ? "text-emerald-100" : focusBlock ? "text-rose-600" : "text-gray-500"}>{focusBlock ? "Tipo" : "Cliente"}</span>
                    <span className="min-w-0 flex-1 break-words font-semibold">{focusBlock ? "Bloqueo mesa" : focusR.nombre}</span>
                  </div>
                  <div className="flex justify-between"><span className={focusOcc ? "text-emerald-100" : focusBlock ? "text-rose-600" : "text-gray-500"}>{focusR.estado === "walkin" ? "Sentado a las" : "Hora"}</span><span className="font-semibold">{focusR.hora}</span></div>
                  {focusBlock ? (
                    <div className="flex justify-between"><span className="text-rose-600">Duración</span><span className="font-semibold">{duracionBloqueoLabel(focusR.duracionMin)}</span></div>
                  ) : (
                    <div className="flex justify-between"><span className={focusOcc ? "text-emerald-100" : "text-gray-500"}>Personas</span><span className="font-semibold">{focusR.personas}</span></div>
                  )}
                  {focusOcc && (
                    <div className="flex justify-between"><span className="text-emerald-100">Tiempo a las {horaPlano}</span><span className="font-bold text-white">{duracion(focusR.seatedAt, fecha, horaPlano)}</span></div>
                  )}
                  {!focusBlock && focusR.telefono && (
                    <div className="flex justify-between"><span className={focusOcc ? "text-emerald-100" : "text-gray-500"}>Tel.</span><span>{focusR.telefono}</span></div>
                  )}
                  {focusR.notas && (
                    <div className="flex justify-between"><span className={focusOcc ? "text-emerald-100" : focusBlock ? "text-rose-600" : "text-gray-500"}>Notas</span><span className={`max-w-[60%] text-right ${focusOcc ? "text-white" : focusBlock ? "text-rose-950" : "text-gray-700"}`}>{focusR.notas}</span></div>
                  )}
                </div>
                {focusBlock ? (
                  <button onClick={() => setCancelR(focusR)}
                    className="w-full rounded-xl bg-rose-700 py-3 font-bold text-white hover:bg-rose-600">
                    Desbloquear mesa
                  </button>
                ) : focusOcc ? (
                  <>
                    <button onClick={() => handleLiberar(focusR)}
                      className="w-full rounded-xl bg-tinta py-3 font-bold text-white hover:bg-tinta-suave">
                      ✓ Liberar mesa
                    </button>
                    {focusR.estado === "sentada" && (
                      <button onClick={() => void handleDesSentar(focusR)}
                        className="w-full rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                        ↩ Volver a confirmada (sin sentar)
                      </button>
                    )}
                  </>
                ) : (
                  <button onClick={() => { openSeat(focusR); setSel(null); }}
                    className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
                    → Sentar / Ocupar mesa
                  </button>
                )}
                {!focusBlock && focusR.estado === "confirmada" && (
                  <button disabled={savingAsistencia} aria-pressed={!!focusR.attendanceConfirmedAt}
                    onClick={() => void handleAsistencia(focusR, !focusR.attendanceConfirmedAt)}
                    className={`w-full rounded-xl border py-3 font-bold disabled:opacity-60 ${focusR.attendanceConfirmedAt ? "border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800" : "border-emerald-700 bg-white text-emerald-800 hover:bg-emerald-50"}`}>
                    {savingAsistencia ? "Guardando…" : focusR.attendanceConfirmedAt ? "✓ Confirmada · tocar para quitar" : "📞 Confirmada"}
                  </button>
                )}
                {focusCanMove && (
                  <button onClick={() => { openMove(focusR); setSel(null); }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                    <ArrowRightLeft className="h-4 w-4" />
                    Cambiar mesa
                  </button>
                )}
                {esReservaIntercambiable(focusR) && (
                  <button onClick={() => { openSwap(focusR); setSel(null); }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 py-2.5 text-sm font-bold text-sky-800 hover:bg-sky-100">
                    <ArrowRightLeft className="h-4 w-4" />
                    Intercambiar con otra reserva
                  </button>
                )}
                {!focusBlock && (
                  <>
                    <button onClick={() => openEdit(focusR)}
                      className="w-full rounded-xl border border-gray-200 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50">
                      ✏️ Editar cliente y reserva
                    </button>
                    <button onClick={() => setCancelR(focusR)}
                      className="w-full rounded-xl border border-red-200 bg-red-50 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-100">
                      Cancelar reserva
                    </button>
                  </>
                )}
                {fecha === hoy() && sel.status !== "occupied" &&
                  !(sel.status === "reserved" && sel.reserva && isTableBlockReservation(sel.reserva)) && (
                  <button onClick={() => { openWalkIn(sel); setSel(null); }}
                    className="w-full rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                    🚶 Sentar Walk-In en esta mesa
                  </button>
                )}
              </>
            )}

            {/* Reservar la mesa para más tarde aunque ahora esté ocupada (walk-in / sentada) */}
            {!editing && sel.status === "occupied" && (
              <button onClick={() => { openNuevaParaMesa(sel); setSel(null); }}
                className="w-full rounded-xl bg-karuma-600 py-2.5 text-sm font-bold text-white hover:bg-karuma-700">
                + Reservar T{sel.numero} para más tarde
              </button>
            )}

            {/* Crear otra reserva en esta mesa (libre en el momento mostrado) */}
            {!editing && sel.status === "available" && (
              <div className="space-y-2">
                {!focusR && fecha === hoy() && (
                  <button onClick={() => { openWalkIn(sel); setSel(null); }}
                    className="w-full rounded-xl border border-emerald-300 bg-emerald-50 py-2.5 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
                    🚶 Sentar Walk-In en T{sel.numero}
                  </button>
                )}
                <button onClick={() => { openNuevaParaMesa(sel); setSel(null); }}
                  className="w-full rounded-xl bg-karuma-600 py-2.5 text-sm font-bold text-white hover:bg-karuma-700">
                  + Nueva reserva en T{sel.numero}
                </button>
                <button onClick={() => { openBlock(sel); setSel(null); }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100">
                  <Lock className="h-4 w-4" /> Bloquear T{sel.numero}
                </button>
              </div>
            )}
          </div>
          );
        })()}
      </Modal>

      {/* ── Cancel confirm modal ─────────────────────────────────────────────── */}
      <Modal open={!!cancelR} onClose={closeCancel}>
        {(() => {
          const cancelBlock = !!cancelR && isTableBlockReservation(cancelR);
          return cancelR && (
          <div className="space-y-4">
            <h2 className="text-lg font-black text-gray-900">{cancelBlock ? "¿Desbloquear mesa?" : "¿Cancelar reserva?"}</h2>
            <p className="text-sm text-gray-600">
              <span className="font-semibold">{cancelBlock ? "Bloqueo mesa" : cancelR.nombre}</span> · {cancelR.fecha} · {cancelR.hora} · {cancelBlock ? duracionBloqueoLabel(cancelR.duracionMin) : `${cancelR.personas} pax`}
            </p>
            <p className="text-sm text-gray-500">Esta acción no se puede deshacer.</p>
            {cancelError && <p role="alert" className="text-sm text-red-700">{cancelError}</p>}
            <button disabled={cancelling} onClick={() => handleCancelar(cancelR)}
              className={`w-full rounded-xl py-3 font-bold text-white ${cancelBlock ? "bg-rose-700 hover:bg-rose-600" : "bg-red-600 hover:bg-red-500"}`}>
              {cancelling ? "Procesando…" : cancelBlock ? "Sí, desbloquear" : "Sí, cancelar"}
            </button>
            <button disabled={cancelling} onClick={closeCancel}
              className="w-full rounded-xl border border-gray-200 py-2.5 text-sm text-gray-600 hover:bg-gray-50">
              Volver
            </button>
          </div>
          );
        })()}
      </Modal>

      {/* ── Walk-In modal ────────────────────────────────────────────────────── */}
      <Modal open={!!wiMesa} onClose={closeWalkIn}>
        {wiMesa && (
          wiOk ? (
            <div className="space-y-4 text-center">
              <div className="rounded-xl bg-emerald-700 p-6 text-white">
                <p className="text-5xl font-black">{mesaLabel(wiMesaIds)}</p>
                <p className="mt-2 font-bold text-emerald-100">{wiMesaIds.length > 1 ? "Mesas ocupadas" : "Mesa ocupada"} · Walk-In</p>
                <p className="text-sm text-emerald-100">{wiPersonas} personas</p>
              </div>
              <button onClick={closeWalkIn} className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white">Cerrar</button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-2xl font-black text-gray-900">
                    {wiMesaIds.length ? `${mesaLabel(wiMesaIds)} — Walk-In` : "Walk-In"}
                  </h2>
                  <p className="text-sm text-gray-500">
                    {wiMesaIds.length
                      ? `${wiPlazas} plazas · toca otra mesa para añadirla al grupo`
                      : "Selecciona una o varias mesas y registra entrada directa"}
                  </p>
                </div>
                <button onClick={closeWalkIn} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
              </div>
              {wiError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{wiError}</p>}
              {wiMesaIds
                .map((id) => mesas.find((x) => x.id === id))
                .filter((mc): mc is MesaConEstado => !!mc)
                .map((mc) => {
                  const proxima = (mc.agenda ?? []).find((r) => !isTableBlockReservation(r) && r.estado !== "sentada" && r.estado !== "walkin");
                  return proxima ? (
                    <p key={mc.id} className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                      ⚠️ T{mc.numero} tiene reserva a las {proxima.hora} ({proxima.nombre}). El walk-in la ocupará ahora.
                    </p>
                  ) : null;
                })}
              {wiShowPicker && (
                <div>
                  <label className="mb-2 block text-xs font-semibold uppercase tracking-wider text-gray-400">Mesas *</label>
                  <div className="grid grid-cols-5 gap-1.5">
                    {mesasList.filter((m) => {
                      if (wiMesaIds.includes(m.id)) return true;
                      const mc = mesas.find((x) => x.id === m.id);
                      if (!mc) return true;
                      if (mc.status === "occupied") return false;
                      // Mesa bloqueada en este momento → no se puede sentar
                      return !(mc.status === "reserved" && mc.reserva && isTableBlockReservation(mc.reserva));
                    }).map((m) => {
                      const mc = mesas.find((x) => x.id === m.id);
                      const proxima = (mc?.agenda ?? []).find((r) => !isTableBlockReservation(r));
                      return (
                      <button key={m.id}
                        onClick={() => setWiMesaIds((p) => p.includes(m.id)
                          ? p.filter((x) => x !== m.id)
                          : [...p, m.id].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))))}
                        className={`rounded-lg border-2 px-2 py-1.5 text-center transition-colors ${
                          wiMesaIds.includes(m.id)
                            ? "border-emerald-700 bg-emerald-100 text-emerald-900 font-bold"
                            : proxima
                            ? "border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-500"
                            : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-400"
                        }`}>
                        <p className="text-xs font-bold">T{m.numero}</p>
                        <p className={`text-[10px] ${proxima ? "font-semibold text-amber-700" : "text-gray-500"}`}>
                          {proxima ? `Res ${proxima.hora}` : `${m.capacidad}p`}
                        </p>
                      </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Personas *</label>
                <div className="flex items-center gap-3">
                  <button onClick={() => setWiPersonas(Math.max(1, wiPersonas - 1))}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold hover:bg-gray-200">−</button>
                  <span className="flex-1 text-center text-4xl font-black">{wiPersonas}</span>
                  <button onClick={() => setWiPersonas(wiPersonas + 1)}
                    className="flex h-11 w-11 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold hover:bg-gray-200">+</button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Nombre (opcional)</label>
                <input className={inp} placeholder="Walk-In" value={wiNombre} onChange={(e) => setWiNombre(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Teléfono (opcional)</label>
                <input className={inp} type="tel" placeholder="+34…" value={wiTelefono} onChange={(e) => setWiTelefono(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Notas</label>
                <textarea className={inp} rows={2} value={wiNotas} onChange={(e) => setWiNotas(e.target.value)} />
              </div>
              <button onClick={submitWalkIn}
                className="w-full rounded-xl bg-emerald-700 py-3.5 text-base font-black text-white hover:bg-emerald-600">
                {wiMesaIds.length ? `Ocupar ${mesaLabel(wiMesaIds)} ahora` : "Ocupar mesa ahora"}
              </button>
            </div>
          )
        )}
      </Modal>

      {/* ── Nueva Reserva modal ──────────────────────────────────────────────── */}
      <Modal open={showNueva} onClose={() => setShowNueva(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-gray-900">Nueva Reserva</h2>
            <button onClick={() => setShowNueva(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          </div>
          {nError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{nError}</p>}

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Nombre *</label>
            <input className={inp} placeholder="Nombre del cliente" value={nNombre} onChange={(e) => setNNombre(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Teléfono *</label>
            <input className={inp} type="tel" placeholder="+34…" value={nTelefono} onChange={(e) => setNTelefono(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Email</label>
            <input className={inp} type="email" placeholder="cliente@email.com" value={nEmail} onChange={(e) => setNEmail(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Personas</label>
            <div className="flex items-center gap-2">
              <button onClick={() => setNPersonas(Math.max(1, nPersonas - 1))}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 font-bold hover:bg-gray-200">−</button>
              <span className="flex-1 text-center text-xl font-black">{nPersonas}</span>
              <button onClick={() => setNPersonas(nPersonas + 1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 font-bold hover:bg-gray-200">+</button>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Hora</label>
            <TimeSlotPicker value={nHora} onChange={setNHora} servicio={nServicio} compact />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Servicio</label>
            <div className="flex overflow-hidden rounded-lg border border-gray-300">
              {(["comida", "cena"] as const).map((s) => (
                <button key={s} onClick={() => {
                  setNServicio(s);
                  setNHora((current) =>
                    slotsPlano(s).includes(current) ? current : defaultHoraPlano(fecha, s),
                  );
                }}
                  className={`flex-1 py-2 text-sm font-medium transition-colors ${
                    nServicio === s ? "bg-karuma-600 text-white" : "bg-white text-gray-500"
                  }`}>
                  {s === "comida" ? "🍱 Comida" : "🍣 Cena"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Mesa (opcional — auto si vacío)</label>
            <MesaPicker mesas={mesasList} selectedIds={nMesaIds} onToggle={toggleNMesa} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Notas</label>
            <textarea className={inp} rows={2} value={nNotas} onChange={(e) => setNNotas(e.target.value)} />
          </div>
          <button onClick={submitNueva} disabled={nSubmitting}
            className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700 disabled:cursor-not-allowed disabled:opacity-50">
            {nSubmitting ? "Guardando…" : "Crear reserva"}
          </button>
        </div>
      </Modal>

      {/* ── Bloquear mesa modal ─────────────────────────────────────────────── */}
      <Modal open={showBlock} onClose={() => setShowBlock(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-black text-gray-900">Bloquear mesa</h2>
            <button onClick={() => setShowBlock(false)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
          </div>
          {bError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{bError}</p>}

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Fecha</label>
            <input type="date" className={inp} value={bFecha} onChange={(e) => setBFecha(e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Servicio</label>
            <div className="flex overflow-hidden rounded-lg border border-gray-300">
              {(["comida", "cena"] as const).map((s) => (
                <button key={s} onClick={() => {
                  setBServicio(s);
                  setBHora((current) =>
                    slotsPlano(s).includes(current) ? current : defaultHoraPlano(bFecha, s),
                  );
                }}
                  className={`flex-1 py-2 text-sm font-medium transition-colors ${
                    bServicio === s ? "bg-rose-700 text-white" : "bg-white text-gray-500"
                  }`}>
                  {s === "comida" ? "🍱 Comida" : "🍣 Cena"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Hora</label>
            <TimeSlotPicker value={bHora} onChange={setBHora} servicio={bServicio} compact />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Duración</label>
            <select className={inp} value={bDuracion} onChange={(e) => setBDuracion(Number(e.target.value))}>
              <option value={30}>30 min</option>
              <option value={60}>1 hora</option>
              <option value={90}>1h 30</option>
              <option value={120}>2 horas</option>
              <option value={180}>3 horas</option>
              <option value={240}>4 horas</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Mesa(s)</label>
            <MesaPicker mesas={mesasList} selectedIds={bMesaIds} onToggle={toggleBMesa} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-gray-400">Motivo</label>
            <textarea className={inp} rows={2} value={bNotas} onChange={(e) => setBNotas(e.target.value)} placeholder="Ej. mesa rota, reservado interno, mantenimiento" />
          </div>
          <button onClick={submitBlock}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 py-3 font-bold text-white hover:bg-rose-600">
            <Lock className="h-4 w-4" /> Bloquear mesa
          </button>
        </div>
      </Modal>

      {/* ── Seat modal ───────────────────────────────────────────────────────── */}
      <Modal open={!!seatReserva} onClose={() => setSeatReserva(null)}>
        {seatReserva && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black text-gray-900">Sentar reserva</h2>
                <p className="text-sm text-gray-500">{seatReserva.nombre} · {seatReserva.personas} personas</p>
              </div>
              <button onClick={() => setSeatReserva(null)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100"><X className="h-5 w-5" /></button>
            </div>
            {seatError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{seatError}</p>}
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">Mesa(s) — vacío = auto</p>
              <MesaPicker mesas={mesasList} selectedIds={seatMesaIds} onToggle={(id) => setSeatMesaIds((p) => p.includes(id) ? p.filter((x) => x !== id) : [...p, id])} />
            </div>
            <button onClick={submitSeat}
              className="w-full rounded-xl bg-karuma-600 py-3 font-bold text-white hover:bg-karuma-700">
              {seatMesaIds.length ? `Sentar en ${seatMesaIds.join(", ")}` : "Sentar (auto-asignar)"}
            </button>
          </div>
        )}
      </Modal>

      {/* ── Move table modal ─────────────────────────────────────────────────── */}
      <Modal open={!!moveReserva} onClose={() => setMoveReserva(null)}>
        {moveReserva && (() => {
          const disponibles = mesasDisponiblesParaCambio(moveReserva.id);
          const capacidad = moveMesaIds.reduce(
            (totalCapacidad, id) => totalCapacidad + (disponibles.find((m) => m.id === id)?.capacidad ?? 0),
            0,
          );
          return (
            <div className="space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-black text-gray-900">Cambiar de mesa</h2>
                  <p className="text-sm text-gray-500">
                    {moveReserva.fecha} · {moveReserva.hora} · {moveReserva.nombre} · {moveReserva.personas} personas
                  </p>
                  <p className="mt-1 text-xs font-semibold text-emerald-800">
                    Mesa actual: {mesaLabel(moveReserva.mesaIds)} → {mesaLabel(moveMesaIds)}
                  </p>
                </div>
                <button onClick={() => setMoveReserva(null)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {moveError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{moveError}</p>}

              {disponibles.length > 0 ? (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Mesas disponibles
                  </p>
                  <MesaPicker
                    mesas={disponibles}
                    selectedIds={moveMesaIds}
                    onToggle={(id) => setMoveMesaIds((prev) =>
                      prev.includes(id) ? prev.filter((mesaId) => mesaId !== id) : [...prev, id]
                    )}
                  />
                  <p className={`mt-2 text-xs font-semibold ${capacidad >= moveReserva.personas ? "text-emerald-700" : "text-amber-700"}`}>
                    Capacidad seleccionada: {capacidad} / {moveReserva.personas}
                  </p>
                  {moveMesaIds.length > 0 && capacidad < moveReserva.personas && (
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Capacidad insuficiente. Puedes confirmar el cambio manual bajo tu responsabilidad.</p>
                  )}
                </div>
              ) : (
                <p className="rounded-xl bg-gray-100 px-3 py-4 text-center text-sm text-gray-600">
                  No hay otra mesa disponible en este momento.
                </p>
              )}

              <button onClick={submitMove}
                disabled={!moveMesaIds.length}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 py-3 font-bold text-white hover:bg-emerald-600 disabled:cursor-not-allowed disabled:bg-gray-300">
                <ArrowRightLeft className="h-4 w-4" />
                Confirmar cambio
              </button>
            </div>
          );
        })()}
      </Modal>

      {/* ── Intercambiar mesa entre dos reservas ─────────────────────────────── */}
      <Modal open={!!swapReserva} onClose={() => setSwapReserva(null)}>
        {swapReserva && (() => {
          const candidatas = reservasParaIntercambio(swapReserva.id);
          return (
            <div className="space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-black text-gray-900">Intercambiar mesa</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    {swapReserva.nombre} · {swapReserva.personas} personas · {swapReserva.hora}
                  </p>
                  <p className="mt-1 text-xs font-semibold text-sky-800">
                    Mesa actual: {mesaLabel(swapReserva.mesaIds)}
                  </p>
                </div>
                <button onClick={() => setSwapReserva(null)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100">
                  <X className="h-5 w-5" />
                </button>
              </div>

              {swapError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{swapError}</p>}

              {candidatas.length > 0 ? (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                    Toca la reserva con la que intercambiar mesa
                  </p>
                  <div className="space-y-1.5">
                    {candidatas.map((c) => (
                      <button key={c.id} onClick={() => submitSwap(c)}
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm transition-all hover:border-sky-300 hover:bg-sky-50">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-black text-gray-900">{c.hora}</span>
                          <span className="truncate text-gray-600">{c.nombre}</span>
                        </div>
                        <span className="shrink-0 font-bold text-sky-800">{mesaLabel(c.mesaIds)} · {c.personas}p</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="rounded-xl bg-gray-100 px-3 py-4 text-center text-sm text-gray-600">
                  No hay otras reservas sin sentar este día y servicio con las que intercambiar.
                </p>
              )}
            </div>
          );
        })()}
      </Modal>

    </div>
  );
}
