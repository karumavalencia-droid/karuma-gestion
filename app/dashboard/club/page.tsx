"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, ExternalLink, Search } from "lucide-react";
import { ReservasNav } from "@/components/reservas/ReservasNav";

interface Miembro {
  id: string;
  nombre: string;
  telefono: string;
  telefono_verificado_at: string | null;
  email: string | null;
  cumple_dia: number | null;
  cumple_mes: number | null;
  idioma: string;
  acepta_marketing: boolean;
  origen_primero: string;
  mesa_alta: number | null;
  juego_alta: string | null;
  marketing_revocado_at: string | null;
  baja_at: string | null;
  created_at: string;
}

// Tres estados independientes: cuenta (activa/baja), teléfono (verificado o no)
// y ofertas (aceptadas/retiradas). Las pestañas los combinan para filtrar.
type Filtro = "activos" | "sin_verificar" | "verificados" | "sin_ofertas" | "bajas";
const FILTROS: [Filtro, string][] = [
  ["activos", "Activos"], ["sin_verificar", "Sin verificar"], ["verificados", "Verificados"], ["sin_ofertas", "Retiraron ofertas"], ["bajas", "Dados de baja"],
];
function pasa(m: Miembro, f: Filtro) {
  if (f === "bajas") return Boolean(m.baja_at);
  if (m.baja_at) return false;
  if (f === "sin_verificar") return !m.telefono_verificado_at;
  if (f === "verificados") return Boolean(m.telefono_verificado_at);
  if (f === "sin_ofertas") return Boolean(m.marketing_revocado_at);
  return true;
}
/** Lista de envío de ofertas: activo, aceptó, no retiró y teléfono verificado. */
const enviable = (m: Miembro) => !m.baja_at && m.acepta_marketing && !m.marketing_revocado_at && Boolean(m.telefono_verificado_at);

interface Resumen {
  dias: number;
  embudo: Record<"abiertas" | "escena" | "juego" | "completado" | "clubVisto" | "clubAlta", number>;
  porJuego: Record<string, number>;
  porIdioma: Record<string, number>;
  mesasDistintas: number;
  conocido: Record<string, number>;
  primeraVez: { si: number; no: number };
}

const ORIGEN: Record<string, string> = {
  reservation: "Reserva web",
  confirmation_email: "Email de confirmación",
  play_home: "KARUMA PLAY · inicio",
  play_result: "KARUMA PLAY · fin de partida",
  staff: "Personal",
  other: "Otro",
};
const JUEGO: Record<string, string> = {
  probable: "¿Quién es más probable?",
  impostor: "El Impostor",
  trivia: "¿Verdad o mito?",
  ronda: "¿Quién paga la ronda?",
  palillos: "Duelo de palillos",
  duelo: "Duelo de sushi",
};
const CONOCIDO: Record<string, string> = {
  tiktok: "TikTok", instagram: "Instagram", google_maps: "Google Maps", google_search: "Búsqueda en Google",
  amigos: "Amigos o familia", pasando: "Pasando por delante", otros: "Otros",
};

function fecha(iso: string) {
  return new Date(iso).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
}

