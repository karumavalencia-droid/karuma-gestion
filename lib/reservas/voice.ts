// Órdenes de voz de «Frente» (chino y español). Solo reglas, gratis y al momento. Lo que no entienden pasa a voice-ai.ts.
// Traduce una frase en UNA acción clara; si hay duda, pregunta; si no está segura de nada, no hace nada.
import { clock, label, minutes, plan, type Booking } from "@/lib/reservas/dispatch";
import { isSeated, type FrenteBoard } from "@/lib/reservas/frente";

export type Lang = "zh" | "es";
export type Simple =
  | { do: "move" | "seat"; r: Booking; ids: number[]; /** Ya confirmado aunque falten plazas. */ sure?: boolean }
  | { do: "finish"; r: Booking }
  | { do: "noshow"; r: Booking };
export type Command = Simple
  | { do: "steps"; list: Simple[]; sure?: boolean }
  /** Dos grupos que se cambian las mesas entre sí. */
  | { do: "swap"; a: Booking; b: Booking; sure?: boolean }
  | { do: "walkin"; n: number; ids: number[]; /** Mesa pedida por el personal: se usa aunque no esté libre. */ chosen?: boolean }
  | { do: "walkin-form"; n: number }
  | { do: "booking"; text: string }
  | { do: "cancel"; r: Booking }
  /** Cambiar la hora o el número de personas. */
  | { do: "edit"; r: Booking; hora?: string; personas?: number }
  /** Estaba sentado por error: vuelve a «por llegar». */
  | { do: "unseat"; r: Booking }
  | { do: "block"; ids: number[] }
  | { do: "unblock"; r: Booking }
  /** Deshacer lo último que se hizo por voz. */
  | { do: "undo" };
export type Heard = Command
  | { do: "ask"; q: string; options: { text: string; then: Command }[] }
  | { do: "answer"; text: string }
  /** `ai`: vale la pena preguntar a la IA. "talk": es de otro día, solo puede contestar, no cambiar nada. "confirm": y además pedir siempre un toque antes de hacer nada. */
  | { do: "none"; why: string; ai?: "ok" | "confirm" | "talk" };

const D: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 幺: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const ES: Record<string, number> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
  catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiuna: 21,
};
// Apellidos chinos frecuentes: por voz llega «王先生» y en la reserva suele poner «Wang».
const PINYIN: Record<string, string> = {
  王: "wang", 李: "li", 张: "zhang", 章: "zhang", 刘: "liu", 陈: "chen", 杨: "yang", 黄: "huang", 赵: "zhao", 吴: "wu", 周: "zhou", 徐: "xu", 许: "xu", 孙: "sun",
  马: "ma", 朱: "zhu", 胡: "hu", 郭: "guo", 何: "he", 林: "lin", 高: "gao", 罗: "luo", 郑: "zheng", 梁: "liang", 谢: "xie", 唐: "tang", 邓: "deng", 冯: "feng",
  曹: "cao", 彭: "peng", 曾: "zeng", 肖: "xiao", 田: "tian", 董: "dong", 潘: "pan", 袁: "yuan", 蔡: "cai", 蒋: "jiang", 余: "yu", 叶: "ye", 程: "cheng",
  魏: "wei", 苏: "su", 吕: "lv", 丁: "ding", 任: "ren", 卢: "lu", 姚: "yao", 沈: "shen", 金: "jin", 夏: "xia", 邱: "qiu", 方: "fang", 季: "ji", 夏侯: "xiahou",
};

const plainText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Números a cifras, sin tildes, y corrige las confusiones típicas del dictado («12捉» → «12桌»). */
export function normalizeVoice(text: string): string {
  let t = plainText(text.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)));
  t = t.replace(/一(?=[下起些边])/g, ""); // «换一下» no es un 1
  t = t.replace(/[零〇一幺二两三四五六七八九十]+/g, (m, at: number, all: string) => {
    const gap = /\d/.test(all[at - 1] ?? "") ? " " : ""; // «45两位» son 45 y 2, no 452
    if (!m.includes("十")) return gap + m.split("").map((c) => D[c]).join("");
    const [a, b] = m.split("十");
    return gap + String((a ? D[a[a.length - 1]] : 1) * 10 + (b ? D[b[0]] : 0));
  });
  t = t.replace(/\b[a-z]+\b/g, (w) => (w in ES ? String(ES[w]) : w));
  t = t.replace(/(\d)\s*(?:号)?\s*(?:[桌卓捉]子?|多(?![个人位]))/g, "$1桌").replace(/(\d)\s*(?:号|台)(?!码)/g, "$1桌");
  return t.replace(/[，。、；！,;!¡]/g, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim();
}

