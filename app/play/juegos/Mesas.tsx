"use client";

// Mesa contra mesa: dos móviles, la misma partida (misma semilla) y el marcador
// del rival en vivo. Si no hay nadie, se juega contra el récord de hoy.
// Es el único juego que habla con el servidor (/api/play/reto).

import { useCallback, useEffect, useRef, useState } from "react";
import { Cabecera, usePantallaEncendida, vibrar, type JuegoProps } from "../comun";
import { mesaActual } from "../track";
import { crearPartida, PUNTOS, RETO_CELDAS, RETO_MS, type Pieza } from "@/lib/club/retos";
import { pedirReto, type Marca, type Reto, type Sala } from "./retos-api";
import { TXT_MESAS as M } from "./textos-mesas";
import { BotonSonido, useSonido } from "./sonido";

type Fase = "buscando" | "previa" | "juego" | "esperando" | "fin";
type Rival = { mesa: number | null; pts: number; fin: boolean; vivo: boolean };
const DIBUJO: Record<Pieza["tipo"], string> = { sushi: "🍣", oro: "🍣", bomba: "💣" };
const BUSCAR_MAX_MS = 180_000;

export function Mesas({ t, idiomas, onInicio, onCompletada, onFinal, onSalir }: JuegoProps) {
  const [fase, setFase] = useState<Fase>("buscando");
  const [intento, setIntento] = useState(0);
  const [lleva, setLleva] = useState(0);
  const [error, setError] = useState(false);
  const [marcas, setMarcas] = useState<Marca[]>([]);
  const [rival, setRival] = useState<Rival | null>(null); // en vivo; null = contra el récord
  const [objetivo, setObjetivo] = useState<Marca | null>(null);
  const [cuenta, setCuenta] = useState(5);
  const [queda, setQueda] = useState(RETO_MS / 1000);
  const [pts, setPts] = useState(0);
  const [visibles, setVisibles] = useState<Pieza[]>([]);
  const [golpes, setGolpes] = useState<Record<number, { n: number; id: number }>>({});
  const reto = useRef<string | null>(null);
  const piezas = useRef<Pieza[]>([]);
  const tocadas = useRef(new Set<number>());
  const inicio = useRef(0);
  const ptsRef = useRef(0);
  const { activo, alternar, sonar } = useSonido();
  usePantallaEncendida(fase !== "fin");

  const preparar = useCallback((semilla: number, faltan: number) => {
    piezas.current = crearPartida(semilla);
    tocadas.current = new Set();
    ptsRef.current = 0;
    inicio.current = performance.now() + faltan;
    setPts(0); setVisibles([]); setGolpes({}); setQueda(RETO_MS / 1000);
    setCuenta(Math.max(1, Math.ceil(faltan / 1000)));
    setFase("previa");
  }, []);

  // Buscar rival: una llamada por segundo, que también dice "sigo aquí".
  useEffect(() => {
    if (fase !== "buscando") return;
    let vivo = true;
    let id: ReturnType<typeof setTimeout>;
    const desde = Date.now();
    let fallos = 0;
    void pedirReto<Sala>({ accion: "sala" }).then((s) => { if (vivo && s) setMarcas(s.marcas); });
    const paso = async () => {
      const seg = Math.floor((Date.now() - desde) / 1000);
      setLleva(seg);
      if (Date.now() - desde > BUSCAR_MAX_MS) { void pedirReto({ accion: "salir" }); onSalir(); return; }
      if (!document.hidden) {
        const r = await pedirReto<Reto>({ accion: "buscar" });
        if (!vivo) return;
        fallos = r ? 0 : fallos + 1;
        setError(fallos >= 3);
        if (r?.estado === "jugando" && r.faltan !== null) {
          reto.current = r.id;
          setRival({ mesa: r.mesaRival, pts: 0, fin: false, vivo: true });
          setObjetivo(null);
          vibrar([80, 60, 80]);
          onInicio("mesas");
          preparar(r.semilla, r.faltan);
          return;
        }
      }
      id = setTimeout(paso, 1100);
    };
    void paso();
    return () => { vivo = false; clearTimeout(id); };
  }, [fase, intento, onInicio, onSalir, preparar]);

  // Al irse, dejar de aparecer como mesa que busca rival.
  useEffect(() => () => { void pedirReto({ accion: "salir" }); }, []);

  const contraRecord = () => {
    void pedirReto({ accion: "salir" });
    reto.current = null;
    setRival(null);
    setObjetivo(marcas[0] ?? null);
    onInicio("record");
    preparar(Math.floor(Math.random() * 1e9), 3000);
  };

  // Reloj único de la partida (previa y juego).
  useEffect(() => {
    if (fase !== "previa" && fase !== "juego") return;
    const id = setInterval(() => {
      const ms = performance.now() - inicio.current;
      if (ms < 0) { setCuenta(Math.ceil(-ms / 1000)); return; }
      if (ms >= RETO_MS) { setVisibles([]); setFase("esperando"); return; }
      setFase("juego");
      setQueda(Math.ceil((RETO_MS - ms) / 1000));
      setVisibles((antes) => {
        const ahora = piezas.current.filter((p) => ms >= p.sale && ms < p.sale + p.dura && !tocadas.current.has(p.id));
        return ahora.length === antes.length && ahora.every((p, k) => p.id === antes[k].id) ? antes : ahora;
      });
    }, 50);
    return () => clearInterval(id);
  }, [fase]);

  // Intercambio de puntos con la otra mesa, y cierre de la partida.
  const enPartida = fase === "previa" || fase === "juego" || fase === "esperando";
  useEffect(() => {
    if (!enPartida) return;
    let vivo = true;
    let id: ReturnType<typeof setTimeout>;
    const cerrar = async () => {
      const s = await pedirReto<Sala>({ accion: "sala" });
      if (!vivo) return;
      if (s) setMarcas(s.marcas);
      vibrar([60, 40, 160]);
      onCompletada({ puntos: [ptsRef.current] });
      setFase("fin");
    };
    const paso = async () => {
      const acabado = performance.now() - inicio.current >= RETO_MS;
      if (!reto.current) {
        if (acabado) {
          await pedirReto({ accion: "solo", pts: ptsRef.current });
          if (vivo) await cerrar();
          return;
        }
      } else {
        const r = await pedirReto<Reto>({ accion: "turno", id: reto.current, pts: ptsRef.current, fin: acabado });
        if (!vivo) return;
        const deMas = performance.now() - inicio.current - RETO_MS;
        if (r) {
          const sigue = r.finRival || (r.rivalHace ?? 0) < 8000;
          setRival({ mesa: r.mesaRival, pts: r.ptsRival, fin: r.finRival, vivo: sigue });
          if (acabado && (r.finRival || !sigue || deMas > 15_000)) { await cerrar(); return; }
        } else if (deMas > 10_000) { setRival((x) => x && { ...x, vivo: x.fin }); await cerrar(); return; }
      }
      if (vivo) id = setTimeout(paso, reto.current ? 900 : 200);
    };
    void paso();
    return () => { vivo = false; clearTimeout(id); };
  }, [enPartida, onCompletada]);

  const tocar = (celda: number) => {
    const ms = performance.now() - inicio.current;
    const p = piezas.current.find((x) => x.celda === celda && ms >= x.sale && ms < x.sale + x.dura + 80 && !tocadas.current.has(x.id));
    if (!p || ms >= RETO_MS) return;
    tocadas.current.add(p.id);
    ptsRef.current = Math.max(0, ptsRef.current + PUNTOS[p.tipo]);
    setPts(ptsRef.current);
    setVisibles((v) => v.filter((x) => x.id !== p.id));
    setGolpes((g) => ({ ...g, [celda]: { n: PUNTOS[p.tipo], id: p.id } }));
    sonar(p.tipo === "bomba" ? "bomba" : p.tipo === "oro" ? "oro" : "sushi");
    if (p.tipo === "bomba") vibrar(120);
  };

  const nombreMesa = (n: number | null) => (n ? t(M.mesa).replace("{n}", String(n)) : t(M.otra));
  const contra = rival ? { nombre: nombreMesa(rival.mesa), pts: rival.pts } : objetivo ? { nombre: nombreMesa(objetivo.mesa), pts: objetivo.pts } : null;
  const listaMarcas = marcas.length > 0 && (
    <div className="kp-marcas">
      <p className="kp-label">{t(M.ranking)}</p>
      <ol>{marcas.map((m, k) => (
        <li key={m.mesa} className={m.mesa === mesaActual() ? "yo" : undefined}>
          <span>{k + 1}. {nombreMesa(m.mesa)}</span><strong>{t(M.puntos).replace("{p}", String(m.pts))}</strong>
        </li>
      ))}</ol>
    </div>
  );

  if (fase === "buscando") {
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <div className="kp-busca">
          <div className="kp-radar" aria-hidden><span>⚔️</span></div>
          <h2 role="status">{t(M.buscando)}</h2>
          <p className="kp-muted">{error ? t(M.error) : t(lleva < 15 ? M.buscandoSub : M.nadie)}</p>
          <p className="kp-small">{t(M.desc)}</p>
        </div>
        {listaMarcas}
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={contraRecord}>{t(marcas.length ? M.contraRecord : M.primero)}</button>
        </div>
      </section>
    );
  }

  if (fase === "fin") {
    const dif = contra ? pts - contra.pts : 1;
    const seFue = rival !== null && !rival.vivo && !rival.fin;
    const titulo = seFue ? M.seFue : !rival && dif > 0 ? (pts > 0 ? M.nuevoRecord : M.empate) : dif > 0 ? M.ganas : dif < 0 ? M.pierdes : M.empate;
    return (
      <section className="kp-screen">
        <Cabecera t={t} volver={onSalir} idiomas={idiomas} />
        <div className="kp-busca">
          <h2>{t(!rival && !objetivo && pts === 0 ? M.puntos : titulo).replace("{p}", String(pts))}</h2>
          <div className="kp-vs">
            <div><small>{t(M.vosotros)}</small><b>{pts}</b></div>
            {contra && <><span aria-hidden>:</span><div><small>{contra.nombre}</small><b>{contra.pts}</b></div></>}
          </div>
        </div>
        {listaMarcas}
        <div className="kp-actions">
          <button type="button" className="kp-primary" onClick={() => { reto.current = null; setLleva(0); setIntento((n) => n + 1); setFase("buscando"); }}>{t(M.otraVez)}</button>
          <button type="button" className="kp-outline" onClick={onFinal}>{t(M.terminar)}</button>
        </div>
      </section>
    );
  }

  return (
    <div className="kp-reto">
      <div className="kp-reto-top">
        <div><small>{t(M.vosotros)}</small><b>{pts}</b></div>
        <span role="timer">{fase === "previa" ? RETO_MS / 1000 : fase === "esperando" ? 0 : queda}</span>
        <div>{contra && <><small>{contra.nombre}</small><b>{contra.pts}</b></>}</div>
      </div>
      <div className="kp-reto-zona">
        {Array.from({ length: RETO_CELDAS }, (_, c) => {
          const p = visibles.find((x) => x.celda === c);
          const g = golpes[c];
          return (
            <button key={c} type="button" className={p?.tipo === "oro" ? "oro" : undefined} aria-label={p ? p.tipo : `${c + 1}`} data-tipo={p?.tipo}
              onPointerDown={(e) => { e.preventDefault(); tocar(c); }}>
              {p ? <i key={p.id}>{DIBUJO[p.tipo]}</i> : g && <em key={g.id} className={g.n < 0 ? "mal" : undefined}>{g.n > 0 ? `+${g.n}` : `−${-g.n}`}</em>}
            </button>
          );
        })}
        {fase === "previa" && (
          <div className="kp-reto-previa">
            <p>{t(M.vosotros)} ⚔️ {contra?.nombre ?? "KARUMA"}</p>
            <strong key={cuenta}>{cuenta}</strong>
            <p>{t(M.desc)}</p>
          </div>
        )}
        {fase === "esperando" && <div className="kp-reto-previa"><p role="status">{rival ? t(M.esperando) : "…"}</p></div>}
      </div>
      <div className="kp-reto-pie">
        <button type="button" onClick={onSalir}>{t(["Salir", "Quit", "退出"])}</button>
        <BotonSonido activo={activo} alternar={alternar} className="kp-sound-reto" />
      </div>
    </div>
  );
}
