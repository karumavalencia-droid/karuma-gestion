import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/vision/estado/route";
import { resumen } from "../components/vision/VisionPanel";
import { adminSessionUser } from "../lib/auth/server-accounts";
import { createSessionToken, SESSION_COOKIE_NAME, type SessionUser } from "../lib/auth/session";
import { ESTADOS_CAMARA, leerInforme, respuesta, SIN_NOTICIAS_S } from "../lib/vision/estado";
import { middleware } from "../middleware";

process.env.KARUMA_AUTH_SECRET = "vision-test-secret";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://vision-test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";

const URL_API = "https://www.karuma.es/api/vision/estado";
const clave = randomBytes(32).toString("base64url");
const informe = {
  servicio: true, sano: true, version: "0.1.0",
  camaras: [{ id: "cam2", simulada: false, estado: "en_linea", imagen: true }],
};

let fila: Record<string, unknown> | null;
let fallo: { status: number; code: string } | null;
let peticiones: number;
beforeEach(() => {
  process.env.VISION_DEVICE_SHA256 = createHash("sha256").update(clave).digest("hex");
  fila = null;
  fallo = null;
  peticiones = 0;
  globalThis.fetch = async (entrada, init) => {
    const url = String(entrada);
    // La comprobación de sesión de un empleado consulta su cuenta.
    if (url.includes("/rest/v1/users")) {
      return Response.json({ email: "e@example.com", session_version: 1, must_set_password: false });
    }
    assert.ok(url.includes("/rest/v1/vision_estado"), url);
    peticiones++;
    if (fallo) return Response.json({ code: fallo.code, message: "x" }, { status: fallo.status });
    if (init?.method === "POST") {
      fila = JSON.parse(String(init.body));
      return new Response(null, { status: 201 });
    }
    return Response.json(fila ? [fila] : []);
  };
});

const enviar = (cuerpo: unknown, autorizacion: string | null = `Bearer ${clave}`) =>
  POST(new NextRequest(URL_API, {
    method: "POST",
    body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
    headers: autorizacion ? { authorization: autorizacion } : {},
  }));

const usuarios: Record<string, SessionUser> = {
  "cuenta de oficina con rol owner": { name: "O", email: "o@example.com", role: "owner", employeeId: null },
  "cuenta compartida de oficina": { name: "O", email: "oficina@karuma.local", role: "manager", employeeId: null },
  "empleado con rol owner": { name: "E", email: "e@example.com", role: "owner", employeeId: "e", authMethod: "password", sessionVersion: 1 },
  "camarero": { name: "E", email: "e@example.com", role: "waiter", employeeId: "e", authMethod: "password", sessionVersion: 1 },
};
const con = async (ruta: string, u?: SessionUser) =>
  new NextRequest(`https://www.karuma.es${ruta}`, {
    headers: u ? { cookie: `${SESSION_COOKIE_NAME}=${await createSessionToken(u)}` } : {},
  });

test("solo la sesión de Admin lee el estado, también sin pasar por el middleware", async () => {
  assert.equal((await GET(await con("/api/vision/estado"))).status, 401);
  for (const [nombre, u] of Object.entries(usuarios)) {
    assert.equal((await GET(await con("/api/vision/estado", u))).status, 403, nombre);
  }
  assert.equal(peticiones, 0, "ni siquiera se consulta la base de datos");
  const r = await GET(await con("/api/vision/estado", adminSessionUser()));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "private, no-store");
});

test("el middleware cierra la página y la API a todos los demás", async () => {
  const pasa = (r: Response) => r.headers.get("x-middleware-next") === "1";
  for (const [nombre, u] of Object.entries(usuarios)) {
    for (const ruta of ["/vision", "/vision/lo-que-sea"]) {
      const r = await middleware(await con(ruta, u));
      assert.equal(r.status, 307, `${nombre} ${ruta}`);
      assert.ok(!r.headers.get("location")?.includes("/vision"));
    }
    assert.equal((await middleware(await con("/api/vision/estado", u))).status, 403, nombre);
  }
  assert.ok((await middleware(await con("/vision"))).headers.get("location")?.endsWith("/login"));
  assert.equal((await middleware(await con("/api/vision/estado"))).status, 401);
  assert.ok(pasa(await middleware(await con("/vision", adminSessionUser()))));
  assert.ok(pasa(await middleware(await con("/api/vision/estado", adminSessionUser()))));
  // El equipo solo puede enviar, y solo a esa dirección exacta.
  assert.ok(pasa(await middleware(new NextRequest(URL_API, { method: "POST" }))));
  assert.equal((await middleware(new NextRequest(URL_API, { method: "PUT" }))).status, 401);
  assert.equal((await middleware(new NextRequest(`${URL_API}/x`, { method: "POST" }))).status, 401);
});

