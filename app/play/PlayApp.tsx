"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CLUB_VENTAJAS, ERRORES, INSTAGRAM, LANGS, LI, MESES, MODOS, PREGUNTAS, RESPONSABLE,
  TEMAS_IMPOSTOR, TRIVIA, UI, type Lang, type ModoProbable, type Tri,
} from "./content";

type Juego = "probable" | "impostor" | "trivia" | "ronda";
type Pantalla = "home" | Juego | "fin" | "club";

const RONDAS = 10;
const LANG_KEY = "kp-lang";
const CLUB_KEY = "kp-club";

function barajar<T>(a: T[]): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
function vibrar(p: number | number[]) {
  try { navigator.vibrate?.(p); } catch { /* sin vibración */ }
}
function leer(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function guardar(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* modo privado */ }
}

export default function PlayApp({ mesa }: { mesa: number | null }) {
  const [lang, setLang] = useState<Lang>("es");
  const [pantalla, setPantalla] = useState<Pantalla>("home");
  const [ultimo, setUltimo] = useState<Juego>("probable");
  const [socio, setSocio] = useState(false);

  useEffect(() => {
    const l = leer(LANG_KEY) as Lang | null;
    if (l && LANGS.includes(l)) setLang(l);
    else if (navigator.language?.startsWith("en")) setLang("en");
    else if (navigator.language?.startsWith("zh")) setLang("zh");
    setSocio(leer(CLUB_KEY) === "1");
  }, []);

  const t = useCallback((v: Tri) => v[LI[lang]], [lang]);
  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo(0, 0); };
  const jugar = (j: Juego) => { setUltimo(j); ir(j); };
  const cambiarLang = (l: Lang) => { setLang(l); guardar(LANG_KEY, l); };

  const idiomas = (
    <div className="kp-langs" role="group" aria-label="Idioma / Language">
      {LANGS.map((l) => (
        <button key={l} type="button" aria-pressed={l === lang} onClick={() => cambiarLang(l)}>
          {l === "zh" ? "中文" : l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  const p = { t, lang, ir, idiomas, mesa };

  if (pantalla === "probable") return <Probable {...p} fin={() => ir("fin")} />;
  if (pantalla === "impostor") return <Impostor {...p} fin={() => ir("fin")} />;
  if (pantalla === "trivia") return <Trivia {...p} fin={() => ir("fin")} />;
  if (pantalla === "ronda") return <Ronda {...p} />;
  if (pantalla === "club") {
    return <Club {...p} juego={ultimo} alta={() => { setSocio(true); guardar(CLUB_KEY, "1"); }} />;
  }
  if (pantalla === "fin") {
    return (
      <section className="kp-screen">
        <div className="kp-top"><div className="kp-logo">KARUMA <b>PLAY</b></div>{idiomas}</div>
        <h2 className="big" style={{ fontSize: "clamp(34px,10vw,50px)", marginTop: 28 }}>{t(UI.endT)}</h2>
        <p className="kp-muted">{t(UI.endP)}</p>
        <div className="kp-box">{t(UI.endTip)} <strong style={{ color: "var(--gold)" }}>{INSTAGRAM}</strong></div>
        {!socio && <ClubTeaser t={t} onClick={() => ir("club")} />}
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => jugar(ultimo)}>{t(UI.again)}</button>
          <button type="button" className="kp-ghost" onClick={() => ir("home")}>{t(UI.home)}</button>
        </div>
      </section>
    );
  }

  const juegos: { id: Juego; n: Tri; d: Tri; c: string; i: string }[] = [
    { id: "probable", n: UI.g1, d: UI.g1d, c: "var(--gold)", i: "?" },
    { id: "impostor", n: UI.g2, d: UI.g2d, c: "#ff9aa8", i: "!" },
    { id: "trivia", n: UI.g3, d: UI.g3d, c: "#8fd18f", i: "V" },
    { id: "ronda", n: UI.g4, d: UI.g4d, c: "#6fb7ff", i: "☝" },
  ];

  return (
    <section className="kp-screen">
      <div className="kp-top">
        <div className="kp-logo">KARUMA <b>PLAY</b>{mesa && <span className="kp-small"> · {t(UI.table)} {mesa}</span>}</div>
        {idiomas}
      </div>
      <div className="kp-hero">
        <h1>{t(UI.pick)}</h1>
        <p>{t(UI.heroSub)}</p>
        <Sushi />
      </div>
      <div className="kp-games">
        {juegos.map((g) => (
          <button key={g.id} type="button" className="kp-game" onClick={() => jugar(g.id)}>
            <span className="kp-ico" style={{ background: g.c }} aria-hidden>{g.i}</span>
            <span><strong>{t(g.n)}</strong><small>{t(g.d)}</small></span>
          </button>
        ))}
      </div>
      {socio ? (
        <p className="kp-small" style={{ textAlign: "center", marginTop: 16 }}>Club KARUMA ✓</p>
      ) : (
        <ClubTeaser t={t} onClick={() => ir("club")} />
      )}
      <p className="kp-small" style={{ textAlign: "center", marginTop: 18 }}>{t(UI.test)}</p>
    </section>
  );
}

type P = {
  t: (v: Tri) => string;
  lang: Lang;
  ir: (p: Pantalla) => void;
  idiomas: React.ReactNode;
  mesa: number | null;
};

function Cabecera({ t, ir, idiomas }: Pick<P, "t" | "ir" | "idiomas">) {
  return (
    <div className="kp-top">
      <button type="button" className="kp-link" onClick={() => ir("home")}>← {t(UI.home)}</button>
      {idiomas}
    </div>
  );
}

function Pasos({ i, total }: { i: number; total: number }) {
  return <div className="kp-steps" aria-hidden>{Array.from({ length: total }, (_, k) => <i key={k} className={k <= i ? "on" : ""} />)}</div>;
}

function ClubTeaser({ t, onClick }: { t: P["t"]; onClick: () => void }) {
  return (
    <div className="kp-club">
      <h2>{t(UI.clubT)}</h2>
      <ul>{CLUB_VENTAJAS.map((v) => <li key={v[0]}>{t(v)}</li>)}</ul>
      <p className="kp-small" style={{ margin: 0 }}>{t(UI.clubP)}</p>
      <button type="button" className="kp-gold" onClick={onClick}>{t(UI.clubBtn)}</button>
    </div>
  );
}

function Sushi() {
  return (
    <svg viewBox="0 0 240 170" aria-hidden="true">
      <ellipse cx="120" cy="150" rx="110" ry="16" fill="#b8251d" />
      <rect x="40" y="86" width="160" height="58" rx="28" fill="#fff6ea" />
      <rect x="52" y="60" width="136" height="46" rx="22" fill="#ff8a4c" />
      <path d="M62 70q20-16 40 0t40 0t40 0" stroke="#ffd2b4" strokeWidth="7" fill="none" strokeLinecap="round" />
      <rect x="112" y="60" width="18" height="84" fill="#1b1512" />
      <circle cx="86" cy="118" r="4" fill="#1b1512" /><circle cx="154" cy="118" r="4" fill="#1b1512" />
      <path d="M110 126q10 8 20 0" stroke="#1b1512" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g fill="#fff"><path d="M14 40l26 10-26 10z" /><path d="M226 30l-26 10 26 10z" /></g>
    </svg>
  );
}

function CuentaAtras({ final, onFin }: { final: string; onFin: () => void }) {
  const [k, setK] = useState(0);
  const seq = ["3", "2", "1", final];
  useEffect(() => {
    vibrar(k === 3 ? 250 : 60);
    const id = setTimeout(() => (k < 3 ? setK(k + 1) : onFin()), k < 3 ? 800 : 1400);
    return () => clearTimeout(id);
  }, [k, onFin]);
  return (
    <div className="kp-cd" aria-live="assertive">
      <div key={k} className={`big${k === 3 ? " go" : ""}`}>{seq[k]}</div>
    </div>
  );
}

// ── 1. ¿Quién es más probable? ──────────────────────────────────────────────
function Probable({ t, ir, idiomas, fin }: P & { fin: () => void }) {
  const [modo, setModo] = useState<ModoProbable>("amigos");
  const [adultos, setAdultos] = useState(false);
  const [orden, setOrden] = useState<number[] | null>(null);
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);

  if (!orden) {
    const bloqueado = modo === "picante" && !adultos;
    return (
      <section className="kp-screen">
        <Cabecera t={t} ir={ir} idiomas={idiomas} />
        <h2 className="big" style={{ fontSize: "clamp(30px,9vw,44px)", marginTop: 20 }}>{t(UI.g1)}</h2>
        <p className="kp-muted">{t(UI.g1d)}</p>
        <div className="kp-modes">
          {(Object.keys(MODOS) as ModoProbable[]).map((m) => (
            <button key={m} type="button" className="kp-mode" aria-pressed={m === modo} onClick={() => setModo(m)}>
              <i style={{ background: MODOS[m].color }} />
              <strong>{t(MODOS[m].nombre)}</strong>
              <span>{t(MODOS[m].desc)}</span>
            </button>
          ))}
        </div>
        {bloqueado && (
          <div className="kp-box">
            {t(UI.ageQ)}
            <div className="kp-row">
              <button type="button" className="kp-gold" onClick={() => setAdultos(true)}>{t(UI.ageYes)}</button>
              <button type="button" className="kp-ghost" onClick={() => setModo("amigos")}>{t(UI.ageNo)}</button>
            </div>
          </div>
        )}
        <div className="kp-actions">
          <button type="button" className="kp-primary" disabled={bloqueado}
            onClick={() => { setOrden(barajar(PREGUNTAS[modo].map((_, k) => k)).slice(0, RONDAS)); setI(0); setVisto(false); }}>
            {t(UI.start)} · {RONDAS}
          </button>
        </div>
      </section>
    );
  }

  const total = orden.length;
  const q = PREGUNTAS[modo][orden[i]];
  return (
    <section className="kp-screen">
      <Cabecera t={t} ir={ir} idiomas={idiomas} />
      <Pasos i={i} total={total} />
      <div className="kp-q">
        <div className="lead">{t(modo === "pareja" ? UI.leadPareja : UI.lead)}</div>
        <div className="big">{t(q)}</div>
        {visto && <p className="kp-hint">{t(UI.after)}</p>}
      </div>
      {!visto ? (
        <button type="button" className="kp-primary" onClick={() => setContando(true)}>{t(UI.point)}</button>
      ) : (
        <button type="button" className="kp-ghost" onClick={() => { if (i >= total - 1) fin(); else { setI(i + 1); setVisto(false); } }}>
          {t(UI.next)}
        </button>
      )}
      {contando && <CuentaAtras final={t(UI.go)} onFin={terminarCuenta} />}
    </section>
  );
}

// ── 2. El Impostor (un solo móvil que se pasa) ─────────────────────────────
function Impostor({ t, ir, idiomas, fin }: P & { fin: () => void }) {
  const [jugadores, setJugadores] = useState(4);
  const [tema, setTema] = useState("comida");
  const [partida, setPartida] = useState<{ palabra: Tri; impostor: number; empieza: number } | null>(null);
  const [turno, setTurno] = useState(0);
  const [mirando, setMirando] = useState(false);
  const [desvelado, setDesvelado] = useState(false);

  if (!partida) {
    return (
      <section className="kp-screen">
        <Cabecera t={t} ir={ir} idiomas={idiomas} />
        <h2 className="big" style={{ fontSize: "clamp(30px,9vw,44px)", marginTop: 20 }}>{t(UI.g2)}</h2>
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
          }}>{t(UI.start)}</button>
        </div>
      </section>
    );
  }

  // Reparto de palabras, jugador a jugador.
  if (turno < jugadores) {
    const esImpostor = turno === partida.impostor;
    const soltar = () => setMirando(false);
    return (
      <section className="kp-screen">
        <Cabecera t={t} ir={ir} idiomas={idiomas} />
        <Pasos i={turno} total={jugadores} />
        <p className="kp-muted" style={{ marginTop: 18 }}>{t(UI.passTo)}</p>
        <h2 className="big" style={{ fontSize: 56 }}>{turno + 1}</h2>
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
        <button type="button" className="kp-ghost" onClick={() => { setMirando(false); setTurno(turno + 1); }}>{t(UI.hidePass)}</button>
      </section>
    );
  }

  return (
    <section className="kp-screen">
      <Cabecera t={t} ir={ir} idiomas={idiomas} />
      <div className="kp-q">
        {!desvelado ? (
          <>
            <div className="lead">{t(UI.describe)}</div>
            <div className="big" style={{ fontSize: 72 }}>{partida.empieza + 1}</div>
            <p className="kp-hint">{t(UI.describe2)}</p>
          </>
        ) : (
          <>
            <div className="lead">{t(UI.impWas)}</div>
            <div className="big" style={{ fontSize: 72, color: "var(--red)" }}>{partida.impostor + 1}</div>
            <p className="kp-hint">{t(UI.wordWas)}: <strong style={{ color: "var(--ink)" }}>{t(partida.palabra)}</strong></p>
          </>
        )}
      </div>
      {!desvelado ? (
        <button type="button" className="kp-primary" onClick={() => { setDesvelado(true); vibrar([80, 60, 200]); }}>{t(UI.showImp)}</button>
      ) : (
        <div className="kp-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="kp-primary" onClick={() => setPartida(null)}>{t(UI.again)}</button>
          <button type="button" className="kp-ghost" onClick={fin}>{t(UI.endT)}</button>
        </div>
      )}
    </section>
  );
}

