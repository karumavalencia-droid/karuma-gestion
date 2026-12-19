"use client";
import { useState, useEffect } from "react";
import type { TableBill } from "@/lib/reservas/pos-snapshot";

export function PosStrip({ service }: { service: string }) {
  const [snapshot, setSnapshot] = useState<{ bills: TableBill[]; until: number } | null>(null);
  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let expiry: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      if (disposed) return;
      if (document.hidden) return;
      clearTimeout(timer);
      try {
        const response = await fetch("/api/reservas/pos", { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw Error();
        const value = await response.json();
        if (disposed) return;
        clearTimeout(expiry);
        if (!value) setSnapshot(null);
        else {
          const until = Date.now() + Math.max(0,150000-value.age);
          setSnapshot({ bills: value.bills, until });
          if (until > Date.now()) expiry = setTimeout(() => setSnapshot({ bills: [], until: 0 }), until-Date.now());
        }
      } catch {
        if (!disposed) setSnapshot(old => old && { bills: [], until: 0 });
      } finally {
        if (!disposed) timer = setTimeout(refresh, 30000);
      }
    };
    void refresh();
    document.addEventListener("visibilitychange",refresh);
    return () => { disposed = true; clearTimeout(timer); clearTimeout(expiry); document.removeEventListener("visibilitychange",refresh); };
  }, []);
  if (!snapshot) return null;
  if (snapshot.until <= Date.now()) return <p className="mb-1 text-xs text-stone-600">TPV · Sin datos recientes</p>;
  const rows = snapshot.bills.filter(b => (b.opened >= "18:00" ? "cena" : "comida") === service)
    .sort((a,b) => Number(!!a.closed)-Number(!!b.closed) || a.table-b.table);
  return <section className="mb-2 flex shrink-0 items-center gap-2 overflow-x-auto whitespace-nowrap text-xs">
    <strong>TPV · Prueba</strong>
    {!rows.length && <span>Sin tickets del turno</span>}
    {rows.map(b => <span key={b.table} className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-stone-900">
      <b>T{b.table}</b> · {b.ambiguous ? "Revisar tickets" : b.guests + "p · " + (b.closed ? "Cierre " + b.closed.slice(0,5) : "Sin cierre · " + b.opened.slice(0,5))}
    </span>)}
  </section>;
}
