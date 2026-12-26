"use client";

// Frente: la única pantalla que necesita la sala durante el turno.
// Izquierda, qué toca hacer con cada grupo (un botón grande con el siguiente paso). Derecha, el plano.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hh, label, minutes, plan, type Booking } from "@/lib/reservas/dispatch";
import { freeTables, frenteView, isSeated, type FrenteBoard, type Mesa, type TableIssue } from "@/lib/reservas/frente";
import type { FrenteApi, Result } from "@/lib/reservas/frente-api";
import { blockedBy, tooSmall, type Command, type Heard, type Lang } from "@/lib/reservas/voice";
import { VoiceBar, type VoiceNote } from "@/components/reservas/VoiceBar";

const POLL_MS = 5000;
const IDLE_POLL_MS = 30000;
/** Tiempo que queda a la vista el «deshacer» de una orden de voz. */
const UNDO_MS = 60000;

const big = "min-h-12 shrink-0 rounded-xl px-4 text-base font-bold active:scale-95 disabled:opacity-40";
const green = `${big} bg-emerald-700 text-white`;
const plain = `${big} border border-stone-300 bg-white text-stone-900`;
const small = "min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-800 disabled:opacity-40";
const card = "rounded-2xl border border-stone-200 bg-white";

export type Predicted = { id: string; ids: number[]; state: string };

type Sheet =
  | { kind: "walkin"; ids?: number[]; n?: number }
  | { kind: "table"; id: number }
  | { kind: "pick"; booking: Booking; mode: "seat" | "move" }
  | { kind: "conflict"; booking: Booking; ids: number[]; mode: "seat" | "move"; error?: string };

