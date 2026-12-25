// Graba una orden corta y se para sola cuando la persona calla. Se adapta al ruido de la sala.
export type Recording = { stop(): void; cancel(): void; done: Promise<Blob | null> };

const STEP_MS = 60, SILENCE_MS = 700, NOTHING_MS = 7000, MAX_MS = 14000;

export const canRecord = () => typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Volumen medio a partir del cual, aunque no se distinga la voz del fondo, se manda la grabación en vez de tirarla. */
const LOUD = 0.02;

/** ¿Hay voz ahora? El ruido de fondo son los momentos más callados de toda la grabación: así hablar seguido no cuenta como ruido. */
export function speechDetector() {
  const levels: number[] = [];
  return (level: number): boolean => {
    levels.push(level);
    const sorted = [...levels].sort((a, b) => a - b);
    const floor = sorted[Math.floor(levels.length * 0.05)];
    // Quien habla al micrófono suena mucho más fuerte que la sala: lo muy por debajo de su voz es fondo.
    const voice = sorted[Math.floor(levels.length * 0.95)];
    return level > Math.max(0.012, floor * 2.5, voice * 0.25);
  };
}

/** `null` si no se oyó nada. Rechaza si el micrófono no se puede abrir. Llamar desde el toque (Safari lo exige). */
export async function record(): Promise<Recording> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  void ctx.resume();
  let stream: MediaStream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { void ctx.close(); throw e; }
  const free = () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close().catch(() => undefined); };
  try {
    const type = ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
    const meter = ctx.createAnalyser();
    meter.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(meter);
    const data = new Float32Array(meter.fftSize), chunks: Blob[] = [], isSpeech = speechDetector();
    const start = Date.now();
    let spoken = 0, last = 0, keep = true, total = 0, count = 0;
    let finish!: (b: Blob | null) => void;
    const done = new Promise<Blob | null>((ok) => (finish = ok));
    const end = (useIt: boolean) => { if (rec.state === "inactive") return; keep = useIt; clearInterval(timer); rec.stop(); };
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { clearInterval(timer); free(); finish(keep && chunks.length ? new Blob(chunks, { type: (rec.mimeType || type || "audio/mp4").split(";")[0] }) : null); };
    rec.onerror = () => { keep = false; clearInterval(timer); free(); finish(null); };
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(data);
      const now = Date.now();
      const level = Math.sqrt(data.reduce((v, x) => v + x * x, 0) / data.length);
      total += level; count++;
      if (isSpeech(level)) { spoken++; last = now; }
      const heard = spoken >= 3;
      if (heard && now - last > SILENCE_MS) end(true);
      else if (!heard && now - start > NOTHING_MS) end(total / count > LOUD);
      else if (now - start > MAX_MS) end(true);
    }, STEP_MS);
    rec.start();
    return { done, stop: () => end(true), cancel: () => end(false) };
  } catch (e) { free(); throw e; }
}
