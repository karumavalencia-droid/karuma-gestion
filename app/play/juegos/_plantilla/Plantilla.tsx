"use client";

// PLANTILLA de juego de KARUMA PLAY. Cópiala a app/play/juegos/MiJuego.tsx,
// cambia los textos y la lógica, y regístrala en app/play/juegos/index.ts.
// Juego de ejemplo: "Toca el sushi" — 3 rondas; gana quien más toque en 5 s.
// Especificación: docs/KARUMA_PLAY_JUEGOS.md

import { useEffect, useRef, useState } from "react";
import { Cabecera, vibrar, type JuegoProps } from "../../comun";
import type { Tri } from "../../i18n";

// 1) Textos: siempre Tri = [es, en, zh]. Si falta uno, no compila.
//    Traducciones a fr/it/de/ru/ar: en app/play/i18n-ext.ts con el texto en español como clave.
export const TXT_PLANTILLA = {
  nombre: ["Toca el sushi", "Tap the sushi", "点寿司"] as Tri,
  desc: ["Toca el sushi tantas veces como puedas en 5 segundos.", "Tap the sushi as many times as you can in 5 seconds.", "5秒内尽可能多地点寿司。"] as Tri,
  jugar: ["Jugar", "Play", "开始"] as Tri,
  ronda: ["Ronda", "Round", "第几轮"] as Tri,
  otra: ["Otra partida", "Play again", "再来一局"] as Tri,
  terminar: ["Terminar", "Finish", "结束"] as Tri,
};

const RONDAS = 3;
const SEGUNDOS = 5;

export function Plantilla({ t, idiomas, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  // 2) Fases típicas: reglas → juego → resultado. Las reglas NO cuentan como partida.
  const [fase, setFase] = useState<"reglas" | "juego" | "resultado">("reglas");
  const [ronda, setRonda] = useState(1);
  const [toques, setToques] = useState<number[]>([]);
  const [actual, setActual] = useState(0);
  const [queda, setQueda] = useState(SEGUNDOS);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  // 3) Ciclo de vida: limpia SIEMPRE timers, requestAnimationFrame y listeners al desmontar.
  useEffect(() => () => clearInterval(timer.current), []);

  // 4) Pausa al pasar a segundo plano (el móvil se bloquea, llega un WhatsApp…).
  useEffect(() => {
    const vis = () => { if (document.hidden) clearInterval(timer.current); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, []);

  const empezarRonda = () => {
    setActual(0);
    setQueda(SEGUNDOS);
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      setQueda((q) => {
        if (q > 1) return q - 1;
        clearInterval(timer.current);
        acabarRonda();
        return 0;
      });
    }, 1000);
  };

  const acabarRonda = () => {
    setActual((n) => {
      setToques((prev) => {
        const lista = [...prev, n];
        onRonda(lista.length);                       // avisa: ronda terminada
        if (lista.length >= RONDAS) {
          onCompletada({ puntos: lista });           // avisa: partida completa (una vez)
          setFase("resultado");
        } else {
          setRonda(lista.length + 1);
          setTimeout(empezarRonda, 800);
        }
        return lista;
      });
      return n;
    });
  };

  if (fase === "reglas") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <h2 style={{ fontSize: "clamp(30px,9vw,42px)", marginTop: 20 }}>{t(TXT_PLANTILLA.nombre)}</h2>
        <p className="kp-muted">{t(TXT_PLANTILLA.desc)}</p>
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => {
            onInicio();                                // avisa: empieza la partida de verdad
            setToques([]); setRonda(1); setFase("juego"); empezarRonda();
          }}>{t(TXT_PLANTILLA.jugar)}</button>
        </div>
      </section>
    );
  }

  if (fase === "resultado") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <div className="kp-q"><div className="big">{toques.join(" · ")}</div></div>
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => setFase("reglas")}>{t(TXT_PLANTILLA.otra)}</button>
          <button type="button" className="kp-outline" onClick={onFinal}>{t(TXT_PLANTILLA.terminar)}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
      <p className="kp-muted">{t(TXT_PLANTILLA.ronda)} {ronda}/{RONDAS} · {queda}s</p>
      {/* 5) Táctil: onPointerDown (no onClick) para respuesta inmediata; zona ≥ 44 px. */}
      <button type="button" className="kp-hold" style={{ fontSize: 96 }}
        onPointerDown={(e) => { e.preventDefault(); if (queda > 0) { setActual((n) => n + 1); vibrar(10); } }}>
        🍣 {actual}
      </button>
    </section>
  );
}
