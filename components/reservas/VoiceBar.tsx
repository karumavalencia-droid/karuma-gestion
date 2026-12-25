"use client";

// Micrófono de «Frente»: un toque, una orden. Entiende con reglas propias; el dictado lo hace el navegador.
import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { parseVoice, type Command, type Heard, type Lang } from "@/lib/reservas/voice";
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
const SILENCE_MS = 1300, NOTHING_MS = 7000, MAX_MS = 15000, CLOSE_MS = 2500;
const LANG_KEY = "karuma.voz.idioma";

const T = {
  listening: { zh: "请说话…", es: "Te escucho…" },
  nothing: { zh: "没有听到声音。可以再点一次，或者打字。", es: "No he oído nada. Prueba otra vez o escríbelo." },
  denied: { zh: "麦克风没有权限。请在 Safari 设置里允许，或者用键盘听写。", es: "El micrófono no tiene permiso. Actívalo en Safari o usa el dictado del teclado." },
  failed: { zh: "语音识别没成功。请再试一次，或者打字。", es: "El dictado ha fallado. Prueba otra vez o escríbelo." },
  missing: { zh: "这个浏览器不支持语音。请点输入框，用键盘上的麦克风。", es: "Este navegador no tiene dictado. Toca el cuadro y usa el micrófono del teclado." },
  examples: { zh: "例如：7桌换到17桌 · 5桌走了 · 9点的到了 · 3桌没来 · 两位散客", es: "Ej.: la 7 a la 17 · la 5 se ha ido · ha llegado Pablo · Elena no ha venido · dos sin reserva" },
  type: { zh: "也可以打字", es: "También puedes escribir" },
  undo: { zh: "撤销", es: "Deshacer" }, close: { zh: "关闭", es: "Cerrar" }, ok: { zh: "确定", es: "Enviar" },
};

export type VoiceNote = { text: string; undo?: () => void };

export function VoiceBar({ board, off, note, onCommand, onClear }: {
  board: FrenteBoard; off: boolean; note: VoiceNote | null;
  /** Ejecuta la orden. Si antes hay que preguntar algo (p. ej. no caben), devuelve la pregunta. */
  onCommand: (c: Command, lang: Lang) => Heard | void; onClear: () => void;
}) {
  const [lang, setLang] = useState<Lang>("zh");
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [ask, setAsk] = useState<Extract<Heard, { do: "ask" }> | null>(null);
  const [open, setOpen] = useState(false);
  const cancel = useRef<(() => void) | null>(null);
  const finishNow = useRef<(() => void) | null>(null);
  // La orden se interpreta con el tablero del momento en que se termina de hablar, no con el de antes.
  const live = useRef({ board, off, onCommand });
  live.current = { board, off, onCommand };

  useEffect(() => { try { if (localStorage.getItem(LANG_KEY) === "es") setLang("es"); } catch { /* sin almacenamiento */ } }, []);
  useEffect(() => () => cancel.current?.(), []);
  useEffect(() => {
    const hide = () => { if (document.hidden) { cancel.current?.(); setListening(false); } };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  const show = useCallback((h: Heard | void) => {
    setAsk(null); setMsg("");
    if (!h) { setOpen(false); return; }
    setOpen(true);
    if (h.do === "ask") setAsk(h);
    else if (h.do === "none") setMsg(h.why);
  }, []);
  const execute = (c: Command) => {
    if (live.current.off) { show({ do: "none", why: lang === "zh" ? "系统正忙或没有网络，什么都没改。请再说一次。" : "Sin conexión u ocupado. No se ha cambiado nada; repítelo." }); return; }
    show(live.current.onCommand(c, lang));
  };
  const understand = (said: string) => {
    const h = parseVoice(said, live.current.board, lang);
    if (h.do === "ask" || h.do === "none") show(h); else execute(h);
  };

  function listen() {
    cancel.current?.(); onClear();
    setOpen(true); setAsk(null); setText(""); setMsg("");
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
      else if (heard) understand(heard);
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
  const choose = (l: Lang) => { cancel.current?.(); setListening(false); setMsg(""); setAsk(null); setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* sin almacenamiento */ } };
  const close = () => { cancel.current?.(); setListening(false); setOpen(false); setAsk(null); setMsg(""); onClear(); };

  const btn = "min-h-12 rounded-xl px-4 text-base font-bold active:scale-95 disabled:opacity-40";
  return <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-end gap-2 p-3 sm:p-5" lang={lang === "zh" ? "zh-CN" : "es"}>
    {note && !open && <div role="status" className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-stone-900 p-3 text-white shadow-lg">
      <p className="mr-auto text-base font-semibold">{note.text}</p>
      {note.undo && <button className={`${btn} bg-white text-stone-900`} disabled={off} onClick={note.undo}>{T.undo[lang]}</button>}
      <button className="min-h-12 px-2 text-sm font-semibold underline" onClick={onClear}>{T.close[lang]}</button>
    </div>}
    {open && <section aria-label="Voz" className="pointer-events-auto max-h-[70vh] w-full max-w-md overflow-auto rounded-2xl border border-stone-300 bg-white p-4 text-stone-900 shadow-lg">
      <div aria-live="polite">
        {listening && <p className="text-lg font-bold">{text || T.listening[lang]}</p>}
        {!listening && text && <p className="mb-1 text-sm text-stone-600">« {text} »</p>}
        {msg && <p className="font-semibold">{msg}</p>}
        {ask && <p className="text-lg font-black">{ask.q}</p>}
      </div>
      {ask && <div className="mt-2 grid gap-2">{ask.options.map((o) => <button key={o.text} disabled={off} className={`${btn} border border-stone-300 bg-white text-left`} onClick={() => execute(o.then)}>{o.text}</button>)}</div>}
      {!ask && <p className="mt-2 text-sm text-stone-600">{T.examples[lang]}</p>}
      {!listening && !ask && <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); onClear(); understand(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} aria-label={T.type[lang]} placeholder={T.type[lang]} className="min-h-12 min-w-0 flex-1 rounded-xl border border-stone-300 px-3 text-base" />
        <button className={`${btn} bg-stone-900 text-white`} disabled={off || !text.trim()}>{T.ok[lang]}</button>
      </form>}
      <button className="mt-3 min-h-11 w-full rounded-lg border border-stone-300 text-sm font-semibold" onClick={close}>{T.close[lang]}</button>
    </section>}
    <div className="pointer-events-auto flex items-center gap-2">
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
