"use client";

// Micrófono de «Frente»: un toque, una orden. Oye con el dictado de pago y, si falla, con el del navegador (gratis).
// Entiende primero con reglas propias (gratis); solo lo que no entienden pasa a la IA.
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square, X } from "lucide-react";
import { parseVoice, type Command, type Heard, type Lang } from "@/lib/reservas/voice";
import { aiContext, describe, fromAi, otherDay, vocabulary, type AiReply, type OtherDay, type Turn } from "@/lib/reservas/voice-ai";
import { canRecord, record } from "@/lib/reservas/voice-record";
import { fetchReservasDelDia } from "@/lib/reservas/staff-data";
import type { FrenteBoard } from "@/lib/reservas/frente";

type Rec = {
  lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
};
const recognizer = (): (new () => Rec) | undefined => {
  const w = window as unknown as Record<string, (new () => Rec) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/** Silencio tras la última palabra que cierra la orden, espera máxima sin oír nada y duración máxima. */
const SILENCE_MS = 900, NOTHING_MS = 7000, MAX_MS = 15000, CLOSE_MS = 2500;
/** Tras un fallo del servicio de pago, cuánto se sigue con el gratuito antes de volver a intentarlo. */
const FREE_MS = 5 * 60_000;
/** La conversación se olvida tras este rato sin hablar: lo de antes ya no viene a cuento. */
const TALK_MS = 10 * 60_000, TALK_MAX = 8;
const LANG_KEY = "karuma.voz.idioma";

const T = {
  listening: { zh: "请说话…", es: "Te escucho…" },
  tapToEnd: { zh: "说完可以再点一下", es: "Toca otra vez al terminar" },
  opening: { zh: "正在打开麦克风…", es: "Abriendo el micrófono…" },
  writing: { zh: "正在听写…", es: "Escribiendo lo que has dicho…" },
  thinking: { zh: "正在想…", es: "Pensando…" },
  switched: { zh: "付费听写暂时用不了，已换成免费的。请再点一次，再说一遍。", es: "El dictado de pago no responde; paso al gratuito. Toca y repítelo." },
  aiDown: { zh: "（智能理解暂时用不了）", es: "(La IA no responde ahora)" },
  today: { zh: "这里只能改现在这一餐，什么都没改。", es: "Aquí solo puedo cambiar el turno actual. No se ha cambiado nada." },
  nothing: { zh: "没有听到声音。可以再点一次，或者打字。", es: "No he oído nada. Prueba otra vez o escríbelo." },
  denied: { zh: "麦克风没有打开。请到手机或 iPad 的“设置”，找到你用的浏览器（Chrome 或 Safari），打开“麦克风”，再刷新这一页。", es: "El micrófono no tiene permiso. En Ajustes, busca tu navegador (Chrome o Safari), activa «Micrófono» y recarga la página." },
  failed: { zh: "语音识别没成功。请再试一次，或者打字。", es: "El dictado ha fallado. Prueba otra vez o escríbelo." },
  missing: { zh: "这个浏览器不支持语音。请点输入框，用键盘上的麦克风。", es: "Este navegador no tiene dictado. Toca el cuadro y usa el micrófono del teclado." },
  examples: { zh: "例如：7桌换到17桌 · 1桌和2桌互换 · 5桌走了 · 9点的到了 · 3桌没来 · 两位散客 · 取消Elena · Elena改到10点", es: "Ej.: la 7 a la 17 · intercambia la 1 y la 2 · la 5 se ha ido · ha llegado Pablo · Elena no ha venido · dos sin reserva · cancela la de Elena · Elena a las 10" },
  type: { zh: "也可以打字", es: "También puedes escribir" },
  list: { zh: "名单", es: "Lista" }, write: { zh: "打字", es: "Escribir" }, start: { zh: "点绿色麦克风，直接说。", es: "Toca el micrófono verde y habla." },
  undo: { zh: "撤销", es: "Deshacer" }, close: { zh: "关闭", es: "Cerrar" }, ok: { zh: "确定", es: "Enviar" },
};

export type VoiceNote = { text: string; undo?: () => void; /** Pintado ya en el plano, guardándose. */ saving?: boolean };

export function VoiceBar({ initiallyOpen = false, compact = false, onList, onExit, board, off, note, onCommand, onClear }: {
  initiallyOpen?: boolean; /** Sobre el plano: lo justo, para no tapar las mesas. */ compact?: boolean; onList?: () => void; onExit?: () => void; board: FrenteBoard; off: boolean; note: VoiceNote | null;
  /** Ejecuta la orden. Si antes hay que preguntar algo (p. ej. no caben), devuelve la pregunta. */
  onCommand: (c: Command, lang: Lang) => Heard | void; onClear: () => void;
}) {
  const [lang, setLang] = useState<Lang>("zh");
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [typing, setTyping] = useState(false);
  const [work, setWork] = useState("");
  const [answer, setAnswer] = useState("");
  const [ask, setAsk] = useState<Extract<Heard, { do: "ask" }> | null>(null);
  const [open, setOpen] = useState(initiallyOpen);
  const cancel = useRef<(() => void) | null>(null);
  const finishNow = useRef<(() => void) | null>(null);
  // La orden se interpreta con el tablero del momento en que se termina de hablar, no con el de antes.
  const live = useRef({ board, off, onCommand });
  live.current = { board, off, onCommand };
  const turn = useRef(0);
  const talk = useRef<{ turns: Turn[]; at: number }>({ turns: [], at: 0 });
  /** Apunta lo dicho y lo contestado, para que la frase siguiente pueda decir «él» o «esa mesa». */
  const remember = (yo: string, tu: string) => {
    const old = Date.now() - talk.current.at < TALK_MS ? talk.current.turns : [];
    talk.current = { turns: [...old, { yo, tu }].slice(-TALK_MAX), at: Date.now() };
  };
  const freeUntil = useRef(0);

  // Se llega desde el botón de voz de otra página: panel abierto, listo para tocar el micrófono.
  useEffect(() => { if (new URLSearchParams(window.location.search).get("voz") === "1") setOpen(true); }, []);
  useEffect(() => { try { if (localStorage.getItem(LANG_KEY) === "es") setLang("es"); } catch { /* sin almacenamiento */ } }, []);
  useEffect(() => () => { turn.current++; cancel.current?.(); }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) { turn.current++; cancel.current?.(); setListening(false); setWork(""); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  const show = useCallback((h: Heard | void) => {
    setAsk(null); setMsg(""); setAnswer("");
    if (!h) { setOpen(false); return; }
    setOpen(true);
    if (h.do === "ask") setAsk(h);
    else if (h.do === "none") setMsg(h.why);
    else if (h.do === "answer") setAnswer(h.text);
  }, []);
  const execute = (c: Command, said = "") => {
    if (live.current.off) { show({ do: "none", why: lang === "zh" ? "系统正忙或没有网络，什么都没改。请再说一次。" : "Sin conexión u ocupado. No se ha cambiado nada; repítelo." }); return; }
    const back = live.current.onCommand(c, lang);
    remember(said, back && back.do === "none" ? back.why : `${lang === "zh" ? "[已操作] " : "[hecho] "}${describe(c, lang === "zh")}`);
    show(back);
  };
  const settle = (h: Heard, said: string) => {
    if (h.do !== "ask" && h.do !== "none" && h.do !== "answer") { execute(h, said); return; }
    remember(said, h.do === "ask" ? `${h.q} ${h.options.map((o, i) => `${i + 1}. ${o.text}`).join(" / ")}` : h.do === "none" ? h.why : h.text);
    show(h);
  };
  const understand = async (said: string) => {
    const mine = ++turn.current;
    const h = parseVoice(said, live.current.board, lang);
    if (h.do !== "none" || !h.ai) { settle(h, said); return; }
    const { context, refs } = aiContext(live.current.board);
    setMsg(""); setAnswer(""); setAsk(null); setOpen(true); setWork(T.thinking[lang]);
    try {
      const turns = Date.now() - talk.current.at < TALK_MS ? talk.current.turns : [];
      const think = async (otroDia?: OtherDay) => {
        const res = await fetch("/api/reservas/voz/entender", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto: said, contexto: context, idioma: lang, conversacion: turns, otroDia }), signal: AbortSignal.timeout(12000) });
        if (!res.ok) throw new Error(String(res.status));
        return ((await res.json()) as { propuesta: AiReply }).propuesta;
      };
      let reply = await think();
      if (mine !== turn.current) return;
      const day = reply.pasos?.[0]?.accion === "ver_dia" ? reply.pasos[0].fecha ?? "" : "";
      if (day) {
        const rows = /^\d{4}-\d{2}-\d{2}$/.test(day) ? await fetchReservasDelDia(day) : null;
        if (!rows) throw new Error("dia");
        reply = await think(otherDay(day, rows));
        if (mine !== turn.current) return;
      }
      setWork("");
      const heard = fromAi(reply, refs, live.current.board, said, lang, h.ai !== "ok", turns.slice(-2).map((x) => `${x.yo} ${x.tu}`).join(" "));
      // Hablando de otro día, o con los datos de otro día delante, solo se contesta: aquí se cambia únicamente el turno actual.
      const talkOnly = (h.ai === "talk" || !!day) && !["none", "answer", "booking"].includes(heard.do);
      settle(talkOnly ? { do: "none", why: h.ai === "talk" ? h.why : T.today[lang] } : heard, said);
    } catch {
      if (mine !== turn.current) return;
      setWork(""); show({ do: "none", why: `${h.why} ${T.aiDown[lang]}` });
    }
  };
  const denied = (e: unknown) => ["NotAllowedError", "SecurityError"].includes((e as Error)?.name);

  /** Dictado de pago: graba, lo manda y espera el texto. */
  async function listenPaid() {
    // Despierta el servidor mientras se habla, para que no arranque en frío al terminar.
    for (const p of ["oir", "entender"]) void fetch(`/api/reservas/voz/${p}`, { cache: "no-store" }).catch(() => undefined);
    const mine = ++turn.current;
    const alive = () => mine === turn.current;
    setListening(true); setWork(T.opening[lang]);
    let rec;
    try { rec = await record(); }
    catch (e) {
      if (!alive()) return;
      setListening(false); setWork("");
      if (denied(e)) setMsg(T.denied[lang]);
      else { freeUntil.current = Date.now() + FREE_MS; setMsg(T.switched[lang]); }
      return;
    }
    if (!alive()) { rec.cancel(); return; }
    setWork("");
    cancel.current = () => { cancel.current = finishNow.current = null; rec.cancel(); };
    finishNow.current = rec.stop;
    const audio = await rec.done;
    if (!alive()) return;
    cancel.current = finishNow.current = null;
    setListening(false);
    if (!audio) { setMsg(T.nothing[lang]); return; }
    setWork(T.writing[lang]);
    try {
      const form = new FormData();
      form.append("audio", audio); form.append("palabras", JSON.stringify(vocabulary(live.current.board)));
      const res = await fetch("/api/reservas/voz/oir", { method: "POST", body: form, signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(String(res.status));
      const { texto } = (await res.json()) as { texto: string };
      if (!alive()) return;
      setWork("");
      if (!texto) { setMsg(T.nothing[lang]); return; }
      setText(texto); void understand(texto);
    } catch {
      if (!alive()) return;
      freeUntil.current = Date.now() + FREE_MS; setWork(""); setMsg(T.switched[lang]);
    }
  }

  function listen() {
    cancel.current?.();
    setOpen(true); setAsk(null); setText(""); setMsg(""); setAnswer(""); setWork("");
    if (canRecord() && Date.now() > freeUntil.current) { void listenPaid(); return; }
    turn.current++;
    const API = recognizer();
    if (!API) { setMsg(T.missing[lang]); return; }
    let heard = "", over = false, closing = false;
    let quiet: ReturnType<typeof setTimeout>, last: ReturnType<typeof setTimeout> | undefined;
    const rec = new API();
    const end = (problem?: string) => {
      if (over) return;
      over = true; clearTimeout(quiet); clearTimeout(limit); clearTimeout(last);
      cancel.current = finishNow.current = null;
      setListening(false);
      try { rec.abort(); } catch { /* ya parado */ }
      if (problem) setMsg(problem);
      else if (heard) void understand(heard);
      else setMsg(T.nothing[lang]);
    };
    const stop = () => {
      if (closing || over) return;
      closing = true; clearTimeout(quiet);
      last = setTimeout(() => end(), CLOSE_MS); // Safari a veces no avisa de que ha terminado
      try { rec.stop(); } catch { end(); }
    };
    const limit = setTimeout(stop, MAX_MS);
    quiet = setTimeout(stop, NOTHING_MS);
    rec.lang = lang === "zh" ? "zh-CN" : "es-ES"; rec.continuous = false; rec.interimResults = true;
    rec.onresult = (e) => {
      if (over) return;
      const now = Array.from(e.results, (r) => r[0].transcript).join(" ").trim();
      if (now === heard) return;
      heard = now; setText(now);
      if (!closing) { clearTimeout(quiet); quiet = setTimeout(stop, SILENCE_MS); }
    };
    rec.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") end(heard ? undefined : T.nothing[lang]);
      else end(["not-allowed", "service-not-allowed"].includes(e.error) ? T.denied[lang] : T.failed[lang]);
    };
    rec.onend = () => end();
    cancel.current = () => { over = true; clearTimeout(quiet); clearTimeout(limit); clearTimeout(last); cancel.current = finishNow.current = null; try { rec.abort(); } catch { /* ya parado */ } };
    finishNow.current = stop;
    setListening(true);
    try { rec.start(); } catch { end(T.failed[lang]); }
  }
  const choose = (l: Lang) => { turn.current++; cancel.current?.(); setListening(false); setWork(""); setAnswer(""); setMsg(""); setAsk(null); setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* sin almacenamiento */ } };
  const close = () => { turn.current++; cancel.current?.(); setListening(false); setWork(""); setAnswer(""); setOpen(false); setAsk(null); setMsg(""); };

  const btn = "min-h-12 shrink-0 whitespace-nowrap rounded-xl px-4 text-base font-bold active:scale-95 disabled:opacity-40";
  return <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-end gap-2 p-3 sm:p-5" lang={lang === "zh" ? "zh-CN" : "es"}>
    {note && !open && <div role="status" className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-stone-900 p-3 text-white shadow-lg">
      <p className="mr-auto text-base font-semibold">{note.text}</p>
      {(note.undo || note.saving) && <button className={`${btn} bg-white text-stone-900`} disabled={off || note.saving} onClick={note.undo}>{T.undo[lang]}</button>}
      <button className="min-h-12 shrink-0 px-2 text-sm font-semibold underline" onClick={onClear}>{T.close[lang]}</button>
    </div>}
    {open && <section aria-label="Voz" className={`pointer-events-auto w-full max-w-md overflow-auto rounded-2xl border border-stone-300 bg-white text-stone-900 shadow-lg ${compact ? "relative max-h-[45vh] p-3 pr-14" : "max-h-[70vh] p-4"}`}>
      {compact && <button aria-label={T.close[lang]} className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg text-stone-600" onClick={close}><X className="h-5 w-5" /></button>}
      <div aria-live="polite">
        {compact && !listening && !work && !text && !msg && !ask && !answer && <p className="font-bold">{T.start[lang]}</p>}
        {listening && !work && <><p className="text-lg font-bold">{text || T.listening[lang]}</p><p className="text-sm text-stone-600">{T.tapToEnd[lang]}</p></>}
        {work && <p className="text-lg font-bold">{work}</p>}
        {!listening && text && <p className="mb-1 text-sm text-stone-600">« {text} »</p>}
        {msg && <p className="font-semibold">{msg}</p>}
        {answer && <p className={`whitespace-pre-line ${answer.length > 40 ? "text-base font-medium leading-relaxed" : "text-lg font-bold"}`}>{answer}</p>}
        {ask && <p className="text-lg font-black">{ask.q}</p>}
      </div>
      {ask && <div className="mt-2 grid gap-2">{ask.options.map((o) => <button key={o.text} disabled={off} className={`${btn} !whitespace-normal border border-stone-300 bg-white text-left`} onClick={() => execute(o.then, o.text)}>{o.text}</button>)}</div>}
      {!ask && !answer && !work && !(compact && (listening || text)) && <p className="mt-2 text-sm text-stone-600">{T.examples[lang]}</p>}
      {!listening && !ask && !work && compact && !typing && <button className="mt-1 min-h-11 text-sm font-semibold underline" onClick={() => setTyping(true)}>{T.write[lang]}</button>}
      {!listening && !ask && !work && (!compact || typing) && <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void understand(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label={T.type[lang]} placeholder={T.type[lang]} className="min-h-12 min-w-0 flex-1 rounded-xl border border-stone-300 px-3 text-base" />
        <button className={`${btn} bg-stone-900 text-white`} disabled={off || !text.trim()}>{T.ok[lang]}</button>
      </form>}
      {!compact && <button className="mt-3 min-h-11 w-full rounded-lg border border-stone-300 text-sm font-semibold" onClick={close}>{T.close[lang]}</button>}
    </section>}
    <div className="pointer-events-auto flex items-center gap-2">
      {onExit && <button aria-label="Quitar el micrófono · 收起" className="flex h-12 w-12 items-center justify-center rounded-xl border border-stone-300 bg-white shadow" onClick={() => { close(); onClear(); onExit(); }}><X className="h-5 w-5" /></button>}
      {onList && <button className="min-h-12 rounded-xl border border-stone-300 bg-white px-3 text-sm font-bold shadow" onClick={() => { close(); onList(); }}>{T.list[lang]}</button>}
      <div className="flex rounded-xl border border-stone-300 bg-white p-1 shadow" role="group" aria-label="Idioma de la voz">
        {(["zh", "es"] as const).map((l) => <button key={l} aria-pressed={lang === l} onClick={() => choose(l)} className={`min-h-11 rounded-lg px-3 text-sm font-bold ${lang === l ? "bg-stone-900 text-white" : "text-stone-600"}`}>{l === "zh" ? "中文" : "ES"}</button>)}
      </div>
      <button aria-label={listening ? "Parar" : "Hablar"} disabled={off && !listening} onClick={() => (listening ? finishNow.current?.() : listen())}
        className={`flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg active:scale-95 disabled:opacity-40 ${listening ? "bg-red-700" : "bg-emerald-700"}`}>
        {listening ? <Square className="h-8 w-8" /> : <Mic className="h-9 w-9" />}
      </button>
    </div>
  </div>;
}
