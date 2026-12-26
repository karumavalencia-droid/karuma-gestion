import test from "node:test";
import assert from "node:assert/strict";
import { demoApi } from "../lib/reservas/frente-demo";
import { blockedBy, parseVoice, tooSmall, type Heard, type Lang } from "../lib/reservas/voice";
import type { FrenteBoard } from "../lib/reservas/frente";

const load = async (api = demoApi()) => { const r = await api.load("cena", ""); assert.ok("board" in r); return r.board; };
const short = (h: Heard): string => h.do === "ask" ? `ask(${h.options.map((o) => short(o.then)).join("|")})` : h.do === "none" || h.do === "undo" || h.do === "booking" || h.do === "answer" || h.do === "steps" ? h.do
  : h.do === "swap" ? `swap ${h.a.name} ${h.b.name}` : h.do === "walkin-form" ? `form ${h.n}` : h.do === "walkin" ? `walkin ${h.n}` : !("r" in h) ? h.do : `${h.do} ${h.r.name}${"ids" in h ? " " + h.ids.join("+") : ""}`;

const cases: [Lang, string, string][] = [
  // Cambiar de mesa
  ["zh", "7桌换到17桌", "move Marcos R. 17"], ["zh", "七号桌换到十七号桌。", "move Marcos R. 17"], ["zh", "把7桌换到17", "move Marcos R. 17"],
  ["zh", "七捉换到十七捉", "move Marcos R. 17"], ["zh", "十号桌换到十二桌", "move Jorge H. 12"], ["zh", "7桌换到17和18桌", "move Marcos R. 17+18"],
  ["zh", "9点的换到17桌", "move Andrés L. 17"], ["zh", "换7桌到17桌", "move Marcos R. 17"],
  ["es", "Cambia la mesa siete a la diecisiete", "move Marcos R. 17"], ["es", "mesa 7 a la 17", "move Marcos R. 17"], ["es", "Pasa a Pablo a la mesa 12", "move Pablo T. 12"],
  ["es", "Mueve a Nuria a la 17", "move Nuria F. 17"],
  // Se han ido
  ["zh", "5桌走了", "finish Walk-In"], ["zh", "十三桌已经走了", "finish Familia Gil"], ["zh", "15桌空了", "finish Carlos M."],
  ["es", "La cinco se ha ido", "finish Walk-In"], ["es", "Ya se fueron los de la 13", "finish Familia Gil"], ["es", "mesa 15 libre", "finish Carlos M."],
  // Llegan
  ["es", "Ha llegado Elena", "seat Elena V. 3"], ["es", "Sienta a Pablo en la 12", "seat Pablo T. 12"], ["es", "Clara ya está aquí", "seat Clara D. 14"],
  ["zh", "Nuria到了", "seat Nuria F. 16"], ["zh", "16桌的客人到了", "seat Nuria F. 16"], ["zh", "九点的客人到了", "seat Andrés L. 7"], ["zh", "Elena来了坐12桌", "seat Elena V. 12"],
  ["zh", "9点半的来了", "seat Jorge H. 10"], ["zh", "8点45两位的到了", "seat Pablo T. 5"], ["zh", "8点45的到了", "ask(seat Pablo T. 5|seat Nuria F. 16)"],
  // No han venido
  ["zh", "Elena没来", "noshow Elena V."], ["es", "Elena no ha venido", "noshow Elena V."], ["zh", "3桌没来", "noshow Elena V."],
  // Sin reserva
  ["zh", "来了两位散客", "walkin 2"], ["zh", "四个人没有预订", "walkin 4"], ["es", "Dos personas sin reserva", "walkin 2"], ["es", "Cuatro sin reserva", "walkin 4"],
  ["zh", "来了4位", "ask(seat Nuria F. 16|walkin 4)"],
  // Reservas: pasan a la barra rápida
  ["zh", "王先生612345678四个人明天八点半", "booking"], ["es", "Reserva para Ana mañana a las nueve cuatro personas", "booking"], ["zh", "帮我订位三个人", "booking"],
  // Deshacer
  ["zh", "撤销", "undo"], ["zh", "撤回刚才的", "undo"], ["es", "Deshazlo", "undo"], ["es", "Deshacer", "undo"],
  // Ante la duda, nada
  ["zh", "5桌走了吗", "none"], ["zh", "不要换7桌到17桌", "none"], ["zh", "5桌还没走", "none"], ["es", "La 5 todavía no se ha ido", "none"], ["zh", "7桌和17桌互换", "move Marcos R. 17"], ["es", "Intercambia mesa uno a mesa dos", "move Lucía P. 2"], ["zh", "7桌和13桌换一下", "swap Marcos R. Familia Gil"],
  ["es", "Intercambia la mesa siete y la trece", "swap Marcos R. Familia Gil"], ["es", "cambia la 7 por la 13", "swap Marcos R. Familia Gil"], ["zh", "14桌跟16桌对调", "swap Clara D. Nuria F."],
  ["zh", "把7桌换一下到17桌", "move Marcos R. 17"], ["zh", "7号多跟13号多互换一下", "swap Marcos R. Familia Gil"], ["es", "Intercámbiame cada siete y Mesa trece", "swap Marcos R. Familia Gil"], ["zh", "2桌和4桌互换", "none"], ["zh", "7桌互换", "none"], ["zh", "7和8桌换到17桌", "none"],
  ["zh", "5桌走了，7桌换到17桌", "none"], ["zh", "5桌走了9桌也走了", "none"], ["zh", "7桌换到35桌", "none"], ["zh", "17桌走了", "none"], ["zh", "取消Elena", "cancel Elena V."], ["es", "Cancela la reserva de Elena", "cancel Elena V."], ["zh", "不要取消Elena", "none"], ["zh", "不取消Elena的预订", "none"], ["zh", "先不取消Elena", "none"], ["es", "Elena todavía no cancela", "none"], ["zh", "取消Elena换桌", "none"], ["es", "No canceles la de Elena", "none"], ["zh", "取消", "none"],
  // Una reserva que ya existe no es una reserva nueva
  ["es", "Cambia la mesa de reserva Jorge de nueve y media a la 3", "move Jorge H. 3"], ["es", "Cambia la reserva de Jorge a la mesa 3", "move Jorge H. 3"], ["zh", "把Jorge的预订换到3桌", "move Jorge H. 3"], ["zh", "Jorge的预订到了", "seat Jorge H. 10"], ["es", "Cambia la reserva de la 5 a la 12", "move Pablo T. 12"], ["es", "Cambia la mesa 5 a la 12", "move Walk-In 12"], ["es", "Cambia la reserva de Marcos de la mesa 7 a la 17", "move Marcos R. 17"], ["es", "Cambia a Andrés de la mesa 7 a la 17", "move Andrés L. 17"], ["zh", "把7桌9点的换到17桌", "move Andrés L. 17"],
  ["es", "la reserva de Jorge a las diez menos cuarto", "none"], ["es", "Quiero reservar para Ana a las nueve y media dos personas", "booking"], ["zh", "两位散客坐7桌", "walkin 2"],
  ["zh", "今天天气不错", "none"], ["es", "vamos a cenar", "none"], ["zh", "", "none"], ["zh", "换到17桌", "none"], ["zh", "走了", "none"], ["zh", "7桌", "none"],
  ["es", "¿Se ha ido la 5?", "none"], ["zh", "明天7桌换到17桌", "none"], ["zh", "赵先生到了", "none"], ["zh", "7桌换到17桌18桌", "none"],
];
test("frases en chino y español", async () => {
  const b = await load();
  const bad = cases.map(([l, s, want]) => [s, want, short(parseVoice(s, b, l))]).filter(([, w, got]) => w !== got);
  assert.deepEqual(bad, []);
});

