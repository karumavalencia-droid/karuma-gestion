// Idiomas de KARUMA PLAY.
//
// Requeridos: español, inglés y chino. Cada texto es un Tri = [es, en, zh].
// Al ser una tupla de 3, si falta uno de los tres la compilación (tsc / next
// build) falla: es imposible publicar un texto sin las tres versiones.
//
// Extendidos: francés, italiano, alemán, ruso y árabe. Viven en i18n-ext.ts,
// indexados por el texto en español. Si falta una traducción se muestra la
// versión en inglés (no la española): un turista francés o ruso suele leer
// mejor inglés que español. Para volver al español, cambia FALLBACK_EXT.

import { EXT } from "./i18n-ext";

export type Tri = [string, string, string];

export const REQUERIDOS = ["es", "en", "zh"] as const;
export const EXTENDIDOS = ["fr", "it", "de", "ru", "ar"] as const;
export type Lang = (typeof REQUERIDOS)[number] | (typeof EXTENDIDOS)[number];
export const LANGS: Lang[] = [...REQUERIDOS, ...EXTENDIDOS];

export const NOMBRE_IDIOMA: Record<Lang, string> = {
  es: "Español", en: "English", zh: "中文", fr: "Français", it: "Italiano", de: "Deutsch", ru: "Русский", ar: "العربية",
};

const IDX: Record<(typeof REQUERIDOS)[number], 0 | 1 | 2> = { es: 0, en: 1, zh: 2 };
const FALLBACK_EXT: 0 | 1 = 1; // 1 = inglés, 0 = español

export function esRequerido(l: Lang): l is (typeof REQUERIDOS)[number] {
  return (REQUERIDOS as readonly string[]).includes(l);
}

export function traducir(v: Tri, lang: Lang): string {
  if (esRequerido(lang)) return v[IDX[lang]];
  return EXT[lang]?.[v[0]] ?? v[FALLBACK_EXT];
}

export const esRtl = (l: Lang) => l === "ar";

/** Locale para fechas. */
export const LOCALE: Record<Lang, string> = {
  es: "es-ES", en: "en-GB", zh: "zh-CN", fr: "fr-FR", it: "it-IT", de: "de-DE", ru: "ru-RU", ar: "ar",
};
