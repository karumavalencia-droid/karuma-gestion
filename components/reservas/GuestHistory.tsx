"use client";

import { useEffect, useState } from "react";
import { isTableBlockReservation } from "@/lib/reservas/helpers";
import { mesaLabel, type ReservaLocal } from "@/lib/reservas/local-store";

import { answers, aiLabel } from "@/lib/marketing/discovery";
import { DiscoveryEditor } from "./Discovery";

type History = { answer?: string; by?: "guest"|"staff"; ai_platform?:string|null; traffic_type?:string|null; reserva_id: string; visitas: number; anterior: boolean; channel?: string };

const created = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const channels: Record<string, string> = {
  google_ads: "Google Ads", google_maps: "Google Maps", organic_search: "Búsqueda orgánica",
  instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", thefork: "TheFork",
  ai: "IA", direct_unknown: "Directo o sin identificar", other: "Otro",
  google: "Google", telefono: "Teléfono", web: "Web", presencial: "Presencial", otro: "Otro",
};
function bookingDetails(r: ReservaLocal, h?: History) {
  const date = new Date(r.creadoEn || "");
  const origin = r.origen === "online" ? "Online" : r.origen === "manual" ? "Manual"
    : r.origen === "telefono" ? "Teléfono" : r.origen === "walkin" ? "Sin reserva" : "";
  const source = h?.channel==="ai" ? aiLabel(h.ai_platform,h.traffic_type) : channels[h?.channel ?? ""] || "Sin datos";
  const answer = h?.answer && answers[h.answer];
  return <span className="mt-1 block break-words text-xs leading-5">
    <span className="block">Registrada: {Number.isNaN(date.getTime()) ? "Sin fecha" : created.format(date)}</span>
    <span className="block font-semibold">Canal: {origin || "Sin datos"}</span>
    <span className="block">Llegó desde: {source}</span>
    <span className="block">Nos conoció por: {answer ? answer + (h?.by==="staff"?" · Preguntado por el personal":" · Cliente") : "Sin respuesta"}</span>
  </span>;
}

export function useGuestHistory(fecha: string, rows: ReservaLocal[]) {
  const [revision,bump]=useState(0);
  const [result, setResult] = useState<{ key: string; map: Map<string, History> }>();
  const key = fecha + ":" + rows.filter(r => r.fecha === fecha).map(r => r.id + "/" + r.hora + "/" + r.estado).sort().join(",");
  useEffect(() => {
    if (key === fecha + ":") return;
    const controller = new AbortController();
    const refresh = () => fetch("/api/reservas/historial-dia?fecha=" + encodeURIComponent(fecha), { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) return;
        const data: History[] = await res.json();
        if (!controller.signal.aborted) setResult({ key, map: new Map(data.map(h => [h.reserva_id, h])) });
      }).catch(() => { /* Keep the seating controls usable when history is unavailable. */ });
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [fecha, key, revision]);
  return (r: ReservaLocal, compact: boolean | "details" | "editor" = false) => {
    if (isTableBlockReservation(r)) return null;
    const h = result?.key === key ? result.map.get(r.id) : undefined;
    if (compact === "details") return bookingDetails(r,h);
    if (compact === "editor") return !h || h.by==="guest" ? null :
      <DiscoveryEditor key={r.id} id={r.id} refresh={()=>bump(v=>v+1)} />;
    if (!h && compact) return null;
    const label = !h ? "Sin verificar" : h.visitas + (h.visitas === 1 ? " visita" : " visitas");
    return <span title="Visitas registradas por teléfono, incluida la actual si ya está en mesa" className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold leading-tight ${h?.visitas ? "bg-blue-100 text-blue-900" : "bg-stone-100 text-stone-700"}`}>{label}</span>;
  };
}

export function CancelledBookings({ rows, service, onEdit, details }: { details?: (r: ReservaLocal) => React.ReactNode; rows: ReservaLocal[]; service: string; onEdit?: (r: ReservaLocal) => void }) {
  const cancelled = rows.filter(r => r.estado === "cancelada" && r.servicio === service && !isTableBlockReservation(r) && r.origen !== "walkin")
    .sort((a, b) => a.hora.localeCompare(b.hora));
  if (!cancelled.length) return null;
  return (
    <section aria-label="Reservas canceladas" className="mt-2 max-h-28 shrink-0 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-950">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <strong>Canceladas ({cancelled.length})</strong>
        {cancelled.map(r => <button type="button" key={r.id} disabled={!onEdit} onClick={() => onEdit?.(r)} className="break-words rounded-lg py-2 text-left enabled:underline enabled:hover:bg-rose-100">
          <b>{r.mesaIds.length ? mesaLabel(r.mesaIds) : "Sin mesa"}</b> · {r.hora} · {r.nombre || "Sin nombre"} · {r.personas}p
        {onEdit && " · Editar"}{details?.(r)}</button>)}
      </div>
    </section>
  );
}
