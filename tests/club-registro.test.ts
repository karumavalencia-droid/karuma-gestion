import test from "node:test";
import assert from "node:assert/strict";

import { normalizarTelefono, validarEventos, validarFeedback, validarRegistro } from "../lib/club/registro";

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

test("alta mínima: marketing desmarcado y origen por defecto del juego", () => {
  const r = validarRegistro(base);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.telefono, "+34612345678");
    assert.equal(r.data.aceptaMarketing, false);
    assert.equal(r.data.origen, "play_home");
    assert.equal(r.data.email, null);
  }
});

test("la página pública no puede declararse otro origen", () => {
  const ok = validarRegistro({ ...base, origen: "play_result" });
  assert.equal(ok.ok && ok.data.origen, "play_result");
  for (const o of ["staff", "reservation", "confirmation_email", "x"]) {
    const r = validarRegistro({ ...base, origen: o });
    assert.equal(r.ok && r.data.origen, "play_home");
  }
});

test("exige privacidad y 14 años, solo con true", () => {
  assert.deepEqual(validarRegistro({ ...base, aceptaPrivacidad: false }), { ok: false, error: "privacidad", field: "privacidad" });
  assert.deepEqual(validarRegistro({ ...base, aceptaPrivacidad: "true" }), { ok: false, error: "privacidad", field: "privacidad" });
  assert.deepEqual(validarRegistro({ ...base, mayor14: false }), { ok: false, error: "edad", field: "edad" });
  const m = validarRegistro({ ...base, aceptaMarketing: "true" });
  assert.equal(m.ok && m.data.aceptaMarketing, false);
});

test("valida cumpleaños completo y real", () => {
  assert.equal(validarRegistro({ ...base, cumpleDia: 29, cumpleMes: 2 }).ok, true);
  assert.equal(validarRegistro({ ...base, cumpleDia: "15", cumpleMes: "8" }).ok, true);
  assert.equal(validarRegistro({ ...base, cumpleDia: 31, cumpleMes: 4 }).ok, false);
  assert.equal(validarRegistro({ ...base, cumpleDia: 10 }).ok, false);
});

test("email, nombre, campo trampa y valores raros", () => {
  assert.equal(validarRegistro({ ...base, email: "lucia@" }).ok, false);
  assert.equal(validarRegistro({ ...base, nombre: " " }).ok, false);
  assert.deepEqual(validarRegistro({ ...base, web: "http://spam" }), { ok: false, error: "spam" });
  const r = validarRegistro({ ...base, mesa: 500, juego: "<script>", idioma: "xx" });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.data.mesa, null);
    assert.equal(r.data.juego, null);
    assert.equal(r.data.idioma, "es");
  }
});

test("eventos: solo nombres acordados y sin datos personales", () => {
  const ev = validarEventos({
    eventos: [
      { evento: "play_open", sesion: "abc123def456", mesa: 12, idioma: "es" },
      { evento: "play_open", sesion: "abc123def456", mesa: 40 },
      { evento: "game_started", sesion: "abc123def456", juego: "probable", modo: "valencia" },
      { evento: "hackeo", sesion: "abc123def456" },
      { evento: "play_open", sesion: "corta" },
      { evento: "club_registered", sesion: "abc123def456", telefono: "+34612345678", juego: "Juego Raro!" },
    ],
  });
  // club_registered lo escribe solo el servidor: se descarta si llega del móvil.
  assert.equal(ev.length, 3);
  assert.equal(ev[1].mesa, null); // mesa 40 → desconocida, pero el evento se guarda
  assert.equal(ev[0].mesa, 12);
  assert.equal(ev[2].modo, "valencia");
  assert.equal(validarEventos({ eventos: [{ evento: "game_exited", sesion: "abc123def456", juego: "Juego Raro!", telefono: "+34612345678" }] })[0].juego, null);
  assert.equal("telefono" in validarEventos({ eventos: [{ evento: "game_exited", sesion: "abc123def456", telefono: "1" }] })[0], false);
  assert.equal(validarEventos({ eventos: Array.from({ length: 50 }, () => ({ evento: "play_open", sesion: "abc123def456" })) }).length, 30);
});

test("el alta guarda la sesión solo si tiene formato válido", () => {
  const ok = validarRegistro({ ...base, sesion: "abc123def456" });
  assert.equal(ok.ok && ok.data.sesion, "abc123def456");
  const mal = validarRegistro({ ...base, sesion: "<script>" });
  assert.equal(mal.ok && mal.data.sesion, null);
  const fr = validarRegistro({ ...base, idioma: "fr" });
  assert.equal(fr.ok && fr.data.idioma, "fr");
});

test("feedback: al menos una respuesta válida", () => {
  assert.equal(validarFeedback({ sesion: "abc123def456", conocido: "tiktok" }).ok, true);
  assert.equal(validarFeedback({ sesion: "abc123def456", primeraVez: false }).ok, true);
  assert.equal(validarFeedback({ sesion: "abc123def456" }).ok, false);
  assert.equal(validarFeedback({ sesion: "abc123def456", conocido: "tv" }).ok, false);
});
