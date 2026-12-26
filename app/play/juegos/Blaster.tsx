"use client";

// Sushi Blaster: duelo de disparos para dos en un solo móvil (o contra el móvil).
// El móvil va plano en la mesa; cada jugador arrastra el dedo por su mitad y
// su cañón dispara solo. 45 s. Sin red ni datos: todo ocurre en el dispositivo.
//
// Rendimiento: brillos y emojis se pre-renderizan en sprites (nada de
// shadowBlur por pieza). Si el móvil va lento, se activa el modo ligero
// (menos partículas, sin rejilla de fondo).

import { useEffect, useRef, useState } from "react";
import { vibrar, type JuegoProps } from "../comun";
import { BotonSonido, useSonido } from "./sonido";
import { Intro, Resultado } from "./Duelos";
import { TXT } from "./textos-duelos";
import { TXT_BLASTER as B } from "./textos-blaster";

const ROSA = "#ff2e88";
const CIAN = "#19e3ff";
const ORO = "#ffd23f";
const COMIDA = ["🍣", "🍤", "🍙", "🥟", "🍥", "🍡", "🥑", "🍱"];
const DURACION = 45;
const W = 390; // ancho lógico; el alto se adapta (mín. 640)

type Tipo = "comida" | "oro" | "bomba";
interface Jugador { x: number; tx: number; ptr: number | null; fuego: boolean; enfriar: number; puntos: number; combo: number; comboT: number; retroceso: number }
interface Bala { x: number; y: number; vy: number; de: 0 | 1; fuera?: boolean }
interface Blanco { x: number; y: number; vx: number; tipo: Tipo; f: number; fase: number; giro: number; fuera?: boolean }
interface Particula { x: number; y: number; vx: number; vy: number; vida: number; max: number; color: string; tam: number }
interface Texto { x: number; y: number; str: string; color: string; tam: number; t: number; girado: boolean }

function brillo(color: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, color);
  gr.addColorStop(0.25, color + "aa");
  gr.addColorStop(1, color + "00");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return c;
}