// ── 3. ¿Verdad o mito? ──────────────────────────────────────────────────────
function Trivia({ t, ir, idiomas, fin }: P & { fin: () => void }) {
  const [orden] = useState(() => barajar(TRIVIA.map((_, k) => k)).slice(0, RONDAS));
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);
  const item = TRIVIA[orden[i]];
  const total = orden.length;

  return (
    <section className="kp-screen">
      <Cabecera t={t} ir={ir} idiomas={idiomas} />
      <Pasos i={i} total={total} />
      <div className="kp-q">
        <div className="lead">{t(UI.g3)}</div>
        <div className="big">{t(item.frase)}</div>
        {visto && (
          <>
            <div className={`kp-verdict ${item.verdad ? "t" : "f"}`} style={{ marginTop: 18 }}>{t(item.verdad ? UI.truth : UI.myth)}</div>
            <p className="kp-hint" style={{ marginTop: 6 }}>{t(item.porque)}</p>
          </>
        )}
      </div>
      {!visto ? (
        <button type="button" className="kp-primary" onClick={() => setContando(true)}>{t(UI.vote)}</button>
      ) : (
        <button type="button" className="kp-ghost" onClick={() => { if (i >= total - 1) fin(); else { setI(i + 1); setVisto(false); } }}>
          {t(UI.next)}
        </button>
      )}
      {contando && <CuentaAtras final="👍 / 👎" onFin={terminarCuenta} />}
    </section>
  );
}

