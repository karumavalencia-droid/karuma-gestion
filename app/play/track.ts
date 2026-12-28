// Estadística anónima de KARUMA PLAY.
// El id de sesión vive solo en memoria mientras la página está abierta: no se
// guarda en el móvil (ni cookies ni localStorage) y no lleva datos personales.
// Una recarga de la página cuenta como sesión nueva.

export type EventoPlay =
  | "play_open" | "category_selected" | "game_started" | "round_completed" | "game_completed"
  | "game_exited" | "club_viewed" | "feedback_submitted";
// club_registered lo genera el servidor al crear un socio nuevo.

type Extra = { categoria?: string; juego?: string; modo?: string; ronda?: number };

function nuevoId(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join("");
}

let sesion = "";
let mesa: number | null = null;
let idioma = "es";
let cola: Record<string, unknown>[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

export function iniciarTracking(m: number | null) {
  if (!sesion) {
    sesion = nuevoId();
    addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") enviar(); });
    addEventListener("pagehide", enviar);
  }
  mesa = m;
}
export function sesionActual() { return sesion; }
export function mesaActual() { return mesa; }
export function setIdiomaTracking(l: string) { idioma = l; }

export function track(evento: EventoPlay, extra: Extra = {}) {
  if (!sesion) return;
  cola.push({ evento, sesion, mesa, idioma, ...extra });
  clearTimeout(timer);
  timer = setTimeout(enviar, cola.length >= 10 ? 0 : 4000);
}

function enviar() {
  if (cola.length === 0) return;
  const body = JSON.stringify({ eventos: cola });
  cola = [];
  try {
    if (navigator.sendBeacon?.("/api/play/evento", new Blob([body], { type: "application/json" }))) return;
  } catch { /* sigue con fetch */ }
  fetch("/api/play/evento", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
}
