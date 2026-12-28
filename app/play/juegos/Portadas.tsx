// Portadas ilustradas de cada juego (SVG en línea: nítidas en cualquier
// pantalla, sin descargas). Lienzo 320×200 con lo importante en el centro
// (x 60–260), así sirven igual como cabecera 16:10 o recortadas en cuadrado.

import type { ReactNode } from "react";

const ARROZ = "#fffaf2";
const SALMON = "#ff8a5b";

function Nigiri({ x, y, s = 1, giro = 0 }: { x: number; y: number; s?: number; giro?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro}) scale(${s})`}>
      <rect x={-26} y={-4} width={52} height={20} rx={10} fill={ARROZ} stroke="#e9dccb" strokeWidth={1.5} />
      <path d="M-30 -2 Q-28 -18 0 -18 Q28 -18 30 -2 Q28 4 0 4 Q-28 4 -30 -2Z" fill={SALMON} />
      <path d="M-14 -15 L-6 2 M0 -17 L8 3 M14 -15 L20 0" stroke="#ffd2bf" strokeWidth={3} strokeLinecap="round" />
    </g>
  );
}

function Maki({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle r={18} fill="#1f2a24" />
      <circle r={13} fill={ARROZ} />
      <circle r={6} fill={SALMON} />
      <circle cx={4} cy={-3} r={2.5} fill="#7bc47f" />
    </g>
  );
}

function Guindilla({ x, y, s = 1, giro = 0 }: { x: number; y: number; s?: number; giro?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${giro}) scale(${s})`}>
      <path d="M-4 -20 Q14 -16 12 6 Q8 26 -10 30 Q2 14 -4 -20Z" fill="#e0352b" />
      <path d="M-6 -20 Q-2 -28 6 -26" stroke="#4f9a3f" strokeWidth={4} fill="none" strokeLinecap="round" />
    </g>
  );
}

function Corazon({ x, y, s = 1, c = "#e0405a" }: { x: number; y: number; s?: number; c?: string }) {
  return <path transform={`translate(${x} ${y}) scale(${s})`} d="M0 8 C-14 -2 -12 -14 -5 -14 C-1 -14 0 -10 0 -9 C0 -10 1 -14 5 -14 C12 -14 14 -2 0 8Z" fill={c} />;
}

function Persona({ x, y, s = 1, c = "#25211f" }: { x: number; y: number; s?: number; c?: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={c}>
      <circle cy={-22} r={13} />
      <path d="M-24 20 Q-24 -4 0 -4 Q24 -4 24 20Z" />
    </g>
  );
}

function Flecha({ x1, y1, x2, y2, c }: { x1: number; y1: number; x2: number; y2: number; c: string }) {
  const a = Math.atan2(y2 - y1, x2 - x1), p = 10;
  const h1 = `${(x2 - p * Math.cos(a - 0.5)).toFixed(2)},${(y2 - p * Math.sin(a - 0.5)).toFixed(2)}`;
  const h2 = `${(x2 - p * Math.cos(a + 0.5)).toFixed(2)},${(y2 - p * Math.sin(a + 0.5)).toFixed(2)}`;
  return (
    <g stroke={c} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" fill="none">
      <path d={`M${x1} ${y1} L${x2} ${y2}`} />
      <path d={`M${h1} L${x2} ${y2} L${h2}`} />
    </g>
  );
}

function Lienzo({ fondo, children, id }: { fondo: [string, string]; children: ReactNode; id: string }) {
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" role="img" aria-hidden="true" className="kp-portada">
      <defs>
        <linearGradient id={`f-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={fondo[0]} />
          <stop offset="1" stopColor={fondo[1]} />
        </linearGradient>
        <filter id={`g-${id}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      <rect width={320} height={200} fill={`url(#f-${id})`} />
      {children}
    </svg>
  );
}

// ── Escenas ─────────────────────────────────────────────────────────────

