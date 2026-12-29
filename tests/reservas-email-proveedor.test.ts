import { afterEach, test } from "node:test";
import assert from "node:assert/strict";

import {
  gmailConfigurado,
  reservationConfirmationResendKey,
  sendReservationConfirmationEmail,
} from "../lib/reservas/email";

const originalFetch = globalThis.fetch;

const limpiar = () => {
  delete process.env.RESERVAS_GMAIL_USER;
  delete process.env.RESERVAS_GMAIL_APP_PASSWORD;
  delete process.env.RESEND_API_KEY;
  delete process.env.RESERVAS_EMAIL_FROM;
  globalThis.fetch = originalFetch;
};

afterEach(limpiar);

test("sin variables de Gmail no se considera configurado", () => {
  limpiar();
  assert.equal(gmailConfigurado(), false);
});

test("con solo una de las dos, tampoco", () => {
  limpiar();
  process.env.RESERVAS_GMAIL_USER = "reservas@karuma.es";
  assert.equal(gmailConfigurado(), false);

  limpiar();
  process.env.RESERVAS_GMAIL_APP_PASSWORD = "abcdefghijklmnop";
  assert.equal(gmailConfigurado(), false);
});

test("con las dos, se usa Gmail", () => {
  process.env.RESERVAS_GMAIL_USER = "reservas@karuma.es";
  process.env.RESERVAS_GMAIL_APP_PASSWORD = "abcdefghijklmnop";
  assert.equal(gmailConfigurado(), true);
});

test("una variable en blanco no cuenta como configurada", () => {
  process.env.RESERVAS_GMAIL_USER = "   ";
  process.env.RESERVAS_GMAIL_APP_PASSWORD = "abcdefghijklmnop";
  assert.equal(gmailConfigurado(), false);
});

test("sin Gmail configurado, la confirmación se envía por Resend", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESERVAS_EMAIL_FROM = "Karuma Sushi <reservas@send.karuma.es>";

  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response('{"id":"email_test"}', { status: 200 });
  }) as typeof fetch;

  const result = await sendReservationConfirmationEmail({
    to: "cliente@example.com",
    nombre: "Cliente",
    fecha: "2026-08-20",
    hora: "21:00",
    servicio: "cena",
    personas: 2,
    reservaId: "reserva-test-123",
    mesaIds: [1],
  });

  assert.deepEqual(result, { sent: true });
  assert.equal(requestUrl, "https://api.resend.com/emails");
  assert.equal(
    (requestInit?.headers as Record<string, string>)["Idempotency-Key"],
    "reservation-confirmation-reserva-test-123",
  );
});

test("el reenvío usa la clave de idempotencia indicada", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESERVAS_EMAIL_FROM = "Karuma Sushi <reservas@send.karuma.es>";

  let requestInit: RequestInit | undefined;
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requestInit = init;
    return new Response('{"id":"email_resend_test"}', { status: 200 });
  }) as typeof fetch;

  const result = await sendReservationConfirmationEmail({
    to: "cliente@example.com",
    nombre: "Cliente",
    fecha: "2026-08-20",
    hora: "21:00",
    servicio: "cena",
    personas: 2,
    reservaId: "reserva-test-456",
    mesaIds: [1],
  }, { idempotencyKey: "reservation-confirmation-resend-custom" });

  assert.deepEqual(result, { sent: true });
  assert.equal(
    (requestInit?.headers as Record<string, string>)["Idempotency-Key"],
    "reservation-confirmation-resend-custom",
  );
});

test("la clave de reenvío evita dobles clics durante cinco minutos", () => {
  const start = Date.UTC(2026, 7, 16, 12, 0, 0);
  assert.equal(
    reservationConfirmationResendKey("reserva-1", start),
    reservationConfirmationResendKey("reserva-1", start + 4 * 60 * 1000),
  );
  assert.notEqual(
    reservationConfirmationResendKey("reserva-1", start),
    reservationConfirmationResendKey("reserva-1", start + 5 * 60 * 1000),
  );
});

test("recordatorio de asistencia incluye ambos enlaces y deduplica por versión de cita", async () => {
  const { sendReservationAttendanceEmail } = await import("../lib/reservas/email");
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESERVAS_EMAIL_FROM = "Karuma <reservas@karuma.es>";
  let sent: { key: string | null; html: string } | undefined;
  globalThis.fetch = async (_url, init) => {
    sent = { key: new Headers(init?.headers).get("Idempotency-Key"), html: JSON.parse(String(init?.body)).html };
    return new Response("{}", { status: 200 });
  };
  const yes = "https://www.karuma.es/reservas/asistencia?id=a&action=confirmar&t=token";
  const no = "https://www.karuma.es/reservas/asistencia?id=a&action=cancelar&t=token";
  const r = await sendReservationAttendanceEmail({
    to: "prueba@example.com", nombre: "Invitada", fecha: "2026-12-11",
    hora: "20:00", personas: 2, reservaId: "a", slotVersion: 4, confirmar: yes, cancelar: no,
  });
  assert.equal(r.sent, true);
  assert.equal(sent?.key, "reservation-attendance-a-4");
  assert.match(sent!.html, /action=confirmar&amp;t=token.*Confirmar reserva/);
  assert.match(sent!.html, /action=cancelar&amp;t=token.*Cancelar reserva/);
});

