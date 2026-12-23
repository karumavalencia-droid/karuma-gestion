import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { createSessionToken, SESSION_COOKIE_NAME } from "../lib/auth/session";
import { GET as dia } from "../app/api/reservas/dia/route";
import { GET as clientes, PATCH } from "../app/api/reservas/clientes/route";

const base = "https://www.karuma.es/api/reservas/";
const paths = ["dia?fecha=2026-12-22", "clientes"];

test("sin sesión no se leen reservas ni clientes", async () => {
  for (const p of paths) assert.equal((await middleware(new NextRequest(base + p))).status, 401);
  assert.equal((await dia(new NextRequest(base + paths[0]))).status, 401);
  assert.equal((await clientes(new NextRequest(base + paths[1]))).status, 401);
  const patch = new NextRequest(base + "clientes", { method: "PATCH", headers: { origin: "https://www.karuma.es" }, body: "{}" });
  assert.equal((await PATCH(patch)).status, 401);
});

test("la oficina pasa y un PIN antiguo no", async () => {
  const call = async (user: Parameters<typeof createSessionToken>[0]) =>
    (await dia(new NextRequest(base + paths[0], { headers: { cookie: SESSION_COOKIE_NAME + "=" + await createSessionToken(user) } }))).status;
  // 503 = autorizado, pero sin base de datos en la prueba.
  assert.equal(await call({ name: "x", email: "x@example.org", role: "owner", employeeId: null }), 503);
  assert.equal(await call({ name: "x", email: "x@example.org", role: "manager", employeeId: null, authMethod: "legacy_pin" }), 401);
});

test("ningún código de navegador lee reservas o clientes con la clave pública", () => {
  const files: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { const p = dir + "/" + name; if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(p)) files.push(p); } };
  ["app", "lib", "components"].forEach(walk);
  for (const file of files) {
    const code = readFileSync(file, "utf8");
    if (code.includes("getSupabaseClient(")) assert.doesNotMatch(code, /from\(\s*["'](reservas|clientes_reservas)["']/, file);
  }
});
