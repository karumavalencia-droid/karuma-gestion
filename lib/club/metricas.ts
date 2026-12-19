// Cálculo de las métricas de KARUMA PLAY a partir de filas ya leídas.
// Función pura (sin red): la usa /api/play/resumen y los tests.
//
// Unidad: sesión de navegador (id aleatorio en memoria). No es una mesa ni una
// persona: una recarga cuenta como sesión nueva y una mesa puede tener varias.

export interface FilaEvento { evento: string; sesion: string; juego: string | null; idioma: string | null; mesa: number | null; created_at: string }
export interface FilaFeedback { conocido: string | null; primera_vez: boolean | null }
export interface FilaSocio { origen_primero: string; created_at: string }
export interface FilaError { tipo: string; cantidad: number }

const ZONA = "Europe/Madrid";
const fmtHora = new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, hour: "2-digit", hourCycle: "h23" });
const fmtDia = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" });
const fmtSemana = new Intl.DateTimeFormat("en-GB", { timeZone: ZONA, weekday: "short" });

export const horaMadrid = (iso: string) => Number(fmtHora.format(new Date(iso)));
export const diaMadrid = (iso: string) => fmtDia.format(new Date(iso));

/** Servicio según el horario de Karuma: comida 13–17, cena 19–23:30. */
export function servicio(iso: string): "comida" | "cena" | "fuera" {
  const d = new Date(iso);
  const h = horaMadrid(iso);
  const m = Number(new Intl.DateTimeFormat("es-ES", { timeZone: ZONA, minute: "2-digit" }).format(d));
  if (h >= 13 && h < 17) return "comida";
  if ((h >= 19 && h < 23) || (h === 23 && m <= 30)) return "cena";
  return "fuera";
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

function contar(valores: (string | null | undefined)[]) {
  const m: Record<string, number> = {};
  for (const v of valores) m[v ?? "—"] = (m[v ?? "—"] ?? 0) + 1;
  return m;
}

export function calcularMetricas(ev: FilaEvento[], fb: FilaFeedback[], socios: FilaSocio[], errores: FilaError[]) {
  const sesionesCon = (evento: string) => new Set(ev.filter((e) => e.evento === evento).map((e) => e.sesion));
  const abiertas = sesionesCon("play_open");
  const conJuego = sesionesCon("game_started");
  const conFin = sesionesCon("game_completed");
  const conSalida = sesionesCon("game_exited");
  const clubVisto = sesionesCon("club_viewed");
  const altasEventos = ev.filter((e) => e.evento === "club_registered");

  // Repetición: sesiones que empezaron 2 o más partidas.
  const partidasPorSesion = new Map<string, number>();
  for (const e of ev) if (e.evento === "game_started") partidasPorSesion.set(e.sesion, (partidasPorSesion.get(e.sesion) ?? 0) + 1);
  const repiten = [...partidasPorSesion.values()].filter((n) => n >= 2).length;

  // Por juego: partidas empezadas, terminadas y abandonadas (cuenta de eventos).
  const porJuego: Record<string, { empezadas: number; terminadas: number; abandonadas: number; finalizacion: number | null }> = {};
  for (const e of ev) {
    if (!e.juego || !["game_started", "game_completed", "game_exited"].includes(e.evento)) continue;
    const j = (porJuego[e.juego] ??= { empezadas: 0, terminadas: 0, abandonadas: 0, finalizacion: null });
    if (e.evento === "game_started") j.empezadas++;
    else if (e.evento === "game_completed") j.terminadas++;
    else j.abandonadas++;
  }
  for (const j of Object.values(porJuego)) j.finalizacion = pct(j.terminadas, j.empezadas);

  const aperturas = ev.filter((e) => e.evento === "play_open");
  const porHora: Record<string, number> = {};
  for (let h = 0; h < 24; h++) porHora[String(h).padStart(2, "0")] = 0;
  for (const e of aperturas) porHora[String(horaMadrid(e.created_at)).padStart(2, "0")]++;
  const porServicio = contar(aperturas.map((e) => servicio(e.created_at)));
  const porDiaSemana = contar(aperturas.map((e) => fmtSemana.format(new Date(e.created_at))));

  const si = fb.filter((f) => f.primera_vez === true).length;
  const no = fb.filter((f) => f.primera_vez === false).length;

  // Cuadre: socios nuevos que vinieron del juego frente a eventos de alta, por día.
  const sociosPlay = socios.filter((s) => s.origen_primero === "play_home" || s.origen_primero === "play_result");
  const dias = new Set([...sociosPlay.map((s) => diaMadrid(s.created_at)), ...altasEventos.map((e) => diaMadrid(e.created_at))]);
  const cuadre = [...dias].sort().reverse().map((dia) => {
    const s = sociosPlay.filter((x) => diaMadrid(x.created_at) === dia).length;
    const e = altasEventos.filter((x) => diaMadrid(x.created_at) === dia).length;
    return { dia, socios: s, eventos: e, diferencia: s - e };
  });

  return {
    embudo: {
      abiertas: abiertas.size,
      juego: conJuego.size,
      completado: conFin.size,
      abandono: conSalida.size,
      repiten,
      clubVisto: clubVisto.size,
      clubAlta: sociosPlay.length, // fuente de verdad: la tabla de socios
    },
    tasas: {
      participacion: pct(conJuego.size, abiertas.size),
      finalizacion: pct(conFin.size, conJuego.size),
      repeticion: pct(repiten, conJuego.size),
      conversionClubVisto: pct(sociosPlay.length, clubVisto.size),
      conversionClubTotal: pct(sociosPlay.length, abiertas.size),
      primeraVez: pct(si, si + no),
    },
    mesas: {
      distintas: new Set(aperturas.map((e) => e.mesa).filter((m) => m !== null)).size,
      sesionesSinMesa: new Set(aperturas.filter((e) => e.mesa === null).map((e) => e.sesion)).size,
    },
    porJuego,
    porIdioma: contar(aperturas.map((e) => e.idioma)),
    porHora,
    porServicio,
    porDiaSemana,
    conocido: contar(fb.filter((f) => f.conocido).map((f) => f.conocido)),
    primeraVez: { si, no },
    cuadre,
    descuadres: cuadre.filter((c) => c.diferencia !== 0).length,
    errores: errores.reduce<Record<string, number>>((m, e) => ({ ...m, [e.tipo]: (m[e.tipo] ?? 0) + e.cantidad }), {}),
  };
}

export type Metricas = ReturnType<typeof calcularMetricas>;