const T = {
  unknown: { zh: "没听懂，什么都没改。", es: "No lo he entendido. No se ha cambiado nada." },
  question: { zh: "这听起来是个问题，什么都没改。", es: "Parece una pregunta. No se ha cambiado nada." },
  negative: { zh: "听到了“不要/取消”，什么都没改。", es: "He oído «no» o «cancela». No se ha cambiado nada." },
  many: { zh: "一次只说一件事，什么都没改。", es: "Una sola cosa cada vez. No se ha cambiado nada." },
  noTable: { zh: "没有这个桌号，什么都没改。", es: "Esa mesa no existe. No se ha cambiado nada." },
  otherDay: { zh: "这里只管现在这一餐，什么都没改。", es: "Aquí solo se maneja el turno actual. No se ha cambiado nada." },
  empty: { zh: (n: string) => `${n} 现在没有客人，什么都没改。`, es: (n: string) => `${n} no tiene a nadie ahora. No se ha cambiado nada.` },
  who: { zh: "没找到这位客人，什么都没改。", es: "No encuentro a ese cliente. No se ha cambiado nada." },
  sayWho: { zh: "没听清是哪一桌或哪位客人，什么都没改。", es: "No sé qué mesa o cliente. No se ha cambiado nada." },
  which: { zh: "是哪一位？", es: "¿Cuál de ellos?" },
  people: { zh: "几位客人？", es: "¿Cuántas personas?" },
};
const MAX_OPTIONS = 5;

export const who = (r: Booking, lang: Lang) =>
  `${r.time.slice(0, 5)} · ${r.name} · ${r.n}${lang === "zh" ? "位" : " pers."}${r.ids.length ? ` · ${label(r.ids)}` : ""}`;

function distance1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
const GENERIC = new Set(["walk", "familia", "the", "del", "los", "las", "para", "mesa", "grupo", "sr", "sra", "reserva"]);

/** Reservas cuyo nombre suena en la frase. `said` indica si se dijo algún nombre reconocible. */
function byName(text: string, raw: string, list: Booking[]): { found: Booking[]; said: boolean } {
  const words = text.split(/[^a-zñ]+/).filter((w) => w.length >= 3);
  const zh = raw.match(/([\u4e00-\u9fa5]{1,3}?)(?:先生|女士|小姐|太太|老板)/);
  const surname = zh ? zh[1].slice(-1) : "";
  const score = (r: Booking) => {
    if (/^walk/i.test(r.name)) return 0;
    if (surname && (r.name.includes(surname) || plainText(r.name).split(/[^a-z]+/).includes(PINYIN[surname] ?? "-"))) return 1;
    const zhName = r.name.match(/[\u4e00-\u9fa5]{2,}/)?.[0].replace(/先生|女士|小姐|太太/, "");
    if (zhName && zhName.length >= 2 && raw.includes(zhName)) return 2;
    const parts = plainText(r.name).split(/[^a-zñ]+/).filter((w) => w.length >= 3 && !GENERIC.has(w));
    const exact = parts.filter((p) => words.includes(p)).length;
    return exact ? 1 + exact : parts.some((p) => p.length >= 5 && words.some((w) => w.length >= 5 && distance1(w, p))) ? 1 : 0;
  };
  const scored = list.map((r) => ({ r, s: score(r) })).filter((x) => x.s > 0);
  const top = Math.max(0, ...scored.map((x) => x.s));
  return { found: scored.filter((x) => x.s === top).map((x) => x.r), said: !!surname || !!scored.length };
}

