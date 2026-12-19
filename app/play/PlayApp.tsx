"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CLUB_VENTAJAS, CONOCIDO, ERRORES, INSTAGRAM, LANGS, LI, MESES, MODOS, PREGUNTAS, RESPONSABLE,
  TEMAS_IMPOSTOR, TRIVIA, UI, type Lang, type ModoProbable, type Tri,
} from "./content";
import { iniciarTracking, sesionActual, setIdiomaTracking, track } from "./track";

type Juego = "probable" | "impostor" | "trivia" | "ronda";
type Escena = "dos" | "amigos" | "familia";
type Pantalla = "home" | "escena" | "juego" | "fin" | "club";
type Eleccion = { juego: Juego; modo?: ModoProbable };

const RONDAS = 10;
const LANG_KEY = "kp-lang";
const CLUB_KEY = "kp-club";
const FB_KEY = "kp-fb";
const FOTO = "/images/karuma/restosuite";

// Qué se recomienda en cada escena (las dos primeras) y qué va en "Más juegos".
const ESCENAS: Record<Escena, { nombre: Tri; desc: Tri; foto: string; reco: Eleccion[]; mas: Eleccion[] }> = {
  dos: {
    nombre: UI.escDos, desc: UI.escDosD, foto: `${FOTO}/035-nigiri-salmon.jpg`,
    reco: [{ juego: "probable", modo: "pareja" }, { juego: "trivia" }],
    mas: [{ juego: "probable", modo: "valencia" }, { juego: "ronda" }],
  },
  amigos: {
    nombre: UI.escAmigos, desc: UI.escAmigosD, foto: `${FOTO}/052-dragon-roll.jpg`,
    reco: [{ juego: "probable", modo: "valencia" }, { juego: "impostor" }],
    mas: [{ juego: "probable", modo: "amigos" }, { juego: "probable", modo: "picante" }, { juego: "trivia" }, { juego: "ronda" }],
  },
  familia: {
    nombre: UI.escFamilia, desc: UI.escFamiliaD, foto: `${FOTO}/079-takoyaki.jpeg`,
    reco: [{ juego: "trivia" }, { juego: "probable", modo: "familia" }],
    mas: [{ juego: "impostor" }, { juego: "ronda" }],
  },
};

const NOMBRE: Record<Juego, [Tri, Tri]> = {
  probable: [UI.g1, UI.g1d],
  impostor: [UI.g2, UI.g2d],
  trivia: [UI.g3, UI.g3d],
  ronda: [UI.g4, UI.g4d],
};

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
function leer(store: "local" | "session", key: string): string | null {
  try { return (store === "local" ? localStorage : sessionStorage).getItem(key); } catch { return null; }
}
function guardar(store: "local" | "session", key: string, v: string) {
  try { (store === "local" ? localStorage : sessionStorage).setItem(key, v); } catch { /* modo privado */ }
}

type T = (v: Tri) => string;