test("hora de asistencia: viernes y sábado 60 min antes, incluyendo horario de verano", async () => {
  const { madridNow, tocaEnviar } = await import("../lib/reservas/asistencia");
  const cita = { id: "a", fecha: "2026-12-11", hora_inicio: "20:00:00", attendance_slot_version: 0 };
  assert.equal(tocaEnviar(cita, madridNow(new Date("2026-12-11T17:59:00Z"))), false);
  assert.equal(tocaEnviar(cita, madridNow(new Date("2026-12-11T18:00:00Z"))), true);
  assert.equal(tocaEnviar(cita, madridNow(new Date("2026-12-11T18:11:00Z"))), false);
  assert.equal(tocaEnviar({ ...cita, fecha: "2026-07-11" }, madridNow(new Date("2026-07-11T17:00:00Z"))), true);
  assert.equal(tocaEnviar({ ...cita, fecha: "2026-07-12" }, madridNow(new Date("2026-07-12T17:00:00Z"))), false);
});

test("enlaces de asistencia se vinculan a la acción y versión y no usan un secreto por defecto", async () => {
  const { tokenAsistencia, verificarTokenAsistencia } = await import("../lib/reservas/asistencia");
  const previous = process.env.KARUMA_AUTH_SECRET;
  const previousSb = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const cita = { id: "a", fecha: "2026-12-11", hora_inicio: "20:00:00", attendance_slot_version: 0 };
  try {
    delete process.env.KARUMA_AUTH_SECRET;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert.equal(tokenAsistencia(cita, "confirmar"), null);
    process.env.KARUMA_AUTH_SECRET = "test-only-signing-key";
    const token = tokenAsistencia(cita, "confirmar")!;
    assert.equal(verificarTokenAsistencia(cita, "confirmar", token), true);
    assert.equal(verificarTokenAsistencia(cita, "cancelar", token), false);
    assert.equal(verificarTokenAsistencia({ ...cita, id: "b" }, "confirmar", token), false);
    assert.equal(verificarTokenAsistencia({ ...cita, hora_inicio: "21:00:00" }, "confirmar", token), false);
    assert.equal(verificarTokenAsistencia({ ...cita, attendance_slot_version: 1 }, "confirmar", token), false);
    assert.equal(verificarTokenAsistencia(cita, "confirmar", "token"), false);
  } finally {
    if (previous === undefined) delete process.env.KARUMA_AUTH_SECRET;
    else process.env.KARUMA_AUTH_SECRET = previous;
    if (previousSb === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previousSb;
  }
});

test("abrir un enlace de asistencia no cancela; solo el botón POST envía la respuesta", async () => {
  const { GET, POST } = await import("../app/reservas/asistencia/route");
  const { tokenAsistencia } = await import("../lib/reservas/asistencia");
  const previous = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    KARUMA_AUTH_SECRET: process.env.KARUMA_AUTH_SECRET,
  };
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: "https://example.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "test-db-key",
    KARUMA_AUTH_SECRET: "test-only-signing-key",
  });
  const cita = {
    id: "00000000-0000-4000-8000-000000000001",
    fecha: "2026-12-11",
    hora_inicio: "20:00:00",
    attendance_slot_version: 3,
  };
  const writes: unknown[] = [];
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === "/rest/v1/reservas") return Response.json(cita);
    if (url.pathname === "/rest/v1/rpc/responder_reserva_asistencia") {
      writes.push(JSON.parse(String(init?.body)));
      return Response.json("cancelada");
    }
    throw new Error("Ruta Supabase no esperada en prueba");
  };
  try {
    const data = new URLSearchParams({ id: cita.id, action: "cancelar", t: tokenAsistencia(cita, "cancelar")! });
    const url = "https://www.karuma.es/reservas/asistencia";
    const opening = await GET(new Request(`${url}?${data}`));
    assert.equal(opening.status, 200);
    assert.equal(opening.headers.get("Referrer-Policy"), "no-referrer");
    assert.match(await opening.text(), /<form[^>]*method="post"/);
    assert.equal(writes.length, 0);
    data.set("action", "confirmar");
    assert.equal((await POST(new Request(url, { method: "POST", body: data }))).status, 404);
    assert.equal(writes.length, 0);
    data.set("action", "cancelar");
    const result = await POST(new Request(url, { method: "POST", body: data }));
    assert.equal(result.status, 200);
    assert.match(await result.text(), /Reserva cancelada/);
    assert.deepEqual(writes, [{ p_id: cita.id, p_version: 3, p_accion: "cancelar" }]);
  } finally {
    for (const [k,v] of Object.entries(previous)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("una reseña manda el texto aprobado y no duplica el envío concurrente", async () => {
  process.env.RESEND_API_KEY = "re_fixture";
  process.env.RESERVAS_EMAIL_FROM = "Karuma Sushi & Grill <reservas@example.com>";
  let requests = 0;
  let claimed = false;
  let recorded = false;
  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "https://api.resend.com/emails");
    requests++;
    const email = JSON.parse(String(init?.body));
    assert.equal(email.subject, "¿Qué tal tu visita a Karuma Sushi & Grill?");
    assert.match(email.text, /¿Qué te gustó y qué podríamos mejorar\?/);
    assert.match(email.html, /Dejar una reseña en Google Maps/);
    assert.equal(new Headers(init?.headers).get("idempotency-key"), "reservation-review-booking-fixture");
    return new Response('{"id":"fixture"}', { status: 200 });
  };
  const { deliverReservationReview } = await import("../lib/reservas/review-delivery");
  const db = { from(table: string) {
    assert.equal(table, "reservas");
    return { update(data: Record<string, unknown>) {
      const q = { eq: () => q, in: (campo: string, valores: string[]) => {
        assert.equal(campo, "estado");
        assert.deepEqual(valores, ["Finalizada", "Sentado"]);
        return q;
      }, gt: () => q, is: () => q, select: () => q, async maybeSingle() {
        if (data.review_email_claimed_at) {
          if (claimed) return { data: null, error: null };
          claimed = true;
        }
        if (data.review_email_sent_at) recorded = true;
        return { data: { id: "booking-fixture" }, error: null };
      } };
      return q;
    } };
  } } as unknown as Parameters<typeof deliverReservationReview>[0];
  const input = { to: "guest@example.com", nombre: "Guest", reservaId: "booking-fixture",
    reviewLink: "https://example.com/google-maps" };
  assert.deepEqual((await Promise.all([
    deliverReservationReview(db, input), deliverReservationReview(db, input),
  ])).map((r) => r.status).sort(), ["accepted", "skipped"]);
  assert.equal(requests, 1);
  assert.equal(recorded, true);
});