test("apellido chino encuentra la reserva escrita en pinyin; si hay dos, pregunta", async () => {
  const b = await load();
  const as = (names: Record<string, string>): FrenteBoard => ({ ...b, bookings: b.bookings.map((r) => ({ ...r, name: names[r.name] ?? r.name })) });
  assert.equal(short(parseVoice("王先生到了", as({ "Pablo T.": "Wang Wei" }), "zh")), "seat Wang Wei 5");
  assert.equal(short(parseVoice("王先生到了", as({ "Pablo T.": "王" }), "zh")), "seat 王 5");
  assert.match(short(parseVoice("王先生到了", as({ "Pablo T.": "Wang Wei", "Jorge H.": "Ana Wang" }), "zh")), /^ask/);
});

test("avisa si no caben", async () => {
  const b = await load();
  const nuria = b.bookings.find((r) => r.name === "Nuria F.")!;
  assert.equal(tooSmall(b, nuria, [3]), 2);
  assert.equal(tooSmall(b, nuria, [17]), null);
});

test("deshacer deja el turno como estaba", async () => {
  const api = demoApi();
  const id = (await load(api)).bookings.find((r) => r.name === "Marcos R.")!.id;
  const find = async () => (await load(api)).bookings.find((r) => r.id === id);
  const before = await find();
  await api.finish(id);
  assert.equal(await find(), undefined);
  assert.deepEqual(await api.reopen(id, "Sentado"), { ok: true });
  assert.deepEqual(await find(), before);
  const elena = (await load(api)).bookings.find((r) => r.name === "Elena V.")!;
  await api.noShow(elena.id); await api.unseat(elena.id);
  assert.deepEqual((await load(api)).bookings.find((r) => r.id === elena.id), elena);
  await api.seat(elena.id, [3]); await api.unseat(elena.id);
  assert.deepEqual((await load(api)).bookings.find((r) => r.id === elena.id), elena);
});

