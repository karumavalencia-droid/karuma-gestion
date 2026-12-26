"use client";

// Juegos de duelo para dos en un solo móvil (portados del prototipo de ChatGPT:
// chopsticks.html y clash.html). El móvil va plano en la mesa, un jugador en
// cada extremo. Sin red ni datos: todo ocurre en el dispositivo.

import { useCallback, useEffect, useRef, useState } from "react";
import { vibrar, type JuegoProps, type T } from "../comun";
import { TXT } from "./textos-duelos";
import { BotonSonido, useSonido } from "./sonido";


const ARRIBA = "#4f7a52";
const ABAJO = "#795655";
const COMIDA = ["🍣", "🍤", "🍙", "🥟", "🍥", "🍱", "🥑", "🍡"];

export function Intro({ t, idiomas, volver, titulo, desc, children }: { t: T; idiomas: React.ReactNode; volver: () => void; titulo: string; desc: string; children: React.ReactNode }) {
  return (
    <section className="kp-screen">
      <div className="kp-top">
        <button type="button" className="kp-link" onClick={volver}>← {t(["Juegos", "Games", "游戏"])}</button>
        {idiomas}
      </div>
      <h2 style={{ fontSize: "clamp(30px,9vw,42px)", marginTop: 20 }}>{titulo}</h2>
      <p className="kp-muted">{desc}</p>
      <PlanoDibujo />
      <p className="kp-small" style={{ textAlign: "center" }}>{t(TXT.plano)}</p>
      <div className="kp-actions">{children}</div>
    </section>
  );
}

