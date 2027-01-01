import assert from "node:assert/strict";
import test from "node:test";
import { visitasLabel } from "../lib/reservas/visitas-label";

test("la visita actual no convierte a un cliente nuevo en repetidor", () => {
  for (const estado of ["sentada", "walkin", "finished"] as const) {
    assert.equal(visitasLabel(1, estado).texto, "Primera vez");
    assert.equal(visitasLabel(2, estado).texto, "Ya ha venido · 2 visitas");
  }
});

test("antes de sentarse, una visita registrada es de otro día", () => {
  assert.equal(visitasLabel(0, "confirmada").texto, "Primera vez");
  assert.equal(visitasLabel(1, "confirmada").texto, "Ya ha venido · 1 visita");
});
