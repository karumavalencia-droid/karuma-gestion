"use client";

// Barra de reserva rápida (texto o voz). Compartida por «Sala» y «Frente».
import { useEffect, useRef, useState } from "react";
import { Mic, Zap } from "lucide-react";
import { fetchStaffReservation } from "@/lib/reservas/client-mutations";
import { parseQuickReserva, nearestTimes, type QuickParse } from "@/lib/reservas/quick-parse";
import { servicioParaHora, storeCreatedReservation, type ServicioLocal } from "@/lib/reservas/local-store";

function fechaLabel(d: string): string { return new Intl.DateTimeFormat("es-ES", { weekday: "short", day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(d + "T12:00:00Z")); }

const oido = (p: QuickParse) => `Oído: ${p.name || "(sin nombre)"} · ${p.phone || "(sin teléfono)"} · ${p.party ? p.party + " pers." : "(sin personas)"} · ${p.date.slice(8)}/${p.date.slice(5, 7)} ${p.time || "(sin hora)"} — pulsa «Reservar» si está bien`;

// ── Reserva rápida: texto o voz ──────────────────────────────────────────────
type SpeechRec = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null; onend: (() => void) | null };

export function QuickBar({ fecha, onDone, aviso, dictado, onCreated, onTaken }: { /** La frase dictada ya se ha recogido: quien la guarda debe olvidarla, o se repetiría al reabrir. */ onTaken?: () => void; /** Reserva dictada ya creada, para ofrecer «Deshacer». */ onCreated?: (id: string, text: string) => void; /** Reserva dictada: si trae nombre, teléfono, personas y hora se crea sola; si falta algo, se rellena para completarla. */ dictado?: string; fecha: string; onDone: (fecha?: string) => void; aviso: (t: string) => void }) {
  const [texto, setTexto] = useState("");
  const [msg, setMsg] = useState<string>("");
  const [libres, setLibres] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [escuchando, setEscuchando] = useState<string | null>(null);
  const rec = useRef<SpeechRec | null>(null);
  const base = useRef("");
  const enviarTrasMic = useRef(false);
  const textoRef = useRef("");
  useEffect(() => { textoRef.current = texto; }, [texto]);
  useEffect(() => {
    if (!dictado) return;
    const p = parseQuickReserva(dictado);
    setTexto(dictado); setLibres([]);
    setMsg(oido(p));
    onTaken?.();
    if (p.name && p.phone && p.party && p.time) void enviar(dictado, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictado]);
  const micOk = typeof window !== "undefined" && !!((window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition);

  async function enviar(txt = texto, auto = false) {
    if (rec.current) { enviarTrasMic.current = true; rec.current.stop(); return; }
    setLibres([]);
    const p = parseQuickReserva(txt);
    if (!p.phone && !p.party && !p.time) { setMsg("Solo entiendo reservas: nombre · teléfono · personas · hora"); return; }
    const falta = !p.party ? "¿Cuántas personas?" : !p.time ? "¿A qué hora?" : !p.phone ? "¿Teléfono?" : !p.name ? "¿Nombre?" : "";
    if (falta) { setMsg(`Falta preguntar: ${falta} (añádelo en la línea y vuelve a pulsar)`); return; }
    const fechaR = p.dateSaid ? p.date : fecha;
    const servicio: ServicioLocal = servicioParaHora(p.time!);
    setEnviando(true);
    try {
      const r = await fetchStaffReservation("/api/reservas/crear", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fecha: fechaR, hora: p.time, servicio, personas: p.party, nombre: p.name, telefono: p.phone, notas: "", origen: "telefono", ...(p.durationMin ? { duracionMin: p.durationMin } : {}) }),
      });
      const j = await r.json().catch(() => ({})) as { ok?: boolean; error?: string; reservaId?: string; mesaIds?: number[] };
      if (!r.ok || !j.ok) {
        setMsg(j.error ?? "No se pudo crear la reserva.");
        // Lleno o cerrado: proponer las horas libres más cercanas
        if (p.party! <= 6) {
          const slots: string[] = [];
          for (const s of ["comida", "cena"]) {
            const d = await fetch(`/api/reservas/disponibilidad?fecha=${fechaR}&servicio=${s}&personas=${p.party}`).then((x) => x.json()).catch(() => ({})) as { slots?: { hora: string; disponible: boolean }[] };
            (d.slots ?? []).forEach((x) => { if (x.disponible) slots.push(x.hora.slice(0, 5)); });
          }
          setLibres(nearestTimes(slots, p.time!));
        }
        return;
      }
      if (j.reservaId) storeCreatedReservation({ id: j.reservaId, fecha: fechaR, hora: p.time!, servicio, personas: p.party!, mesaIds: (j.mesaIds ?? []).map((n) => `T${n}`), nombre: p.name, telefono: p.phone!, notas: "", origen: "telefono" });
      aviso(`Reservado: ${p.name} · ${p.party} pers. · ${fechaLabel(fechaR)} ${p.time}${j.mesaIds?.length ? ` · mesa ${j.mesaIds.join("+")}` : ""}`);
      setTexto(""); setMsg("");
      onDone(fechaR);
      if (auto && j.reservaId) onCreated?.(j.reservaId, `✓ ${p.name} · ${p.party} · ${fechaLabel(fechaR)} ${p.time} · ${p.phone}${j.mesaIds?.length ? ` · T${j.mesaIds.join("+T")}` : ""}`);
    } finally { setEnviando(false); }
  }

  function mic(lang: string) {
    if (rec.current) { rec.current.stop(); return; }
    const W = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR();
    r.lang = lang; r.continuous = true; r.interimResults = true;
    base.current = texto ? texto + " " : "";
    r.onresult = (ev) => {
      let fin = "", tmp = "";
      for (let i = 0; i < ev.results.length; i++) { const x = ev.results[i]; if (x.isFinal) fin += x[0].transcript + " "; else tmp += x[0].transcript; }
      const t = (base.current + fin + tmp).replace(/\s+/g, " ").trim();
      textoRef.current = t; setTexto(t);
    };
    r.onerror = (ev) => setMsg(ev.error === "not-allowed" ? "Permite el micrófono en el navegador." : `No se ha entendido (${ev.error}).`);
    r.onend = () => {
      rec.current = null; setEscuchando(null);
      const t = textoRef.current;
      if (enviarTrasMic.current) { enviarTrasMic.current = false; void enviar(t); return; }
      const p = parseQuickReserva(t);
      if (t.trim()) setMsg(oido(p));
    };
    rec.current = r; setEscuchando(lang); setMsg("🎤 Escuchando… pulsa ■ para parar");
    try { r.start(); } catch { rec.current = null; setEscuchando(null); }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      <div className="flex flex-wrap gap-2">
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Reserva rápida: escribe todo seguido, en cualquier orden. Ej.: Ana 612345678 4 pers mañana 20:30"
          className="w-full rounded-2xl border-2 sm:w-auto sm:min-w-[260px] sm:flex-1 border-gray-200 bg-white px-4 py-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-karuma-400 focus:outline-none" />
        {micOk && <>
          <button type="button" onClick={() => mic("zh-CN")} className={`flex-1 rounded-2xl border-2 px-3 py-3 font-bold sm:flex-none ${escuchando === "zh-CN" ? "border-karuma-600 bg-karuma-600 text-white" : "border-gray-200 bg-white text-gray-700"}`}><Mic className="mr-1 inline h-4 w-4" />{escuchando === "zh-CN" ? "■" : "Chino"}</button>
          <button type="button" onClick={() => mic("es-ES")} className={`flex-1 rounded-2xl border-2 px-3 py-3 font-bold sm:flex-none ${escuchando === "es-ES" ? "border-karuma-600 bg-karuma-600 text-white" : "border-gray-200 bg-white text-gray-700"}`}><Mic className="mr-1 inline h-4 w-4" />{escuchando === "es-ES" ? "■" : "ES"}</button>
        </>}
        <button type="submit" disabled={enviando} className="flex-1 rounded-2xl bg-karuma-600 px-5 py-3 font-bold sm:flex-none text-white hover:bg-karuma-700 disabled:opacity-60"><Zap className="mr-1 inline h-4 w-4" />Reservar</button>
      </div>
      <div className="mt-1 px-1 text-xs text-gray-500">Nombre · teléfono · personas · hora (y día, si no es hoy). Mesa libre en el plano = walk-in.</div>
      {(msg || libres.length > 0) && (
        <div className="mt-2 rounded-xl bg-karuma-50 px-3 py-2 text-sm text-karuma-800">
          {msg}
          {libres.length > 0 && <span className="ml-2">Horas libres más cercanas:</span>}
          {libres.map((h) => <button key={h} type="button" onClick={() => { const t = `${texto} ${h}`; setTexto(t); void enviar(t.replace(/\b\d{1,2}[:.h]\d{2}\b(?=.*\b\d{1,2}[:.h]\d{2}\b)/, "")); }} className="ml-2 rounded-full bg-karuma-600 px-3 py-0.5 font-semibold text-white">{h}</button>)}
        </div>
      )}
    </form>
  );
}
