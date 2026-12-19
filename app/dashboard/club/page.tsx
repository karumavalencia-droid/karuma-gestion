"use client";

import { useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, Search } from "lucide-react";
import { ReservasNav } from "@/components/reservas/ReservasNav";

interface Miembro {
  id: string;
  nombre: string;
  telefono: string;
  email: string | null;
  cumple_dia: number | null;
  cumple_mes: number | null;
  idioma: string;
  acepta_marketing: boolean;
  mesa: number | null;
  juego: string | null;
  visitas_registradas: number;
  created_at: string;
}

const JUEGOS: Record<string, string> = {
  probable: "¿Quién es más probable?",
  impostor: "El Impostor",
  trivia: "¿Verdad o mito?",
  ronda: "¿Quién paga la ronda?",
};

function fecha(iso: string) {
  return new Date(iso).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
}

export default function ClubPage() {
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [copiado, setCopiado] = useState("");

  useEffect(() => {
    fetch("/api/club/miembros")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Error");
        setMiembros(j.miembros);
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
  }, []);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return miembros;
    return miembros.filter((m) => `${m.nombre} ${m.telefono} ${m.email ?? ""}`.toLowerCase().includes(q));
  }, [miembros, busqueda]);

  const mesActual = new Date().getMonth() + 1;
  const stats = useMemo(() => {
    const hace7 = Date.now() - 7 * 86400000;
    return {
      total: miembros.length,
      semana: miembros.filter((m) => new Date(m.created_at).getTime() >= hace7).length,
      marketing: miembros.filter((m) => m.acepta_marketing).length,
      cumpleMes: miembros.filter((m) => m.cumple_mes === mesActual).length,
    };
  }, [miembros, mesActual]);

  async function copiar(tipo: "todos" | "marketing" | "cumple") {
    const lista = miembros.filter((m) =>
      tipo === "todos" ? true : tipo === "marketing" ? m.acepta_marketing : m.cumple_mes === mesActual,
    );
    const csv = ["nombre,telefono,email,cumpleanos,marketing,alta"]
      .concat(lista.map((m) => [
        `"${m.nombre.replace(/"/g, '""')}"`, m.telefono, m.email ?? "",
        m.cumple_dia ? `${m.cumple_dia}/${m.cumple_mes}` : "", m.acepta_marketing ? "si" : "no", m.created_at.slice(0, 10),
      ].join(",")))
      .join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      setCopiado(`${lista.length} copiados`);
    } catch {
      setCopiado("No se pudo copiar");
    }
    setTimeout(() => setCopiado(""), 2500);
  }

  return (
    <div className="tema-fijo-claro -m-3 min-h-[calc(100dvh)] bg-gray-950 p-4 text-gray-100 sm:-m-4 md:-m-6 md:p-6">
      <div className="mx-auto max-w-5xl">
        <ReservasNav />
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Club KARUMA</h1>
            <p className="text-sm text-gray-400">Socios dados de alta desde KARUMA PLAY</p>
          </div>
          <a href="/play" target="_blank" className="inline-flex items-center gap-2 rounded-lg bg-karuma-600 px-3 py-2 text-sm font-semibold text-white">
            Abrir KARUMA PLAY <ExternalLink className="h-4 w-4" />
          </a>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Socios", stats.total],
            ["Últimos 7 días", stats.semana],
            ["Aceptan ofertas", stats.marketing],
            ["Cumplen este mes", stats.cumpleMes],
          ].map(([l, v]) => (
            <div key={l as string} className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <div className="text-2xl font-bold">{v}</div>
              <div className="text-xs text-gray-400">{l}</div>
            </div>
          ))}
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input type="text" placeholder="Buscar nombre, teléfono o email…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="w-full bg-transparent text-sm outline-none" />
          </div>
          <button type="button" onClick={() => copiar("marketing")} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-sm">
            <Copy className="h-4 w-4" /> Copiar los que aceptan ofertas
          </button>
          <button type="button" onClick={() => copiar("cumple")} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-sm">
            <Copy className="h-4 w-4" /> Cumpleaños del mes
          </button>
          {copiado && <span className="text-sm text-emerald-400">{copiado}</span>}
        </div>
        <p className="mb-4 text-xs text-gray-500">Envía ofertas solo a quien las ha aceptado. El cumpleaños sirve para el detalle de socio, no para publicidad si no aceptó ofertas.</p>

        {cargando ? (
          <p className="text-gray-400">Cargando…</p>
        ) : error ? (
          <p className="text-red-400">{error}</p>
        ) : filtrados.length === 0 ? (
          <p className="text-gray-400">Todavía no hay socios.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-gray-800">
            <table className="w-full text-sm">
              <thead className="bg-gray-900 text-left text-xs text-gray-400">
                <tr>
                  <th className="px-3 py-2">Nombre</th>
                  <th className="px-3 py-2">Teléfono</th>
                  <th className="px-3 py-2">Cumpleaños</th>
                  <th className="px-3 py-2">Ofertas</th>
                  <th className="px-3 py-2">Origen</th>
                  <th className="px-3 py-2">Alta</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((m) => (
                  <tr key={m.id} className="border-t border-gray-800">
                    <td className="px-3 py-2">
                      <div className="font-medium">{m.nombre}</div>
                      {m.email && <div className="text-xs text-gray-500">{m.email}</div>}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{m.telefono}</td>
                    <td className="px-3 py-2">{m.cumple_dia ? `${m.cumple_dia}/${m.cumple_mes}` : "—"}</td>
                    <td className="px-3 py-2">{m.acepta_marketing ? <span className="text-emerald-400">Sí</span> : <span className="text-gray-500">No</span>}</td>
                    <td className="px-3 py-2 text-xs text-gray-400">
                      {m.mesa ? `Mesa ${m.mesa}` : "—"}{m.juego ? ` · ${JUEGOS[m.juego] ?? m.juego}` : ""}
                      {m.visitas_registradas > 1 ? ` · ${m.visitas_registradas} veces` : ""}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-400">{fecha(m.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
