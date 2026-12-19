"use client";

import { useState } from "react";

type PersonasStepperProps = {
  value: number;
  onChange: (personas: number) => void;
  min?: number;
  max?: number;
};

/**
 * Selector de personas para el personal: botones −/+ grandes (iPad) y número
 * editable. Mientras se escribe puede quedar vacío; el valor del formulario solo
 * cambia con un número válido, así nunca pasa a 0 ni queda como "05".
 */
export function PersonasStepper({ value, onChange, min = 1, max = 40 }: PersonasStepperProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const step = (delta: number) => {
    setDraft(null);
    onChange(Math.min(max, Math.max(min, value + delta)));
  };

  const escribir = (texto: string) => {
    const digitos = texto.replace(/\D/g, "").slice(0, 2);
    const n = Number(digitos);
    if (digitos && n >= min && n <= max) {
      setDraft(null);
      onChange(n);
    } else {
      setDraft(digitos);
    }
  };

  const boton =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-xl font-bold text-gray-700 hover:bg-gray-200 active:scale-95 disabled:opacity-40";

  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Quitar una persona" disabled={value <= min} onClick={() => step(-1)} className={boton}>−</button>
      <input
        type="text"
        inputMode="numeric"
        aria-label="Número de personas"
        data-personas={value}
        value={draft ?? String(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => escribir(e.target.value)}
        onBlur={() => setDraft(null)}
        className="h-11 w-full min-w-0 rounded-lg border border-gray-300 bg-gray-50 text-center text-xl font-black text-gray-900 focus:border-karuma-500 focus:outline-none"
      />
      <button type="button" aria-label="Añadir una persona" disabled={value >= max} onClick={() => step(1)} className={boton}>+</button>
    </div>
  );
}