function PlanoDibujo() {
  return (
    <svg viewBox="0 0 320 150" style={{ width: "100%", maxHeight: 170, marginTop: 10 }} aria-hidden="true">
      <rect x="10" y="20" width="300" height="110" rx="18" fill="#efe6e3" />
      <rect x="110" y="30" width="100" height="90" rx="14" fill="#25211f" />
      <rect x="116" y="36" width="88" height="38" rx="8" fill={ARRIBA} />
      <rect x="116" y="76" width="88" height="38" rx="8" fill={ABAJO} />
      <circle cx="60" cy="75" r="22" fill={ARRIBA} opacity=".85" />
      <circle cx="260" cy="75" r="22" fill={ABAJO} opacity=".85" />
      <path d="M84 75h20M216 75h20" stroke="#88706c" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Resultado({ t, titulo, marcador, revancha, terminar }: { t: T; titulo: string; marcador: string; revancha: () => void; terminar: () => void }) {
  return (
    <div className="kp-res">
      <div>
        <p className="kp-eyebrow" style={{ color: "#f0e6e1" }}>{marcador}</p>
        <h2>{titulo}</h2>
        <div className="kp-row" style={{ marginTop: 22 }}>
          <button type="button" className="kp-primary kp-light" onClick={revancha}>{t(TXT.revancha)}</button>
          <button type="button" className="kp-outline kp-light-o" onClick={terminar}>{t(TXT.terminar)}</button>
        </div>
      </div>
    </div>
  );
}

// ── Duelo de palillos (20 s, mitad de pantalla para cada jugador) ───────────
type Pieza = { x: number; y: number; chile: boolean; emoji: string };

export function Palillos({ t, idiomas, onInicio, onCompletada, onFinal, onSalir }: JuegoProps) {
  const { activo, alternar, sonar } = useSonido();
  const [fase, setFase] = useState<"intro" | "juego" | "fin">("intro");
  const [marcador, setMarcador] = useState<[number, number]>([0, 0]);
  const [partida, setPartida] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (fase !== "juego") return;
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    onInicio();

    // Mundo lógico de 360 de ancho; el alto se adapta a la pantalla (mín. 420)
    // para aprovechar los móviles alargados. Escala uniforme y centrada.
    const W = 360, DURACION = 20;
    let H = 420;
    let escala = 1, ox = 0, oy = 0, raf = 0, sec = 0, ultimo = performance.now(), proximo = 0, acabado = false;
    let piezas: Pieza[] = [];
    let fx: { x: number; y: number; v: number; t: number }[] = [];
    const s: [number, number] = [0, 0];

    const medir = () => {
      const r = c.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      H = Math.max(420, Math.round((W * r.height) / r.width));
      escala = Math.min(r.width / W, r.height / H);
      ox = (r.width - W * escala) / 2;
      oy = (r.height - H * escala) / 2;
      ctx.setTransform(dpr * escala, 0, 0, dpr * escala, dpr * ox, dpr * oy);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(c);

    const caja = (x: number, y: number, w: number, h: number, color: string, r = 10) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      ctx.fill();
    };
    const texto = (str: string, x: number, y: number, z: number, color = "#fff") => {
      ctx.fillStyle = color;
      ctx.font = `bold ${z}px system-ui, sans-serif`;
      ctx.fillText(str, x, y);
    };

    const tocar = (e: PointerEvent) => {
      e.preventDefault();
      if (acabado) return;
      const r = c.getBoundingClientRect();
      const x = (e.clientX - r.left - ox) / escala;
      const y = (e.clientY - r.top - oy) / escala;
      const i = piezas.findIndex((p) => Math.hypot(x - p.x, y - p.y) < 39);
      if (i < 0) return;
      const p = piezas.splice(i, 1)[0];
      const jugador = p.y < H / 2 ? 1 : 0;
      const v = p.chile ? -1 : 1;
      s[jugador] = Math.max(0, s[jugador] + v);
      fx.push({ x: p.x, y: p.y, v, t: sec });
      vibrar(p.chile ? 120 : 20);
      sonar(p.chile ? "chile" : "toque");
    };
    c.addEventListener("pointerdown", tocar);

    const frame = (ahora: number) => {
      const dt = Math.min(0.08, (ahora - ultimo) / 1000);
      ultimo = ahora;
      sec += dt;
      ctx.clearRect(-ox / escala, -oy / escala, c.width, c.height);
      const queda = Math.ceil(DURACION - sec);
      if (queda <= 0) {
        acabado = true;
        setMarcador([s[0], s[1]]);
        onCompletada({ puntos: [s[0], s[1]], ganador: s[0] === s[1] ? "empate" : s[0] > s[1] ? "abajo" : "arriba" });
        setFase("fin");
        vibrar([80, 60, 200]);
        sonar("victoria");
        return;
      }
      caja(0, 0, W, H / 2 - 4, ARRIBA, 18);
      caja(0, H / 2 + 4, W, H / 2 - 4, ABAJO, 18);
      // Marcadores: el de arriba, girado para el jugador de enfrente.
      ctx.save();
      ctx.translate(W / 2, 24);
      ctx.rotate(Math.PI);
      texto(`${s[1]}  ·  ${queda}s`, 0, 0, 22);
      ctx.restore();
      texto(`${s[0]}  ·  ${queda}s`, W / 2, H - 24, 22);

      if (sec >= proximo) {
        proximo = sec + Math.max(0.52, 1.05 - sec * 0.027);
        piezas = [];
        // Una columna al azar siempre es sushi; cambia cada vez para que nadie juegue sobre seguro.
        const segura = Math.floor(Math.random() * 3);
        for (let j = 0; j < 3; j++) {
          const x = 64 + j * 116, y = 69 + Math.floor(Math.random() * Math.max(40, H / 2 - 69 - 60));
          const chile = j !== segura && Math.random() < 0.4;
          const emoji = COMIDA[Math.floor(Math.random() * COMIDA.length)];
          // Pieza espejo para que los dos tengan lo mismo.
          piezas.push({ x, y, chile, emoji }, { x: W - x, y: H - y, chile, emoji });
        }
      }
      for (const p of piezas) {
        caja(p.x - 35, p.y - 35, 70, 70, "#fbf8f6", 35);
        texto(p.chile ? "🌶️" : p.emoji, p.x, p.y + 2, 42);
      }
      fx = fx.filter((f) => sec - f.t < 0.55);
      for (const f of fx) texto(f.v > 0 ? "+1" : "−1", f.x, f.y - 65 * (sec - f.t), 28, f.v > 0 ? "#d8f5d0" : "#ffd2c4");
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      c.removeEventListener("pointerdown", tocar);
    };
  }, [fase, partida, onInicio, onCompletada, sonar]);

  if (fase === "intro") {
    return (
      <Intro t={t} idiomas={idiomas} volver={onSalir} titulo={t(TXT.palillos)} desc={t(TXT.palillosD)}>
        <button type="button" className="kp-primary" onClick={() => setFase("juego")}>{t(TXT.jugar)}</button>
      </Intro>
    );
  }

  const [a, b] = marcador;
  return (
    <div className="kp-arena">
      <canvas ref={canvas} className="kp-canvas" />
      <button type="button" className="kp-arena-x" onClick={onSalir}>{t(TXT.salir)}</button>
      <BotonSonido activo={activo} alternar={alternar} className="kp-sound-arena" />
      {fase === "fin" && (
        <Resultado
          t={t}
          marcador={`${b} : ${a}`}
          titulo={a === b ? t(TXT.empate) : a > b ? t(TXT.ganaAbajo) : t(TXT.ganaArriba)}
          revancha={() => { setPartida((n) => n + 1); setFase("juego"); }}
          terminar={onFinal}
        />
      )}
    </div>
  );
}