function Blaster() {
  const rayos = [-6, -4, -2, 0, 2, 4, 6];
  return (
    <Lienzo id="blaster" fondo={["#120a2a", "#2a0820"]}>
      {rayos.map((k) => <path key={`a${k}`} d={`M${160 + k * 6} 100 L${160 + k * 40} 200`} stroke="#ff2e88" strokeOpacity={0.25} />)}
      {rayos.map((k) => <path key={`b${k}`} d={`M${160 + k * 6} 100 L${160 + k * 40} 0`} stroke="#19e3ff" strokeOpacity={0.25} />)}
      {[120, 140, 165, 195].map((y) => <path key={`c${y}`} d={`M0 ${y} H320`} stroke="#ff2e88" strokeOpacity={0.18} />)}
      {[80, 60, 35, 5].map((y) => <path key={`d${y}`} d={`M0 ${y} H320`} stroke="#19e3ff" strokeOpacity={0.18} />)}
      <circle cx={170} cy={96} r={34} fill="#ffd23f" opacity={0.55} filter="url(#g-blaster)" />
      {[0, 40, 80, 120, 160, 200, 240, 280, 320].map((a) => {
        const r = (a * Math.PI) / 180;
        return <circle key={a} cx={170 + Number((Math.cos(r) * 40).toFixed(2))} cy={96 + Number((Math.sin(r) * 30).toFixed(2))} r={3.5} fill={a % 80 ? "#19e3ff" : "#ff2e88"} />;
      })}
      <Nigiri x={170} y={98} s={1.15} giro={-12} />
      <path d="M150 178 L150 112" stroke="#ff2e88" strokeWidth={5} strokeLinecap="round" />
      <path d="M150 178 L150 112" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
      <path d="M210 24 L198 74" stroke="#19e3ff" strokeWidth={5} strokeLinecap="round" />
      <circle cx={150} cy={190} r={22} fill="#ff2e88" opacity={0.6} filter="url(#g-blaster)" />
      <path d="M150 166 L164 196 L150 189 L136 196Z" fill="#ff2e88" />
      <path d="M150 172 L155 188 L145 188Z" fill="#fff" />
      <circle cx={210} cy={12} r={18} fill="#19e3ff" opacity={0.6} filter="url(#g-blaster)" />
      <path d="M210 30 L222 4 L210 10 L198 4Z" fill="#19e3ff" />
      <circle cx={96} cy={60} r={14} fill="#ff5a1f" opacity={0.5} filter="url(#g-blaster)" />
      <circle cx={96} cy={60} r={9} fill="#2b2b2b" />
      <path d="M100 52 Q106 44 112 46" stroke="#ffd23f" strokeWidth={2.5} fill="none" />
    </Lienzo>
  );
}

function Duelo() {
  return (
    <Lienzo id="duelo" fondo={["#fbe9e4", "#e5f1f3"]}>
      <rect width={320} height={100} fill="#f6d3cb" />
      <rect y={100} width={320} height={100} fill="#cfe6ea" />
      <circle cx={92} cy={50} r={22} fill="#fff" opacity={0.85} />
      <circle cx={92} cy={50} r={10} fill="#e57b6e" />
      <circle cx={228} cy={150} r={22} fill="#fff" opacity={0.85} />
      <circle cx={228} cy={150} r={10} fill="#4c9aa8" />
      <circle cx={160} cy={100} r={40} fill="#fff" />
      <Nigiri x={160} y={104} s={1.1} />
      {[0, 60, 120, 180, 240, 300].map((a) => {
        const r = (a * Math.PI) / 180;
        return <path key={a} d={`M${160 + Number((Math.cos(r) * 48).toFixed(2))} ${100 + Number((Math.sin(r) * 48).toFixed(2))} L${160 + Number((Math.cos(r) * 60).toFixed(2))} ${100 + Number((Math.sin(r) * 60).toFixed(2))}`} stroke="#795655" strokeWidth={4} strokeLinecap="round" />;
      })}
    </Lienzo>
  );
}

function Palillos() {
  return (
    <Lienzo id="palillos" fondo={["#fbf3e8", "#f2e2cf"]}>
      <ellipse cx={160} cy={150} rx={120} ry={30} fill="#e6d3bd" />
      <Maki x={84} y={128} s={1} />
      <Nigiri x={236} y={136} s={0.9} giro={8} />
      <Guindilla x={120} y={150} s={0.9} giro={-60} />
      <g opacity={0.9}>
        <circle cx={120} cy={150} r={26} fill="none" stroke="#b3443a" strokeWidth={4} />
        <path d="M102 168 L138 132" stroke="#b3443a" strokeWidth={4} />
      </g>
      <Nigiri x={168} y={92} s={1.15} giro={-6} />
      <path d="M296 8 L178 84" stroke="#8a5a34" strokeWidth={7} strokeLinecap="round" />
      <path d="M306 28 L186 98" stroke="#a46d40" strokeWidth={7} strokeLinecap="round" />
      <path d="M296 8 L270 25 M306 28 L280 43" stroke="#25211f" strokeWidth={8} strokeLinecap="round" />
    </Lienzo>
  );
}