/** «9 y media», «a las 9 y cuarto», «10 menos cuarto»: es una hora, nunca una mesa. */
const ES_PART = /(?:\b(?:a|de) )?(?:\blas? )?\b(\d{1,2}) (y media|y cuarto|menos cuarto)\b/;
/** Hora dicha («8点半», «20:30», «a las 9», «9 y media»), en minutos. */
function saidTime(t: string): number | null {
  const part = t.match(ES_PART);
  if (part && Number(part[1]) <= 23) {
    const h = Number(part[1]);
    return (h < 12 ? h + 12 : h) * 60 + (part[2] === "y media" ? 30 : part[2] === "y cuarto" ? 15 : -15);
  }
  const m = t.match(/(\d{1,2})\s*[:.：]\s*(\d{2})/) ?? t.match(/(\d{1,2})\s*点\s*(半|\d{1,2})?/) ?? t.match(/\b(?:a|de) las (\d{1,2})(?: y (media|cuarto))?/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] === "半" || m[2] === "media" ? 30 : m[2] === "cuarto" ? 15 : Number(m[2] ?? 0);
  return h > 23 || min > 59 ? null : (h < 12 ? h + 12 : h) * 60 + min;
}
const saidPeople = (t: string): number | null => {
  const m = t.match(/(\d{1,2})\s*(?:个)?\s*(?:大人|客人|人|位)/) ?? t.match(/(\d{1,2})\s*(?:personas?|pers|pax|comensales|clientes)\b/);
  return m ? Number(m[1]) : null;
};

