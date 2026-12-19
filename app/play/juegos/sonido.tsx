"use client";

// Sonidos de los duelos, sintetizados con Web Audio (sin archivos).
// SIEMPRE empiezan en silencio: el cliente los activa con el botón y solo
// para esa partida. Volumen bajo para no molestar a otras mesas.

import { useCallback, useEffect, useRef, useState } from "react";

export type Efecto = "toque" | "chile" | "sushi" | "bomba" | "punto" | "fallo" | "victoria" | "cuenta" | "disparo" | "oro";

const VOLUMEN = 0.07;

type Nota = { f: number; d: number; tipo?: OscillatorType; hasta?: number; retraso?: number; vol?: number };

const EFECTOS: Record<Efecto, Nota[]> = {
  toque: [{ f: 660, d: 0.06, tipo: "triangle", hasta: 990 }],
  chile: [{ f: 220, d: 0.18, tipo: "sawtooth", hasta: 110, vol: 0.6 }],
  sushi: [{ f: 880, d: 0.08, tipo: "sine" }, { f: 1320, d: 0.1, tipo: "sine", retraso: 0.06 }],
  bomba: [{ f: 140, d: 0.28, tipo: "square", hasta: 50, vol: 0.5 }],
  punto: [{ f: 784, d: 0.09, tipo: "triangle" }],
  fallo: [{ f: 330, d: 0.16, tipo: "triangle", hasta: 220 }],
  cuenta: [{ f: 520, d: 0.05, tipo: "sine" }],
  disparo: [{ f: 1400, d: 0.04, tipo: "square", hasta: 700, vol: 0.18 }],
  oro: [{ f: 880, d: 0.12, tipo: "triangle" }, { f: 1320, d: 0.18, tipo: "triangle", retraso: 0.09 }],
  victoria: [
    { f: 523, d: 0.12, tipo: "triangle" },
    { f: 659, d: 0.12, tipo: "triangle", retraso: 0.12 },
    { f: 784, d: 0.12, tipo: "triangle", retraso: 0.24 },
    { f: 1047, d: 0.3, tipo: "triangle", retraso: 0.36 },
  ],
};

export function useSonido() {
  const [activo, setActivo] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const activoRef = useRef(false);

  // Se llama desde el clic del botón: los navegadores solo dejan iniciar audio así.
  const alternar = useCallback(() => {
    const nuevo = !activoRef.current;
    activoRef.current = nuevo;
    setActivo(nuevo);
    if (nuevo) {
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        ctx.current ??= new AC();
        void ctx.current.resume();
      } catch {
        activoRef.current = false;
        setActivo(false);
      }
    } else {
      void ctx.current?.suspend();
    }
  }, []);

  const sonar = useCallback((e: Efecto) => {
    const c = ctx.current;
    if (!activoRef.current || !c || c.state !== "running") return;
    const t0 = c.currentTime;
    for (const n of EFECTOS[e]) {
      const ini = t0 + (n.retraso ?? 0);
      const osc = c.createOscillator();
      const gan = c.createGain();
      osc.type = n.tipo ?? "sine";
      osc.frequency.setValueAtTime(n.f, ini);
      if (n.hasta) osc.frequency.exponentialRampToValueAtTime(n.hasta, ini + n.d);
      const vol = VOLUMEN * (n.vol ?? 1);
      gan.gain.setValueAtTime(0.0001, ini);
      gan.gain.exponentialRampToValueAtTime(vol, ini + 0.01);
      gan.gain.exponentialRampToValueAtTime(0.0001, ini + n.d);
      osc.connect(gan).connect(c.destination);
      osc.start(ini);
      osc.stop(ini + n.d + 0.02);
    }
  }, []);

  // En segundo plano se suspende; al salir del juego se cierra del todo.
  useEffect(() => {
    const vis = () => {
      if (document.hidden) void ctx.current?.suspend();
      else if (activoRef.current) void ctx.current?.resume();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      void ctx.current?.close();
      ctx.current = null;
    };
  }, []);

  return { activo, alternar, sonar };
}

export function BotonSonido({ activo, alternar, className = "" }: { activo: boolean; alternar: () => void; className?: string }) {
  return (
    <button type="button" className={`kp-sound ${className}`} aria-pressed={activo} aria-label={activo ? "Silenciar" : "Activar sonido"} onClick={alternar}>
      {activo ? "🔊" : "🔇"}
    </button>
  );
}
