import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { NextRequest } from "next/server";

// Base de datos inventada en memoria: comprueba el «deshacer» del servidor sin tocar Supabase.
type Row = Record<string, unknown>;
let rows: Row[] = [];
let server: Server;
let call: (body: unknown) => Promise<{ status: number; error?: string }>;

const row = (over: Row): Row => ({ id: "r1", fecha: "2027-01-16", servicio: "cena", hora_inicio: "20:00:00", duracion_min: 90, personas: 2, mesa_ids: [5], estado: "Finalizada", notas: "",
  cliente_id: null, seated_at: "2027-01-16T19:05:00.000Z", finished_at: new Date().toISOString(), updated_at: "v1", ...over });

before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url!, "http://x");
      const table = url.pathname.split("/").pop();
      const id = url.searchParams.get("id")?.replace("eq.", "");
      const single = String(req.headers.accept).includes("pgrst.object");
      let out: Row[] = [];
      if (table === "mesas") out = [{ id: 5 }];
      else if (table === "reservas") {
        out = rows.filter((r) => !id || r.id === id);
        if (req.method === "PATCH") out.forEach((r) => Object.assign(r, JSON.parse(raw)));
      }
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(single ? out[0] ?? null : out));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as { port: number };
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "prueba";
  const { POST } = await import("../app/api/reservas/actualizar-estado/route");
  const { createSessionToken, SESSION_COOKIE_NAME } = await import("../lib/auth/session");
  const token = await createSessionToken({ name: "Prueba", email: "prueba@example.test", role: "owner", employeeId: null });
  call = async (body) => {
    const res = await POST(new NextRequest("http://localhost/api/reservas/actualizar-estado", { method: "POST", headers: { cookie: `${SESSION_COOKIE_NAME}=${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
    return { status: res.status, ...(await res.json()) };
  };
});
after(() => { server.closeAllConnections(); server.close(); });

test("deshacer «se fue» conserva mesa y hora de entrada", async () => {
  rows = [row({})];
  assert.equal((await call({ id: "r1", estado: "sentada", deshacer: true })).status, 200);
  assert.deepEqual([rows[0].estado, rows[0].seated_at, rows[0].finished_at, rows[0].mesa_ids], ["Sentado", "2027-01-16T19:05:00.000Z", null, [5]]);
});
test("no se deshace si la mesa ya tiene a otro grupo", async () => {
  rows = [row({}), row({ id: "r2", estado: "WalkIn", finished_at: null })];
  assert.equal((await call({ id: "r1", estado: "sentada", deshacer: true })).status, 409);
  assert.equal(rows[0].estado, "Finalizada");
  // La voz lo pide expresamente, como quien confirma a mano.
  assert.equal((await call({ id: "r1", estado: "sentada", deshacer: true, confirmarConflicto: true })).status, 200);
});
test("no se deshace pasado el margen, ni una cancelada, ni sin pedirlo expresamente", async () => {
  rows = [row({ finished_at: new Date(Date.now() - 11 * 60_000).toISOString() })];
  assert.equal((await call({ id: "r1", estado: "sentada", deshacer: true })).status, 409);
  rows = [row({ estado: "Cancelada" })];
  assert.equal((await call({ id: "r1", estado: "sentada", deshacer: true })).status, 409);
  rows = [row({})];
  assert.equal((await call({ id: "r1", estado: "sentada" })).status, 409);
  assert.equal(rows[0].estado, "Finalizada");
});

test("volver a sentar tras un error conserva la hora de entrada; una hora imposible no se acepta", async () => {
  const seated = new Date(Date.now() - 3600_000).toISOString();
  rows = [row({ estado: "Confirmada", seated_at: null, finished_at: null })];
  assert.equal((await call({ id: "r1", estado: "walkin", mesaIds: [5], confirmarConflicto: true, sentadaDesde: seated })).status, 200);
  assert.deepEqual([rows[0].estado, rows[0].seated_at], ["WalkIn", seated]);
  rows = [row({ estado: "Confirmada", seated_at: null, finished_at: null })];
  await call({ id: "r1", estado: "sentada", mesaIds: [5], sentadaDesde: "2030-01-01T00:00:00Z" });
  assert.ok(Math.abs(Date.parse(String(rows[0].seated_at)) - Date.now()) < 60_000);
});

test("cancelar una reserva sin mesa no cambia otra ni cancela un grupo ya sentado", async () => {
  rows = [row({ estado: "Confirmada", mesa_ids: [], finished_at: null, seated_at: null }), row({ id: "r2", estado: "Sentado", finished_at: null })];
  assert.equal((await call({ id: "r1", estado: "cancelada" })).status, 200);
  assert.equal((await call({ id: "r2", estado: "cancelada" })).status, 409);
  assert.deepEqual(rows.map(r => r.estado), ["Cancelada", "Sentado"]);
});
