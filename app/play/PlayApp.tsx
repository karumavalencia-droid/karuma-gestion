"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CLUB_VENTAJAS, CONOCIDO, ENLACES, ERRORES, INSTAGRAM, MESES, MODOS, RESPONSABLE, UI } from "./content";
import { esRtl, LANGS, LOCALE, NOMBRE_IDIOMA, traducir, type Lang } from "./i18n";
import { iniciarTracking, sesionActual, setIdiomaTracking, track } from "./track";
import { Cabecera, Marca, type JuegoProps, type T } from "./comun";
import { ESCENAS, JUEGOS, RAPIDOS, SIGUIENTES, type Eleccion, type Escena } from "./juegos";
import { Portada } from "./juegos/Portadas";

type Pantalla = "home" | "escena" | "juego" | "fin" | "club";

const LANG_KEY = "kp-lang";
const CLUB_KEY = "kp-club";
const FB_KEY = "kp-fb";

function leer(store: "local" | "session", key: string): string | null {
  try { return (store === "local" ? localStorage : sessionStorage).getItem(key); } catch { return null; }
}
function guardar(store: "local" | "session", key: string, v: string) {
  try { (store === "local" ? localStorage : sessionStorage).setItem(key, v); } catch { /* modo privado */ }
}

export default function PlayApp({ mesa, clubActivo }: { mesa: number | null; clubActivo: boolean }) {
  const [lang, setLang] = useState<Lang>("es");
  const [pantalla, setPantalla] = useState<Pantalla>("home");
  const [escena, setEscena] = useState<Escena>("amigos");
  const [eleccion, setEleccion] = useState<Eleccion>({ juego: "probable" });
  const [partida, setPartida] = useState(0);
  // Desde dónde se abrió el juego: al salir se vuelve ahí.
  const [desde, setDesde] = useState<"home" | "escena">("home");
  const [socio, setSocio] = useState(false);
  const [clubDesde, setClubDesde] = useState<"play_home" | "play_result">("play_home");
  // Partida en curso: sirve para contar abandonos solo si no se terminó.
  const activa = useRef<{ juego: string; modo?: string } | null>(null);

  useEffect(() => {
    const l = leer("local", LANG_KEY) as Lang | null;
    const nav = navigator.language?.slice(0, 2) as Lang;
    const inicial: Lang = l && LANGS.includes(l) ? l : LANGS.includes(nav) ? nav : "es";
    setLang(inicial);
    setSocio(leer("local", CLUB_KEY) === "1");
    iniciarTracking(mesa);
    setIdiomaTracking(inicial);
    track("play_open");
  }, [mesa]);

  const t: T = useCallback((v) => traducir(v, lang), [lang]);
  const ir = (p: Pantalla) => { setPantalla(p); window.scrollTo(0, 0); };
  const cambiarLang = (l: Lang) => { setLang(l); guardar("local", LANG_KEY, l); setIdiomaTracking(l); };
  const elegirEscena = (e: Escena) => { setEscena(e); track("category_selected", { categoria: e }); ir("escena"); };
  const jugar = (el: Eleccion, origen: "home" | "escena" = desde) => { setDesde(origen); setEleccion(el); setPartida((n) => n + 1); ir("juego"); };
  const abrirClub = (desde: "play_home" | "play_result") => { setClubDesde(desde); track("club_viewed"); ir("club"); };

  // Avisos del juego → estadística. Estables entre renders para no reiniciar efectos del juego.
  const juegoId = eleccion.juego;
  const ciclo = useMemo(() => ({
    onInicio: (modo?: string) => { activa.current = { juego: juegoId, modo }; track("game_started", { juego: juegoId, modo }); },
    onRonda: (n: number) => track("round_completed", { juego: juegoId, modo: activa.current?.modo, ronda: n }),
    // El resultado (r) aún no se guarda: queda en el contrato para estadística futura.
    onCompletada: () => {
      if (!activa.current) return;
      track("game_completed", { juego: juegoId, modo: activa.current.modo });
      activa.current = null;
    },
    onFinal: () => ir("fin"),
    onSalir: () => {
      if (activa.current) track("game_exited", { juego: juegoId, modo: activa.current.modo });
      activa.current = null;
      ir(desde);
    },
  }), [juegoId, desde]);

  const idiomas = (
    <select className="kp-lang" aria-label="Idioma / Language" value={lang} onChange={(e) => cambiarLang(e.target.value as Lang)}>
      {LANGS.map((l) => <option key={l} value={l}>{NOMBRE_IDIOMA[l]}</option>)}
    </select>
  );
  const etiqueta = (el: Eleccion) => {
    const j = JUEGOS[el.juego];
    return el.modo && el.juego === "probable" ? `${t(j.nombre)} · ${t(MODOS[el.modo as keyof typeof MODOS].nombre)}` : t(j.nombre);
  };
  const sub = (el: Eleccion) => (el.modo && el.juego === "probable" ? t(MODOS[el.modo as keyof typeof MODOS].desc) : t(JUEGOS[el.juego].desc));

  let vista: React.ReactNode;

  if (pantalla === "juego") {
    const Juego = JUEGOS[eleccion.juego].componente as React.ComponentType<JuegoProps>;
    vista = <Juego key={partida} t={t} lang={lang} idiomas={idiomas} modo={eleccion.modo} {...ciclo} />;
  } else if (pantalla === "club" && clubActivo) {
    vista = <Club t={t} idiomas={idiomas} lang={lang} volver={() => ir("home")} mesa={mesa} juego={eleccion.juego} origen={clubDesde}
      alta={() => { setSocio(true); guardar("local", CLUB_KEY, "1"); }} />;
  } else if (pantalla === "fin") {
    // Orden acordado: resultado → otra partida → volver → club (opcional) → encuesta (se puede saltar).
    vista = (
      <section className="kp-screen">
        <div className="kp-top"><Marca />{idiomas}</div>
        <p className="kp-eyebrow" style={{ marginTop: 24 }}>{etiqueta(eleccion)}</p>
        <h2 style={{ fontSize: "clamp(34px,10vw,48px)" }}>{t(UI.endT)}</h2>
        <p className="kp-muted">{t(UI.endP)}</p>
        <div className="kp-row">
          <button type="button" className="kp-primary" onClick={() => jugar(eleccion)}>{t(UI.again)}</button>
        </div>
        <p className="kp-label">{t(UI.otroJuego)}</p>
        <div className="kp-next">
          {SIGUIENTES.filter((el) => el.juego !== eleccion.juego).slice(0, 3).map((el) => (
            <button key={el.juego} type="button" onClick={() => jugar(el, "home")}>
              <span className="kp-next-img"><Portada juego={el.juego} modo={el.modo} /></span>
              <span>{etiqueta(el)}</span>
            </button>
          ))}
        </div>
        <button type="button" className="kp-link" style={{ alignSelf: "center", marginTop: 6 }} onClick={() => ir("home")}>{t(UI.masJuegos)}</button>
        <Opinar t={t} />
        <p className="kp-small" style={{ margin: "14px 0 0" }}>{t(UI.endTip)} <strong style={{ color: "var(--brand)" }}>{INSTAGRAM}</strong></p>
        {clubActivo && !socio && <ClubTeaser t={t} onClick={() => abrirClub("play_result")} />}
        <Feedback t={t} lang={lang} mesa={mesa} />
      </section>
    );
  } else if (pantalla === "escena") {
    const e = ESCENAS[escena];
    vista = (
      <section className="kp-screen">
        <div className="kp-top">
          <button type="button" className="kp-link" onClick={() => ir("home")}>← {t(UI.cambiar)}</button>
          {idiomas}
        </div>
        <p className="kp-eyebrow" style={{ marginTop: 18 }}>{t(UI.recomendado)}</p>
        <h1 style={{ fontSize: "clamp(32px,9vw,44px)" }}>{t(e.nombre)}</h1>
        <div className="kp-reco">
          {e.reco.map((el, k) => (
            <button key={k} type="button" className={`kp-card${k === 0 ? " first" : ""}`} onClick={() => jugar(el, "escena")}>
              <span className="kp-card-img"><Portada juego={el.juego} modo={el.modo} /></span>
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
                <button type="button" onClick={() => jugar(el, "escena")}>
                  <span className="kp-thumb"><Portada juego={el.juego} modo={el.modo} /></span>
                  <span className="kp-more-txt">{etiqueta(el)}<br /><small>{sub(el)}</small></span>
                  <span aria-hidden className="kp-arr">→</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
        {clubActivo && !socio && <ClubTeaser t={t} onClick={() => abrirClub("play_home")} />}
      </section>
    );
  } else {
    vista = (
      <section className="kp-screen" style={{ paddingTop: 10 }}>
        <div className="kp-top"><Marca />{idiomas}</div>
        <div className="kp-intro">
          {mesa && <p className="kp-eyebrow">{t(UI.table)} {mesa}</p>}
          <h1>{t(UI.heroT)}</h1>
          <p className="kp-muted">{t(UI.heroP)}</p>
        </div>
        <div className="kp-rapidos">
          {RAPIDOS.map(({ juego, desc }) => (
            <div key={juego} className="kp-rapido">
              <span className="kp-rapido-img"><Portada juego={juego} /></span>
              <div>
                <h2>{t(JUEGOS[juego].nombre)}</h2>
                <p>{t(desc)}</p>
              </div>
              <div className="kp-rapido-btns">
                <button type="button" className="kp-primary" onClick={() => jugar({ juego, modo: "dos" }, "home")}>{t(UI.j2)}</button>
                <button type="button" className="kp-outline" onClick={() => jugar({ juego, modo: "cpu" }, "home")}>{t(UI.j1)}</button>
              </div>
            </div>
          ))}
        </div>
        <p className="kp-label">{t(UI.masGente)}</p>
        <div className="kp-scenes" style={{ marginTop: 0 }}>
          {(Object.keys(ESCENAS) as Escena[]).map((k) => (
            <button key={k} type="button" className="kp-scene" onClick={() => elegirEscena(k)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ESCENAS[k].foto} alt="" />
              <span><strong>{t(ESCENAS[k].nombre)}</strong><small>{t(ESCENAS[k].desc)}</small></span>
              <span className="arr kp-arr" aria-hidden>→</span>
            </button>
          ))}
        </div>
        {!clubActivo ? null : socio
          ? <p className="kp-small" style={{ textAlign: "center", marginTop: 20 }}>Club KARUMA ✓</p>
          : <ClubTeaser t={t} onClick={() => abrirClub("play_home")} />}
        <p className="kp-small" style={{ textAlign: "center", marginTop: 18 }}>{t(UI.test)}</p>
      </section>
    );
  }

  return <div lang={lang} dir={esRtl(lang) ? "rtl" : "ltr"}>{vista}</div>;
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


// ── Reseña y redes: igual para todos, sin premio ni filtro por opinión ──────
// La base de datos solo admite los eventos ya definidos, así que el clic se
// guarda como category_selected con categoria "link_…".
function Opinar({ t }: { t: T }) {
  const clic = (k: keyof typeof ENLACES) => track("category_selected", { categoria: `link_${k}` });
  return (
    <div className="kp-opinar">
      <h2>{t(UI.resenaT)}</h2>
      <p>{t(UI.resenaP)}</p>
      <a className="g" href={ENLACES.resena} target="_blank" rel="noopener noreferrer" onClick={() => clic("resena")}>{t(UI.resenaB)}</a>
      <div className="redes">
        <span>{t(UI.siguenos)}</span>
        <a href={ENLACES.instagram} target="_blank" rel="noopener noreferrer" onClick={() => clic("instagram")}>Instagram</a>
        <a href={ENLACES.tiktok} target="_blank" rel="noopener noreferrer" onClick={() => clic("tiktok")}>TikTok</a>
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
  { t: T; idiomas: React.ReactNode; volver: () => void; lang: Lang; mesa: number | null; juego: string; origen: "play_home" | "play_result"; alta: () => void }) {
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
          idioma: lang, mesa, juego, origen, web: f.web, sesion: sesionActual(),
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
            <p style={{ margin: "6px 0 0", color: "#f0e6e1", fontSize: 13 }}>{new Date().toLocaleDateString(LOCALE[lang])}</p>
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