export default function PlayApp({ mesa }: { mesa: number | null }) {
  const [lang, setLang] = useState<Lang>("es");
  const [pantalla, setPantalla] = useState<Pantalla>("home");
  const [escena, setEscena] = useState<Escena>("amigos");
  const [eleccion, setEleccion] = useState<Eleccion>({ juego: "probable" });
  const [partida, setPartida] = useState(0);
  const [socio, setSocio] = useState(false);
  const [clubDesde, setClubDesde] = useState<"play_home" | "play_result">("play_home");

  useEffect(() => {
    const l = leer("local", LANG_KEY) as Lang | null;
    const nav = navigator.language?.slice(0, 2);
    const inicial: Lang = l && LANGS.includes(l) ? l : LANGS.includes(nav as Lang) ? (nav as Lang) : "es";
    setLang(inicial);
    setSocio(leer("local", CLUB_KEY) === "1");
    iniciarTracking(mesa);
    setIdiomaTracking(inicial);
    track("play_open");
  }, [mesa]);

  const t: T = useCallback((v) => v[LI[lang]], [lang]);
  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo(0, 0); };
  const cambiarLang = (l: Lang) => { setLang(l); guardar("local", LANG_KEY, l); setIdiomaTracking(l); };
  const elegirEscena = (e: Escena) => { setEscena(e); track("category_selected", { categoria: e }); ir("escena"); };
  const jugar = (el: Eleccion) => { setEleccion(el); setPartida((n) => n + 1); ir("juego"); };
  const abrirClub = (desde: "play_home" | "play_result") => { setClubDesde(desde); track("club_viewed"); ir("club"); };

  const idiomas = (
    <select className="kp-lang" aria-label="Idioma / Language" value={lang} onChange={(e) => cambiarLang(e.target.value as Lang)}>
      {LANGS.map((l) => <option key={l} value={l}>{l === "zh" ? "中文" : l === "es" ? "Español" : "English"}</option>)}
    </select>
  );
  const marca = <div className="kp-word">KARUMA<small>PLAY</small></div>;
  const comun = { t, lang, idiomas, volver: () => ir(pantalla === "juego" ? "escena" : "home") };

  if (pantalla === "juego") {
    const fin = () => { track("game_completed", { juego: eleccion.juego, modo: eleccion.modo }); ir("fin"); };
    const salir = () => { track("game_exited", { juego: eleccion.juego, modo: eleccion.modo }); ir("escena"); };
    const props = { ...comun, volver: salir, fin, modo: eleccion.modo };
    if (eleccion.juego === "probable") return <Probable key={partida} {...props} />;
    if (eleccion.juego === "impostor") return <Impostor key={partida} {...props} />;
    if (eleccion.juego === "trivia") return <Trivia key={partida} {...props} />;
    return <Ronda key={partida} {...props} marca={marca} />;
  }

  if (pantalla === "club") {
    return <Club {...comun} volver={() => ir("home")} mesa={mesa} juego={eleccion.juego} origen={clubDesde}
      alta={() => { setSocio(true); guardar("local", CLUB_KEY, "1"); track("club_registered"); }} />;
  }

  if (pantalla === "fin") {
    return (
      <section className="kp-screen">
        <div className="kp-top">{marca}{idiomas}</div>
        <h2 style={{ fontSize: "clamp(34px,10vw,48px)", marginTop: 28 }}>{t(UI.endT)}</h2>
        <p className="kp-muted">{t(UI.endP)}</p>
        <p className="kp-small" style={{ margin: 0 }}>{t(UI.endTip)} <strong style={{ color: "var(--brand)" }}>{INSTAGRAM}</strong></p>
        <Feedback t={t} lang={lang} mesa={mesa} />
        {!socio && <ClubTeaser t={t} onClick={() => abrirClub("play_result")} />}
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => jugar(eleccion)}>{t(UI.again)}</button>
          <button type="button" className="kp-outline" onClick={() => ir("escena")}>{t(UI.masJuegos)}</button>
        </div>
      </section>
    );
  }

  if (pantalla === "escena") {
    const e = ESCENAS[escena];
    const etiqueta = (el: Eleccion) => (el.modo && el.juego === "probable" ? `${t(NOMBRE.probable[0])} · ${t(MODOS[el.modo].nombre)}` : t(NOMBRE[el.juego][0]));
    const sub = (el: Eleccion) => (el.modo && el.juego === "probable" ? t(MODOS[el.modo].desc) : t(NOMBRE[el.juego][1]));
    return (
      <section className="kp-screen">
        <div className="kp-top">
          <button type="button" className="kp-link" onClick={() => ir("home")}>← {t(UI.cambiar)}</button>
          {idiomas}
        </div>
        <p className="kp-eyebrow" style={{ marginTop: 18 }}>{t(UI.recomendado)}</p>
        <h1 style={{ fontSize: "clamp(32px,9vw,44px)" }}>{t(e.nombre)}</h1>
        <div className="kp-reco">
          {e.reco.map((el, k) => (
            <button key={k} type="button" className={`kp-card${k === 0 ? " first" : ""}`} onClick={() => jugar(el)}>
              <strong>{etiqueta(el)}</strong>
              <span className="sub">{sub(el)}</span>
              <span className="go">{t(UI.start)}</span>
            </button>
          ))}
        </div>
        <details className="kp-more">
          <summary>{t(UI.masJuegos)}</summary>
          <ul>
            {e.mas.map((el, k) => (
              <li key={k}>
                <button type="button" onClick={() => jugar(el)}>
                  <span>{etiqueta(el)}<br /><small>{sub(el)}</small></span>
                  <span aria-hidden style={{ color: "var(--brand)" }}>→</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
        {!socio && <ClubTeaser t={t} onClick={() => abrirClub("play_home")} />}
      </section>
    );
  }

  return (
    <section className="kp-screen" style={{ paddingTop: 10 }}>
      <div className="kp-top">{marca}{idiomas}</div>
      <div className="kp-hero" style={{ backgroundImage: `url(${FOTO}/046-crazy-salmon.jpg)` }}>
        <div>
          {mesa && <span className="kp-mesa">{t(UI.table)} {mesa}</span>}
          <h1>{t(UI.heroT)}</h1>
          <p>{t(UI.heroP)}</p>
        </div>
      </div>
      <div className="kp-scenes" style={{ marginTop: 16 }}>
        {(Object.keys(ESCENAS) as Escena[]).map((k) => (
          <button key={k} type="button" className="kp-scene" onClick={() => elegirEscena(k)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ESCENAS[k].foto} alt="" />
            <span><strong>{t(ESCENAS[k].nombre)}</strong><small>{t(ESCENAS[k].desc)}</small></span>
            <span className="arr" aria-hidden>→</span>
          </button>
        ))}
      </div>
      {socio
        ? <p className="kp-small" style={{ textAlign: "center", marginTop: 20 }}>Club KARUMA ✓</p>
        : <ClubTeaser t={t} onClick={() => abrirClub("play_home")} />}
      <p className="kp-small" style={{ textAlign: "center", marginTop: 18 }}>{t(UI.test)}</p>
    </section>
  );
}

type JuegoProps = { t: T; lang: Lang; idiomas: React.ReactNode; volver: () => void; fin: () => void; modo?: ModoProbable };

function Cabecera({ t, volver, idiomas }: { t: T; volver: () => void; idiomas: React.ReactNode }) {
  return (
    <div className="kp-top">
      <button type="button" className="kp-link" onClick={volver}>← {t(UI.home)}</button>
      {idiomas}
    </div>
  );
}

function Pasos({ i, total }: { i: number; total: number }) {
  return <div className="kp-steps" aria-hidden>{Array.from({ length: total }, (_, k) => <i key={k} className={k <= i ? "on" : ""} />)}</div>;
}

function ClubTeaser({ t, onClick }: { t: T; onClick: () => void }) {
  return (
    <div className="kp-club">
      <h2>{t(UI.clubT)}</h2>
      <ul>{CLUB_VENTAJAS.map((v) => <li key={v[0]}>{t(v)}</li>)}</ul>
      <p className="kp-small" style={{ margin: 0 }}>{t(UI.clubP)}</p>
      <button type="button" className="kp-primary" onClick={onClick}>{t(UI.clubBtn)}</button>
    </div>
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
      <div key={k} className={k === 3 ? "go" : ""}>{seq[k]}</div>
    </div>
  );
}

// ── 1. ¿Quién es más probable? ──────────────────────────────────────────────
function Probable({ t, idiomas, volver, fin, modo: modoInicial }: JuegoProps) {
  const [modo, setModo] = useState<ModoProbable>(modoInicial ?? "amigos");
  const [adultos, setAdultos] = useState(false);
  // Con modo elegido desde la escena se empieza directamente (salvo el +18).
  const [eligiendo, setEligiendo] = useState(!modoInicial || modoInicial === "picante");
  const [orden, setOrden] = useState<number[]>(() => barajar(PREGUNTAS[modoInicial ?? "amigos"].map((_, k) => k)).slice(0, RONDAS));
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);

  useEffect(() => { if (!eligiendo) track("game_started", { juego: "probable", modo }); }, [eligiendo, modo]);

  if (eligiendo) {
    const bloqueado = modo === "picante" && !adultos;
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
            onClick={() => { setOrden(barajar(PREGUNTAS[modo].map((_, k) => k)).slice(0, RONDAS)); setI(0); setVisto(false); setEligiendo(false); }}>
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
      <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
          track("round_completed", { juego: "probable", modo, ronda: i + 1 });
          if (i >= total - 1) fin(); else { setI(i + 1); setVisto(false); }
        }}>
          {t(UI.next)}
        </button>
      )}
      {contando && <CuentaAtras final={t(UI.go)} onFin={terminarCuenta} />}
    </section>
  );
}