// ── 4. ¿Quién paga la ronda? ────────────────────────────────────────────────
const COLORES = ["#e0352b", "#f1b941", "#8fd18f", "#6fb7ff", "#ff9aa8", "#c79bff", "#ffffff", "#ff8a4c", "#4fd1c5", "#e6e05a"];

function Ronda({ t, ir }: P) {
  const campo = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("");
  const [hecho, setHecho] = useState(false);
  const [ronda, setRonda] = useState(0);
  const [tactil, setTactil] = useState(true);

  useEffect(() => { setTactil("ontouchstart" in window); }, []);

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
  }, [ronda, t]);

  return (
    <div className="kp-ronda">
      <div className="head">
        <div className="kp-top">
          <div className="kp-logo">KARUMA <b>PLAY</b></div>
          <button type="button" className="kp-link" onClick={() => ir("home")}>{t(UI.home)}</button>
        </div>
        <h2 className="big" style={{ fontSize: "clamp(28px,8vw,40px)", marginTop: 16 }}>{t(UI.g4)}</h2>
        <p className="kp-muted" style={{ margin: "8px 0 0" }}>{hecho ? t(UI.rSub) : t(UI.rHint)}</p>
      </div>
      <div className="field" ref={campo} />
      <div className="msg">
        <div className="big">{tactil ? msg : t(UI.rNoTouch)}</div>
        {hecho && <button type="button" className="kp-primary" onClick={() => setRonda(ronda + 1)}>{t(UI.again)}</button>}
      </div>
    </div>
  );
}