function emoji(e: string, tam: number, px: number): HTMLCanvasElement {
  const lado = Math.ceil(tam * 1.3);
  const c = document.createElement("canvas");
  c.width = c.height = Math.ceil(lado * px);
  const g = c.getContext("2d")!;
  g.scale(px, px);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `${tam}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
  g.fillText(e, lado / 2, lado / 2 + tam * 0.06);
  return c;
}

export function Blaster({ t, idiomas, modo, onInicio, onCompletada, onFinal, onSalir }: JuegoProps) {
  const { activo, alternar, sonar } = useSonido();
  const [cpu, setCpu] = useState<boolean | null>(modo === "cpu" ? true : modo === "dos" ? false : null);
  const [partida, setPartida] = useState(0);
  const [fin, setFin] = useState<[number, number] | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // Textos ya traducidos para el canvas (se leen dentro del bucle).
  const txt = { arrastra: t(B.arrastra), fuego: t(B.fuego), dorado: t(B.dorado), bomba: t(B.bomba) };
  const txtRef = useRef(txt);
  txtRef.current = txt;

  useEffect(() => {
    if (cpu === null) return;
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    onInicio(cpu ? "cpu" : "dos");

    let H = 640, escala = 1, ox = 0, oy = 0, dpr = 1;
    let raf = 0, ultimo = performance.now(), pausado = false, acabado = false;
    let cuenta = 3.2, queda = DURACION, aparecer = 0, temblor = 0, lento = 0, destello = 0, colorDestello = "#fff";
    let ligero = false, mediaFrame = 16, framesMedidos = 0, despiste = 0, errorPunt = 0, errorT = 0;
    const J: [Jugador, Jugador] = [0, 1].map(() => ({ x: W / 2, tx: W / 2, ptr: null, fuego: false, enfriar: 0, puntos: 0, combo: 0, comboT: 0, retroceso: 0 })) as [Jugador, Jugador];
    let balas: Bala[] = [], blancos: Blanco[] = [], parts: Particula[] = [], textos: Texto[] = [];
    const estrellas = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.2 + Math.random() * 0.8 }));
    const brillos: Record<string, HTMLCanvasElement> = { [ROSA]: brillo(ROSA), [CIAN]: brillo(CIAN), [ORO]: brillo(ORO), "#ffffff": brillo("#ffffff"), "#ff5a1f": brillo("#ff5a1f") };
    let spComida: HTMLCanvasElement[] = [], spBomba: HTMLCanvasElement, spOro: HTMLCanvasElement;

    const torreY = (i: number) => (i ? 96 : H - 96);
    const colorDe = (i: number) => (i ? CIAN : ROSA);

    const medir = () => {
      const r = c.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      c.width = r.width * dpr;
      c.height = r.height * dpr;
      H = Math.max(640, Math.round((W * r.height) / r.width));
      escala = Math.min(r.width / W, r.height / H);
      ox = (r.width - W * escala) / 2;
      oy = (r.height - H * escala) / 2;
      const px = dpr * escala;
      spComida = COMIDA.map((e) => emoji(e, 46, px));
      spBomba = emoji("💣", 46, px);
      spOro = emoji("🍣", 54, px);
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(c);

    // ── Multitáctil: cada dedo pertenece a la mitad donde empieza ──
    const aMundo = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      return { x: (e.clientX - r.left - ox) / escala, y: (e.clientY - r.top - oy) / escala };
    };
    const abajo = (e: PointerEvent) => {
      e.preventDefault();
      if (acabado) return;
      const p = aMundo(e);
      const i = p.y < H / 2 ? 1 : 0;
      if (cpu && i === 1) return;
      J[i].ptr = e.pointerId;
      J[i].tx = p.x;
      J[i].fuego = true;
      try { c.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
    };
    const mover = (e: PointerEvent) => {
      for (const j of J) if (j.ptr === e.pointerId) j.tx = aMundo(e).x;
    };
    const arriba = (e: PointerEvent) => {
      for (const j of J) if (j.ptr === e.pointerId) { j.ptr = null; j.fuego = false; }
    };
    c.addEventListener("pointerdown", abajo);
    c.addEventListener("pointermove", mover);
    c.addEventListener("pointerup", arriba);
    c.addEventListener("pointercancel", arriba);
    c.addEventListener("lostpointercapture", arriba);

    const vis = () => {
      pausado = document.hidden;
      if (pausado) for (const j of J) { j.ptr = null; j.fuego = false; }
      ultimo = performance.now();
    };
    document.addEventListener("visibilitychange", vis);

    // ── Lógica ──
    const nuevoBlanco = () => {
      const izq = Math.random() < 0.5;
      const banda = H * 0.24;
      const y = H / 2 + (Math.random() * 2 - 1) * (H / 2 - banda);
      const r = Math.random();
      const tipo: Tipo = r < 0.07 ? "oro" : r < 0.25 ? "bomba" : "comida";
      const v = (90 + Math.random() * 150 + (DURACION - queda) * 3) * (tipo === "oro" ? 1.5 : 1);
      blancos.push({ x: izq ? -40 : W + 40, y, vx: izq ? v : -v, tipo, f: Math.floor(Math.random() * COMIDA.length), fase: Math.random() * 6, giro: Math.random() - 0.5 });
    };
    const explosion = (x: number, y: number, color: string, n: number, vel: number) => {
      const k = ligero ? Math.ceil(n / 3) : n;
      for (let i = 0; i < k; i++) {
        const a = Math.random() * Math.PI * 2, v = vel * 0.3 + Math.random() * vel;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 0, max: 0.5 + Math.random() * 0.6, color, tam: 3 + Math.random() * 5 });
      }
      const tope = ligero ? 220 : 600;
      if (parts.length > tope) parts.splice(0, parts.length - tope);
    };
    const flotar = (x: number, y: number, str: string, color: string, tam: number, girado: boolean) => textos.push({ x, y, str, color, tam, t: 0, girado });

    const impacto = (i: 0 | 1, b: Blanco) => {
      const j = J[i], girado = i === 1, tx = txtRef.current;
      if (b.tipo === "bomba") {
        j.puntos = Math.max(0, j.puntos - 3);
        j.combo = 0;
        temblor = 18; destello = 0.35; colorDestello = "#ff3b3b";
        explosion(b.x, b.y, "#ff5a1f", 70, 520);
        explosion(b.x, b.y, ORO, 40, 300);
        flotar(b.x, b.y, `−3 ${tx.bomba}`, "#ff6a6a", 30, girado);
        sonar("bomba");
        if (i === 0 || !cpu) vibrar(140);
        return;
      }
      j.combo += 1;
      j.comboT = 1.3;
      // El móvil no gana multiplicador: así un cliente puede ganarle.
      const mult = cpu && i === 1 ? 1 : Math.min(3, 1 + Math.floor(j.combo / 6));
      const base = b.tipo === "oro" ? 5 : 1;
      j.puntos += base * mult;
      if (b.tipo === "oro") {
        lento = 0.6; destello = 0.25; colorDestello = ORO;
        explosion(b.x, b.y, ORO, 90, 560);
        explosion(b.x, b.y, "#ffffff", 30, 300);
        flotar(b.x, b.y, `+${base * mult} ${tx.dorado}`, ORO, 32, girado);
        sonar("oro");
      } else {
        explosion(b.x, b.y, colorDe(i), 26, 380);
        explosion(b.x, b.y, "#ffffff", 8, 200);
        flotar(b.x, b.y, mult > 1 ? `+${mult} ×${mult}` : "+1", colorDe(i), 24, girado);
        sonar("punto");
      }
      temblor = Math.max(temblor, 4);
    };

    const pensarCpu = (dt: number) => {
      const j = J[1];
      let mejor: number | null = null, dist = 1e9;
      for (const b of blancos) {
        if (b.tipo === "bomba") continue;
        const llega = b.x + b.vx * ((b.y - torreY(1)) / 900);
        const d = Math.abs(llega - j.x) - (b.tipo === "oro" ? 120 : 0);
        if (d < dist) { dist = d; mejor = llega; }
      }
      // Rival asequible: se mueve despacio, a ratos se "despista" y solo
      // dispara cuando va bastante alineado.
      despiste -= dt;
      if (despiste < -2.5 && Math.random() < dt * 0.8) despiste = 0.6 + Math.random() * 0.9;
      if (despiste > 0) { j.fuego = false; return; }
      errorT -= dt;
      if (errorT <= 0) { errorPunt = (Math.random() * 2 - 1) * 55; errorT = 0.7 + Math.random() * 0.6; }
      if (mejor !== null) j.tx += (mejor + errorPunt - j.tx) * Math.min(1, dt * 1.6);
      j.fuego = mejor !== null && Math.abs(mejor - j.x) < 26;
      for (const b of blancos) if (b.tipo === "bomba" && Math.abs(b.x - j.x) < 30) j.fuego = false;
    };

    const terminar = () => {
      acabado = true;
      const [a, b] = [J[0].puntos, J[1].puntos];
      onCompletada({ puntos: [a, b], ganador: a === b ? "empate" : a > b ? "abajo" : cpu ? "cpu" : "arriba" });
      sonar("victoria");
      vibrar([80, 60, 200]);
      setTimeout(() => setFin([a, b]), 900);
    };

    const actualizar = (dtReal: number) => {
      let dt = dtReal;
      if (lento > 0) { lento -= dt; dt *= 0.35; }
      temblor *= Math.pow(0.001, dt);
      destello = Math.max(0, destello - dt * 1.6);
      for (const s of estrellas) { s.y += dt * 0.02 * s.z; if (s.y > 1) s.y -= 1; }
      for (const j of J) {
        j.x += (Math.max(20, Math.min(W - 20, j.tx)) - j.x) * Math.min(1, dt * 18);
        j.retroceso = Math.max(0, j.retroceso - dt * 8);
        if (j.comboT > 0) { j.comboT -= dt; if (j.comboT <= 0) j.combo = 0; }
      }
      if (cuenta > 0) {
        cuenta -= dt;
      } else if (!acabado) {
        queda -= dt;
        if (cpu) pensarCpu(dt);
        aparecer -= dt;
        if (aparecer <= 0) { nuevoBlanco(); aparecer = Math.max(0.28, 0.62 - (DURACION - queda) * 0.008); }
        J.forEach((j, i) => {
          j.enfriar -= dt;
          if (j.fuego && j.enfriar <= 0) {
            j.enfriar = cpu && i === 1 ? 0.3 : 0.1;
            j.retroceso = 1;
            const y = torreY(i);
            balas.push({ x: j.x, y: i ? y + 26 : y - 26, vy: (i ? 1 : -1) * 950, de: i as 0 | 1 });
            if (i === 0 || !cpu) sonar("disparo");
          }
        });
        if (queda <= 0) terminar();
      }
      for (const b of balas) b.y += b.vy * dt;
      for (const b of blancos) { b.x += b.vx * dt; b.fase += dt * 4; }
      for (const b of balas) for (const o of blancos) {
        if (!o.fuera && !b.fuera && Math.abs(b.x - o.x) < 34 && Math.abs(b.y - o.y) < 38) { o.fuera = b.fuera = true; impacto(b.de, o); }
      }
      balas = balas.filter((b) => !b.fuera && b.y > -20 && b.y < H + 20);
      blancos = blancos.filter((b) => !b.fuera && b.x > -80 && b.x < W + 80);
      for (const p of parts) { p.vida += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.pow(0.08, dt); p.vy *= Math.pow(0.08, dt); }
      parts = parts.filter((p) => p.vida < p.max);
      for (const x of textos) x.t += dt;
      textos = textos.filter((x) => x.t < 0.9);
      if (acabado && Math.random() < dtReal * 6) {
        const [a, b] = [J[0].puntos, J[1].puntos];
        explosion(Math.random() * W, Math.random() * H, a === b ? "#ffffff" : a > b ? ROSA : CIAN, 50, 500);
      }
    };

    // ── Dibujo ──
    const glow = (color: string, x: number, y: number, r: number, alfa = 1) => {
      const img = brillos[color] ?? brillos["#ffffff"];
      ctx.globalAlpha = alfa;
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = 1;
    };
    const sprite = (img: HTMLCanvasElement, x: number, y: number, rot: number) => {
      const lado = img.width / (dpr * escala);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.drawImage(img, -lado / 2, -lado / 2, lado, lado);
      ctx.restore();
    };
    const marcador = (i: 0 | 1) => {
      const j = J[i];
      ctx.save();
      ctx.translate(W / 2, i ? 34 : H - 34);
      if (i) ctx.rotate(Math.PI);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `900 34px "Avenir Next Condensed",Impact,sans-serif`;
      ctx.fillStyle = colorDe(i);
      ctx.shadowColor = colorDe(i);
      ctx.shadowBlur = 16;
      ctx.fillText(String(j.puntos), 0, 0);
      ctx.shadowBlur = 0;
      ctx.font = `800 16px "Avenir Next Condensed",Impact,sans-serif`;
      ctx.fillStyle = queda < 10 ? "#ff5a5a" : "#c9bfe8";
      ctx.textAlign = "left";
      ctx.fillText(`${Math.max(0, Math.ceil(queda))}s`, -W / 2 + 16, 0);
      if (j.combo >= 6 && !(cpu && i === 1)) {
        ctx.textAlign = "right";
        ctx.fillStyle = ORO;
        ctx.fillText(`🔥 ×${Math.min(3, 1 + Math.floor(j.combo / 6))}`, W / 2 - 16, 0);
      }
      ctx.restore();
    };

    const dibujar = (ahora: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#07040f";
      ctx.fillRect(0, 0, c.width, c.height);
      const tx = (Math.random() - 0.5) * temblor, ty = (Math.random() - 0.5) * temblor;
      ctx.setTransform(dpr * escala, 0, 0, dpr * escala, dpr * (ox + tx * escala), dpr * (oy + ty * escala));
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H);
      ctx.clip();
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "#03141f");
      g.addColorStop(0.5, "#0b0418");
      g.addColorStop(1, "#1d0414");
      ctx.fillStyle = g;
      ctx.fillRect(-20, -20, W + 40, H + 40);
      ctx.globalCompositeOperation = "lighter";
      for (const s of estrellas) { ctx.fillStyle = `rgba(255,255,255,${0.15 + s.z * 0.35})`; ctx.fillRect(s.x * W, s.y * H, s.z * 2, s.z * 2); }
      if (!ligero) {
        const des = ((ahora / 1000) * 40) % 40;
        ctx.lineWidth = 1;
        for (let k = 0; k < 12; k++) {
          const d = k * 40 + des, a = 0.05 + 0.12 * (k / 12);
          ctx.strokeStyle = `rgba(255,46,136,${a})`; ctx.beginPath(); ctx.moveTo(0, H / 2 + d); ctx.lineTo(W, H / 2 + d); ctx.stroke();
          ctx.strokeStyle = `rgba(25,227,255,${a})`; ctx.beginPath(); ctx.moveTo(0, H / 2 - d); ctx.lineTo(W, H / 2 - d); ctx.stroke();
        }
        for (let k = -6; k <= 6; k++) {
          ctx.strokeStyle = "rgba(255,46,136,.10)"; ctx.beginPath(); ctx.moveTo(W / 2 + k * 14, H / 2); ctx.lineTo(W / 2 + k * 90, H); ctx.stroke();
          ctx.strokeStyle = "rgba(25,227,255,.10)"; ctx.beginPath(); ctx.moveTo(W / 2 + k * 14, H / 2); ctx.lineTo(W / 2 + k * 90, 0); ctx.stroke();
        }
      }
      const pulso = 0.5 + 0.5 * Math.sin(ahora / 300);
      ctx.fillStyle = `rgba(255,255,255,${0.08 + pulso * 0.1})`;
      ctx.fillRect(0, H / 2 - 1, W, 2);
      for (const b of balas) {
        const col = colorDe(b.de);
        glow(col, b.x, b.y, 16, 0.9);
        ctx.fillStyle = "#fff"; ctx.fillRect(b.x - 1.5, b.y - 6, 3, 12);
        ctx.globalAlpha = 0.35; ctx.fillStyle = col; ctx.fillRect(b.x - 2, b.vy > 0 ? b.y - 40 : b.y + 6, 4, 34); ctx.globalAlpha = 1;
      }
      for (const p of parts) {
        const a = 1 - p.vida / p.max;
        glow(p.color, p.x, p.y, p.tam * 3, a * 0.9);
        ctx.globalAlpha = a; ctx.fillStyle = "#fff"; ctx.fillRect(p.x - p.tam / 4, p.y - p.tam / 4, p.tam / 2, p.tam / 2); ctx.globalAlpha = 1;
      }
      for (const b of blancos) {
        const y = b.y + Math.sin(b.fase) * 4;
        glow(b.tipo === "oro" ? ORO : b.tipo === "bomba" ? ROSA : "#ffffff", b.x, y, b.tipo === "oro" ? 64 : 45, b.tipo === "comida" ? 0.35 : 0.75);
      }
      ctx.globalCompositeOperation = "source-over";
      for (const b of blancos) {
        const y = b.y + Math.sin(b.fase) * 4;
        sprite(b.tipo === "bomba" ? spBomba : b.tipo === "oro" ? spOro : spComida[b.f], b.x, y, Math.sin(b.fase * 0.5) * 0.5 * b.giro);
        if (b.tipo === "oro") {
          ctx.strokeStyle = `rgba(255,210,63,${0.5 + 0.5 * Math.sin(ahora / 90)})`;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(b.x, y, 35, 0, Math.PI * 2); ctx.stroke();
        }
      }
      J.forEach((j, i) => {
        const y = torreY(i), dir = i ? 1 : -1, col = colorDe(i);
        ctx.globalCompositeOperation = "lighter";
        glow(col, j.x, y, 70, 0.55 + (j.fuego ? 0.3 : 0));
        ctx.globalCompositeOperation = "source-over";
        ctx.save();
        ctx.translate(j.x, y - dir * j.retroceso * 6);
        if (i) ctx.rotate(Math.PI);
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.moveTo(0, -34); ctx.lineTo(18, 8); ctx.lineTo(8, 2); ctx.lineTo(0, 14); ctx.lineTo(-8, 2); ctx.lineTo(-18, 8); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(6, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      });
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const x of textos) {
        ctx.save();
        ctx.translate(x.x, x.y + (x.girado ? 1 : -1) * x.t * 60);
        if (x.girado) ctx.rotate(Math.PI);
        ctx.globalAlpha = 1 - x.t / 0.9;
        ctx.font = `900 ${x.tam * (1 + Math.max(0, 0.2 - x.t) * 1.5)}px "Avenir Next Condensed",Impact,sans-serif`;
        ctx.fillStyle = x.color;
        ctx.fillText(x.str, 0, 0);
        ctx.restore();
      }
      if (destello > 0) { ctx.globalAlpha = destello * 0.35; ctx.fillStyle = colorDestello; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      marcador(0);
      marcador(1);
      if (cuenta > 0) {
        const n = Math.ceil(cuenta);
        const str = cuenta <= 0.25 ? txtRef.current.fuego : cuenta < 3.05 ? String(n) : "";
        if (str) {
          ([0, 1] as const).forEach((i) => {
            ctx.save();
            ctx.translate(W / 2, i ? H * 0.25 : H * 0.75);
            if (i) ctx.rotate(Math.PI);
            const k = 1 + (cuenta % 1) * 0.6;
            ctx.font = `900 ${80 * k}px "Avenir Next Condensed",Impact,sans-serif`;
            ctx.fillStyle = colorDe(i);
            ctx.shadowColor = colorDe(i);
            ctx.shadowBlur = 24;
            ctx.fillText(str, 0, 0);
            ctx.shadowBlur = 0;
            if (!(cpu && i === 1)) {
              ctx.font = `700 15px "Avenir Next",Arial,sans-serif`;
              ctx.fillStyle = "#c9bfe8";
              ctx.fillText(`⟵ ${txtRef.current.arrastra} ⟶`, 0, 76);
            }
            ctx.restore();
          });
        }
      }
      ctx.restore();
    };

    const frame = (ahora: number) => {
      const ms = ahora - ultimo;
      ultimo = ahora;
      if (!pausado) {
        // Modo ligero: si la media de los primeros ~2 s supera 28 ms/frame.
        if (!ligero && framesMedidos < 120) {
          mediaFrame = mediaFrame * 0.9 + Math.min(ms, 100) * 0.1;
          framesMedidos += 1;
          if (framesMedidos > 40 && mediaFrame > 28) ligero = true;
        }
        actualizar(Math.min(0.05, ms / 1000));
        dibujar(ahora);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      acabado = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener("visibilitychange", vis);
      c.removeEventListener("pointerdown", abajo);
      c.removeEventListener("pointermove", mover);
      c.removeEventListener("pointerup", arriba);
      c.removeEventListener("pointercancel", arriba);
      c.removeEventListener("lostpointercapture", arriba);
    };
  }, [cpu, partida, onInicio, onCompletada, sonar]);

  if (cpu === null) {
    return (
      <Intro t={t} idiomas={idiomas} volver={onSalir} titulo={t(B.nombre)} desc={t(B.desc)}>
        <button type="button" className="kp-primary" onClick={() => setCpu(false)}>{t(TXT.dosJug)}</button>
        <button type="button" className="kp-outline" onClick={() => setCpu(true)}>{t(TXT.vsCpu)}</button>
      </Intro>
    );
  }

  return (
    <div className="kp-arena kp-blaster">
      <canvas ref={canvas} className="kp-canvas" />
      <button type="button" className="kp-arena-x kp-blaster-x" onClick={onSalir}>{t(TXT.salir)}</button>
      <BotonSonido activo={activo} alternar={alternar} className="kp-sound-arena" />
      {fin && (
        <Resultado
          t={t}
          marcador={`${fin[1]} : ${fin[0]}`}
          titulo={fin[0] === fin[1] ? t(TXT.empate) : cpu ? (fin[0] > fin[1] ? t(TXT.ganasTu) : t(TXT.ganaMovil)) : fin[0] > fin[1] ? t(TXT.ganaAbajo) : t(TXT.ganaArriba)}
          revancha={() => { setFin(null); setPartida((n) => n + 1); }}
          terminar={onFinal}
        />
      )}
    </div>
  );
}
