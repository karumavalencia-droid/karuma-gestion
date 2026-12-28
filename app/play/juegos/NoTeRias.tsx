"use client";

// No te rías: el lector interpreta una frase absurda sin reírse mientras los
// demás le miran. La gracia está en las caras, no en la pantalla.

import { useEffect, useRef, useState } from "react";
import { Cabecera, Pasos, sacarSinRepetir, usePantallaEncendida, vibrar, type JuegoProps } from "../comun";
import { Portada } from "./Portadas";
import { FRASES, TXT_NOTERIAS as N, VOCES } from "./textos-noterias";
import { TXT_WASABI as W } from "./textos-wasabi";

const RONDAS = 3;
const SEGUNDOS = 30;

export function NoTeRias({ t, idiomas, modo, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  const [fase, setFase] = useState<"reglas" | "turno" | "frase" | "quien" | "fin">("reglas");
  const [ronda, setRonda] = useState(1);
  const [frase, setFrase] = useState(0);
  const [voz, setVoz] = useState(0);
  const [queda, setQueda] = useState(SEGUNDOS);
  const [pausa, setPausa] = useState(false);
  const [agotado, setAgotado] = useState(false);
  const [puntos, setPuntos] = useState<[number, number]>([0, 0]); // [lectores, mesa]
  const resto = useRef(SEGUNDOS);
  usePantallaEncendida(fase !== "reglas" && fase !== "fin");

  const nuevaFrase = () => {
    setFrase(sacarSinRepetir("noterias", FRASES.length, 1)[0]);
    setVoz(sacarSinRepetir("noterias-voz", VOCES.length, 1)[0]);
  };
  const empezar = () => { setRonda(1); setPuntos([0, 0]); nuevaFrase(); setFase("turno"); onInicio(); };

  // Desde la portada (modo "directo") empieza sola: las reglas salen en la primera ronda.
  const auto = useRef(false);
  useEffect(() => {
    if (modo !== "directo" || auto.current) return;
    auto.current = true;
    empezar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (fase !== "frase" || pausa) return;
    let ultimo = performance.now();
    const id = setInterval(() => {
      const ahora = performance.now();
      resto.current -= Math.min(0.5, (ahora - ultimo) / 1000);
      ultimo = ahora;
      setQueda(Math.max(0, Math.ceil(resto.current)));
      if (resto.current <= 0) { clearInterval(id); vibrar([80, 60, 200]); setAgotado(true); setFase("quien"); }
    }, 200);
    return () => clearInterval(id);
  }, [fase, pausa]);

  useEffect(() => {
    if (fase !== "frase") return;
    const vis = () => { if (document.hidden) setPausa(true); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [fase]);

  // Se ríe el lector → punto para la mesa. Se ríe otro → punto para los lectores.
  const anotar = (quien: "lector" | "mesa" | "nadie") => {
    setPuntos(([a, b]) => [a + (quien === "mesa" ? 1 : 0), b + (quien === "lector" ? 1 : 0)]);
    onRonda(ronda);
    if (ronda >= RONDAS) { onCompletada(); setFase("fin"); }
    else { setRonda(ronda + 1); nuevaFrase(); setFase("turno"); }
  };

  if (fase === "reglas" && modo === "directo") return null; // un instante, hasta que arranca
  if (fase === "reglas") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <h2 style={{ fontSize: "clamp(34px,10vw,46px)", marginTop: 20 }}>{t(N.nombre)}</h2>
        <p style={{ fontSize: 18, margin: "14px 0 0" }}>{t(N.desc)}</p>
        <div className="kp-nr-intro"><Portada juego="noterias" /></div>
        <p className="kp-small" style={{ textAlign: "center" }}>{t(N.regla)}</p>
        <div className="kp-actions"><button type="button" className="kp-primary" onClick={empezar}>{t(N.empezar)}</button></div>
      </section>
    );
  }

  if (fase === "fin") {
    const [a, b] = puntos;
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <div className="kp-q" style={{ textAlign: "center" }}>
          <div className="big">{t(a === b ? N.empate : a > b ? N.ganaLector : N.ganaMesa)}</div>
          <p className="kp-hint" style={{ fontSize: 18 }}>{t(N.marcador).replace("{a}", String(a)).replace("{b}", String(b))}</p>
        </div>
        <div className="kp-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="kp-primary" onClick={empezar}>{t(["Revancha", "Rematch", "再来一局"])}</button>
          <button type="button" className="kp-outline" onClick={onFinal}>{t(["Terminar", "Finish", "结束"])}</button>
        </div>
      </section>
    );
  }

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
      <Pasos i={ronda - 1} total={RONDAS} />
      {fase === "turno" && (
        <>
          <div className="kp-q">{ronda === 1 && modo === "directo" && <div className="lead">{t(N.desc)}</div>}<div className="big">{t(N.coge)}</div><p className="kp-hint">{t(N.cogeSub)}</p></div>
          <button type="button" className="kp-primary" onClick={() => {
            resto.current = SEGUNDOS; setQueda(SEGUNDOS); setPausa(false); setAgotado(false); setFase("frase");
          }}>{t(N.ver)}</button>
        </>
      )}
      {fase === "frase" && (
        <>
          <div className="kp-nr-top">
            <span className="kp-nr-reloj" role="timer">{queda}</span>
            <button type="button" className="kp-link" onClick={() => setPausa(true)}>{t(W.pausa)}</button>
          </div>
          <div className="kp-q" style={{ marginTop: 0 }}>
            <div className="lead">{t(N.lee)}</div>
            <div className="kp-nr-voz">{t(VOCES[voz])}</div>
            <div className="big" style={{ fontSize: "clamp(26px,7.4vw,38px)" }}>{t(FRASES[frase])}</div>
            <p className="kp-hint">{t(N.mira)}</p>
          </div>
          <div className="kp-actions" style={{ paddingTop: 0 }}>
            <button type="button" className="kp-primary" onClick={() => { vibrar(60); setFase("quien"); }}>{t(N.reido)}</button>
            <button type="button" className="kp-outline" onClick={nuevaFrase}>{t(N.otra)}</button>
          </div>
          {pausa && (
            <div className="kp-res"><div>
              <h2>{t(W.pausado)}</h2>
              <div className="kp-row" style={{ marginTop: 22 }}><button type="button" className="kp-primary kp-light" onClick={() => setPausa(false)}>{t(W.seguir)}</button></div>
            </div></div>
          )}
        </>
      )}
      {fase === "quien" && (
        <>
          <div className="kp-q">{agotado && <div className="lead">{t(N.tiempo)}</div>}<div className="big">{t(N.quien)}</div></div>
          <div className="kp-actions" style={{ paddingTop: 0 }}>
            <button type="button" className="kp-primary" onClick={() => anotar("lector")}>{t(N.lector)}</button>
            <button type="button" className="kp-primary" onClick={() => anotar("mesa")}>{t(N.mesa)}</button>
            {agotado && <button type="button" className="kp-outline" onClick={() => anotar("nadie")}>{t(N.nadie)}</button>}
          </div>
        </>
      )}
    </section>
  );
}
