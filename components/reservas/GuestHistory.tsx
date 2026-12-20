"use client";

import { useEffect, useState } from "react";
import { isTableBlockReservation } from "@/lib/reservas/helpers";
import { mesaLabel, type ReservaLocal } from "@/lib/reservas/local-store";

type History = { reserva_id: string; visitas: number; anterior: boolean };

export function useGuestHistory(fecha: string, rows: ReservaLocal[]) {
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
  }, [fecha, key]);
  return (r: ReservaLocal, compact = false) => {
    if (isTableBlockReservation(r)) return null;
    const h = result?.key === key ? result.map.get(r.id) : undefined;
    if (!h && compact) return null;
    const label = !h ? "Sin verificar" : h.visitas + (h.visitas === 1 ? " visita" : " visitas");
    return <span title="Visitas registradas por teléfono, incluida la actual si ya está en mesa" className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-bold leading-tight ${h?.visitas ? "bg-blue-100 text-blue-900" : "bg-stone-100 text-stone-700"}`}>{label}</span>;
  };
}

export function CancelledBookings({ rows, service, onEdit }: { rows: ReservaLocal[]; service: string; onEdit?: (r: ReservaLocal) => void }) {
  const cancelled = rows.filter(r => r.estado === "cancelada" && r.servicio === service && !isTableBlockReservation(r) && r.origen !== "walkin")
    .sort((a, b) => a.hora.localeCompare(b.hora));
  if (!cancelled.length) return null;
  return (
    <section aria-label="Reservas canceladas" className="mt-2 max-h-28 shrink-0 overflow-y-auto rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-950">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <strong>Canceladas ({cancelled.length})</strong>
        {cancelled.map(r => <button type="button" key={r.id} disabled={!onEdit} onClick={() => onEdit?.(r)} className="break-words rounded-lg py-2 text-left enabled:underline enabled:hover:bg-rose-100">
          <b>{r.mesaIds.length ? mesaLabel(r.mesaIds) : "Sin mesa"}</b> · {r.hora} · {r.nombre || "Sin nombre"} · {r.personas}p
        {onEdit && " · Editar"}</button>)}
      </div>
    </section>
  );
}