test("intercambio: no pisa a un tercero", async () => {
  const b = await load();
  const by = (n: string) => b.bookings.find((r) => r.name === n)!;
  assert.equal(blockedBy(b, by("Clara D."), [16], [by("Nuria F.").id]), undefined);
  assert.equal(blockedBy(b, by("Nuria F."), [7], [])?.name, "Marcos R."); // sentados 19:18, 90 min: hasta las 20:48
});

test("intercambio: cuenta desde que se sentaron, no desde la hora reservada", async () => {
  const b = await load();
  const late = { ...b, bookings: b.bookings.map((r) => (r.name === "Marcos R." ? { ...r, seated: "2027-01-16T19:30:00.000Z" } : r)) };
  const marcos = late.bookings.find((r) => r.name === "Marcos R.")!;
  assert.equal(blockedBy(late, marcos, [16], [])?.name, "Nuria F."); // sentados 20:30 → hasta las 22:00
});

test("a la voz no la para una mesa ocupada: manda igual que la mano, sin tocar al otro grupo", async () => {
  const api = demoApi();
  const jorge = (await load(api)).bookings.find((r) => r.name === "Jorge H.")!;
  const c = parseVoice("Cambia la mesa de reserva Jorge de nueve y media a la 7", await load(api), "es");
  assert.equal(short(c), "move Jorge H. 7");
  assert.deepEqual(await api.move(jorge.id, [7], true), { ok: true });
  const b = await load(api);
  assert.deepEqual(b.bookings.filter((r) => r.ids.includes(7)).map((r) => r.name).sort(), ["Andrés L.", "Jorge H.", "Marcos R."]);
  assert.deepEqual(await api.walkIn("cena", 2, [7], undefined, { day: b.day, hora: "20:40" }), { ok: true });
});

test("deshacer un cambio de personas devuelve también la duración que tenía", async () => {
  const api = demoApi();
  const r = (await load(api)).bookings.find((x) => x.name === "Jorge H.")!;
  await api.edit(r.id, { personas: 6 });
  await api.edit(r.id, { personas: r.n, duracionMin: 60 });
  const now = (await load(api)).bookings.find((x) => x.id === r.id)!;
  assert.deepEqual([now.n, now.duration], [2, 60]);
});

test("preguntar no es reservar; lo de otro día solo se comenta", async () => {
  const b = await load();
  const flag = (s: string, l: Lang = "zh") => { const h = parseVoice(s, b, l); return h.do === "none" ? h.ai : h.do; };
  assert.equal(flag("明天有几组预订"), "talk");
  assert.equal(flag("明天晚上7桌换到17桌"), "talk");
  assert.equal(flag("¿Cuántas reservas hay el sábado?", "es"), "talk");
  assert.equal(flag("今天有多少预订"), "confirm");
  assert.equal(flag("帮我订位明天三个人"), "booking");
  assert.equal(flag("你好，今天累死了"), "ok");
  assert.equal(flag("那他换到17桌"), "ok"); // «él»: lo aclara la conversación
  const dom = { ...b, bookings: b.bookings.map((r) => (r.name === "Marcos R." ? { ...r, name: "Domingo Ruiz" } : r)) };
  assert.equal(short(parseVoice("Cambia a Domingo a la 17", dom, "es")), "move Domingo Ruiz 17");
  for (const x of ["Mañana cambia a Domingo a la 17", "Ayer Domingo se fue", "El sábado cambia a Domingo a la 17"]) assert.equal(short(parseVoice(x, dom, "es")), "none");
});
