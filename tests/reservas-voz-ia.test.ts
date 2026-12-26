import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { NextRequest } from "next/server";
import { demoApi } from "../lib/reservas/frente-demo";
import { aiContext, fromAi, otherDay, roomFor, vocabulary, type AiReply, type AiStep } from "../lib/reservas/voice-ai";
import { parseVoice, type Heard } from "../lib/reservas/voice";
import { speechDetector } from "../lib/reservas/voice-record";
import { isPublicReservationApiRequest, isReservationStaffPath } from "../lib/reservas/security";

const load = async () => { const r = await demoApi().load("cena", ""); assert.ok("board" in r); return r.board; };
const step = (accion: AiStep["accion"], over: Partial<AiStep> = {}): AiStep => ({ accion, grupos: [], mesas: [], personas: null, hora: null, ...over });
const ai = (pasos: AiStep[], seguro = true, pregunta = ""): AiReply => ({ pasos, seguro, pregunta });
const setup = async () => { const board = await load(); const { refs, context } = aiContext(board); return { board, refs, context, g: (n: string) => refs.findIndex((r) => r.name === n) + 1 }; };
const then = (h: Heard) => { assert.equal(h.do, "ask"); return h.do === "ask" ? h.options.map((o) => o.then) : []; };

test("la IA actúa sin pedir confirmación; solo descarta lo que no se dijo", async () => {
  const { board, refs, g } = await setup();
  const move = step("cambiar", { grupos: [g("Marcos R.")], mesas: [17] });
  const did = (sure: boolean, said: string, confirm = false) => fromAi(ai([move], sure), refs, board, said, "zh", confirm).do;
  assert.equal(did(true, "把那四个人弄到那边"), "move");
  assert.equal(did(false, "弄到17"), "move");
  assert.equal(did(false, "弄到那边"), "none"); // duda y la mesa no se oyó
  assert.equal(did(false, "不要弄到17", true), "none");
  assert.equal(did(true, "不是16，弄到17", true), "move");
});
test("lo que no existe o no encaja no se hace", async () => {
  const { board, refs, g } = await setup();
  const bad = (s: AiStep[]) => assert.equal(fromAi(ai(s), refs, board, "17 99", "zh", false).do, "none");
  bad([step("cambiar", { grupos: [g("Marcos R.")], mesas: [99] })]);
  bad([step("cambiar", { grupos: [999], mesas: [17] })]);
  bad([step("se_fue", { grupos: [g("Nuria F.")] })]); // aún no ha llegado
  bad([step("sentar", { grupos: [g("Marcos R.")] })]); // ya está en mesa
  bad([step("sin_reserva", { personas: 50 })]);
  bad([]); bad([step("nada")]);
  bad([step("se_fue", { grupos: [g("Marcos R.")] }), step("se_fue", { grupos: [g("Carlos M.")] }), step("nada")]);
  bad([step("se_fue", { grupos: [g("Marcos R.")] }), step("reservar")]);
  assert.equal(fromAi({} as AiReply, refs, board, "x", "zh", false).do, "none");
});
test("dos pasos se hacen seguidos", async () => {
  const { board, refs, g } = await setup();
  const c = fromAi(ai([step("se_fue", { grupos: [g("Marcos R.")] }), step("sentar", { grupos: [g("Andrés L.")], mesas: [7] })]), refs, board, "7桌走了让Andrés坐", "zh", false);
  assert.deepEqual(c.do === "steps" && c.list.map((x) => `${x.do} ${x.r.name}`), ["finish Marcos R.", "seat Andrés L."]);
});
test("contesta en el idioma elegido, nunca en el otro", async () => {
  const { board, refs } = await setup();
  const say = (accion: "preguntar" | "responder", text: string, lang: "zh" | "es") => { const h = fromAi(ai([step(accion)], false, text), refs, board, "x", lang, false); return h.do === "answer" ? h.text : h.do === "none" ? h.why : h.do; };
  assert.equal(say("preguntar", "¿A qué mesa te refieres?", "zh"), "是哪一桌或哪位客人？请再说一次。");
  assert.equal(say("preguntar", "你说的是几号桌？", "zh"), "你说的是几号桌？");
  assert.equal(say("responder", "直接说就行，比如“5桌走了”。", "zh"), "直接说就行，比如“5桌走了”。");
  assert.match(say("responder", "你好你好", "es"), /entender/);
});
test("varios grupos posibles: pregunta cuál", async () => {
  const { board, refs, g } = await setup();
  assert.equal(then(fromAi(ai([step("sentar", { grupos: [g("Pablo T."), g("Nuria F.")] })]), refs, board, "八点四十五", "zh", false)).length, 2);
});
test("las preguntas se responden con el tablero y no cambian nada", async () => {
  const { board, refs, g } = await setup();
  assert.match(roomFor(board, 2, null, "zh"), /^可以。2 位现在就能坐 T\d+/);
  assert.match(roomFor(board, 2, "21:30", "es"), /^Sí\. A las 21:30/);
  assert.match(roomFor(board, 2, "23:30", "zh"), /最晚/);
  assert.match(roomFor(board, 20, null, "zh"), /没有/);
  const info = fromAi(ai([step("ver_reserva", { grupos: [g("Sofía B.")] })]), refs, board, "x", "zh", true);
  assert.equal(info.do === "answer" && info.text.includes("21:15 · Sofía B. · 6位"), true);
});
test("solo se paga cuando las reglas no bastan", async () => {
  const b = await load();
  const flag = (s: string) => { const h = parseVoice(s, b, "zh"); return h.do === "none" ? h.ai : h.do; };
  assert.equal(flag("7桌换到17桌"), "move");
  assert.equal(flag("现在还能坐六个人吗"), "confirm");
  assert.equal(flag("5桌还没走"), "confirm");
  assert.equal(flag("那桌四个人吃好了"), "ok");
  assert.equal(flag("7桌换到35桌"), undefined);
  assert.equal(flag(""), undefined);
});
test("a la IA no van teléfonos, notas ni identificadores", async () => {
  const b = await load();
  const sent = JSON.stringify(aiContext(b).context) + JSON.stringify(vocabulary(b));
  assert.doesNotMatch(sent, /600 000|Cumplea|Alergia|"d\d+"/);
  assert.match(sent, /Pablo T\./);
});
test("detecta voz por encima del ruido, también en una sala ruidosa", () => {
  for (const noise of [0.003, 0.05]) {
    const f = speechDetector();
    for (let i = 0; i < 10; i++) assert.equal(f(noise), false);
    assert.equal(f(noise * 6), true);
    assert.equal(f(noise), false);
  }
});