test("la confirmación de las comidas del 24 y 31 de diciembre de 2026 indica 24,90 €", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RESERVAS_EMAIL_FROM = "Karuma <reservas@karuma.es>";
  let message: { html: string; text: string } | undefined;
  globalThis.fetch = async (_url, init) => {
    message = JSON.parse(String(init?.body));
    return new Response('{"id":"holiday_email_fixture"}', { status: 200 });
  };
  for (const fecha of ["2026-12-24", "2026-12-31"]) {
    const result = await sendReservationConfirmationEmail({
      to: "fixture@example.com", nombre: "Prueba", fecha, hora: "13:30",
      servicio: "comida", personas: 2, reservaId: "fixture-" + fecha, mesaIds: [1],
    });
    assert.equal(result.sent, true);
    assert.match(message!.text, /24,90 €/);
    assert.match(message!.html, /24,90 €/);
    assert.doesNotMatch(message!.text, /19,90 €/);
  }
});

test("el cron de reseñas incluye mesas que la sala no ha finalizado", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app/api/cron/reservas-review-emails/route.ts", import.meta.url), "utf8");
  assert.match(source, /pendientes\("Finalizada", "finished_at", espera\.finalizada\)/);
  assert.match(source, /pendientes\("Sentado", "seated_at", espera\.sentada\)/);
});

test("las reseñas de la noche salen a las 23 h y nunca de madrugada", async () => {
  const { esperaResena } = await import("../lib/reservas/review-schedule");
  const normal = { finalizada: 3, sentada: 5 };
  const noche = { finalizada: 0, sentada: 1.5 };
  assert.deepEqual(esperaResena(new Date("2026-12-29T21:59:00Z")), normal);
  assert.deepEqual(esperaResena(new Date("2026-12-29T22:00:00Z")), noche);
  assert.deepEqual(esperaResena(new Date("2026-12-29T22:59:00Z")), noche);
  assert.equal(esperaResena(new Date("2026-12-29T23:00:00Z")), null);
  assert.equal(esperaResena(new Date("2026-12-30T09:59:00Z")), null);
  assert.deepEqual(esperaResena(new Date("2026-12-30T10:00:00Z")), normal);
  assert.deepEqual(esperaResena(new Date("2027-07-01T21:00:00Z")), noche);
});
