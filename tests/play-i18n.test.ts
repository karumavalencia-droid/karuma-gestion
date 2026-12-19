import test from "node:test";
import assert from "node:assert/strict";

import * as content from "../app/play/content";
import { TXT } from "../app/play/juegos/textos-duelos";
import { TXT_BLASTER } from "../app/play/juegos/textos-blaster";
import { EXT } from "../app/play/i18n-ext";
import { traducir, type Tri } from "../app/play/i18n";

// Reúne todos los Tri del contenido para comprobar las traducciones.
function tris(v: unknown, out: Tri[] = []): Tri[] {
  if (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "string")) out.push(v as Tri);
  else if (v && typeof v === "object") Object.values(v).forEach((x) => tris(x, out));
  return out;
}
const todos = [...tris(content), ...tris(TXT), ...tris(TXT_BLASTER)];

test("los tres idiomas requeridos tienen texto en todos los Tri", () => {
  for (const t of todos) for (const s of t) assert.ok(s.trim().length > 0, `texto vacío en ${JSON.stringify(t)}`);
});

test("no hay traducciones extendidas huérfanas (clave = texto en español existente)", () => {
  const es = new Set(todos.map((t) => t[0]));
  for (const [lang, dic] of Object.entries(EXT)) {
    for (const k of Object.keys(dic)) assert.ok(es.has(k), `${lang}: clave sin texto en español: «${k}»`);
  }
});

test("idioma extendido usa su traducción o vuelve al inglés", () => {
  assert.equal(traducir(content.UI.heroT, "fr"), "Qui joue aujourd’hui ?");
  assert.equal(traducir(content.UI.fbAnon, "fr"), content.UI.fbAnon[1]);
  assert.equal(traducir(content.UI.heroT, "zh"), content.UI.heroT[2]);
});

test("Sushi Blaster tiene sus textos en los 5 idiomas extendidos", () => {
  for (const lang of ["fr", "it", "de", "ru", "ar"] as const) {
    for (const t of tris(TXT_BLASTER)) assert.ok(EXT[lang][t[0]], `${lang}: falta «${t[0]}»`);
  }
});