test("una sala ruidosa no alarga la escucha: el murmullo queda por debajo de quien habla", () => {
  const f = speechDetector();
  for (let i = 0; i < 6; i++) f(0.01);
  for (let i = 0; i < 40; i++) f(0.2);
  for (let i = 0; i < 12; i++) assert.equal(f(0.04), false);
});
test("hablar seguido no se confunde con ruido", () => {
  const f = speechDetector();
  for (let i = 0; i < 10; i++) f(0.003);
  for (let i = 0; i < 180; i++) assert.equal(f(0.06), true, `paso ${i}`);
  assert.equal(f(0.003), false);
});

// ── Servidor, con un OpenAI inventado ──
let server: Server, cookie = "", got: { url: string; body: string }[] = [], status = 200;
let oir: (r: NextRequest) => Promise<Response>, entender: typeof oir;
const context = { ahora: "20:40", mesas: [{ id: 7, plazas: 4 }], grupos: [{ g: 1, nombre: "Pablo", hora: "20:45", personas: 2, mesas: [7], estado: "por llegar", telefono: "612345678" }] };
const post = (path: string, body: BodyInit, headers: Record<string, string> = {}) => new NextRequest(`http://localhost${path}`, { method: "POST", body, headers: { origin: "http://localhost", cookie, ...headers } });
before(async () => {
  server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => {
      got.push({ url: req.url!, body: Buffer.concat(parts).toString("latin1") });
      res.statusCode = status; res.setHeader("content-type", "application/json");
      res.end(status !== 200 ? '{"error":{"code":"project_spend_limit_exceeded","message":"x"}}' : req.url!.includes("transcriptions") ? '{"text":" 7桌走了 "}'
        : JSON.stringify({ id: "r", object: "response", status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: JSON.stringify(ai([step("nada")])), annotations: [] }] }] }));
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.RESERVAS_VOZ_BASE_URL = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;
  process.env.OPENAI_API_KEY = "prueba"; process.env.KARUMA_AUTH_SECRET = "prueba";
  oir = (await import("../app/api/reservas/voz/oir/route")).POST;
  entender = (await import("../app/api/reservas/voz/entender/route")).POST;
  const { createSessionToken, SESSION_COOKIE_NAME } = await import("../lib/auth/session");
  cookie = `${SESSION_COOKIE_NAME}=${await createSessionToken({ name: "P", email: "p@example.test", role: "owner", employeeId: null })}`;
});
after(() => { server.closeAllConnections(); server.close(); });
const audio = (size = 4000, type = "audio/mp4") => { const f = new FormData(); f.append("audio", new Blob([new Uint8Array(size)], { type })); f.append("palabras", '["Pablo <x>\\n", "Ana 612345678"]'); return f; };