// ── 2. El Impostor (un solo móvil que se pasa) ─────────────────────────────
function Impostor({ t, idiomas, volver, fin }: JuegoProps) {
  const [jugadores, setJugadores] = useState(4);
  const [tema, setTema] = useState("comida");
  const [partida, setPartida] = useState<{ palabra: Tri; impostor: number; empieza: number } | null>(null);
  const [turno, setTurno] = useState(0);
  const [mirando, setMirando] = useState(false);
  const [desvelado, setDesvelado] = useState(false);

  if (!partida) {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
            track("game_started", { juego: "impostor", modo: tema });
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
        <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
      <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
        <button type="button" className="kp-primary" onClick={() => { setDesvelado(true); vibrar([80, 60, 200]); }}>{t(UI.showImp)}</button>
      ) : (
        <div className="kp-actions" style={{ paddingTop: 0 }}>
          <button type="button" className="kp-primary" onClick={() => { track("round_completed", { juego: "impostor", modo: tema, ronda: 1 }); setPartida(null); }}>{t(UI.again)}</button>
          <button type="button" className="kp-outline" onClick={fin}>{t(UI.endT)}</button>
        </div>
      )}
    </section>
  );
}

// ── 3. ¿Verdad o mito? ──────────────────────────────────────────────────────
function Trivia({ t, idiomas, volver, fin }: JuegoProps) {
  const [orden] = useState(() => barajar(TRIVIA.map((_, k) => k)).slice(0, RONDAS));
  const [i, setI] = useState(0);
  const [visto, setVisto] = useState(false);
  const [contando, setContando] = useState(false);
  const terminarCuenta = useCallback(() => { setContando(false); setVisto(true); }, []);
  useEffect(() => { track("game_started", { juego: "trivia" }); }, []);
  const item = TRIVIA[orden[i]];
  const total = orden.length;

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={volver} idiomas={idiomas} />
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
          track("round_completed", { juego: "trivia", ronda: i + 1 });
          if (i >= total - 1) fin(); else { setI(i + 1); setVisto(false); }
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

function Ronda({ t, volver, marca }: JuegoProps & { marca: React.ReactNode }) {
  const campo = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("");
  const [hecho, setHecho] = useState(false);
  const [ronda, setRonda] = useState(0);
  const [tactil, setTactil] = useState(true);

  useEffect(() => { setTactil("ontouchstart" in window); track("game_started", { juego: "ronda" }); }, []);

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
      track("round_completed", { juego: "ronda", ronda: ronda + 1 });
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
        <div className="kp-top">{marca}<button type="button" className="kp-link" onClick={volver}>← {t(UI.home)}</button></div>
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

// ── Pregunta de origen (una vez por sesión del navegador, se puede saltar) ──
function Feedback({ t, lang, mesa }: { t: T; lang: Lang; mesa: number | null }) {
  const [visible, setVisible] = useState(false);
  const [conocido, setConocido] = useState<string | null>(null);
  const [primera, setPrimera] = useState<boolean | null>(null);
  const [hecho, setHecho] = useState(false);

  useEffect(() => { setVisible(leer("session", FB_KEY) !== "1"); }, []);
  if (!visible) return null;
  const cerrar = () => { guardar("session", FB_KEY, "1"); setHecho(true); setTimeout(() => setVisible(false), 1500); };
  if (hecho) return <div className="kp-fb"><h2>{t(UI.fbGracias)}</h2></div>;

  const enviar = () => {
    fetch("/api/play/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sesion: sesionActual(), mesa, idioma: lang, conocido, primeraVez: primera }),
    }).catch(() => {});
    track("feedback_submitted");
    cerrar();
  };

  return (
    <div className="kp-fb">
      <p className="kp-eyebrow" style={{ margin: 0 }}>{t(UI.fbT)}</p>
      <h2>{t(UI.fbQ)}</h2>
      <div className="kp-chips">
        {CONOCIDO.map((c) => <button key={c.id} type="button" aria-pressed={conocido === c.id} onClick={() => setConocido(c.id)}>{t(c.t)}</button>)}
      </div>
      <div style={{ fontSize: 15 }}>{t(UI.fbPrimera)}</div>
      <div className="kp-chips">
        <button type="button" aria-pressed={primera === true} onClick={() => setPrimera(true)}>{t(UI.si)}</button>
        <button type="button" aria-pressed={primera === false} onClick={() => setPrimera(false)}>{t(UI.noOtra)}</button>
      </div>
      <div className="kp-row" style={{ marginTop: 0 }}>
        <button type="button" className="kp-primary" disabled={conocido === null && primera === null} onClick={enviar}>{t(UI.fbEnviar)}</button>
        <button type="button" className="kp-link" style={{ flex: "0 0 auto" }} onClick={cerrar}>{t(UI.fbSaltar)}</button>
      </div>
      <p className="kp-small" style={{ margin: 0 }}>{t(UI.fbAnon)}</p>
    </div>
  );
}

// ── Club KARUMA ─────────────────────────────────────────────────────────────
function Club({ t, idiomas, volver, lang, mesa, juego, origen, alta }:
  { t: T; idiomas: React.ReactNode; volver: () => void; lang: Lang; mesa: number | null; juego: Juego; origen: "play_home" | "play_result"; alta: () => void }) {
  const [f, setF] = useState({ nombre: "", telefono: "", email: "", dia: "", mes: "", privacidad: false, mayor14: false, marketing: false, web: "" });
  const [error, setError] = useState<{ msg: string; field?: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState(false);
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
          idioma: lang, mesa, juego, origen, web: f.web,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        const k = (j.error as string) in ERRORES ? (j.error as string) : "red";
        setError({ msg: t(ERRORES[k]), field: j.field });
        return;
      }
      alta();
      setOk(true);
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
        <div className="kp-top"><div className="kp-word">KARUMA<small>PLAY</small></div>{idiomas}</div>
        <div className="kp-ok">
          <h2>{t(UI.okT)}</h2>
          <div className="kp-member">
            <div className="kp-word">CLUB KARUMA</div>
            <h2>{f.nombre}</h2>
            <p style={{ margin: "6px 0 0", color: "#f0e6e1", fontSize: 13 }}>{new Date().toLocaleDateString(lang === "zh" ? "zh-CN" : lang)}</p>
          </div>
          <p className="kp-muted">{t(UI.okP)}</p>
        </div>
        <div className="kp-actions"><button type="button" className="kp-primary" onClick={volver}>{t(UI.back)}</button></div>
      </section>
    );
  }

  const inv = (k: string) => (error?.field === k ? true : undefined);
  const priv = t(UI.privBody).replace("{resp}", [RESPONSABLE.nombre, RESPONSABLE.cif].filter(Boolean).join(", ")).replace("{email}", RESPONSABLE.email || "—");

  return (
    <section className="kp-screen">
      <Cabecera t={t} volver={volver} idiomas={idiomas} />
      <h2 style={{ fontSize: "clamp(30px,9vw,42px)", marginTop: 20, color: "var(--brand-dark)" }}>{t(UI.clubT)}</h2>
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
          <div style={{ fontSize: 14, color: "var(--muted)", marginBottom: 6 }}>{t(UI.fBday)}</div>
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
        <button type="submit" className="kp-primary" disabled={enviando}>{enviando ? t(UI.fSending) : t(UI.fSend)}</button>
        <button type="button" className="kp-link" onClick={volver}>{t(UI.fLater)}</button>
      </form>
    </section>
  );
}
