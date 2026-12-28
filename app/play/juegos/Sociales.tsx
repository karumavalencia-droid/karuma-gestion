"use client";

// Juegos sociales de KARUMA PLAY: un solo móvil para toda la mesa.
import { useCallback, useEffect, useRef, useState } from "react";
import { MODOS, PREGUNTAS, TEMAS_IMPOSTOR, TRIVIA, UI, type ModoProbable, type Tri } from "../content";
import { Cabecera, CuentaAtras, Marca, Pasos, sacarSinRepetir, vibrar, type JuegoProps } from "../comun";

const RONDAS = 10;
/** «¿Quién es más probable?» lleva defensa hablada: 5 preguntas caben en 3 minutos. */
const RONDAS_PROBABLE = 5;

// ── 1. ¿Quién es más probable? ──────────────────────────────────────────────
export function Probable({ t, idiomas, modo: modoProp, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  const modoInicial = modoProp as ModoProbable | undefined;
  const [modo, setModo] = useState<ModoProbable>(modoInicial ?? "amigos");
  const [adultos, setAdultos] = useState(false);
  // Con modo elegido desde la portada se empieza directamente (salvo el +18).
  const [eligiendo, setEligiendo] = useState(!modoInicial || modoInicial === "picante");
  const [orden, setOrden] = useState<number[]>(() => sacarSinRepetir(`probable-${modoInicial ?? "amigos"}`, PREGUNTAS[modoInicial ?? "amigos"].length, RONDAS_PROBABLE));
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);

  useEffect(() => { if (!eligiendo) onInicio(modo); }, [eligiendo, modo, onInicio]);

  if (eligiendo) {
    const bloqueado = modo === "picante" && !adultos;
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <h2 style={{ fontSize: "clamp(30px,9vw,42px)", marginTop: 20 }}>{t(UI.g1)}</h2>
        <div className="kp-modes">
          {(Object.keys(MODOS) as ModoProbable[]).map((m) => (
            <button key={m} type="button" className="kp-mode" aria-pressed={m === modo} onClick={() => setModo(m)}>
              <i style={{ background: MODOS[m].color }} />
              <strong style={{ fontWeight: 400 }}>{t(MODOS[m].nombre)}</strong>
              <span>{t(MODOS[m].desc)}</span>
            </button>
          ))}
        </div>
        {bloqueado && (
          <div className="kp-box">
            {t(UI.ageQ)}
            <div className="kp-row">
              <button type="button" className="kp-primary" onClick={() => setAdultos(true)}>{t(UI.ageYes)}</button>
              <button type="button" className="kp-outline" onClick={() => setModo("amigos")}>{t(UI.ageNo)}</button>
            </div>
          </div>
        )}
        <div className="kp-actions">
          <button type="button" className="kp-primary" disabled={bloqueado}
            onClick={() => { setOrden(sacarSinRepetir(`probable-${modo}`, PREGUNTAS[modo].length, RONDAS_PROBABLE)); setI(0); setVisto(false); setEligiendo(false); }}>
            {t(UI.start)} · {RONDAS_PROBABLE}
          </button>
        </div>
      </section>
    );
  }

  const total = orden.length;
  const q = PREGUNTAS[modo][orden[i]];
  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
      <Pasos i={i} total={total} />
      <div className="kp-chip">{t(UI.modo)}: {t(MODOS[modo].nombre)} <button type="button" onClick={() => setEligiendo(true)}>{t(UI.cambiar)}</button></div>
      <div className="kp-q">
        <div className="lead">{t(modo === "pareja" ? UI.leadPareja : UI.lead)}</div>
        <div className="big">{t(q)}</div>
        {visto && <p className="kp-hint">{t(UI.after)}</p>}
      </div>
      {!visto ? (
        <button type="button" className="kp-primary" onClick={() => setContando(true)}>{t(UI.point)}</button>
      ) : (
        <button type="button" className="kp-outline" onClick={() => {
          onRonda(i + 1);
          if (i >= total - 1) { onCompletada(); onFinal(); } else { setI(i + 1); setVisto(false); }
        }}>
          {t(UI.next)}
        </button>
      )}
      {contando && <CuentaAtras final={t(UI.go)} onFin={terminarCuenta} />}
    </section>
  );
}