export function Frente({ api, nav, quick, notice, turno, onExit, floating = false, onList, onChanged, onPredict }: { turno?: "comida" | "cena"; onExit?: () => void; /** Solo el micrófono, flotando sobre el plano de mesas. */ floating?: boolean; onList?: () => void; /** Algo se ha guardado: el plano de debajo debe recargarse. */ onChanged?: () => void; /** Pinta el cambio en el plano al momento, antes de que el servidor conteste. */ onPredict?: (changes: Predicted[]) => void; api: FrenteApi; nav?: ReactNode; quick?: (reload: () => void, say: (t: string) => void, dictated: string, created: (id: string, text: string) => void, taken: () => void) => ReactNode; notice?: string }) {
  const [service, setService] = useState<"comida" | "cena">(turno ?? "cena");
  const [board, setBoard] = useState<FrenteBoard | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [showQuick, setShowQuick] = useState(false);
  const [dictated, setDictated] = useState("");
  const [note, setNote] = useState<VoiceNote | null>(null);
  const [tab, setTab] = useState<"lista" | "plano">("lista");
  const tag = useRef("");
  const seq = useRef(0);
  const working = useRef(false);
  const latest = useRef<FrenteBoard | null>(null);
  const guessed = useRef<Predicted[]>([]);
  const predict = (changes: Predicted[]) => { guessed.current = changes; onPredict?.(changes); };

  useEffect(() => {
    if (!turno && !notice && Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date())) < 17) setService("comida");
  }, [notice, turno]);

  const reload = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const res = await api.load(service, tag.current);
      if (mine !== seq.current) return;
      if ("same" in res) { if (latest.current) latest.current = { ...latest.current, now: res.now }; }
      if ("same" in res) setBoard((b) => (b ? { ...b, now: res.now } : b));
      else { tag.current = res.tag; latest.current = res.board; setBoard(res.board); }
      setOffline(false);
    } catch { if (mine === seq.current) setOffline(true); }
  }, [api, service]);

  const current = board?.service === service ? board : null;
  const quiet = !!current && !current.bookings.length && !current.queue.length;
  useEffect(() => {
    tag.current = "";
    void reload();
  }, [reload]);
  useEffect(() => {
    const tick = () => { if (!document.hidden && !working.current) void reload(); };
    const timer = setInterval(tick, quiet ? IDLE_POLL_MS : POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { seq.current++; clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [reload, quiet]);

  const say = useCallback((t: string) => { setToast(t); window.setTimeout(() => setToast((x) => (x === t ? "" : x)), 4500); }, []);

  /** Una acción cada vez: mientras se guarda, los demás toques no hacen nada (antes se duplicaban). */
  const changed = useRef(onChanged);
  changed.current = onChanged;
  const run = useCallback(async (action: () => Promise<Result>, ok: string, onConflict?: (error: string) => void, voice?: () => VoiceNote, late = false) => {
    if (working.current) return;
    working.current = true; setBusy(true); setNote(voice && ok ? { text: ok, saving: true } : null);
    let done = false;
    try {
      const r = await action();
      if (r.ok) { setSheet(null); done = true; if (!voice) say(ok); }
      else if (r.conflict && onConflict) onConflict(r.error);
      else say(r.error);
    } catch { say("No se pudo guardar. Inténtalo otra vez."); }
    finally {
      // La siguiente orden parte ya de lo que se acaba de guardar, aunque la sala aún no se haya releído.
      if (done && guessed.current.length && latest.current) {
        const news = new Map(guessed.current.map((x) => [x.id, x]));
        const board = latest.current;
        latest.current = { ...board, bookings: board.bookings.flatMap((r) => {
          const x = news.get(r.id);
          if (!x) return [r];
          return ["Finalizada", "NoShow", "Cancelada"].includes(x.state) ? [] : [{ ...r, ids: x.ids, state: x.state, seated: x.state === "Confirmada" ? null : isSeated({ ...r, state: x.state }) ? r.seated ?? board.now : r.seated }];
        }) };
        setBoard(latest.current);
      }
      guessed.current = [];
      // Se relee entera: con la etiqueta anterior el servidor podría contestar «sin cambios» tras deshacer.
      if (done) tag.current = "";
      changed.current?.();
      const fresh = reload();
      // La voz no espera a releer la sala: «Deshacer» aparece en cuanto se ha guardado.
      if (!voice || late || !done) await fresh;
      working.current = false; setBusy(false);
      if (voice) setNote(done ? voice() : null);
    }
  }, [reload, say]);

  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), UNDO_MS); return () => clearTimeout(t); }, [note]);

  const view = useMemo(() => (current ? frenteView(current) : null), [current]);
  const off = busy || offline;

  const place = (r: Booking, ids: number[], mode: "seat" | "move", force = false, voice?: () => VoiceNote) => {
    const before = { id: r.id, ids: r.ids, state: r.state };
    if (!ids.length) { setSheet({ kind: "pick", booking: r, mode }); return; }
    const taken = mode === "seat" && !force && view?.cards.some((c) => ids.includes(c.id) && c.current && c.current.id !== r.id);
    if (taken && !voice) { setSheet({ kind: "conflict", booking: r, ids, mode }); return; }
    if (voice) predict([{ ...before, ids, ...(mode === "seat" ? { state: "Sentado" } : {}) }]);
    void run(() => (mode === "seat" ? api.seat(r.id, ids, force) : api.move(r.id, ids, force)),
      voice ? voice().text : mode === "seat" ? `${r.name} · en ${label(ids)}` : `${r.name} pasa a ${label(ids)}`,
      (error) => setSheet({ kind: "conflict", booking: r, ids, mode, error }), voice);
  };

  // ── Voz ──
  /** Orden ya entendida. Se hace sin pedir confirmación: si está mal, se deshace. */
  const command = (c: Command, lang: Lang): Heard | void => {
    const zh = lang === "zh";
    const undo = (text: string, back: () => Promise<Result>, was: Booking[] = []) => (): VoiceNote => ({ text, undo: () => {
      predict(was.map((r) => ({ id: r.id, ids: r.ids, state: r.state })));
      void run(back, zh ? "已撤销" : "Deshecho");
    } });
    /** Si faltan plazas se hace igual, pero se avisa en el mismo mensaje. */
    const tight = (r: Booking, ids: number[]) => {
      const seats = latest.current ? tooSmall(latest.current, r, ids) : null;
      return seats === null ? "" : zh ? `（${r.name} 少 ${r.n - seats} 个座位）` : ` (a ${r.name} le faltan ${r.n - seats} plazas)`;
    };
    /** La voz manda igual que la mano: si la mesa coincide con otro grupo se hace, sin tocar al otro, y se avisa. */
    const clash = (r: Booking, ids: number[], ignore: string[] = [], seat = false) => {
      const now = latest.current;
      const other = now && blockedBy(now, seat ? { ...r, state: "Sentado", seated: now.now } : r, ids, ignore);
      return !other ? "" : other.block ? (zh ? "（注意：这张桌锁着）" : " (ojo: la mesa está bloqueada)")
        : zh ? `（注意：${label(other.ids.filter((x) => ids.includes(x)))} 还有 ${other.name} ${other.time.slice(0, 5)}）` : ` (ojo: ${label(other.ids.filter((x) => ids.includes(x)))} también la tiene ${other.name}, ${other.time.slice(0, 5)})`;
    };
    if (c.do === "undo") {
      if (!note?.undo) return { do: "none", why: zh ? "没有可以撤销的。" : "No hay nada que deshacer." };
      note.undo();
      return;
    }
    if (c.do === "booking") {
      if (!quick) return { do: "none", why: zh ? "听懂了，是订位。测试页面不保存订位。" : "Entendido: es una reserva. En esta prueba no se guardan." };
      setDictated(c.text); setShowQuick(true); if (!floating) window.scrollTo({ top: 0 });
      return;
    }
    if (c.do === "walkin-form") { setSheet({ kind: "walkin", n: c.n }); return; }
    if (c.do === "walkin") {
      const before = new Set(latest.current?.bookings.map((r) => r.id));
      const now = latest.current;
      if (!now) return { do: "none", why: zh ? "请再说一次。" : "Repítelo." };
      const p = plan(now, c.n);
      const guest: Booking = { id: "", name: zh ? "散客" : "el grupo", time: `${hh(p.now)}:00`, n: c.n, ids: [], state: "WalkIn", duration: p.duration, seated: now.now, stage: null, marked: null, block: false };
      const text = (zh ? `${c.n} 位散客 → ${label(c.ids)}` : `${c.n} sin reserva → ${label(c.ids)}`) + (c.chosen ? tight(guest, c.ids) + clash(guest, c.ids) : "");
      void run(() => api.walkIn(service, c.n, c.ids, undefined, c.chosen ? { day: now.day, hora: hh(p.now) } : undefined), text, undefined, () => {
        const mine = latest.current?.bookings.filter((r) => !before.has(r.id) && r.state === "WalkIn" && r.n === c.n && r.ids.join() === c.ids.join()) ?? [];
        return mine.length === 1 ? undo(text, () => api.dropWalkIn(mine[0].id))() : { text };
      }, true);
      return;
    }
    if (c.do === "block") {
      const now = latest.current;
      if (!now) return { do: "none", why: zh ? "请再说一次。" : "Repítelo." };
      const before = new Set(now.bookings.map((r) => r.id));
      const text = zh ? `${label(c.ids)} 已锁 90 分钟` : `${label(c.ids)} bloqueada 90 min`;
      void run(() => api.block(service, now.day, hh(Math.max(plan(now, 2).now, minutes(now.start))), c.ids), text, undefined, () => {
        const mine = latest.current?.bookings.filter((r) => !before.has(r.id) && r.block && r.ids.join() === c.ids.join()) ?? [];
        return mine.length === 1 ? undo(text, () => api.dropWalkIn(mine[0].id))() : { text };
      }, true);
      return;
    }
    if (c.do === "swap") {
      const now = latest.current;
      const same = (x: Booking) => { const r = now?.bookings.find((b) => b.id === x.id); return !!r && r.state === x.state && r.ids.join() === x.ids.join(); };
      if (!now || !same(c.a) || !same(c.b)) return { do: "none", why: zh ? "刚才有变化，什么都没改。请再说一次。" : "Algo ha cambiado. No se ha hecho nada; repítelo." };
      const { a, b } = c;
      // El primero pisa al otro un instante; si el segundo falla, el primero vuelve a su sitio.
      const swap = async (toA: number[], toB: number[], backA: number[]): Promise<Result> => {
        const x = await api.move(a.id, toA, true);
        if (!x.ok) return x;
        const y = await api.move(b.id, toB, true);
        if (y.ok) return y;
        const z = await api.move(a.id, backA, true);
        return z.ok ? { ok: false, error: y.error } : { ok: false, error: `Revisa ${label(toA)}: ${a.name} y ${b.name} han quedado en la misma mesa.` };
      };
      const extra = tight(a, b.ids) + tight(b, a.ids) + clash(a, b.ids, [b.id]) + clash(b, a.ids, [a.id]);
      const text = zh ? `已交换：${a.name} → ${label(b.ids)}，${b.name} → ${label(a.ids)}${extra}` : `Cambiadas: ${a.name} → ${label(b.ids)}, ${b.name} → ${label(a.ids)}${extra}`;
      predict([{ id: a.id, ids: b.ids, state: a.state }, { id: b.id, ids: a.ids, state: b.state }]);
      return void run(() => swap(b.ids, a.ids, a.ids), text, undefined, undo(text, () => swap(a.ids, b.ids, b.ids), [a, b]));
    }
    if (c.do === "steps") {
      const changed = c.list.some((x) => { const r = latest.current?.bookings.find((b) => b.id === x.r.id); return !r || r.state !== x.r.state || r.ids.join() !== x.r.ids.join(); });
      if (changed) return { do: "none", why: zh ? "刚才有变化，什么都没改。请再说一次。" : "Algo ha cambiado. No se ha hecho nada; repítelo." };
      const gone = c.list.filter((x) => x.do === "finish" || x.do === "noshow").map((x) => x.r.id);
      const text = c.list.map((x) => x.do === "finish" ? (zh ? `${label(x.r.ids)} 走了` : `${label(x.r.ids)} libre`) : x.do === "noshow" ? (zh ? `${x.r.name} 没来` : `${x.r.name} no vino`)
        : `${x.r.name} → ${label(x.ids)}${tight(x.r, x.ids)}${clash(x.r, x.ids, gone, x.do === "seat")}`).join(zh ? "，" : ", ");
      predict(c.list.map((x) => ({ id: x.r.id, ids: "ids" in x ? x.ids : x.r.ids, state: x.do === "finish" ? "Finalizada" : x.do === "noshow" ? "NoShow" : x.do === "seat" ? "Sentado" : x.r.state })));
      const did: (typeof c.list)[number][] = [];
      const go = (x: (typeof c.list)[number]) => x.do === "finish" ? api.finish(x.r.id) : x.do === "noshow" ? api.noShow(x.r.id) : x.do === "seat" ? api.seat(x.r.id, x.ids, true) : api.move(x.r.id, x.ids, true);
      const back = async (x: (typeof c.list)[number]): Promise<Result> => {
        if (x.do === "finish") return api.reopen(x.r.id, x.r.state, true);
        if (x.do === "noshow") return api.unseat(x.r.id, x.r.state);
        if (x.do === "seat") { const u = await api.unseat(x.r.id, x.r.state); if (!u.ok || x.r.ids.join() === x.ids.join()) return u; }
        return x.r.ids.length ? api.move(x.r.id, x.r.ids, true) : { ok: true };
      };
      // Si el segundo paso falla, el primero queda hecho: se dice claramente y se puede deshacer.
      return void run(async () => {
        for (const x of c.list) { const r = await go(x); if (!r.ok) { if (did.length) break; return r; } did.push(x); }
        guessed.current = guessed.current.filter((x) => did.some((d) => d.r.id === x.id));
        return { ok: true };
      }, text, undefined, () => undo(did.length === c.list.length ? text : zh ? "只做了第一步，第二步没成功，请看一下桌子" : "Solo se hizo el primer paso; revisa la mesa",
        async () => { for (const x of [...did].reverse()) { const r = await back(x); if (!r.ok) return r; } return { ok: true }; }, did.map((x) => x.r))());
    }
    // Entre oír y elegir pueden pasar segundos: se comprueba que el grupo sigue igual.
    const r = latest.current?.bookings.find((x) => x.id === c.r.id);
    if (!r || r.state !== c.r.state || r.ids.join() !== c.r.ids.join()) return { do: "none", why: zh ? "刚才有变化，什么都没改。请再说一次。" : "Algo ha cambiado. No se ha hecho nada; repítelo." };
    if (c.do === "finish") {
      const text = zh ? `${label(r.ids)} ${r.name} 走了，桌子空了` : `${label(r.ids)} libre · ${r.name} se fue`;
      predict([{ id: r.id, ids: r.ids, state: "Finalizada" }]);
      return void run(() => api.finish(r.id), text, undefined, undo(text, () => api.reopen(r.id, r.state, true), [r]));
    }
    if (c.do === "noshow") {
      const text = zh ? `${r.name} 记为没来` : `${r.name} · no vino`;
      predict([{ id: r.id, ids: r.ids, state: "NoShow" }]);
      return void run(() => api.noShow(r.id), text, undefined, undo(text, () => api.unseat(r.id, r.state), [r]));
    }
    if (c.do === "cancel" || c.do === "unblock") {
      const text = c.do === "unblock" ? (zh ? `${label(r.ids)} 已解锁` : `${label(r.ids)} desbloqueada`) : zh ? `已取消 ${r.name} ${r.time.slice(0, 5)}` : `Cancelada: ${r.name}, ${r.time.slice(0, 5)}`;
      predict([{ id: r.id, ids: r.ids, state: "Cancelada" }]);
      return void run(() => api.dropWalkIn(r.id), text, undefined, undo(text, () => api.unseat(r.id, r.state), [r]));
    }
    if (c.do === "unseat") {
      const text = zh ? `${r.name} 改回还没到` : `${r.name} vuelve a «por llegar»`;
      predict([{ id: r.id, ids: r.ids, state: "Confirmada" }]);
      return void run(() => api.unseat(r.id), text, undefined, r.ids.length ? undo(text, () => api.reseat(r.id, r.state, r.ids, r.seated), [r]) : () => ({ text }));
    }
    if (c.do === "edit") {
      const next = { ...r, ...(c.hora ? { time: `${c.hora}:00` } : {}), ...(c.personas ? { n: c.personas, ...(latest.current ? { duration: plan(latest.current, c.personas).duration } : {}) } : {}) };
      const change = { ...(c.hora ? { hora: c.hora } : {}), ...(c.personas ? { personas: c.personas } : {}) };
      const was = { ...(c.hora ? { hora: r.time.slice(0, 5) } : {}), ...(c.personas ? { personas: r.n, duracionMin: r.duration } : {}) };
      const text = `${r.name} → ${[c.hora, c.personas && (zh ? `${c.personas} 位` : `${c.personas} pers.`)].filter(Boolean).join(" · ")}${tight(next, r.ids)}${clash(next, r.ids)}`;
      return void run(() => api.edit(r.id, change), text, undefined, undo(text, () => api.edit(r.id, was)));
    }
    const text = (c.do === "seat" ? (zh ? `${r.name} 入座 ${label(c.ids)}` : `${r.name} en ${label(c.ids)}`) : zh ? `${r.name} 换到 ${label(c.ids)}` : `${r.name} pasa a ${label(c.ids)}`) + tight(r, c.ids) + clash(r, c.ids, [], c.do === "seat");
    const same = r.ids.join() === c.ids.join();
    if (c.do === "move") {
      if (same) return { do: "none", why: zh ? "已经在这张桌了。" : "Ya está en esa mesa." };
      place(r, c.ids, "move", true, r.ids.length ? undo(text, () => api.move(r.id, r.ids, true), [r]) : () => ({ text }));
      return;
    }
    place(r, c.ids, "seat", true, undo(text, async () => {
      const x = await api.unseat(r.id, r.state);
      return x.ok && !same && r.ids.length ? api.move(r.id, r.ids, true) : x;
    }, [r]));
  };
  /** Reserva dictada con todos los datos: ya está creada, se puede deshacer. */
  const created = (id: string, text: string) => setNote({ text, undo: () => void run(() => api.dropWalkIn(id), "Reserva anulada · 已撤销") });
  const finish = (r: Booking) => void run(() => api.finish(r.id), `${label(r.ids)} libre`);
  const noShow = (r: Booking) => void run(() => api.noShow(r.id), `${r.name} · no vino`);
  const freeAndSeat = (olds: Booking[], r: Booking, ids: number[]) => void run(async () => {
    for (const o of olds) { const x = await api.finish(o.id); if (!x.ok) return x; }
    return api.seat(r.id, ids);
  }, `${r.name} · en ${label(ids)}`, (error) => setSheet({ kind: "conflict", booking: r, ids, mode: "seat", error }));

  const pax = (l: { n: number }[]) => l.reduce((v, r) => v + r.n, 0);
  const seatedAll = current?.bookings.filter((r) => isSeated(r) && !r.block) ?? [];
  const toCome = current?.bookings.filter((r) => !isSeated(r) && !r.block) ?? [];

  const main = floating ? null : (
    <div className="px-3 pb-36 pt-3 sm:px-5">
      <div className="mx-auto max-w-[1400px] space-y-3">
        {nav}
        {notice && <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950">{notice}</p>}
        <header className="flex flex-wrap items-center gap-2">
          <div className="mr-auto">
            <h1 className="text-xl font-black">{turno && (turno === "comida" ? "Comida · " : "Cena · ")}{view ? hh(view.now) : "…"}</h1>
            <p className="text-sm text-stone-600">{current ? `${pax(seatedAll)} en mesa · ${pax(toCome)} por llegar` : offline ? "" : "Cargando…"}</p>
          </div>
          {onExit ? <button className={plain} disabled={busy} onClick={onExit}>Cerrar · 关闭</button> : <div className="flex rounded-xl border border-stone-300 bg-white p-1" role="group" aria-label="Turno">
            {(["comida", "cena"] as const).map((s) => (
              <button key={s} aria-pressed={service === s} disabled={busy} onClick={() => { setSheet(null); setService(s); }}
                className={`min-h-10 rounded-lg px-4 text-sm font-bold ${service === s ? "bg-stone-900 text-white" : "text-stone-600"}`}>{s === "comida" ? "Comida" : "Cena"}</button>
            ))}
          </div>}
          {quick && <button className={plain} aria-expanded={showQuick} onClick={() => setShowQuick(!showQuick)}>+ Reserva</button>}
          <button className={green} disabled={off || !current} onClick={() => setSheet({ kind: "walkin" })}>+ Sin reserva</button>
        </header>
        {offline && <p role="alert" className="rounded-xl bg-red-100 px-3 py-2 font-bold text-red-900">Sin conexión. Lo que ves puede no estar al día; los botones vuelven solos al reconectar.</p>}
        {current?.closed && <p className="rounded-xl bg-stone-200 px-3 py-2 font-semibold">Este turno está cerrado.</p>}
        {showQuick && quick && <section className={`${card} p-3`}>{quick(() => void reload(), say, dictated, created, () => setDictated(""))}</section>}

        {!turno && <div className="flex rounded-xl border border-stone-300 bg-white p-1 md:hidden" role="group" aria-label="Vista">
          {(["lista", "plano"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)} className={`min-h-10 flex-1 rounded-lg text-sm font-bold ${tab === t ? "bg-stone-900 text-white" : "text-stone-600"}`}>{t === "lista" ? "Clientes" : "Mesas"}</button>
          ))}
        </div>}

        {current && view && (
          <div className={turno ? "" : "grid items-start gap-3 md:grid-cols-[minmax(320px,440px)_minmax(0,1fr)]"}>
            <div className={`space-y-4 ${tab === "lista" ? "" : "hidden md:block"}`}>
              {view.review.length > 0 && (
                <Section title="Por revisar" n={view.review.length} tone>
                  {view.review.map((x) => x.kind === "late"
                    ? <Row key={x.booking.id} r={x.booking} extra={current.extras[x.booking.id]} text={`Debía llegar a las ${x.booking.time.slice(0, 5)} · ${x.minutes} min tarde`}>
                        <button className={green} disabled={off} onClick={() => place(x.booking, x.booking.ids, "seat")}>Ha venido</button>
                        <Twice className={plain} disabled={off} sure="¿Seguro?" onDo={() => noShow(x.booking)}>No vino</Twice>
                      </Row>
                    : <Row key={x.booking.id} r={x.booking} text={x.kind === "paid" ? `Ha pagado hace ${x.minutes} min` : `Lleva ${x.minutes} min en mesa`}>
                        <button className={green} disabled={off} onClick={() => finish(x.booking)}>{x.kind === "paid" ? "Mesa limpia" : "Ya se fue"}</button>
                      </Row>)}
                </Section>
              )}
              {view.waiting.length > 0 && (
                <Section title="Esperando" n={view.waiting.length}>
                  {view.waiting.map((q) => (
                    <Line key={q.id} mesa={q.pick ? label(q.pick.ids).replace(/T/g, "") : "—"} title={q.name} n={q.n} phone={q.phone}
                      text={q.pick?.ready ? "Mesa lista" : q.pick ? `Sobre las ${hh(q.pick.at)}` : "Sin mesa por ahora"}>
                      {q.pick?.ready && <button className={green} disabled={off} onClick={() => void run(() => api.walkIn(service, q.n, q.pick!.ids, q.id), `${q.name} · en ${label(q.pick!.ids)}`)}>Sentar</button>}
                      <Twice className={plain} disabled={off} sure="¿Quitar?" onDo={() => void run(() => api.queueRemove(service, q.id), `${q.name} · fuera de la lista`)}>Quitar</Twice>
                    </Line>
                  ))}
                </Section>
              )}
              <Section title="Por llegar" n={view.arriving.length} empty="No falta nadie por llegar.">
                {view.arriving.map(({ booking: r, issue }) => (
                  <Row key={r.id} r={r} extra={current.extras[r.id]} text={arrivalText(r, view.now)}
                    warn={issue && <Issue issue={issue} r={r} disabled={off} onMove={(ids) => place(r, ids, "move")} />}>
                    <button className={green} disabled={off} onClick={() => place(r, r.ids, "seat")}>Sentar</button>
                  </Row>
                ))}
              </Section>
              <Section title="En mesa" n={view.seated.length} empty="No hay nadie en mesa.">
                {view.seated.map(({ booking: r, since, until }) => (
                  <Row key={r.id} r={r} extra={current.extras[r.id]} text={`${Math.max(0, view.now - since)} min en mesa · hasta ~${hh(until)}`}>
                    <Twice className={plain} disabled={off} sure="¿Seguro?" onDo={() => finish(r)}>Se fue</Twice>
                  </Row>
                ))}
              </Section>
            </div>
            {!turno && <Plano view={view} hidden={tab !== "plano"} onTap={(c) => setSheet(c.current ? { kind: "table", id: c.id } : { kind: "walkin", ids: [c.id] })} disabled={off} />}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className={`tema-fijo-claro text-stone-900 ${floating ? "" : "bg-[#f7f4ed]"}`}>
      {main}
      {floating && offline && <p role="alert" className="fixed inset-x-3 top-3 z-40 rounded-xl bg-red-100 px-3 py-2 font-bold text-red-900 shadow">Sin conexión · 没有网络</p>}
      {floating && showQuick && quick && <SheetBox onClose={() => setShowQuick(false)}>{quick(() => { setShowQuick(false); void reload(); onChanged?.(); }, say, dictated, created, () => setDictated(""))}</SheetBox>}

      {sheet && current && view && (
        <SheetBox onClose={() => setSheet(null)}>
          {sheet.kind === "walkin" && <WalkIn board={current} ids={sheet.ids} start={sheet.n} off={off} cards={view.cards} onFinish={finish}
            onSeat={(n, ids) => void run(() => api.walkIn(service, n, ids), `${n} pers. · en ${label(ids)}`)}
            onQueue={(n, name, phone) => void run(() => api.queueAdd(service, current.day, n, name, phone), `${name} · en espera`)} />}
          {sheet.kind === "table" && (() => {
            const c = view.cards.find((x) => x.id === sheet.id);
            const r = c?.current;
            if (!c || !r) return <p className="font-semibold">T{sheet.id} ya está libre.</p>;
            return <>
              <h2 className="text-xl font-black">{label(r.ids)} · {r.name}</h2>
              <p className="mb-4 text-stone-600">{r.n} pers. · {Math.max(0, view.now - c.seated)} min en mesa{c.next && !c.next.block ? ` · después, ${c.next.name} a las ${c.next.time.slice(0, 5)}` : ""}</p>
              <div className="grid gap-2">
                <button className={green} disabled={off} onClick={() => finish(r)}>Se fue · dejar libre</button>
                <button className={plain} disabled={off} onClick={() => setSheet({ kind: "pick", booking: r, mode: "move" })}>Cambiar de mesa</button>
              </div>
            </>;
          })()}
          {sheet.kind === "pick" && <Pick board={current} now={view.now} sheet={sheet} off={off} onPick={(ids) => place(sheet.booking, ids, sheet.mode)} />}
          {sheet.kind === "conflict" && (() => {
            const { booking: r, ids, mode, error } = sheet;
            const olds = [...new Map(view.cards.filter((c) => ids.includes(c.id) && c.current && c.current.id !== r.id).map((c) => [c.current!.id, c.current!])).values()];
            const better = freeTables(current, r.n, mode === "seat" || isSeated(r) ? view.now : Math.max(view.now, minutes(r.time)), r.duration, r.id).filter((x) => x.join() !== ids.join()).slice(0, 3);
            return <>
              <h2 className="text-xl font-black">{label(ids)} no está libre</h2>
              <p className="mb-4 text-stone-600">{olds.length ? olds.map((o) => `${o.name}, ${o.n} pers.`).join(" · ") + " sigue en mesa." : error ?? "Coincide con otra reserva."}</p>
              <div className="grid gap-2">
                {mode === "seat" && olds.length > 0 && <button className={green} disabled={off} onClick={() => freeAndSeat(olds, r, ids)}>Ya se fueron · sentar a {r.name}</button>}
                {better.map((x) => <button key={x.join()} className={plain} disabled={off} onClick={() => place(r, x, mode)}>Mejor en {label(x)}</button>)}
                {!olds.length && <button className={plain} disabled={off} onClick={() => place(r, ids, mode, true)}>Usar {label(ids)} igualmente</button>}
              </div>
            </>;
          })()}
        </SheetBox>
      )}
      {current && <VoiceBar initiallyOpen={!!turno} compact={floating} onList={onList} onExit={floating ? onExit : undefined} key={service} board={current} off={off} note={note} onCommand={command} onClear={() => setNote(null)} />}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-28 z-[60] flex justify-center px-4">
        {toast && <p className="rounded-xl bg-stone-900 px-4 py-3 text-sm font-semibold text-white">{toast}</p>}
      </div>
    </div>
  );
}