// ── Duelo de sushi (reflejos, a 5 puntos, contra otro o contra el móvil) ────
type Estado = "off" | "listos" | "espera" | "sushi" | "bomba" | "pausa" | "fin" | "oculto";

export function Duelo({ t, idiomas, modo, onInicio, onCompletada, onFinal, onSalir }: JuegoProps) {
  const { activo, alternar, sonar } = useSonido();
  const [solo, setSolo] = useState<boolean | null>(modo === "cpu" ? true : modo === "dos" ? false : null);
  const [puntos, setPuntos] = useState<[number, number]>([0, 0]);
  const [pieza, setPieza] = useState<{ icono: string; msg: string; n: number }>({ icono: "", msg: "", n: 0 });
  const [ganador, setGanador] = useState<0 | 1 | null>(null);
  const [destello, setDestello] = useState<0 | 1 | null>(null);
  const estado = useRef<Estado>("off");
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cuando = useRef(0);
  const ronda = useRef(0);
  const pts = useRef<[number, number]>([0, 0]);
  const soloRef = useRef(false);

  const luego = (fn: () => void, ms: number) => { clearTimeout(reloj.current); reloj.current = setTimeout(fn, ms); };
  const mostrar = useCallback((icono: string, msg: string) => setPieza((p) => ({ icono, msg, n: p.n + 1 })), []);

  const golpe = useCallback((i: 0 | 1) => {
    const e = estado.current;
    if (e !== "espera" && e !== "sushi" && e !== "bomba") return;
    clearTimeout(reloj.current);
    const ok = e === "sushi";
    const w: 0 | 1 = ok ? i : (i === 0 ? 1 : 0);
    const porque = ok ? `${Math.round(performance.now() - cuando.current)} ms` : e === "bomba" ? "💥" : t(TXT.pronto);
    estado.current = "pausa";
    pts.current = [pts.current[0] + (w === 0 ? 1 : 0), pts.current[1] + (w === 1 ? 1 : 0)] as [number, number];
    ronda.current += 1;
    setPuntos(pts.current);
    setDestello(w);
    vibrar(ok ? 30 : 150);
    sonar(ok ? "punto" : "fallo");
    mostrar(w ? "🟢" : "🟤", `${porque}  +1`);
    if (pts.current[w] >= 5) {
      estado.current = "fin";
      onCompletada({ puntos: [pts.current[0], pts.current[1]], ganador: soloRef.current ? (w === 0 ? "abajo" : "cpu") : w === 0 ? "abajo" : "arriba" });
      luego(() => { setGanador(w); sonar("victoria"); }, 700);
    } else {
      luego(() => esperar(), 1100);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mostrar, t, onCompletada, sonar]);

  const esperar = useCallback(() => {
    estado.current = "espera";
    setDestello(null);
    mostrar("•••", t(TXT.espera));
    luego(() => {
      if (ronda.current > 0 && Math.random() < 0.32) {
        estado.current = "bomba";
        mostrar("💣", "✕");
        sonar("bomba");
        luego(() => esperar(), 950);
      } else {
        estado.current = "sushi";
        mostrar("🍣", "⚡");
        sonar("sushi");
        cuando.current = performance.now();
        if (soloRef.current) luego(() => golpe(1), Math.max(360, 680 - ronda.current * 44) + Math.random() * 180);
      }
    }, 650 + Math.random() * 1450);
  }, [golpe, mostrar, t, sonar]);

  const empezar = (cpu: boolean) => {
    soloRef.current = cpu;
    setSolo(cpu);
    pts.current = [0, 0];
    ronda.current = 0;
    setPuntos([0, 0]);
    setGanador(null);
    setDestello(null);
    estado.current = "listos";
    mostrar("⚔️", cpu ? t(TXT.tuRojo) : t(TXT.listos));
    luego(() => esperar(), 1600);
    onInicio(cpu ? "cpu" : "dos");
  };

  // Al salir de la app se pausa; al volver se reanuda con "Listos".
  useEffect(() => {
    const vis = () => {
      if (document.hidden && ["listos", "espera", "sushi", "bomba", "pausa"].includes(estado.current)) {
        clearTimeout(reloj.current);
        estado.current = "oculto";
      } else if (!document.hidden && estado.current === "oculto") {
        estado.current = "listos";
        mostrar("⚔️", t(TXT.listos));
        luego(() => esperar(), 1200);
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => { document.removeEventListener("visibilitychange", vis); clearTimeout(reloj.current); };
  }, [esperar, mostrar, t]);

  // Con modo elegido en la portada, empieza sola (sin pantalla de reglas).
  useEffect(() => {
    if (modo === "dos" || modo === "cpu") empezar(modo === "cpu");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (solo === null) {
    return (
      <Intro t={t} idiomas={idiomas} volver={onSalir} titulo={t(TXT.duelo)} desc={t(TXT.dueloD)}>
        <button type="button" className="kp-primary" onClick={() => empezar(false)}>{t(TXT.dosJug)}</button>
        <button type="button" className="kp-outline" onClick={() => empezar(true)}>{t(TXT.vsCpu)}</button>
      </Intro>
    );
  }

  const pad = (i: 0 | 1) => (
    <button
      type="button"
      className={`kp-pad${destello === i ? " won" : ""}${i === 1 && !solo ? " girado" : ""}`}
      style={{ background: i ? ARRIBA : ABAJO }}
      onPointerDown={(e) => { e.preventDefault(); if (!solo || i === 0) golpe(i); }}
      aria-label={i ? "Jugador de arriba" : "Jugador de abajo"}
    >
      <b>{puntos[i]}</b>
      <span>{puntos[i] >= 5 ? "🏆" : i && solo ? "CPU" : t(TXT.tocaAqui)}</span>
    </button>
  );

  return (
    <div className="kp-duelo">
      {pad(1)}
      <div className="mid">
        <button type="button" className="kp-arena-x" onClick={() => { clearTimeout(reloj.current); estado.current = "off"; onSalir(); }}>{t(TXT.salir)}</button>
        <BotonSonido activo={activo} alternar={alternar} className="kp-sound-mid" />
        <div key={pieza.n} className="pieza">{pieza.icono}</div>
        <div className="msg" aria-live="polite">{pieza.msg}</div>
      </div>
      {pad(0)}
      {ganador !== null && (
        <Resultado
          t={t}
          marcador={`${puntos[1]} : ${puntos[0]}`}
          titulo={solo ? (ganador === 0 ? t(TXT.ganasTu) : t(TXT.ganaMovil)) : ganador === 0 ? t(TXT.ganaAbajo) : t(TXT.ganaArriba)}
          revancha={() => empezar(!!solo)}
          terminar={() => { estado.current = "off"; onFinal(); }}
        />
      )}
    </div>
  );
}