// ── 2. El Impostor (un solo móvil que se pasa) ─────────────────────────────
export function Impostor({ t, idiomas, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  const [jugadores, setJugadores] = useState(4);
  const [tema, setTema] = useState("comida");
  const [partida, setPartida] = useState<{ palabra: Tri; impostor: number; empieza: number } | null>(null);
  const [turno, setTurno] = useState(0);
  const [mirando, setMirando] = useState(false);
  const [desvelado, setDesvelado] = useState(false);

  if (!partida) {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <h2 style={{ fontSize: "clamp(30px,9vw,42px)", marginTop: 20 }}>{t(UI.g2)}</h2>
        <p className="kp-muted">{t(UI.g2d)}</p>
        <div className="kp-label">{t(UI.players)}</div>
        <div className="kp-stepper">
          <button type="button" aria-label="−" onClick={() => setJugadores(Math.max(3, jugadores - 1))}>−</button>
          <strong>{jugadores}</strong>
          <button type="button" aria-label="+" onClick={() => setJugadores(Math.min(10, jugadores + 1))}>+</button>
        </div>
        <div className="kp-label">{t(UI.theme)}</div>
        <div className="kp-chips">
          {Object.entries(TEMAS_IMPOSTOR).map(([k, v]) => (
            <button key={k} type="button" aria-pressed={k === tema} onClick={() => setTema(k)}>{t(v.nombre)}</button>
          ))}
        </div>
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => {
            const lista = TEMAS_IMPOSTOR[tema].palabras;
            setPartida({
              palabra: lista[Math.floor(Math.random() * lista.length)],
              impostor: Math.floor(Math.random() * jugadores),
              empieza: Math.floor(Math.random() * jugadores),
            });
            setTurno(0); setMirando(false); setDesvelado(false);
            onInicio(tema);
          }}>{t(UI.start)}</button>
        </div>
      </section>
    );
  }

  if (turno < jugadores) {
    const esImpostor = turno === partida.impostor;
    const soltar = () => setMirando(false);
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <Pasos i={turno} total={jugadores} />
        <p className="kp-muted" style={{ marginTop: 18, marginBottom: 0 }}>{t(UI.passTo)}</p>
        <h2 style={{ fontSize: 60 }}>{turno + 1}</h2>
        <button
          type="button"
          className={`kp-hold${mirando ? (esImpostor ? " imp" : " on") : ""}`}
          onPointerDown={() => setMirando(true)}
          onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") setMirando(true); }}
          onKeyUp={soltar}
        >
          {!mirando ? (
            <span>{t(UI.reveal)}</span>
          ) : esImpostor ? (
            <span><span className="big">{t(UI.youImp)}</span><br />{t(UI.impHint)} {t(TEMAS_IMPOSTOR[tema].nombre)}</span>
          ) : (
            <span><span className="kp-small" style={{ color: "inherit" }}>{t(UI.yourWord)}</span><br /><span className="big">{t(partida.palabra)}</span></span>
          )}
        </button>
        <button type="button" className="kp-outline" onClick={() => { setMirando(false); setTurno(turno + 1); }}>{t(UI.hidePass)}</button>
      </section>
    );
  }

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
      <div className="kp-q">
        {!desvelado ? (
          <>
            <div className="lead">{t(UI.describe)}</div>
            <div className="big" style={{ fontSize: 76 }}>{partida.empieza + 1}</div>
            <p className="kp-hint">{t(UI.describe2)}</p>
          </>
        ) : (
          <>
            <div className="lead">{t(UI.impWas)}</div>
            <div className="big" style={{ fontSize: 76, color: "var(--no)" }}>{partida.impostor + 1}</div>
            <p className="kp-hint">{t(UI.wordWas)}: <strong style={{ color: "var(--ink)" }}>{t(partida.palabra)}</strong></p>
          </>
        )}
      </div>
      {!desvelado ? (
        <button type="button" className="kp-primary" onClick={() => { setDesvelado(true); vibrar([80, 60, 200]); onRonda(1); onCompletada(); }}>{t(UI.showImp)}</button>
      ) : (
        <div className="kp-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="kp-primary" onClick={() => setPartida(null)}>{t(UI.again)}</button>
          <button type="button" className="kp-outline" onClick={onFinal}>{t(UI.endT)}</button>
        </div>
      )}
    </section>
  );
}