function arrivalText(r: Booking, now: number): string {
  const d = minutes(r.time) - now;
  return `${r.time.slice(0, 5)} · ${d > 0 ? (d < 60 ? `en ${d} min` : `en ${Math.floor(d / 60)} h ${d % 60} min`) : d === 0 ? "ahora" : `${-d} min tarde`}`;
}

function Section({ title, n, tone, empty, children }: { title: string; n: number; tone?: boolean; empty?: string; children: ReactNode }) {
  return <section>
    <h2 className="mb-1.5 px-1 font-bold">{title} <span className="font-normal text-stone-500">{n}</span></h2>
    {n ? <div className={`divide-y rounded-2xl border ${tone ? "divide-amber-200 border-amber-300 bg-amber-50" : "divide-stone-200 border-stone-200 bg-white"}`}>{children}</div> : <p className="px-1 text-sm text-stone-500">{empty}</p>}
  </section>;
}

function Line({ mesa, title, n, text, phone, notes, confirmed, warn, children }: { mesa: string; title: string; n: number; text: string; phone?: string; notes?: string; confirmed?: boolean; warn?: ReactNode; children: ReactNode }) {
  return <div className="p-3">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className={`shrink-0 text-center font-black tabular-nums ${mesa.length > 5 ? "w-16 text-sm" : mesa.length > 3 ? "w-11 text-sm" : "w-11 text-xl"}`} title="Mesa">{mesa}</div>
      <div className="min-w-[8rem] flex-1">
        <p className="font-bold leading-tight">{title} <span className="font-normal text-stone-600">· {n} pers.</span></p>
        <p className="text-sm text-stone-600">{text}{confirmed ? " · confirmado" : ""}</p>
        {phone && <a className="inline-flex min-h-8 items-center text-sm font-semibold text-sky-800 underline" href={`tel:${phone.replace(/[^+0-9]/g, "")}`}>{phone}</a>}
        {notes && <p className="text-sm font-semibold text-amber-900">{notes}</p>}
      </div>
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
    {warn}
  </div>;
}
function Row({ r, extra, ...rest }: { r: Booking; extra?: { phone?: string; notes?: string; confirmed?: boolean }; text: string; warn?: ReactNode; children: ReactNode }) {
  return <Line mesa={r.ids.length ? r.ids.join("+") : "—"} title={r.name} n={r.n} phone={isSeated(r) ? undefined : extra?.phone} notes={extra?.notes} confirmed={!isSeated(r) && extra?.confirmed} {...rest} />;
}