function Trivia() {
  return (
    <Lienzo id="trivia" fondo={["#f3ece6", "#e8ddd6"]}>
      <rect x={110} y={30} width={100} height={140} rx={14} fill="#fff" stroke="#e5dcda" strokeWidth={2} transform="rotate(-4 160 100)" />
      <g transform="translate(160 74)" stroke="#c0392b" strokeWidth={6} strokeLinecap="round" fill="none">
        <path d="M-28 -12 Q0 -20 28 -12" />
        <path d="M-20 -6 H20" />
        <path d="M-14 -6 V22 M14 -6 V22" />
      </g>
      <text x={160} y={150} textAnchor="middle" fontFamily="Georgia,serif" fontSize={40} fill="#795655">?</text>
      <circle cx={96} cy={128} r={26} fill="#4f7a52" stroke="#fff" strokeWidth={3} />
      <path d="M84 128 L93 138 L110 119" stroke="#fff" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={224} cy={128} r={26} fill="#b3443a" stroke="#fff" strokeWidth={3} />
      <path d="M214 118 L234 138 M234 118 L214 138" stroke="#fff" strokeWidth={6} strokeLinecap="round" />
    </Lienzo>
  );
}

function Ronda() {
  const dedos: [number, number, string][] = [[100, 70, "#f1b941"], [212, 62, "#8fd18f"], [86, 142, "#ff9aa8"], [236, 140, "#9ec5f0"]];
  return (
    <Lienzo id="ronda" fondo={["#3a2a29", "#5a3f3d"]}>
      <rect x={70} y={20} width={180} height={160} rx={22} fill="#251b1a" stroke="#795655" strokeWidth={3} />
      {dedos.map(([x, y, c]) => <circle key={`${x}`} cx={x} cy={y} r={15} fill={c} opacity={0.85} />)}
      <circle cx={162} cy={106} r={34} fill="#ffd23f" opacity={0.35} />
      <circle cx={162} cy={106} r={26} fill="none" stroke="#ffd23f" strokeWidth={4} />
      <circle cx={162} cy={106} r={16} fill="#ffd23f" />
      <g transform="translate(206 104)">
        <path d="M-12 -14 H12 L9 16 H-9Z" fill="#ffe7a3" stroke="#fff" strokeWidth={2} />
        <path d="M-12 -14 Q-8 -22 0 -18 Q8 -22 12 -14Z" fill="#fff" />
      </g>
    </Lienzo>
  );
}

function Impostor() {
  const caras: [number, string][] = [[88, "#f1b941"], [136, "#8fd18f"], [184, "#ff9aa8"], [232, "#9ec5f0"]];
  return (
    <Lienzo id="impostor" fondo={["#efe6e3", "#e2d4d0"]}>
      {caras.map(([x, c], i) => (
        <g key={x}>
          <circle cx={x} cy={104} r={22} fill={c} />
          {i === 2 ? (
            <>
              <rect x={x - 20} y={96} width={40} height={10} rx={5} fill="#25211f" />
              <text x={x} y={66} textAnchor="middle" fontFamily="Georgia,serif" fontSize={26} fill="#795655">?</text>
            </>
          ) : (
            <>
              <circle cx={x - 7} cy={100} r={3} fill="#25211f" />
              <circle cx={x + 7} cy={100} r={3} fill="#25211f" />
            </>
          )}
          <path d={`M${x - 7} ${113} Q${x} ${118} ${x + 7} ${113}`} stroke="#25211f" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </g>
      ))}
    </Lienzo>
  );
}