test("sin sesión, desde otra web o apagada: no se gasta nada", async () => {
  got = [];
  const body = JSON.stringify({ texto: "hola", contexto: context });
  assert.equal((await entender(post("/api/reservas/voz/entender", body, { cookie: "" }))).status, 401);
  assert.equal((await entender(post("/api/reservas/voz/entender", body, { origin: "https://otra.example" }))).status, 403);
  process.env.RESERVAS_VOZ_IA = "off";
  assert.equal((await oir(post("/api/reservas/voz/oir", audio()))).status, 503);
  delete process.env.RESERVAS_VOZ_IA;
  assert.equal((await oir(post("/api/reservas/voz/oir", audio(4000, "text/html")))).status, 400);
  assert.equal((await oir(post("/api/reservas/voz/oir", audio(2_000_000)))).status, 400);
  assert.equal((await entender(post("/api/reservas/voz/entender", '{"texto":"x","contexto":{}}'))).status, 400);
  assert.equal(got.length, 0);
  for (const p of ["/api/reservas/voz/oir", "/api/reservas/voz/entender"]) { assert.equal(isReservationStaffPath(p), true); assert.equal(isPublicReservationApiRequest(p, "POST"), false); }
});
test("oír: manda audio, idiomas y nombres limpios", async () => {
  got = [];
  const r = await oir(post("/api/reservas/voz/oir", audio()));
  assert.deepEqual(await r.json(), { texto: "7桌走了" });
  assert.match(got[0].body, /name="languages\[\]"\r\n\r\nzh/);
  assert.match(got[0].body, /name="keywords\[\]"\r\n\r\nPablo x\r\n/);
  assert.match(got[0].body, /filename="orden\.mp4"/);
  assert.doesNotMatch(got[0].body, /612345678/);
});
test("entender: quita teléfonos y campos de más, y avisa del tope de gasto", async () => {
  got = [];
  const send = () => entender(post("/api/reservas/voz/entender", JSON.stringify({ texto: "llama al 612 345 678", contexto: context })));
  assert.equal((await send()).status, 200);
  assert.doesNotMatch(got[0].body, /612|telefono"/);
  assert.equal(JSON.parse(got[0].body).store, false);
  status = 429;
  assert.equal((await send()).status, 429);
  status = 200;
});

test("la IA puede lo mismo que la mano: cancelar, cambiar hora y personas, bloquear, usar una mesa ocupada", async () => {
  const { board, refs, g } = await setup();
  const run = (s: AiStep) => { const h = fromAi(ai([s]), refs, board, "x", "zh", false); return "r" in h ? { ...h, r: h.r.name } : h; };
  assert.deepEqual(run(step("cancelar", { grupos: [g("Jorge H.")] })), { do: "cancel", r: "Jorge H." });
  assert.deepEqual(run(step("editar", { grupos: [g("Jorge H.")], hora: "22:00", personas: 4 })), { do: "edit", r: "Jorge H.", hora: "22:00", personas: 4 });
  assert.equal(run(step("editar", { grupos: [g("Jorge H.")], hora: "14:00" })).do, "none"); // otro turno
  assert.equal(run(step("cancelar", { grupos: [g("Marcos R.")] })).do, "none"); // ya sentado
  assert.deepEqual(run(step("levantar", { grupos: [g("Marcos R.")] })), { do: "unseat", r: "Marcos R." });
  assert.deepEqual(run(step("bloquear", { mesas: [12] })), { do: "block", ids: [12] });
  assert.deepEqual(run(step("sin_reserva", { mesas: [7], personas: 2 })), { do: "walkin", n: 2, ids: [7], chosen: true });
  assert.equal("chosen" in run(step("sin_reserva", { personas: 2 })), false); // mesa elegida sola: nunca pisa a nadie
  assert.equal(run(step("cambiar", { grupos: [g("Sofía B.")], mesas: [1, 2, 3, 4, 5] })).do, "move");
  const locked = { ...board, bookings: [...board.bookings, { ...board.bookings[0], id: "b", name: "Bloqueo mesa", n: 0, ids: [12], block: true, state: "Confirmada", seated: null }] };
  const un = fromAi(ai([step("desbloquear", { mesas: [12] })]), aiContext(locked).refs, locked, "x", "zh", false);
  assert.equal(un.do === "unblock" && un.r.id, "b");
});

test("charla: recuerda lo hablado, resume otros días sin datos personales y no manda teléfonos", async () => {
  const { board, refs, g } = await setup();
  // «换到5桌» → «算了，还是那桌»: la mesa se dijo en la frase anterior.
  const move = step("cambiar", { grupos: [g("Marcos R.")], mesas: [17] });
  assert.equal(fromAi(ai([move], false), refs, board, "还是那桌", "zh", false).do, "none");
  assert.equal(fromAi(ai([move], false), refs, board, "还是那桌", "zh", false, "17桌可以吗").do, "move");
  const rows = [
    { servicio: "cena", personas: 4, estado: "Confirmada", hora_inicio: "21:00:00", mesa_ids: [7], nombre_reserva: "Ana", clientes_reservas: { nombre: "Ana", telefono: "612345678", email: "a@b.es" }, notas: "alergia" },
    { servicio: "cena", personas: 2, estado: "Cancelada", hora_inicio: "20:00:00", mesa_ids: [1], clientes_reservas: null },
    { servicio: "cena", personas: 0, estado: "Confirmada", hora_inicio: "20:00:00", mesa_ids: [2], notas: "[BLOQUEO_MESA]" },
  ];
  const day = otherDay("2027-01-17", rows);
  assert.deepEqual(day.turnos.map((t) => [t.turno, t.reservas, t.personas, t.canceladas]), [["comida", 0, 0, 0], ["cena", 1, 4, 1]]);
  assert.doesNotMatch(JSON.stringify(day), /612345678|a@b|alergia/);
  got = [];
  const r = await entender(post("/api/reservas/voz/entender", JSON.stringify({ texto: "y él?", contexto: aiContext(board).context, conversacion: [{ yo: "llama al 612 345 678", tu: "vale" }], otroDia: day })));
  assert.equal(r.status, 200);
  const input = JSON.parse(JSON.parse(Buffer.from(got[0].body, "latin1").toString("utf8")).input);
  assert.deepEqual(input.conversacion, [{ yo: "llama al [teléfono]", tu: "vale" }]);
  assert.equal(input.otro_dia.turnos[1].personas, 4);
  assert.ok(input.dias.includes("2027-01-17 domingo"));
  assert.equal(input.turno.totales.en_mesa, 7);
});