export function parseVoice(raw: string, board: FrenteBoard, lang: Lang): Heard {
  const NO_AI = [T.noTable[lang]];
  const none = (why: string): Heard => ({ do: "none", why, ...(NO_AI.includes(why) || !raw.trim() ? {} : { ai: why === T.negative[lang] || why === T.question[lang] ? "confirm" as const : why === T.otherDay[lang] ? "talk" as const : "ok" as const }) });
  const t = normalizeVoice(raw);
  if (!t) return none(T.unknown[lang]);

  if (/^(?:撤销|撤回|撤消|恢复|回退|deshac\w*|deshaz\w*)/.test(t) && t.length <= 14) return { do: "undo" };

  // Una pregunta sobre reservas («明天有几组预订?») no es una reserva nueva.
  const asks = /[?？¿]|吗|是不是|有没有|多少|几组|几个预|几桌|哪|谁|什么|怎么|为什么/.test(t) || /^(?:que|cual|cuant\w+|donde|quien\w*|como|hay)\b/.test(t);
  const phone = t.replace(/[ -]/g, "").match(/\d{9,}/);
  // «Cambia la reserva de Anas a la 3» habla de una reserva que ya existe: no es una reserva nueva.
  const existing = /换|改|挪|移到|调|搬|取消|走了|到了|来了|没来|没到|入座/.test(t) || /\b(?:cambi\w*|muev\w*|mover|pasa\w*|traslad\w*|cancel\w*|pon(?:er|le|lo|la)?|lleg\w*|sient\w*|sentar\w*|vino|venido|ido)\b|\b(?:la|esa|su|de) reserva\b/.test(t);
  if (phone || !existing && !asks && (/(?:预订|预约|订位|订桌|订个|订一|定位|定桌)/.test(t) && !/(?:没有?|无)(?:预订|预约|订位)/.test(t) || /\b(?:reservar?|apunta)\b/.test(t) && !/sin reserva/.test(t)))
    return { do: "booking", text: raw.trim() };

  // «Domingo» también es un nombre: si hay un cliente que se llama así, esa palabra sola no es una fecha.
  const named = new Set(board.bookings.filter((r) => !r.block).flatMap((r) => plainText(r.name).split(/[^a-z]+/)));
  const weekday = (t.match(/\b(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/g) ?? []).some((w) => !named.has(w));
  if (weekday || /明天|后天|昨天|前天|周[一二三四五六日天]|星期|礼拜|\bmanana\b|\bayer\b/.test(t)) return none(T.otherDay[lang]);
  if (asks) return none(T.question[lang]);
  const noShow = /没来|没有来|没到|不来了|\bno (?:ha venido|han venido|vino|vinieron|viene|vienen|se ha presentado)\b|no ?show/.test(t);
  const walk = /没有?(?:预订|预约|订位)|散客|\bsin reserva\b|walk ?-?in/.test(t);
  // «取消Elena的预订»: solo si no se habla de otra cosa (un cambio, una mesa…); lo demás lo mira la IA.
  if (/取消|\bcancel\w*/.test(t) && !/不|别|没|未|还|先|如果|要是|换|改|坐|桌|\b(?:no|sin|ni|si|todavia|aun|nunca)\b|\bcambi|\bmesa|\bmuev|\bpas/.test(t)) {
    const at = saidTime(t);
    const n = byName(t, raw, board.bookings.filter((r) => !isSeated(r) && !r.block));
    const list = at === null ? n.found : n.found.filter((r) => minutes(r.time) === at);
    if (list.length === 1) return { do: "cancel", r: list[0] };
    if (list.length > 1 && list.length <= MAX_OPTIONS) return { do: "ask", q: T.which[lang], options: list.map((r) => ({ text: who(r, lang), then: { do: "cancel", r } })) };
  }
  if (!noShow && (/不要|别|不用|不换|不是|取消|撤销|没走|还没|不走/.test(t) || /\b(?:no|cancela\w*|todavia|aun)\b/.test(t))) return none(T.negative[lang]);

  // Mesas nombradas y mesas de destino.
  const valid = new Set(board.tables.map((x) => x.id));
  const rest = t.replace(new RegExp(ES_PART, "g"), " ").replace(/\d{1,2}\s*[:.：]\s*\d{2}|\d{1,2}\s*点\s*(?:半|\d{1,2}(?!\d*桌))?/g, " ").replace(/\b(?:a|de) las \d{1,2}(?: y (?:media|cuarto))?/g, " ")
    .replace(/\d{1,2}\s*个?\s*(?:大人|客人|人|位)/g, " ").replace(/\d{1,2}\s*(?:personas?|pers|pax|comensales|clientes)\b/g, " ");
  const zhMove = rest.match(/换|改到|移到|挪|转到|调到|搬/);
  const swap = /互换|对换|对调|交换|调换|\d桌?\s*(?:和|跟|与|同)\s*\d+桌?[^\d]{0,5}[换调](?![到去成])/.test(rest) || /\bintercambi\w*/.test(rest)
    || /\bcambi\w*/.test(rest) && /^[^\d]*\d+\s+(?:por|y)\s+(?:la |el )?(?:mesa )?\d+[^\d]*$/.test(rest);
  const esMove = /\b(?:cambia\w*|mueve\w*|mover|pasa(?:r|lo|la|los|las)?|traslada\w*)\b/.test(rest) || /\d\s+(?:a|por) (?:la |el )?(?:mesa )?\d/.test(rest);
  const isMove = !swap && (!!zhMove || esMove);
  const isLeft = /走了|走啦|离开|吃完|结完账|买完单|空了|空出来|清台/.test(rest) || /\b(?:se (?:ha|han) ido|se fue|se fueron|ya (?:se )?(?:fue|fueron)|libre|libera\w*|vacia|han terminado|ha terminado)\b/.test(rest);
  const isSeat = /到了|来了|到店|入座|坐|安排/.test(rest) || /\b(?:ha|han) (?:llegado|venido)\b|\blleg(?:o|aron)\b|\bya esta\w* aqui\b|\bsienta\w*|\bsentar\w*/.test(rest) && !noShow;
  if ([swap, isMove, isLeft, noShow, walk || (isSeat && !isMove && !swap)].filter(Boolean).length > 1) return none(T.many[lang]);

  const nums = (s: string) => [...s.matchAll(/\d+/g)].map((m) => Number(m[0]));
  const all = nums(rest);
  if (all.some((n) => !valid.has(n))) return none(T.noTable[lang]);

  const seated = board.bookings.filter((r) => isSeated(r) && !r.block);
  const coming = board.bookings.filter((r) => !isSeated(r) && !r.block);
  const names = (list: Booking[]) => byName(t, raw, list);
  const choose = (list: Booking[], make: (r: Booking) => Command): Heard => {
    if (!list.length) return none(T.who[lang]);
    if (list.length === 1) return make(list[0]);
    if (list.length > MAX_OPTIONS) return none(T.sayWho[lang]);
    return { do: "ask", q: T.which[lang], options: list.map((r) => ({ text: who(r, lang), then: make(r) })) };
  };
  const time = saidTime(t);
  const people = saidPeople(t);
  /** Por nombre, hora o número de personas. null = no se dijo nada que identifique al grupo. */
  const find = (list: Booking[]): Booking[] | null => {
    const n = names(list);
    if (n.said) return narrow(n.found);
    return time !== null || people !== null ? narrow(list) : null;
  };
  const narrow = (list: Booking[]) => {
    let out = list;
    if (time !== null) out = out.filter((r) => minutes(r.time) === time);
    if (people !== null) out = out.filter((r) => r.n === people);
    return out;
  };

  if (swap) {
    if (all.length !== 2 || all[0] === all[1]) return none(T.sayWho[lang]);
    // En cada mesa, quien está sentado; si no hay nadie, las reservas que vienen.
    const at = (n: number) => { const s = seated.filter((r) => r.ids.includes(n)); return s.length ? s : coming.filter((r) => r.ids.includes(n)); };
    const [x, y] = all.map(at);
    if (!x.length && !y.length) return none(T.empty[lang](label(all)));
    if (!y.length) return choose(x, (r) => ({ do: "move", r, ids: [all[1]] }));
    if (!x.length) return choose(y, (r) => ({ do: "move", r, ids: [all[0]] }));
    const pairs = x.flatMap((a) => y.filter((b) => b.id !== a.id).map((b) => ({ do: "swap" as const, a, b })));
    if (pairs.length === 1) return pairs[0];
    if (!pairs.length || pairs.length > MAX_OPTIONS) return none(T.sayWho[lang]);
    return { do: "ask", q: T.which[lang], options: pairs.map((p) => ({ text: `${who(p.a, lang)} ⇄ ${who(p.b, lang)}`, then: p })) };
  }

  if (isMove) {
    const cut = zhMove ? zhMove.index! + zhMove[0].length : -1;
    let from: number[] = [], to: number[] = [];
    if (zhMove) {
      from = nums(rest.slice(0, cut)); to = nums(rest.slice(cut));
      // «把王先生的桌换成17» o «换12桌到17桌»
      if (!from.length && to.length === 2 && /\d桌?\s*(?:到|去|成)\s*\d/.test(rest.slice(cut))) { from = [to[0]]; to = [to[1]]; }
    } else {
      const m = rest.match(/^(.*?\d.*?)\s(?:a|por|en)\s(?:la |el )?(?:mesa )?(\d.*)$/);
      if (m) { from = nums(m[1]); to = nums(m[2]); } else to = all;
    }
    if (!to.length || to.length > 3 || from.length > 3 || (from.length && from.some((x) => to.includes(x)))) return none(T.sayWho[lang]);
    // Una sola mesa como destino, o varias unidas de verdad («17和18桌»).
    if (to.length > 1 && !/\d桌?\s*(?:和|跟|加|\+|y|con)\s*(?:la |mesa )*\d/.test(rest)) return none(T.sayWho[lang]);
    const make = (r: Booking): Command => ({ do: "move", r, ids: [...new Set(to)].sort((a, b) => a - b) });
    if (from.length) {
      const here = seated.filter((r) => from.every((x) => r.ids.includes(x)));
      const later = coming.filter((r) => from.every((x) => r.ids.includes(x)));
      // En una mesa ocupada con otra reserva detrás, «la reserva de la 1» es la que viene.
      const booked = /\breserva\b|预订|预约|订位/.test(t) && later.length;
      // El nombre o la hora mandan sobre eso: con dos grupos en la mesa, es el que se ha nombrado.
      const said = here.length && later.length ? find([...here, ...later]) : null;
      const list = said?.length ? said : here.length && !booked ? here : later;
      return list.length ? choose(list, make) : none(T.empty[lang](label(from)));
    }
    const list = find([...seated, ...coming]);
    return list ? choose(list, make) : none(T.sayWho[lang]);
  }

  if (isLeft) {
    if (all.length > 1 && !seated.some((r) => all.every((x) => r.ids.includes(x)))) return none(T.many[lang]);
    if (all.length) {
      const list = seated.filter((r) => all.every((x) => r.ids.includes(x)));
      return list.length ? choose(list, (r) => ({ do: "finish", r })) : none(T.empty[lang](label(all)));
    }
    const list = find(seated);
    return list ? choose(list, (r) => ({ do: "finish", r })) : none(T.sayWho[lang]);
  }

  if (noShow) {
    if (all.length > 1) return none(T.many[lang]);
    const list = all.length ? coming.filter((r) => r.ids.includes(all[0])) : find(coming);
    return list ? choose(list, (r) => ({ do: "noshow", r })) : none(T.sayWho[lang]);
  }

  if (walk || isSeat) {
    const n = names(coming);
    if (!walk && !n.said) {
      // «5桌的客人到了»: la reserva de esa mesa. «8点半的到了»: por hora.
      const arrived = /到了|来了|到店/.test(rest) || /llegado|venido|\blleg|aqui/.test(rest);
      if (arrived && all.length === 1) {
        const list = narrow(coming.filter((r) => r.ids.includes(all[0])));
        if (list.length) return choose(list, (r) => ({ do: "seat", r, ids: r.ids }));
        if (people === null) return none(T.who[lang]);
      }
      if (time !== null) return choose(narrow(coming), (r) => ({ do: "seat", r, ids: all.length ? all : r.ids }));
    }
    if (!walk && n.said) return choose(narrow(n.found), (r) => ({ do: "seat", r, ids: all.length ? [...all].sort((a, b) => a - b) : r.ids }));
    // Sin reserva. Si solo se dijo «来了4位», puede ser una reserva: se pregunta.
    const count = people ?? (walk && lang === "es" && all.length === 1 && !/mesa|桌/.test(rest) ? all[0] : null);
    if (count === null) return none(walk ? T.people[lang] : T.sayWho[lang]);
    if (count < 1 || count > 20) return none(T.unknown[lang]);
    const wanted = people === null ? [] : all;
    const ready = plan(board, count).options.filter((o) => o.ready);
    // Si se dice la mesa, es esa, como a mano. Si no, la mejor libre.
    const pick = wanted.length ? { ids: [...new Set(wanted)].sort((a, b) => a - b) } : ready[0];
    const seat: Command = pick ? { do: "walkin", n: count, ids: pick.ids, ...(wanted.length ? { chosen: true } : {}) } : { do: "walkin-form", n: count };
    if (walk) return seat;
    const near = coming.filter((r) => r.n === count && Math.abs(minutes(r.time) - plan(board, count).now) <= 45).slice(0, MAX_OPTIONS - 1);
    if (!near.length) return seat;
    return { do: "ask", q: T.which[lang], options: [
      ...near.map((r) => ({ text: who(r, lang), then: { do: "seat", r, ids: wanted.length ? wanted : r.ids } as Command })),
      { text: lang === "zh" ? "没有预订" : "Sin reserva", then: seat }] };
  }
  return none(T.unknown[lang]);
}

/** Plazas insuficientes en las mesas pedidas: se pregunta antes de mover. */
export function tooSmall(board: FrenteBoard, r: Booking, ids: number[]): number | null {
  const seats = board.tables.filter((x) => ids.includes(x.id)).reduce((v, x) => v + x.cap, 0);
  return ids.length && seats < r.n ? seats : null;
}

/** ¿Hay un tercero en esas mesas a la hora del grupo? Se mira antes de un intercambio, que pisa al otro grupo a propósito. */
export function blockedBy(board: FrenteBoard, r: Booking, ids: number[], ignore: string[]): Booking | undefined {
  const now = plan(board, 2).now;
  const start = (x: Booking) => (isSeated(x) && x.seated ? clock(x.seated) : minutes(x.time));
  const end = (x: Booking) => (isSeated(x) ? Math.max(now + 1, start(x) + x.duration) : start(x) + x.duration);
  return board.bookings.find((x) => x.id !== r.id && !ignore.includes(x.id) && x.ids.some((id) => ids.includes(id)) && start(x) < end(r) && end(x) > start(r));
}