function Probable({ color, modo }: { color: string; modo?: string }) {
  const extra: Record<string, ReactNode> = {
    picante: <><Guindilla x={262} y={46} s={0.9} giro={20} /><Guindilla x={60} y={156} s={0.7} giro={-30} /></>,
    pareja: <><Corazon x={258} y={50} s={1.4} /><Corazon x={64} y={156} s={1} c="#fff" /></>,
    valencia: <><circle cx={260} cy={50} r={16} fill="#f39c33" /><path d="M260 34 Q268 26 276 30" stroke="#4f9a3f" strokeWidth={4} fill="none" /><path d="M40 182 Q160 160 280 182 V200 H40Z" fill="#f4dba4" /></>,
    familia: <><Persona x={66} y={160} s={0.55} c="#fff" /><Persona x={88} y={166} s={0.4} c="#fff" /></>,
    amigos: <><path d="M258 34 L262 46 L274 46 L264 54 L268 66 L258 58 L248 66 L252 54 L242 46 L254 46Z" fill="#fff" /></>,
  };
  return (
    <Lienzo id={`probable-${modo ?? "x"}`} fondo={[color, "#ffffff"]}>
      <rect width={320} height={200} fill={color} opacity={0.35} />
      {extra[modo ?? ""] ?? null}
      <Persona x={160} y={124} s={1.25} c="#25211f" />
      <g transform="translate(188 52)">
        <rect x={-18} y={-22} width={36} height={32} rx={10} fill="#fff" />
        <path d="M-6 10 L-10 20 L4 10Z" fill="#fff" />
        <text y={4} textAnchor="middle" fontFamily="Georgia,serif" fontSize={24} fill="#795655">?</text>
      </g>
      <Flecha x1={70} y1={70} x2={118} y2={98} c="#795655" />
      <Flecha x1={252} y1={98} x2={204} y2={112} c="#795655" />
      <Flecha x1={96} y1={186} x2={128} y2={156} c="#795655" />
    </Lienzo>
  );
}

function Wasabi() {
  return (
    <Lienzo id="wasabi" fondo={["#3a2a26", "#b3443a"]}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
        const r = (a * Math.PI) / 180;
        return <path key={a} d={`M${160 + Number((Math.cos(r) * 70).toFixed(2))} ${102 + Number((Math.sin(r) * 70).toFixed(2))} L${160 + Number((Math.cos(r) * 92).toFixed(2))} ${102 + Number((Math.sin(r) * 92).toFixed(2))}`} stroke="#ffd23f" strokeWidth={7} strokeLinecap="round" />;
      })}
      <path d="M160 40 C170 52 194 52 204 72 C222 88 220 132 200 148 C184 162 136 162 120 148 C100 132 98 88 116 72 C126 52 150 52 160 40Z" fill="#8fb85a" />
      <circle cx={142} cy={102} r={9} fill="#fff" /><circle cx={178} cy={102} r={9} fill="#fff" />
      <circle cx={142} cy={102} r={4} fill="#25211f" /><circle cx={178} cy={102} r={4} fill="#25211f" />
      <path d="M130 86 L150 92 M190 86 L170 92" stroke="#25211f" strokeWidth={4} strokeLinecap="round" />
      <ellipse cx={160} cy={128} rx={11} ry={8} fill="#25211f" />
    </Lienzo>
  );
}

function NoTeRias() {
  return (
    <Lienzo id="noterias" fondo={["#f6dfae", "#efb98a"]}>
      <circle cx={118} cy={104} r={44} fill="#fffaf2" />
      <circle cx={103} cy={96} r={5} fill="#25211f" /><circle cx={133} cy={96} r={5} fill="#25211f" />
      <path d="M102 122 H134" stroke="#25211f" strokeWidth={5} strokeLinecap="round" />
      <circle cx={210} cy={104} r={44} fill="#795655" />
      <path d="M188 96 Q195 86 202 96 M218 96 Q225 86 232 96" stroke="#fff" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M188 112 H232 Q230 136 210 136 Q190 136 188 112Z" fill="#fff" />
      <path d="M182 100 Q174 112 182 116 M238 100 Q246 112 238 116" stroke="#9ec5f0" strokeWidth={6} fill="none" strokeLinecap="round" />
    </Lienzo>
  );
}

const COLOR_MODO: Record<string, string> = { valencia: "#d98a3d", amigos: "#f1b941", familia: "#8fd18f", pareja: "#ff9aa8", picante: "#e0352b" };

/** Portada del juego (y modo, si lo tiene). Devuelve null si el juego no tiene. */
export function Portada({ juego, modo }: { juego: string; modo?: string }) {
  switch (juego) {
    case "blaster": return <Blaster />;
    case "duelo": return <Duelo />;
    case "palillos": return <Palillos />;
    case "trivia": return <Trivia />;
    case "ronda": return <Ronda />;
    case "impostor": return <Impostor />;
    case "wasabi": return <Wasabi />;
    case "noterias": return <NoTeRias />;
    case "probable": return <Probable color={COLOR_MODO[modo ?? ""] ?? "#d9c6c1"} modo={modo} />;
    default: return null;
  }
}
