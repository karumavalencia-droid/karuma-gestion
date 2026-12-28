import test from "node:test";
import assert from "node:assert/strict";
import { crearPartida, PUNTOS, RETO_CELDAS, RETO_MAX, RETO_MS, validarReto } from "../lib/club/retos";

test("la misma semilla da la misma partida y otra semilla, otra", () => {
  assert.deepEqual(crearPartida(42), crearPartida(42));
  assert.notDeepEqual(crearPartida(42), crearPartida(43));
});

test("las piezas caben en el tiempo, no se pisan y no superan el máximo", () => {
  for (let s = 1; s <= 300; s++) {
    const ps = crearPartida(s * 7919);
    const hasta = new Array<number>(RETO_CELDAS).fill(-1);
    let max = 0;
    for (const p of ps) {
      assert.ok(p.celda >= 0 && p.celda < RETO_CELDAS);
      assert.ok(p.sale + p.dura <= RETO_MS + 100);
      assert.ok(p.sale >= hasta[p.celda], "dos piezas en la misma celda");
      hasta[p.celda] = p.sale + p.dura;
      max += Math.max(0, PUNTOS[p.tipo]);
    }
    assert.ok(max > 20 && max <= RETO_MAX, `máximo ${max}`);
  }
});

test("validarReto descarta lo que no cumple", () => {
  const sesion = "abc123def456";
  const id = "123e4567-e89b-12d3-a456-426614174000";
  assert.deepEqual(validarReto({ accion: "buscar", sesion, mesa: 7 }), { accion: "buscar", sesion, mesa: 7 });
  assert.equal((validarReto({ accion: "buscar", sesion, mesa: 99 }) as { mesa: null }).mesa, null);
  assert.deepEqual(validarReto({ accion: "turno", sesion, id, pts: 5, fin: true }), { accion: "turno", sesion, id, pts: 5, fin: true });
  for (const malo of [null, {}, { accion: "buscar" }, { accion: "turno", sesion, id: "x", pts: 1 }, { accion: "solo", sesion, pts: 9999 }, { accion: "solo", sesion, pts: 1.5 }, { accion: "borrar", sesion, pts: 1 }]) {
    assert.equal(validarReto(malo), null);
  }
});