function Barras({ datos, nombres }: { datos: Record<string, number>; nombres?: Record<string, string> }) {
  const filas = Object.entries(datos).sort((a, b) => b[1] - a[1]);
  const total = filas.reduce((s, [, v]) => s + v, 0);
  if (total === 0) return <p className="text-sm text-gray-500">Sin datos todavía.</p>;
  return (
    <div className="space-y-2">
      {filas.map(([k, v]) => (
        <div key={k}>
          <div className="flex justify-between text-sm"><span>{nombres?.[k] ?? k}</span><span className="tabular-nums text-gray-400">{v} · {Math.round((v / total) * 100)}%</span></div>
          <div className="mt-1 h-2 rounded bg-gray-800"><div className="h-2 rounded bg-karuma-600" style={{ width: `${(v / total) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

export default function ClubPage() {
  const [miembros, setMiembros] = useState<Miembro[]>([]);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [m, r] = await Promise.all([fetch("/api/club/miembros"), fetch("/api/play/resumen?dias=14")]);
      const jm = await m.json();
      if (!m.ok) throw new Error(jm.error || "Error");
      setMiembros(jm.miembros);
      if (r.ok) setResumen(await r.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, []);
  useEffect(() => { cargar(); }, [cargar]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return miembros.filter((m) => pasa(m, filtro) && (!q || `${m.nombre} ${m.telefono} ${m.email ?? ""}`.toLowerCase().includes(q)));
  }, [miembros, busqueda, filtro]);
  const activos = useMemo(() => miembros.filter((m) => !m.baja_at), [miembros]);

  const mesActual = new Date().getMonth() + 1;
  const stats = useMemo(() => {
    const hace7 = Date.now() - 7 * 86400000;
    return {
      total: activos.length,
      semana: activos.filter((m) => new Date(m.created_at).getTime() >= hace7).length,
      enviables: activos.filter(enviable).length,
      sinVerificar: activos.filter((m) => m.acepta_marketing && !m.marketing_revocado_at && !m.telefono_verificado_at).length,
      cumpleMes: activos.filter((m) => m.cumple_mes === mesActual).length,
    };
  }, [activos, mesActual]);

  function avisar(t: string) {
    setAviso(t);
    setTimeout(() => setAviso(""), 3000);
  }

  async function copiar(tipo: "marketing" | "cumple") {
    // Ofertas: solo quien las aceptó y no las ha retirado.
    const lista = activos.filter((m) => (tipo === "marketing" ? enviable(m) : m.cumple_mes === mesActual));
    const csv = ["nombre,telefono,email,cumpleanos,acepta_ofertas,telefono_verificado,alta"]
      .concat(lista.map((m) => [
        `"${m.nombre.replace(/"/g, '""')}"`, m.telefono, m.email ?? "",
        m.cumple_dia ? `${m.cumple_dia}/${m.cumple_mes}` : "", m.acepta_marketing ? "si" : "no",
        m.telefono_verificado_at ? "si" : "no", m.created_at.slice(0, 10),
      ].join(",")))
      .join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      fetch("/api/club/miembros", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lista: tipo, cantidad: lista.length }) }).catch(() => {});
      avisar(`${lista.length} contactos copiados`);
    } catch {
      avisar("No se pudo copiar");
    }
  }

  async function accion(m: Miembro, a: "baja_marketing" | "baja" | "borrado") {
    const texto = {
      baja_marketing: `¿Quitar a ${m.nombre} de las ofertas? Seguirá siendo socio.`,
      baja: `¿Dar de baja a ${m.nombre} del club? Deja de recibir ofertas y desaparece de la lista.`,
      borrado: `¿Borrar TODOS los datos de ${m.nombre}? No se puede deshacer.`,
    }[a];
    if (!window.confirm(texto)) return;
    const r = await fetch(`/api/club/miembros/${m.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: a }) });
    if (!r.ok) { avisar("No se pudo completar"); return; }
    avisar("Hecho");
    cargar();
  }

  const e = resumen?.embudo;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");

  return (
    <div className="tema-fijo-claro -m-3 min-h-[calc(100dvh)] bg-gray-950 p-4 text-gray-100 sm:-m-4 md:-m-6 md:p-6">
      <div className="mx-auto max-w-5xl">
        <ReservasNav />
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Club KARUMA y KARUMA PLAY</h1>
            <p className="text-sm text-gray-400">Socios y uso de los juegos de mesa</p>
          </div>
          <a href="/play" target="_blank" className="inline-flex items-center gap-2 rounded-lg bg-karuma-600 px-3 py-2 text-sm font-semibold text-white">
            Abrir KARUMA PLAY <ExternalLink className="h-4 w-4" />
          </a>
        </div>

        {e && (
          <section className="mb-6 rounded-xl border border-gray-800 bg-gray-900 p-4">
            <h2 className="mb-1 font-semibold">KARUMA PLAY · últimos {resumen.dias} días</h2>
            <p className="mb-4 text-xs text-gray-500">Sesiones de navegador, no mesas ni personas: una recarga cuenta como sesión nueva. {resumen.mesasDistintas} mesas distintas han abierto los juegos.</p>
            <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                ["Abren", e.abiertas, ""],
                ["Empiezan un juego", e.juego, pct(e.juego, e.abiertas)],
                ["Lo terminan", e.completado, pct(e.completado, e.juego)],
                ["Ven el club", e.clubVisto, pct(e.clubVisto, e.abiertas)],
                ["Se hacen socios", e.clubAlta, pct(e.clubAlta, e.clubVisto)],
              ].map(([l, v, p]) => (
                <div key={l as string} className="rounded-lg bg-gray-950 p-3">
                  <div className="text-2xl font-bold tabular-nums">{v}</div>
                  <div className="text-xs text-gray-400">{l}{p ? ` · ${p}` : ""}</div>
                </div>
              ))}
            </div>
            <div className="grid gap-6 md:grid-cols-3">
              <div><h3 className="mb-2 text-sm font-semibold">¿Cómo nos han conocido?</h3><Barras datos={resumen.conocido} nombres={CONOCIDO} />
                <p className="mt-2 text-xs text-gray-500">Primera vez: {resumen.primeraVez.si} · Ya habían venido: {resumen.primeraVez.no}. Solo responde quien juega: no es toda la clientela.</p></div>
              <div><h3 className="mb-2 text-sm font-semibold">Juegos que se empiezan</h3><Barras datos={resumen.porJuego} nombres={JUEGO} /></div>
              <div><h3 className="mb-2 text-sm font-semibold">Idioma</h3><Barras datos={resumen.porIdioma} nombres={{ es: "Español", en: "English", zh: "中文" }} /></div>
            </div>
          </section>
        )}

        <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Socios", stats.total],
            ["Últimos 7 días", stats.semana],
            ["Se les puede enviar ofertas", stats.enviables],
            ["Cumplen este mes", stats.cumpleMes],
          ].map(([l, v]) => (
            <div key={l as string} className="rounded-xl border border-gray-800 bg-gray-900 p-4">
              <div className="text-2xl font-bold">{v}</div>
              <div className="text-xs text-gray-400">{l}</div>
            </div>
          ))}
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input type="text" placeholder="Buscar nombre, teléfono o email…" value={busqueda} onChange={(ev) => setBusqueda(ev.target.value)} className="w-full bg-transparent text-sm outline-none" />
          </div>
          <button type="button" onClick={() => copiar("marketing")} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-sm">
            <Copy className="h-4 w-4" /> Copiar los que aceptan ofertas
          </button>
          <button type="button" onClick={() => copiar("cumple")} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-700 px-3 py-2 text-sm">
            <Copy className="h-4 w-4" /> Cumpleaños del mes
          </button>
          {aviso && <span className="text-sm text-emerald-400">{aviso}</span>}
        </div>
        <p className="mb-4 text-xs text-gray-500">
          Cada copia queda registrada. «Copiar los que aceptan ofertas» solo incluye socios activos con el teléfono verificado que aceptaron y no lo han retirado.
          {stats.sinVerificar > 0 && ` Hay ${stats.sinVerificar} que aceptaron ofertas pero aún no han verificado el teléfono: no se incluyen.`}
        </p>

        <div className="mb-3 flex flex-wrap gap-1 rounded-xl border border-gray-800 bg-gray-900 p-1">
          {FILTROS.map(([f, l]) => (
            <button key={f} type="button" onClick={() => setFiltro(f)}
              className={`rounded-lg px-3 py-1.5 text-sm ${filtro === f ? "bg-karuma-600 text-white" : "text-gray-400"}`}>
              {l} <span className="tabular-nums opacity-70">{miembros.filter((m) => pasa(m, f)).length}</span>
            </button>
          ))}
        </div>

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
                  <th className="px-3 py-2"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((m) => (
                  <tr key={m.id} className="border-t border-gray-800 align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium">{m.nombre}</div>
                      {m.email && <div className="text-xs text-gray-500">{m.email}</div>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="tabular-nums">{m.telefono}</div>
                      <div className={`text-xs ${m.telefono_verificado_at ? "text-emerald-400" : "text-gray-500"}`}>{m.telefono_verificado_at ? "Verificado" : "Sin verificar"}</div>
                    </td>
                    <td className="px-3 py-2">{m.cumple_dia ? `${m.cumple_dia}/${m.cumple_mes}` : "—"}</td>
                    <td className="px-3 py-2">{m.marketing_revocado_at ? <span className="text-gray-500">Retiradas</span> : m.acepta_marketing ? <span className="text-emerald-400">Sí</span> : <span className="text-gray-500">No</span>}</td>
                    <td className="px-3 py-2 text-xs text-gray-400">
                      {ORIGEN[m.origen_primero] ?? m.origen_primero}
                      {m.mesa_alta ? ` · Mesa ${m.mesa_alta}` : ""}
                      {m.juego_alta ? ` · ${JUEGO[m.juego_alta] ?? m.juego_alta}` : ""}
                    </td>
                    <td className="px-3 py-2 text-xs text-gray-400">{fecha(m.created_at)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-col items-start gap-1 text-xs">
                        {m.baja_at ? <span className="text-gray-500">Baja {fecha(m.baja_at)}</span> : <>
                        {m.acepta_marketing && !m.marketing_revocado_at && <button type="button" onClick={() => accion(m, "baja_marketing")} className="text-gray-300 underline">Quitar ofertas</button>}
                        <button type="button" onClick={() => accion(m, "baja")} className="text-gray-300 underline">Dar de baja</button></>}
                        <button type="button" onClick={() => accion(m, "borrado")} className="text-red-400 underline">Borrar datos</button>
                      </div>
                    </td>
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
