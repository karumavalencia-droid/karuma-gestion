"use client";

import { useMemo, useEffect, useRef } from "react";
import { ReservasNav } from "@/components/reservas/ReservasNav";
import { Frente, type Predicted } from "@/components/reservas/Frente";
import { QuickBar } from "@/components/reservas/QuickBar";
import { serverApi } from "@/lib/reservas/frente-api";
import { demoApi } from "@/lib/reservas/frente-demo";
import { restaurantDate } from "@/lib/reservas/view-time";

export function FrentePage({ demo }: { demo: boolean }) {
  const api = useMemo(() => (demo ? demoApi() : serverApi), [demo]);
  return <Frente nav={demo ? undefined : <ReservasNav />} api={api} notice={demo ? "Prueba con datos inventados. Nada de lo que hagas aquí llega al restaurante." : undefined}
    quick={demo ? undefined : (reload, say, dictated, created, taken) => <QuickBar dictado={dictated} onCreated={created} onTaken={taken} fecha={restaurantDate()} onDone={reload} aviso={say} />} />;
}

/** Micrófono flotante: las mesas siguen a la vista y se pueden tocar mientras se habla. */
export function VoiceFloat({ turno, onExit, onList, onChanged, onPredict }: { turno: "comida" | "cena"; onExit: () => void; onList: () => void; onChanged: () => void; onPredict: (changes: Predicted[]) => void }) {
  const demo = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";
  const api = useMemo(() => demo ? demoApi() : serverApi, [demo]);
  return <Frente floating api={api} turno={turno} onExit={onExit} onList={onList} onChanged={onChanged} onPredict={onPredict}
    quick={demo ? undefined : (reload, say, dictated, created, taken) => <QuickBar dictado={dictated} onCreated={created} onTaken={taken} fecha={restaurantDate()} onDone={reload} aviso={say} />} />;
}

export function VoiceDrawer({ turno, onExit }: { turno: "comida" | "cena"; onExit: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const demo = process.env.NEXT_PUBLIC_VERCEL_ENV === "preview";
  const api = useMemo(() => demo ? demoApi() : serverApi, [demo]);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label="Voz" onCancel={e => { e.preventDefault(); onExit(); }}
      className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-lg overflow-auto p-0 backdrop:bg-black/40">
      <Frente api={api} turno={turno} onExit={onExit}
        notice={demo ? "Prueba con datos inventados." : undefined}
        quick={demo ? undefined : (reload, say, dictated, created, taken) => <QuickBar dictado={dictated} onCreated={created} onTaken={taken} fecha={restaurantDate()} onDone={reload} aviso={say} />} />
    </dialog>
  );
}
