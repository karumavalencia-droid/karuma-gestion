import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { NextRequest } from "next/server";

// Base de datos inventada en memoria: comprueba el intercambio de mesas del servidor sin tocar Supabase.
type Row = Record<string, unknown>;
let rows: Row[] = [], events: Row[] = [], blocked = "", version = 0;
let server: Server;
let call: (body: unknown) => Promise<{ status: number; error?: string }>;
const row = (over: Row): Row => ({ fecha: "2027-01-16", servicio: "cena", hora_inicio: "20:00:00", duracion_min: 90, personas: 2, estado: "Confirmada", notas: "", updated_at: "v0", ...over });
const tables = () => rows.map((r) => (r.mesa_ids as number[]).join("+"));

before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url!, "http://x"), table = url.pathname.split("/").pop();
      const f = (k: string) => url.searchParams.get(k);
      const list = (v: string | null) => v?.startsWith("in.") ? v.slice(4, -1).split(",") : v ? [v.replace("eq.", "")] : null;
      const ids = list(f("id"));
      let out: Row[] = [];
      if (table === "mesas") out = [5, 6, 7, 8].filter((x) => ids!.includes(String(x))).map((id) => ({ id }));
      else if (table === "reservas_historial") { const e = JSON.parse(raw); events.push(...(Array.isArray(e) ? e : [e])); }
      else if (table === "reservas") {
        out = rows.filter((r) => (!ids || ids.includes(String(r.id))) && (!f("updated_at") || f("updated_at") === `eq.${r.updated_at}`));
        if (req.method === "PATCH") {
          out = out.filter((r) => r.id !== blocked);
          out.forEach((r) => Object.assign(r, JSON.parse(raw), { updated_at: `v${++version}` }));
        }
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(String(req.headers.accept).includes("pgrst.object") ? out[0] ?? null : out));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "prueba";
  const { POST } = await import("../app/api/reservas/actualizar/route");
  const { createSessionToken, SESSION_COOKIE_NAME } = await import("../lib/auth/session");
  const token = await createSessionToken({ name: "Prueba", email: "prueba@example.test", role: "owner", employeeId: null });
  call = async (body) => {
    const res = await POST(new NextRequest("http://x/api/reservas/actualizar", { method: "POST", body: JSON.stringify(body), headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` } }));
    return { status: res.status, ...(await res.json()) };
  };
});
after(() => { server.close(); server.closeAllConnections(); });
beforeEach(() => { events = []; blocked = ""; rows = [row({ id: "a", mesa_ids: [5] }), row({ id: "b", mesa_ids: [6, 7] })]; });
const swap = { action: "intercambiar", id: "a", otraId: "b" };

test("intercambio: cambia las dos y deja historial de las dos", async () => {
  assert.equal((await call(swap)).status, 200);
  assert.deepEqual(tables(), ["6+7", "5"]);
  assert.deepEqual(events.map((e) => e.detalle), ["mesa 6+7", "mesa 5"]);
});
for (const id of ["a", "b"]) test(`intercambio: si ${id} no se puede guardar, no cambia ninguna`, async () => {
  blocked = id;
  assert.equal((await call(swap)).status, 409);
  assert.deepEqual(tables(), ["5", "6+7"]);
  assert.equal(events.length, 0);
});
test("intercambio: avisa en el historial si pisa a un tercero", async () => {
  rows.push(row({ id: "c", mesa_ids: [6] }));
  assert.equal((await call(swap)).status, 200);
  assert.deepEqual(events.map((e) => e.detalle), ["solapamiento por edición manual · mesa 6+7", "mesa 5"]);
});
test("intercambio: rechaza canceladas, otro día y la misma reserva", async () => {
  rows[1].estado = "Cancelada";
  assert.equal((await call(swap)).status, 409);
  rows[1] = row({ id: "b", mesa_ids: [6], fecha: "2027-01-17" });
  assert.equal((await call(swap)).status, 409);
  assert.equal((await call({ ...swap, otraId: "a" })).status, 400);
  assert.equal(tables()[0], "5");
});

test("asistencia: se marca, se quita y queda en el historial", async () => {
  assert.equal((await call({ action: "asistencia", id: "a", confirmada: true })).status, 200);
  assert.ok(rows[0].attendance_confirmed_at);
  assert.equal(rows[0].estado, "Confirmada");
  assert.equal(rows[1].attendance_confirmed_at, undefined);
  assert.equal((await call({ action: "asistencia", id: "a", confirmada: false })).status, 200);
  assert.equal(rows[0].attendance_confirmed_at, null);
  assert.deepEqual(events.map((e) => e.detalle), ["Asistencia confirmada por teléfono", "Confirmación de asistencia quitada"]);
});
test("asistencia: rechaza canceladas y peticiones sin respuesta", async () => {
  assert.equal((await call({ action: "asistencia", id: "a" })).status, 400);
  rows[0].estado = "Cancelada";
  assert.equal((await call({ action: "asistencia", id: "a", confirmada: true })).status, 409);
  assert.equal(events.length, 0);
});
test("cambiar mesa: el servidor deja mover a una mesa con gente y no toca a los sentados", async () => {
  rows[1].estado = "Sentado";
  assert.equal((await call({ action: "cambiar-mesa", id: "a", mesaIds: [6] })).status, 200);
  assert.deepEqual(tables(), ["6", "6+7"]);
  assert.deepEqual(events.map((e) => e.detalle), ["solapamiento por edición manual · mesa 6"]);
});