test("solo el equipo puede enviar", async () => {
  const otra = randomBytes(32).toString("base64url");
  const huella = process.env.VISION_DEVICE_SHA256!;
  for (const a of [null, "", "Bearer ", `Bearer ${otra}`, `Bearer ${huella}`, clave]) {
    assert.equal((await enviar(informe, a)).status, 401, String(a));
  }
  for (const mal of ["", "abc", undefined]) {
    if (mal === undefined) delete process.env.VISION_DEVICE_SHA256;
    else process.env.VISION_DEVICE_SHA256 = mal;
    assert.equal((await enviar(informe)).status, 401, "sin configurar, cerrado");
  }
  assert.equal(peticiones, 0);
});

test("lo que envía el equipo es lo que ve el propietario", async () => {
  assert.equal((await enviar(informe)).status, 200);
  assert.deepEqual(fila!.informe, informe);
  const r = await (await GET(await con("/api/vision/estado", adminSessionUser()))).json();
  assert.equal(r.situacion, "al_dia");
  assert.deepEqual(r.informe, informe);
});

test("rechaza cualquier dato que no esté previsto", async () => {
  const camara = informe.camaras[0];
  const malos: unknown[] = [
    "", "[]", "null", {}, { ...informe, imagen: "data:image/png;base64,AAAA" },
    { ...informe, camaras: [{ ...camara, foto: "AAAA" }] },
    { ...informe, camaras: [{ ...camara, id: "rtsp://u:p@1.2.3.4" }] },
    { ...informe, camaras: [{ ...camara, estado: "otro" }] },
    { ...informe, camaras: [camara, camara] },
    { ...informe, camaras: Array.from({ length: 9 }, (_, i) => ({ ...camara, id: `c${i}` })) },
    { ...informe, version: "<b>" },
  ];
  for (const m of malos) assert.equal((await enviar(m)).status, 422, JSON.stringify(m));
  assert.equal((await enviar("x".repeat(5000))).status, 413);
  assert.equal(peticiones, 0);
  assert.ok(leerInforme({ servicio: false, sano: false, version: null, camaras: [] }));
});

test("los estados son los mismos que usa el servicio de cámaras", () => {
  const py = readFileSync(new URL("../vision/karuma_vision/captura.py", import.meta.url), "utf8");
  const enPython = [...py.matchAll(/^[A-Z_]+ = "([a-z_]+)"$/gm)].map((m) => m[1]);
  assert.deepEqual(enPython.sort(), [...ESTADOS_CAMARA].sort());
});

test("desplegado sin la tabla: «sin datos», no un error", async () => {
  fallo = { status: 404, code: "PGRST205" };
  const r = await GET(await con("/api/vision/estado", adminSessionUser()));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { situacion: "sin_datos" });
  assert.equal((await enviar(informe)).status, 503);
  fallo = { status: 500, code: "XX000" };
  assert.equal((await GET(await con("/api/vision/estado", adminSessionUser()))).status, 503);
});

test("un estado viejo nunca se presenta como actual", () => {
  const t = Date.parse("2027-01-02T12:00:00Z");
  const en = (s: number) => respuesta({ recibido_at: "2027-01-02T12:00:00Z", informe }, t + s * 1000);
  assert.equal(en(SIN_NOTICIAS_S).situacion, "al_dia");
  assert.equal(en(SIN_NOTICIAS_S + 1).situacion, "sin_noticias");
  assert.equal(resumen(en(0)).titulo, "全部正常");
  assert.equal(resumen(en(3600)).titulo, "主机没有消息");
  const simulada = { ...informe, camaras: [{ ...informe.camaras[0], simulada: true }] };
  assert.equal(resumen(respuesta({ recibido_at: "2027-01-02T12:00:00Z", informe: simulada }, t)).titulo, "模拟测试正常");
  assert.equal(respuesta({ recibido_at: "x", informe: { roto: 1 } }).situacion, "sin_datos");
});
