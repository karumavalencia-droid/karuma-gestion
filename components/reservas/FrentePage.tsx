"use client";

import { useMemo } from "react";
import { ReservasNav } from "@/components/reservas/ReservasNav";
import { Frente } from "@/components/reservas/Frente";
import { QuickBar } from "@/components/reservas/QuickBar";
import { serverApi } from "@/lib/reservas/frente-api";
import { demoApi } from "@/lib/reservas/frente-demo";
import { restaurantDate } from "@/lib/reservas/view-time";

export function FrentePage({ demo }: { demo: boolean }) {
  const api = useMemo(() => (demo ? demoApi() : serverApi), [demo]);
  return <Frente nav={demo ? undefined : <ReservasNav />} api={api} notice={demo ? "Prueba con datos inventados. Nada de lo que hagas aquí llega al restaurante." : undefined}
    quick={demo ? undefined : (reload, say, dictated) => <QuickBar dictado={dictated} fecha={restaurantDate()} onDone={reload} aviso={say} />} />;
}
