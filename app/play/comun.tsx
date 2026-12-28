"use client";

// Piezas comunes y contrato de los juegos de KARUMA PLAY.
// Especificación completa: docs/KARUMA_PLAY_JUEGOS.md

import { useEffect, useState } from "react";
import type { Lang, Tri } from "./i18n";
import { UI } from "./content";

export type T = (v: Tri) => string;

/** Resultado opcional de una partida (para estadística futura). */
export interface Resultado {
  puntos?: number[];
  ganador?: "abajo" | "arriba" | "cpu" | "empate" | string;
}

/**
 * Lo que el anfitrión (PlayApp) entrega a cada juego.
 * El juego NUNCA llama a la API de estadística directamente: usa estos avisos
 * y el anfitrión añade juego, mesa, idioma y sesión.
 */
export interface JuegoProps {
  t: T;                                  // traduce un Tri al idioma actual
  lang: Lang;                            // idioma actual (por si hace falta formatear)
  idiomas: React.ReactNode;              // selector de idioma ya hecho, para la cabecera
  modo?: string;                         // modo ya elegido en la portada ("dos", "cpu" o "directo": empieza sin reglas)
  onInicio: (modo?: string) => void;     // empieza una partida real (después de la pantalla de reglas)
  onRonda: (n: number) => void;          // ronda n terminada (opcional según el juego)
  onCompletada: (r?: Resultado) => void; // la partida ha terminado de verdad (una vez por partida)
  onFinal: () => void;                   // ir a la pantalla de fin (encuesta y club)
  onSalir: () => void;                   // volver a la portada; si la partida no terminó, cuenta como abandono
}

export function barajar<X>(a: X[]): X[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

// Contenido ya mostrado en esta visita (solo en memoria: no se guarda nada).
const vistos = new Map<string, Set<number>>();

/** Elige n índices al azar de 0..total-1 sin repetir los ya vistos; al agotarse la lista, vuelve a empezar. */
export function sacarSinRepetir(clave: string, total: number, n: number): number[] {
  const ya = vistos.get(clave) ?? new Set<number>();
  vistos.set(clave, ya);
  const todos = barajar(Array.from({ length: total }, (_, k) => k));
  const elegidos = todos.filter((k) => !ya.has(k)).slice(0, n);
  if (elegidos.length < n) {
    ya.clear();
    elegidos.push(...todos.filter((k) => !elegidos.includes(k)).slice(0, n - elegidos.length));
  }
  elegidos.forEach((k) => ya.add(k));
  return elegidos;
}

/** Evita que la pantalla se apague mientras se juega (si el móvil lo permite). */
export function usePantallaEncendida(activa: boolean) {
  useEffect(() => {
    if (!activa || !("wakeLock" in navigator)) return;
    let bloqueo: WakeLockSentinel | null = null;
    let cancelado = false;
    const pedir = async () => {
      if (document.hidden) return;
      try {
        const b = await navigator.wakeLock.request("screen");
        if (cancelado) void b.release(); else bloqueo = b;
      } catch { /* batería baja o no permitido */ }
    };
    void pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => { cancelado = true; document.removeEventListener("visibilitychange", pedir); void bloqueo?.release(); };
  }, [activa]);
}

export function vibrar(p: number | number[]) {
  try { navigator.vibrate?.(p); } catch { /* sin vibración */ }
}

export function Marca() {
  return <div className="kp-word">KARUMA<small>PLAY</small></div>;
}

export function Cabecera({ t, volver, idiomas }: { t: T; volver: () => void; idiomas: React.ReactNode }) {
  return (
    <div className="kp-top">
      <button type="button" className="kp-link" onClick={volver}>← {t(UI.home)}</button>
      {idiomas}
    </div>
  );
}

export function Pasos({ i, total }: { i: number; total: number }) {
  return <div className="kp-steps" aria-hidden>{Array.from({ length: total }, (_, k) => <i key={k} className={k <= i ? "on" : ""} />)}</div>;
}

export function CuentaAtras({ final, onFin }: { final: string; onFin: () => void }) {
  const [k, setK] = useState(0);
  const seq = ["3", "2", "1", final];
  useEffect(() => {
    vibrar(k === 3 ? 250 : 60);
    const id = setTimeout(() => (k < 3 ? setK(k + 1) : onFin()), k < 3 ? 800 : 1400);
    return () => clearTimeout(id);
  }, [k, onFin]);
  return (
    <div className="kp-cd" aria-live="assertive">
      <div key={k} className={k === 3 ? "go" : ""}>{seq[k]}</div>
    </div>
  );
}