// ── Club KARUMA ─────────────────────────────────────────────────────────────
function Club({ t, ir, idiomas, lang, mesa, juego, alta }: P & { juego: Juego; alta: () => void }) {
  const [f, setF] = useState({ nombre: "", telefono: "", email: "", dia: "", mes: "", privacidad: false, mayor14: false, marketing: false, web: "" });
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState<null | { nuevo: boolean }>(null);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const r = await fetch("/api/club/registro", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre: f.nombre, telefono: f.telefono, email: f.email,
          cumpleDia: f.dia || null, cumpleMes: f.mes || null,
          aceptaPrivacidad: f.privacidad, mayor14: f.mayor14, aceptaMarketing: f.marketing,
          idioma: lang, mesa, juego, web: f.web,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const k = (j.error as string) in ERRORES ? (j.error as string) : "red";
        setError({ msg: t(ERRORES[k]), field: j.field });
        return;
      }
      alta();
      setOk({ nuevo: j.nuevo !== false });
      window.scrollTo(0, 0);
    } catch {
      setError({ msg: t(ERRORES.red) });
    } finally {
      setEnviando(false);
    }
  };

  if (ok) {
    return (
      <section className="kp-screen">
        <div className="kp-top"><div className="kp-logo">KARUMA <b>PLAY</b></div>{idiomas}</div>
        <div className="kp-ok">
          <div className="big">{t(UI.okT)}</div>
          <div className="kp-card">
            <div className="kp-logo">CLUB <b>KARUMA</b></div>
            <div className="big" style={{ marginTop: 14 }}>{f.nombre}</div>
            <p className="kp-small" style={{ margin: "6px 0 0" }}>{new Date().toLocaleDateString(lang === "zh" ? "zh-CN" : lang)}</p>
          </div>
          <p className="kp-muted">{t(ok.nuevo ? UI.okP : UI.okAgain)}</p>
        </div>
        <div className="kp-actions"><button type="button" className="kp-primary" onClick={() => ir("home")}>{t(UI.back)}</button></div>
      </section>
    );
  }

  const inv = (k: string) => (error?.field === k ? true : undefined);
  const priv = t(UI.privBody).replace("{resp}", [RESPONSABLE.nombre, RESPONSABLE.cif].filter(Boolean).join(", ")).replace("{email}", RESPONSABLE.email || "—");

  return (
    <section className="kp-screen">
      <Cabecera t={t} ir={ir} idiomas={idiomas} />
      <h2 className="big" style={{ fontSize: "clamp(30px,9vw,44px)", marginTop: 20, color: "var(--gold)" }}>{t(UI.clubT)}</h2>
      <ul style={{ margin: "12px 0 0", paddingLeft: 20 }}>{CLUB_VENTAJAS.map((v) => <li key={v[0]}>{t(v)}</li>)}</ul>
      <form className="kp-form" onSubmit={enviar} noValidate>
        <label>{t(UI.fName)}
          <input id="kp-nombre" type="text" autoComplete="given-name" maxLength={60} value={f.nombre} aria-invalid={inv("nombre")} onChange={(e) => set("nombre", e.target.value)} required />
        </label>
        <label>{t(UI.fPhone)}
          <input id="kp-telefono" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="612 345 678" value={f.telefono} aria-invalid={inv("telefono")} onChange={(e) => set("telefono", e.target.value)} required />
        </label>
        <label>{t(UI.fEmail)}
          <input id="kp-email" type="email" inputMode="email" autoComplete="email" maxLength={120} value={f.email} aria-invalid={inv("email")} onChange={(e) => set("email", e.target.value)} />
        </label>
        <div>
          <div style={{ fontSize: 15, fontWeight: 500, marginBottom: 6 }}>{t(UI.fBday)}</div>
          <div className="kp-bday">
            <select id="kp-dia" aria-label={t(UI.fDay)} value={f.dia} aria-invalid={inv("cumple")} onChange={(e) => set("dia", e.target.value)}>
              <option value="">{t(UI.fDay)}</option>
              {Array.from({ length: 31 }, (_, k) => <option key={k} value={k + 1}>{k + 1}</option>)}
            </select>
            <select id="kp-mes" aria-label={t(UI.fMonth)} value={f.mes} aria-invalid={inv("cumple")} onChange={(e) => set("mes", e.target.value)}>
              <option value="">{t(UI.fMonth)}</option>
              {MESES.map((m, k) => <option key={k} value={k + 1}>{t(m)}</option>)}
            </select>
          </div>
        </div>
        <div className="kp-hp" aria-hidden="true">
          <label>Web<input type="text" tabIndex={-1} autoComplete="off" value={f.web} onChange={(e) => set("web", e.target.value)} /></label>
        </div>
        <label className="kp-check">
          <input id="kp-privacidad" type="checkbox" checked={f.privacidad} aria-invalid={inv("privacidad")} onChange={(e) => set("privacidad", e.target.checked)} />
          <span>{t(UI.fPriv)}</span>
        </label>
        <details><summary>{t(UI.privT)}</summary><p>{priv}</p></details>
        <label className="kp-check">
          <input id="kp-edad" type="checkbox" checked={f.mayor14} aria-invalid={inv("edad")} onChange={(e) => set("mayor14", e.target.checked)} />
          <span>{t(UI.fAge)}</span>
        </label>
        <label className="kp-check">
          <input id="kp-marketing" type="checkbox" checked={f.marketing} onChange={(e) => set("marketing", e.target.checked)} />
          <span>{t(UI.fMkt)}</span>
        </label>
        {error && <p className="kp-err" role="alert">{error.msg}</p>}
        <button type="submit" className="kp-gold" disabled={enviando}>{enviando ? t(UI.fSending) : t(UI.fSend)}</button>
        <button type="button" className="kp-link" onClick={() => ir("home")}>{t(UI.fLater)}</button>
      </form>
    </section>
  );
}
