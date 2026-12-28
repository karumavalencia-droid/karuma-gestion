// Registro único de juegos de KARUMA PLAY.
// Para añadir un juego: crea su componente en esta carpeta, añádelo aquí y
// colócalo en la portada (DESTACADOS o MAS_JUEGOS más abajo). Ver docs/KARUMA_PLAY_JUEGOS.md.

import type { ComponentType } from "react";
import type { JuegoProps } from "../comun";
import type { Tri } from "../i18n";
import { MODOS, UI, type ModoProbable } from "../content";
import { Impostor, Probable, Ronda, Trivia } from "./Sociales";
import { Duelo, Palillos } from "./Duelos";
import { TXT as D } from "./textos-duelos";
import { Blaster } from "./Blaster";
import { TXT_BLASTER as SB } from "./textos-blaster";
import { Wasabi } from "./Wasabi";
import { TXT_WASABI as WA } from "./textos-wasabi";
import { NoTeRias } from "./NoTeRias";
import { TXT_NOTERIAS as NR } from "./textos-noterias";
import { Mesas } from "./Mesas";
import { TXT_MESAS as MM } from "./textos-mesas";

export interface JuegoDef {
  id: string;                         // a-z y _; se guarda en la estadística (máx. 24)
  nombre: Tri;
  desc: Tri;
  jugadores: [number, number];        // mínimo y máximo
  moviles: 1;                         // todos los juegos de mesa usan un solo móvil
  componente: ComponentType<JuegoProps>;
  modos?: Record<string, { nombre: Tri; desc: Tri }>;
}

const modosProbable = Object.fromEntries(
  (Object.keys(MODOS) as ModoProbable[]).map((m) => [m, { nombre: MODOS[m].nombre, desc: MODOS[m].desc }]),
);

export const JUEGOS = {
  probable: { id: "probable", nombre: UI.g1, desc: UI.g1d, jugadores: [2, 10], moviles: 1, componente: Probable, modos: modosProbable },
  impostor: { id: "impostor", nombre: UI.g2, desc: UI.g2d, jugadores: [3, 10], moviles: 1, componente: Impostor },
  trivia: { id: "trivia", nombre: UI.g3, desc: UI.g3d, jugadores: [1, 10], moviles: 1, componente: Trivia },
  ronda: { id: "ronda", nombre: UI.g4, desc: UI.g4d, jugadores: [2, 10], moviles: 1, componente: Ronda },
  palillos: { id: "palillos", nombre: D.palillos, desc: D.palillosD, jugadores: [2, 2], moviles: 1, componente: Palillos },
  duelo: { id: "duelo", nombre: D.duelo, desc: D.dueloD, jugadores: [1, 2], moviles: 1, componente: Duelo },
  blaster: { id: "blaster", nombre: SB.nombre, desc: SB.desc, jugadores: [1, 2], moviles: 1, componente: Blaster },
  wasabi: { id: "wasabi", nombre: WA.nombre, desc: WA.desc, jugadores: [3, 10], moviles: 1, componente: Wasabi },
  noterias: { id: "noterias", nombre: NR.nombre, desc: NR.desc, jugadores: [2, 10], moviles: 1, componente: NoTeRias },
  // Entre mesas: dos móviles. Se abre desde el aviso de la portada (RetoPortada).
  mesas: { id: "mesas", nombre: MM.nombre, desc: MM.desc, jugadores: [1, 10], moviles: 1, componente: Mesas },
} satisfies Record<string, JuegoDef>;

export type JuegoId = keyof typeof JUEGOS;
export type Eleccion = { juego: JuegoId; modo?: string };

// Portada: tres juegos que empiezan con un toque en la tarjeta, sin pantalla de
// reglas ni elección previa. El primero sale en grande.
export const DESTACADOS: { juego: "blaster" | "duelo" | "noterias"; modo: string; desc: Tri }[] = [
  { juego: "blaster", modo: "dos", desc: UI.rapBlaster },
  { juego: "duelo", modo: "dos", desc: UI.rapDuelo },
  { juego: "noterias", modo: "directo", desc: NR.desc },
];

// Los que también se pueden jugar a solas, contra el móvil (modo "cpu").
export const SOLO: ("blaster" | "duelo")[] = ["blaster", "duelo"];

// Propuestas de "Otro juego" al terminar (se quita el que se acaba de jugar).
export const SIGUIENTES: Eleccion[] = [{ juego: "blaster" }, { juego: "duelo" }, { juego: "noterias" }, { juego: "palillos" }];

// Resto de juegos, en una sola lista en la portada.
export const MAS_JUEGOS: Eleccion[] = [
  { juego: "palillos" }, { juego: "wasabi" }, { juego: "probable", modo: "amigos" },
  { juego: "impostor" }, { juego: "trivia" }, { juego: "ronda" },
];
