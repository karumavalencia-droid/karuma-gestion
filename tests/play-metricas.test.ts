import test from "node:test";
import assert from "node:assert/strict";

import { mesaValida } from "../lib/club/registro";
import { calcularMetricas, servicio, type FilaEvento } from "../lib/club/metricas";

test("mesa válida solo 1–21; el resto es mesa desconocida", () => {
  assert.equal(mesaValida("1"), 1);
  assert.equal(mesaValida("21"), 21);
  assert.equal(mesaValida(12), 12);
  for (const v of ["0", "22", "99", "-3", "12abc", "1.5", "", " ", null, undefined, "١٢"]) assert.equal(mesaValida(v), null, String(v));
  assert.equal(mesaValida(" 7 "), 7);
});

// Fechas en invierno (Valencia = UTC+1).
const ev = (evento: string, sesion: string, iso: string, extra: Partial<FilaEvento> = {}): FilaEvento =>
  ({ evento, sesion, juego: null, idioma: "es", mesa: 5, created_at: iso, ...extra });

const eventos: FilaEvento[] = [
  // Sesión A: abre a las 14:10 (comida), juega 2 partidas, termina 1, ve el club y se da de alta
  ev("play_open", "aaaaaaaa", "2026-12-19T13:10:00Z"),
  ev("game_started", "aaaaaaaa", "2026-12-19T13:11:00Z", { juego: "duelo" }),
  ev("game_completed", "aaaaaaaa", "2026-12-19T13:13:00Z", { juego: "duelo" }),
  ev("game_started", "aaaaaaaa", "2026-12-19T13:14:00Z", { juego: "duelo" }),
  ev("club_viewed", "aaaaaaaa", "2026-12-19T13:15:00Z"),
  ev("club_registered", "aaaaaaaa", "2026-12-19T13:16:00Z"),
  // Sesión B: abre a las 21:05 (cena) sin mesa, juega y abandona
  ev("play_open", "bbbbbbbb", "2026-12-19T20:05:00Z", { mesa: null, idioma: "en" }),
  ev("game_started", "bbbbbbbb", "2026-12-19T20:06:00Z", { juego: "impostor", mesa: null }),
  ev("game_exited", "bbbbbbbb", "2026-12-19T20:07:00Z", { juego: "impostor", mesa: null }),
  // Sesión C: abre a las 18:00 (fuera de servicio) y no juega
  ev("play_open", "cccccccc", "2026-12-19T17:00:00Z", { mesa: 21 }),
];

test("tasas: participación, finalización, repetición y conversión", () => {
  const m = calcularMetricas(eventos, [{ conocido: "tiktok", primera_vez: true }, { conocido: null, primera_vez: false }, { conocido: "google_maps", primera_vez: true }],
    [{ origen_primero: "play_result", created_at: "2026-12-19T13:16:00Z" }, { origen_primero: "reservation", created_at: "2026-12-19T13:00:00Z" }], []);
  assert.equal(m.embudo.abiertas, 3);
  assert.equal(m.tasas.participacion, 66.7);
  assert.equal(m.tasas.finalizacion, 50);
  assert.equal(m.tasas.repeticion, 50);
  assert.equal(m.embudo.clubAlta, 1); // solo socios que vinieron del juego
  assert.equal(m.tasas.conversionClubVisto, 100);
  assert.equal(m.tasas.primeraVez, 66.7);
  assert.equal(m.mesas.distintas, 2);
  assert.equal(m.mesas.sesionesSinMesa, 1);
  assert.deepEqual(m.porServicio, { comida: 1, cena: 1, fuera: 1 });
  assert.equal(m.porHora["14"], 1);
  assert.equal(m.porHora["21"], 1);
  assert.deepEqual(m.porJuego.duelo, { empezadas: 2, terminadas: 1, abandonadas: 0, finalizacion: 50 });
  assert.equal(m.porJuego.impostor.abandonadas, 1);
  assert.equal(m.descuadres, 0);
});

test("cuadre: detecta un alta sin evento y suma los errores de escritura", () => {
  const m = calcularMetricas(
    eventos.filter((e) => e.evento !== "club_registered"),
    [],
    [{ origen_primero: "play_home", created_at: "2026-12-19T13:16:00Z" }],
    [{ tipo: "evento_alta", cantidad: 1 }, { tipo: "eventos_lote", cantidad: 4 }],
  );
  assert.equal(m.descuadres, 1);
  assert.deepEqual(m.cuadre[0], { dia: "2026-12-19", socios: 1, eventos: 0, diferencia: 1 });
  assert.deepEqual(m.errores, { evento_alta: 1, eventos_lote: 4 });
});

test("servicio según horario de Karuma (hora de Valencia)", () => {
  assert.equal(servicio("2026-12-19T12:00:00Z"), "comida");  // 13:00
  assert.equal(servicio("2026-12-19T16:00:00Z"), "fuera");   // 17:00
  assert.equal(servicio("2026-12-19T22:30:00Z"), "cena");    // 23:30
  assert.equal(servicio("2026-12-19T22:31:00Z"), "fuera");   // 23:31
  assert.equal(servicio("2026-07-19T11:00:00Z"), "comida");  // verano UTC+2 → 13:00
});
