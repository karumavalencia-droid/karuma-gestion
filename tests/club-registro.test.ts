import test from "node:test";
import assert from "node:assert/strict";

import { clubRateLimited, normalizarTelefono, validarRegistro } from "../lib/club/registro";

const base = { nombre: "Lucía", telefono: "612 345 678", aceptaPrivacidad: true, mayor14: true, idioma: "es" };

test("normaliza móviles españoles y extranjeros", () => {
  assert.equal(normalizarTelefono("612 345 678"), "+34612345678");
  assert.equal(normalizarTelefono("+34 612-345-678"), "+34612345678");
  assert.equal(normalizarTelefono("0034612345678"), "+34612345678");
  assert.equal(normalizarTelefono("+33 6 12 34 56 78"), "+33612345678");
  assert.equal(normalizarTelefono("+86 138 0013 8000"), "+8613800138000");
  assert.equal(normalizarTelefono("12345"), null);
  assert.equal(normalizarTelefono("+34 512 345 678"), null);
});

test("acepta un alta mínima y deja el marketing desmarcado por defecto", () => {
  const r = validarRegistro(base);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.telefono, "+34612345678");
    assert.equal(r.data.aceptaMarketing, false);
    assert.equal(r.data.email, null);
    assert.equal(r.data.cumpleDia, null);
  }
});

test("exige privacidad y 14 años", () => {
  assert.deepEqual(validarRegistro({ ...base, aceptaPrivacidad: false }), { ok: false, error: "privacidad", field: "privacidad" });
  assert.deepEqual(validarRegistro({ ...base, aceptaPrivacidad: "true" }), { ok: false, error: "privacidad", field: "privacidad" });
  assert.deepEqual(validarRegistro({ ...base, mayor14: false }), { ok: false, error: "edad", field: "edad" });
});

test("valida cumpleaños completo y real", () => {
  assert.equal(validarRegistro({ ...base, cumpleDia: 29, cumpleMes: 2 }).ok, true);
  assert.equal(validarRegistro({ ...base, cumpleDia: "15", cumpleMes: "8" }).ok, true);
  assert.equal(validarRegistro({ ...base, cumpleDia: 31, cumpleMes: 4 }).ok, false);
  assert.equal(validarRegistro({ ...base, cumpleDia: 10 }).ok, false);
  assert.equal(validarRegistro({ ...base, cumpleDia: 10, cumpleMes: 13 }).ok, false);
});

test("rechaza email mal escrito y nombre vacío", () => {
  assert.equal(validarRegistro({ ...base, email: "lucia@" }).ok, false);
  assert.equal(validarRegistro({ ...base, nombre: " " }).ok, false);
  const r = validarRegistro({ ...base, email: " Lucia@Mail.COM " });
  assert.equal(r.ok && r.data.email, "lucia@mail.com");
});

test("el campo trampa marca spam y mesa/juego raros se ignoran", () => {
  assert.deepEqual(validarRegistro({ ...base, web: "http://spam" }), { ok: false, error: "spam" });
  const r = validarRegistro({ ...base, mesa: 500, juego: "<script>", idioma: "xx" });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.mesa, null);
    assert.equal(r.data.juego, null);
    assert.equal(r.data.idioma, "es");
  }
});

test("limita altas repetidas desde la misma IP", () => {
  const ip = `test-${Math.random()}`;
  for (let i = 0; i < 5; i++) assert.equal(clubRateLimited(ip, 1000 + i), false);
  assert.equal(clubRateLimited(ip, 2000), true);
  assert.equal(clubRateLimited(ip, 1000 + 11 * 60 * 1000), false);
});
