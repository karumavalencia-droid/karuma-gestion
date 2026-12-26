// Registro único de juegos de KARUMA PLAY.
// Para añadir un juego: crea su componente en esta carpeta, añádelo aquí y
// colócalo en una escena (ESCENAS más abajo). Ver docs/KARUMA_PLAY_JUEGOS.md.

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
} satisfies Record<string, JuegoDef>;

export type JuegoId = keyof typeof JUEGOS;
export type Eleccion = { juego: JuegoId; modo?: string };
export type Escena = "dos" | "amigos" | "familia";

// Portada: empiezan con un toque, sin escena ni pantalla de reglas.
// El modo ("dos" o "cpu") lo elige el propio botón.
export const RAPIDOS: { juego: "blaster" | "duelo"; desc: Tri }[] = [
  { juego: "blaster", desc: UI.rapBlaster },
  { juego: "duelo", desc: UI.rapDuelo },
];

// Propuestas de "Otro juego" al terminar (se quita el que se acaba de jugar).
export const SIGUIENTES: Eleccion[] = [{ juego: "blaster" }, { juego: "duelo" }, { juego: "noterias" }, { juego: "palillos" }];

const FOTO = "/images/karuma/restosuite";

// Las dos primeras de cada escena son las recomendadas; el resto va en "Más juegos".
export const ESCENAS: Record<Escena, { nombre: Tri; desc: Tri; foto: string; reco: Eleccion[]; mas: Eleccion[] }> = {
  dos: {
    nombre: UI.escDos, desc: UI.escDosD, foto: `${FOTO}/035-nigiri-salmon.jpg`,
    // Blaster y Duelo ya están en la portada (RAPIDOS).
    reco: [{ juego: "noterias" }, { juego: "palillos" }],
    mas: [{ juego: "probable", modo: "pareja" }, { juego: "trivia" }, { juego: "probable", modo: "valencia" }, { juego: "ronda" }, { juego: "blaster" }, { juego: "duelo" }],
  },
  amigos: {
    nombre: UI.escAmigos, desc: UI.escAmigosD, foto: `${FOTO}/052-dragon-roll.jpg`,
    reco: [{ juego: "wasabi" }, { juego: "noterias" }],
    mas: [{ juego: "impostor" }, { juego: "probable", modo: "valencia" }, { juego: "probable", modo: "amigos" }, { juego: "probable", modo: "picante" }, { juego: "trivia" }, { juego: "ronda" }, { juego: "duelo" }, { juego: "palillos" }, { juego: "blaster" }],
  },
  familia: {
    nombre: UI.escFamilia, desc: UI.escFamiliaD, foto: `${FOTO}/079-takoyaki.jpeg`,
    reco: [{ juego: "noterias" }, { juego: "palillos" }],
    mas: [{ juego: "wasabi" }, { juego: "trivia" }, { juego: "blaster" }, { juego: "probable", modo: "familia" }, { juego: "duelo" }, { juego: "impostor" }, { juego: "ronda" }],
  },
};
