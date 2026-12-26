"use client";

// ¡Wasabi!: respuestas por turnos con una bola de wasabi que explota en un
// momento al azar. El móvil se queda plano en el centro; el tema se ve por los
// dos lados. Sin red ni datos: todo ocurre en el dispositivo.

import { useCallback, useEffect, useRef, useState } from "react";
import { Cabecera, sacarSinRepetir, usePantallaEncendida, vibrar, type JuegoProps } from "../comun";
import { BotonSonido, useSonido } from "./sonido";
import { TEMAS_WASABI, TXT_WASABI as W } from "./textos-wasabi";

const RONDAS = 3;
const MIN_S = 20;
const MAX_S = 40;
/** Evita que un toque doble cuente como dos turnos. */
const REBOTE_MS = 350;

/** Mezcla de verde wasabi a rojo según el calor (0–1). */
function colorCalor(k: number): string {
  const a = [143, 184, 90], b = [217, 54, 38];
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(",")})`;
}

function Bola({ calor, boom }: { calor: number; boom: boolean }) {
  const c = colorCalor(calor);
  const boca = boom ? 15 : 3 + calor * 9;
  return (
    <svg viewBox="0 0 200 200" className="kp-wasabi-bola" aria-hidden="true">
      <path d="M100 18 C116 34 150 34 164 62 C190 84 188 142 160 164 C136 186 64 186 40 164 C12 142 10 84 36 62 C50 34 84 34 100 18Z" fill={c} />
      <path d="M52 76 Q66 52 92 48" stroke="#fff" strokeOpacity=".45" strokeWidth="9" fill="none" strokeLinecap="round" />
      <circle cx="74" cy="104" r={9 + calor * 5} fill="#fff" /><circle cx="126" cy="104" r={9 + calor * 5} fill="#fff" />
      <circle cx="74" cy="104" r="5" fill="#25211f" /><circle cx="126" cy="104" r="5" fill="#25211f" />
      <path d={`M60 ${88 - calor * 4} L86 ${86 + calor * 8} M140 ${88 - calor * 4} L114 ${86 + calor * 8}`} stroke="#25211f" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="100" cy="138" rx={14 + calor * 4} ry={boca} fill="#25211f" />
    </svg>
  );
}

export function Wasabi({ t, idiomas, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  const { activo, alternar, sonar } = useSonido();
  const [fase, setFase] = useState<"reglas" | "juego" | "boom" | "fin">("reglas");
  const [ronda, setRonda] = useState(1);
  const [temas, setTemas] = useState<number[]>([]);
  const [respuestas, setRespuestas] = useState<number[]>([]);
  const [n, setN] = useState(0);
  const [calor, setCalor] = useState(0);
  const [pausa, setPausa] = useState(false);
  const pasado = useRef(0);
  const limite = useRef(MAX_S);
  const ultimoToque = useRef(0);
  const toques = useRef(0);
  usePantallaEncendida(fase === "juego" || fase === "boom");

  const preparar = useCallback(() => {
    pasado.current = 0;
    limite.current = MIN_S + Math.random() * (MAX_S - MIN_S);
    toques.current = 0;
    ultimoToque.current = 0;
    setN(0); setCalor(0); setPausa(false); setFase("juego");
  }, []);

  const empezar = () => {
    setTemas(sacarSinRepetir("wasabi", TEMAS_WASABI.length, RONDAS));
    setRonda(1); setRespuestas([]);
    onInicio();
    preparar();
  };

  useEffect(() => {
    if (fase !== "juego" || pausa) return;
    let ultimo = performance.now();
    let latido = 0;
    const id = setInterval(() => {
      const ahora = performance.now();
      const dt = Math.min(0.3, (ahora - ultimo) / 1000);
      ultimo = ahora;
      pasado.current += dt;
      // El color sigue el tiempo máximo, no el real: no delata cuándo explota.
      const k = Math.min(1, pasado.current / MAX_S);
      setCalor(k);
      latido -= dt;
      if (latido <= 0) { latido = 1 - k * 0.7; sonar("cuenta"); }
      if (pasado.current >= limite.current) {
        clearInterval(id);
        vibrar([120, 60, 300]);
        sonar("bomba");
        setRespuestas((r) => [...r, toques.current]);
        setFase("boom");
        onRonda(ronda);
        if (ronda >= RONDAS) onCompletada();
      }
    }, 100);
    return () => clearInterval(id);
  }, [fase, pausa, ronda, sonar, onRonda, onCompletada]);

  // Pantalla bloqueada o cambio de aplicación: queda en pausa hasta «Seguir».
  useEffect(() => {
    if (fase !== "juego") return;
    const vis = () => { if (document.hidden) setPausa(true); };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [fase]);

  if (fase === "reglas") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <h2 style={{ fontSize: "clamp(34px,10vw,46px)", marginTop: 20 }}>{t(W.nombre)}</h2>
        <p style={{ fontSize: 18, margin: "14px 0 0" }}>{t(W.desc)}</p>
        <div className="kp-wasabi-intro"><Bola calor={0.25} boom={false} /></div>
        <p className="kp-small" style={{ textAlign: "center" }}>{t(W.regla)}</p>
        <div className="kp-actions"><button type="button" className="kp-primary" onClick={empezar}>{t(W.empezar)}</button></div>
      </section>
    );
  }

  if (fase === "fin") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <div className="kp-q" style={{ textAlign: "center" }}>
          <div className="lead">{t(W.record)}</div>
          <div className="big" style={{ fontSize: 96 }}>{Math.max(0, ...respuestas)}</div>
          <p className="kp-hint" style={{ marginTop: 4 }}>{t(W.respuestas)}</p>
        </div>
        <div className="kp-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="kp-primary" onClick={empezar}>{t(["Revancha", "Rematch", "再来一局"])}</button>
          <button type="button" className="kp-outline" onClick={onFinal}>{t(["Terminar", "Finish", "结束"])}</button>
        </div>
      </section>
    );
  }

  const tema = t(TEMAS_WASABI[temas[ronda - 1]]);

  if (fase === "boom") {
    return (
      <div className="kp-wasabi boom">
        <div className="kp-wasabi-boom">
          <Bola calor={1} boom />
          <h2>{t(W.boom)}</h2>
          <p>{t(W.cara)}</p>
          <p className="kp-wasabi-n">{respuestas[ronda - 1]} {t(W.respuestas)}</p>
          <button type="button" className="kp-primary kp-light" onClick={() => {
            if (ronda >= RONDAS) setFase("fin");
            else { setRonda(ronda + 1); preparar(); }
          }}>{ronda >= RONDAS ? t(W.resultado) : t(W.otraRonda)}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="kp-wasabi" style={{ background: `color-mix(in srgb, #25211f ${Math.round(100 - calor * 45)}%, #b3443a)` }}>
      <button type="button" className="kp-wasabi-zona" aria-label={t(W.toca)}
        onPointerDown={(e) => {
          e.preventDefault();
          if (pausa || e.timeStamp - ultimoToque.current < REBOTE_MS) return;
          ultimoToque.current = e.timeStamp;
          toques.current += 1;
          setN(toques.current);
          vibrar(25);
          sonar("toque");
        }}>
        <span className="kp-wasabi-tema girado" aria-hidden="true">{tema}<small>{t(W.toca)}</small></span>
        <span className="kp-wasabi-centro">
          <span key={n} className="kp-wasabi-golpe">
            <span className="kp-wasabi-tiembla" style={{ animationDuration: `${0.5 - calor * 0.38}s` }}><Bola calor={calor} boom={false} /></span>
          </span>
        </span>
        <span className="kp-wasabi-tema">{tema}<small>{t(W.toca)}</small></span>
      </button>
      <div className="kp-wasabi-barra">
        <button type="button" onClick={onSalir}>{t(["Salir", "Quit", "退出"])}</button>
        <span>{ronda}/{RONDAS}</span>
        <button type="button" onClick={() => setPausa(true)}>{t(W.pausa)}</button>
      </div>
      <BotonSonido activo={activo} alternar={alternar} className="kp-sound-wasabi" />
      {pausa && (
        <div className="kp-res"><div>
          <h2>{t(W.pausado)}</h2>
          <div className="kp-row" style={{ marginTop: 22 }}><button type="button" className="kp-primary kp-light" onClick={() => setPausa(false)}>{t(W.seguir)}</button></div>
        </div></div>
      )}
    </div>
  );
}
