"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mic } from "lucide-react";

/** Hoy la voz vive en «Frente», que hace mucho más que cambiar mesas. `?voz=1` abre el panel al llegar. */
export function VoiceLink() {
  const panel = usePathname().startsWith("/panel");
  return <Link href={panel ? "/panel/frente?voz=1" : "/dashboard/frente?voz=1"} className="no-print inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white"><Mic className="h-4 w-4" />语音 · Voz</Link>;
}
