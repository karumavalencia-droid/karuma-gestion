"use client";

// Aviso de Mesa contra mesa en la portada: dice si otra mesa busca rival o cuál
// es el récord de hoy. Si el servidor no responde, no se muestra.

import { useEffect, useState } from "react";
import { vibrar, type T } from "../comun";
import { pedirReto, type Sala } from "./retos-api";
import { TXT_MESAS as M } from "./textos-mesas";

const CADA_MS = 4000;
const MAX_MS = 10 * 60_000; // un móvil olvidado en la portada deja de preguntar

export function RetoPortada({ t, onClick }: { t: T; onClick: () => void }) {
  const [sala, setSala] = useState<Sala | null>(null);
  const hay = Boolean(sala?.espera);

  useEffect(() => {
    let vivo = true;
    let id: ReturnType<typeof setTimeout>;
    const desde = Date.now();
    const paso = async () => {
      if (!document.hidden) {
        const s = await pedirReto<Sala>({ accion: "sala" });
        if (!vivo) return;
        setSala(s);
      }
      if (Date.now() - desde < MAX_MS) id = setTimeout(paso, CADA_MS);
      else setSala((s) => s && { ...s, espera: null });
    };
    // En el primer render el id de sesión aún no existe (lo crea PlayApp).
    id = setTimeout(paso, 0);
    return () => { vivo = false; clearTimeout(id); };
  }, []);
  useEffect(() => { if (hay) vibrar(80); }, [hay]);

  if (!sala) return null;
  const mejor = sala.marcas[0];
  const titulo = !sala.espera ? t(M.reta) : sala.espera.mesa ? t(M.busca).replace("{n}", String(sala.espera.mesa)) : t(M.buscaOtra);
  const sub = !sala.espera && mejor ? t(M.record).replace("{n}", String(mejor.mesa)).replace("{p}", String(mejor.pts)) : t(M.nombre);
  return (
    <button type="button" className={`kp-reto-aviso${hay ? " vivo" : ""}`} onClick={onClick}>
      <span aria-hidden>⚔️</span>
      <span role="status"><strong>{titulo}</strong><small>{sub}</small></span>
      <span className="kp-arr" aria-hidden>→</span>
    </button>
  );
}