function Issue({ issue, r, disabled, onMove }: { issue: TableIssue; r: Booking; disabled: boolean; onMove: (ids: number[]) => void }) {
  return <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950">
    <span className="mr-auto">{issue.kind === "none" ? "Sin mesa asignada" : `${label(r.ids)} ocupada hasta ~${hh(issue.until!)}`}{issue.better ? "" : " · no queda otra mesa a esa hora"}</span>
    {issue.better && <button className={small} disabled={disabled} onClick={() => onMove(issue.better!)}>{issue.kind === "none" ? "Dar" : "Cambiar a"} {label(issue.better)}</button>}
  </div>;
}

/** Botón que pide un segundo toque en el mismo sitio, sin ventanas emergentes. */
function Twice({ children, sure, onDo, className, disabled }: { children: ReactNode; sure: string; onDo: () => void; className: string; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3500); return () => clearTimeout(t); }, [armed]);
  return <button disabled={disabled} className={`${className} ${armed ? "!border-red-700 !bg-red-700 !text-white" : ""}`} onClick={() => { if (armed) { setArmed(false); onDo(); } else setArmed(true); }}>{armed ? sure : children}</button>;
}

function Plano({ view, onTap, hidden, disabled }: { view: ReturnType<typeof frenteView>; onTap: (c: Mesa) => void; hidden: boolean; disabled: boolean }) {
  const ask = new Set(view.review.filter((x) => x.kind !== "late").flatMap((x) => x.booking.ids));
  return <section className={`${card} p-2 sm:p-3 md:sticky md:top-3 ${hidden ? "hidden md:block" : ""}`}>
    <div className="grid grid-cols-[repeat(auto-fill,minmax(max(88px,calc(100%/7-8px)),1fr))] gap-2">
      {view.cards.map((c) => {
        const r = c.current;
        const soon = c.next && minutes(c.next.time) - view.now <= 60 ? c.next : undefined;
        const color = r ? (ask.has(c.id) ? "border-amber-500 bg-amber-200 text-amber-950" : "border-emerald-800 bg-emerald-800 text-white") : soon ? "border-emerald-300 bg-emerald-50" : "border-stone-300 bg-white";
        return <button key={c.id} disabled={disabled} onClick={() => onTap(c)} className={`min-h-[104px] min-w-0 rounded-xl border p-2 text-left align-top text-sm ${color}`}>
          <span className="flex items-baseline justify-between"><strong className="text-xl">{c.id}</strong><span className="text-xs opacity-80">{r ? `${r.n} de ${c.cap}` : `${c.cap} pl.`}</span></span>
          {r ? <>
            <span className="block truncate font-semibold">{r.name}</span>
            <span className="block">{Math.max(0, view.now - c.seated)} min</span>
          </> : <span className="block opacity-80">{c.ongoing ? (c.next?.block ? "Bloqueada" : "Reservada") : "Libre"}</span>}
          {soon && <span className="block truncate text-xs font-semibold">{soon.time.slice(0, 5)} {soon.block ? "bloqueo" : "reserva"}</span>}
        </button>;
      })}
    </div>
    <p className="mt-2 px-1 text-sm text-stone-600">Verde: en mesa. Ámbar: por revisar. Verde claro: reserva en menos de una hora. Toca una mesa libre para sentar sin reserva.</p>
  </section>;
}