// ── 3. ¿Verdad o mito? ──────────────────────────────────────────────────────
export function Trivia({ t, idiomas, onInicio, onRonda, onCompletada, onFinal, onSalir }: JuegoProps) {
  const [orden] = useState(() => sacarSinRepetir("trivia", TRIVIA.length, RONDAS));
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);
  useEffect(() => { onInicio(); }, [onInicio]);
  const item = TRIVIA[orden[i]];
  const total = orden.length;

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
      <Pasos i={i} total={total} />
      <div className="kp-q">
        <div className="lead">{t(UI.g3)}</div>
        <div className="big">{t(item.frase)}</div>
        {visto && (
          <>
            <div className={`kp-verdict ${item.verdad ? "t" : "f"}`}>{t(item.verdad ? UI.truth : UI.myth)}</div>
            <p className="kp-hint" style={{ marginTop: 6 }}>{t(item.porque)}</p>
          </>
        )}
      </div>
      {!visto ? (
        <button type="button" className="kp-primary" onClick={() => setContando(true)}>{t(UI.vote)}</button>
      ) : (
        <button type="button" className="kp-outline" onClick={() => {
          onRonda(i + 1);
          if (i >= total - 1) { onCompletada(); onFinal(); } else { setI(i + 1); setVisto(false); }
        }}>
          {t(UI.next)}
        </button>
      )}
      {contando && <CuentaAtras final="👍 / 👎" onFin={terminarCuenta} />}
    </section>
  );
}

// ── 4. ¿Quién paga la ronda? ────────────────────────────────────────────────
const COLORES = ["#f3d9cf", "#c9a27e", "#8fb894", "#8fb3d9", "#e59a8f", "#c4a6d9", "#ffffff", "#e8b56a", "#7fc4bb", "#d9cf7f"];

export function Ronda({ t, onInicio, onRonda, onCompletada, onSalir }: JuegoProps) {
  const campo = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("");
  const [hecho, setHecho] = useState(false);
  const [ronda, setRonda] = useState(0);
  const [tactil, setTactil] = useState(true);

  useEffect(() => { setTactil("ontouchstart" in window); }, []);
  useEffect(() => { onInicio(); }, [ronda, onInicio]);

  useEffect(() => {
    const el = campo.current;
    if (!el) return;
    const dedos = new Map<number, HTMLDivElement>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let terminado = false;
    el.innerHTML = "";
    setHecho(false);
    setMsg("");

    const elegir = () => {
      const ids = [...dedos.keys()];
      if (ids.length < 2) return;
      terminado = true;
      const g = ids[Math.floor(Math.random() * ids.length)];
      dedos.forEach((d, id) => d.classList.add(id === g ? "win" : "lose"));
      setMsg(t(UI.rWin));
      setHecho(true);
      vibrar([80, 60, 200]);
      onRonda(1);
      onCompletada();
    };
    const armar = () => {
      clearTimeout(timer);
      if (terminado) return;
      setMsg(dedos.size >= 2 ? t(UI.rWait) : dedos.size === 1 ? t(UI.rMore) : "");
      if (dedos.size >= 2) timer = setTimeout(elegir, 2600);
    };
    const down = (e: TouchEvent) => {
      e.preventDefault();
      if (terminado) return;
      for (const p of Array.from(e.changedTouches)) {
        if (dedos.size >= 10) break;
        const d = document.createElement("div");
        const c = COLORES[dedos.size % COLORES.length];
        d.className = "kp-f";
        d.style.borderColor = c;
        d.style.background = `${c}33`;
        d.style.left = `${p.clientX}px`;
        d.style.top = `${p.clientY}px`;
        el.appendChild(d);
        dedos.set(p.identifier, d);
      }
      armar();
    };
    const move = (e: TouchEvent) => {
      e.preventDefault();
      for (const p of Array.from(e.changedTouches)) {
        const d = dedos.get(p.identifier);
        if (d) { d.style.left = `${p.clientX}px`; d.style.top = `${p.clientY}px`; }
      }
    };
    const up = (e: TouchEvent) => {
      if (terminado) return;
      for (const p of Array.from(e.changedTouches)) {
        dedos.get(p.identifier)?.remove();
        dedos.delete(p.identifier);
      }
      armar();
    };
    el.addEventListener("touchstart", down, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", up);
    el.addEventListener("touchcancel", up);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("touchstart", down);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", up);
      el.removeEventListener("touchcancel", up);
    };
  }, [ronda, t, onRonda, onCompletada]);

  return (
    <div className="kp-ronda">
      <div className="head">
        <div className="kp-top"><Marca /><button type="button" className="kp-link" onClick={onSalir}>← {t(UI.home)}</button></div>
        <h2 style={{ fontSize: "clamp(28px,8vw,40px)", marginTop: 16, color: "#fff" }}>{t(UI.g4)}</h2>
        <p style={{ margin: "8px 0 0", color: "#d9cbc7" }}>{hecho ? t(UI.rSub) : t(UI.rHint)}</p>
      </div>
      <div className="field" ref={campo} />
      <div className="msg">
        <div className="serif">{tactil ? msg : t(UI.rNoTouch)}</div>
        {hecho && <button type="button" className="kp-primary" onClick={() => setRonda(ronda + 1)}>{t(UI.again)}</button>}
      </div>
    </div>
  );
}