function SheetBox({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current(); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" className="max-h-[88vh] w-full max-w-md overflow-auto rounded-t-2xl bg-white p-4 text-stone-900 outline-none sm:rounded-2xl">
      {children}
      <button className={`${small} mt-3 w-full`} onClick={onClose}>Volver</button>
    </div>
  </div>;
}

function Pick({ board, now, sheet, off, onPick }: { board: FrenteBoard; now: number; sheet: Extract<Sheet, { kind: "pick" }>; off: boolean; onPick: (ids: number[]) => void }) {
  const r = sheet.booking;
  const from = sheet.mode === "seat" || isSeated(r) ? now : Math.max(now, minutes(r.time));
  const options = freeTables(board, r.n, from, r.duration, r.id).slice(0, 8);
  return <>
    <h2 className="text-xl font-black">Mesa para {r.name}</h2>
    <p className="mb-3 text-stone-600">{r.n} pers. · libres {r.duration} min</p>
    {options.length ? <div className="grid grid-cols-2 gap-2">{options.map((ids, i) => <button key={ids.join()} className={i ? plain : green} disabled={off} onClick={() => onPick(ids)}>{label(ids)}</button>)}</div>
      : <p className="rounded-xl bg-amber-100 p-3 font-semibold text-amber-950">No hay ninguna mesa libre el tiempo completo. Revisa en el plano si alguna ya se ha ido.</p>}
  </>;
}

function WalkIn({ board, ids, start, cards, off, onSeat, onQueue, onFinish }: { board: FrenteBoard; ids?: number[]; start?: number; cards: Mesa[]; off: boolean; onSeat: (n: number, ids: number[]) => void; onQueue: (n: number, name: string, phone: string) => void; onFinish: (r: Booking) => void }) {
  const [n, setN] = useState(start ?? 2);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const p = useMemo(() => plan(board, n), [board, n]);
  const ready = p.options.filter((o) => o.ready);
  const wanted = ids && ready.find((o) => o.ids.join() === ids.join());
  const list = [...(wanted ? [wanted] : []), ...ready.filter((o) => o !== wanted)].slice(0, 4);
  const first = p.options[0];
  const stale = [...new Map(cards.filter((c) => c.due && c.current).map((c) => [c.current!.id, c.current!])).values()].slice(0, 3);
  return <>
    <h2 className="mb-3 text-xl font-black">¿Cuántos son?</h2>
    <div className="mb-4 grid grid-cols-5 gap-2">{Array.from({ length: 10 }, (_, i) => i + 1).map((i) => <button key={i} aria-pressed={n === i} onClick={() => setN(i)} className={`min-h-12 rounded-xl border text-lg font-bold ${n === i ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white"}`}>{i}</button>)}</div>
    {ids && !wanted && <p className="mb-2 text-sm font-semibold text-amber-900">{label(ids)} no sirve ahora para {n}: por tamaño o por la próxima reserva.</p>}
    {list.length > 0 ? <div className="grid gap-2">{list.map((o, i) => <button key={o.ids.join()} className={i ? plain : green} disabled={off} onClick={() => onSeat(n, o.ids)}>Sentar en {label(o.ids)}{Number.isFinite(o.next) ? <span className="font-normal"> · libre hasta las {hh(o.next)}</span> : null}</button>)}</div>
      : <>
        <p className="font-semibold">{board.closed ? "El turno está cerrado." : first ? `Ahora no hay mesa. La próxima, sobre las ${hh(first.at)}.` : "No queda mesa en este turno."}</p>
        {stale.length > 0 && <div className="mt-3 grid gap-2"><p className="text-sm text-stone-600">Estas ya deberían haber terminado:</p>{stale.map((r) => <button key={r.id} className={plain} disabled={off} onClick={() => onFinish(r)}>{label(r.ids)} · {r.name} ya se fue</button>)}</div>}
        {!board.closed && <form className="mt-4 grid gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() && phone.trim()) onQueue(n, name.trim(), phone.trim()); }}>
          <label className="text-sm font-semibold">Nombre<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base" /></label>
          <label className="text-sm font-semibold">Teléfono<input required type="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-stone-300 px-3 text-base" /></label>
          <button className={green} disabled={off || !name.trim() || !phone.trim()}>Apuntar en espera</button>
        </form>}
      </>}
  </>;
}
