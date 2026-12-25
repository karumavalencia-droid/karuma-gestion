"use client";

import { AllergyNotice, MenuAllergens } from "@/components/public/MenuAllergens";

import ReservationLanguage from "@/app/reservas/ReservationLanguage";
import Link from "next/link";
import { ChevronDown, ArrowRight } from "lucide-react";
import { useSyncExternalStore, useState } from "react";
import { CARTA } from "@/app/reservas/page";

const inicioNavidad = Date.parse("2026-12-25T00:00:00+01:00");
const finNavidad = Date.parse("2026-12-26T00:00:00+01:00");

function esNavidad() {
  const ahora = Date.now();
  return ahora >= inicioNavidad && ahora < finNavidad;
}

function observarFecha(actualizar: () => void) {
  const temporizadores = [inicioNavidad, finNavidad]
    .map(fecha => fecha - Date.now())
    .filter(ms => ms >= 0 && ms < 2147483647)
    .map(ms => window.setTimeout(actualizar, ms + 50));
  document.addEventListener("visibilitychange", actualizar);
  return () => {
    temporizadores.forEach(id => window.clearTimeout(id));
    document.removeEventListener("visibilitychange", actualizar);
  };
}

export default function CartaPage() {
  const navidad = useSyncExternalStore(observarFecha, esNavidad, () => null);
  const [abierta, setAbierta] = useState<string | null>(CARTA[0]?.cat ?? null);

  return (
    <div data-public-root className="mx-auto min-h-[100dvh] max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
      <header className="flex items-center justify-between border-b border-[#ddd4c1] pb-5">
        <Link href="/" className="flex items-center gap-2 text-stone-900" aria-label="Karuma Sushi & Grill, inicio">
          <span className="hidden sm:grid h-9 w-9 place-items-center rounded-full bg-[#263f35] font-serif text-lg text-white">K</span>
          <span className="font-semibold tracking-[0.16em]">karuma<small className="hidden lg:inline ml-2 text-[0.6rem] tracking-[0.22em] text-stone-500">SUSHI &amp; GRILL</small></span>
        </Link>
        <ReservationLanguage inline />
        <nav className="hidden items-center gap-5 text-sm text-stone-600 lg:flex">
          <Link href="/#inicio" className="hover:text-stone-900">Inicio</Link>
          <Link href="/carta" className="font-semibold text-stone-900">Nuestra carta</Link>
          <Link href="/reservas" className="hover:text-stone-900">Reservas</Link>
        </nav>
        <Link href="/reservas" className="rounded-full bg-[#263f35] px-2 sm:px-4 py-2 text-sm font-semibold text-white">Reservar</Link>
      </header>

      <main>
        <section className="mx-auto max-w-3xl py-12 text-center sm:py-16">
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-[#7d5d38]">Nuestra carta</p>
          <h1 className="mt-4 font-serif text-4xl tracking-tight text-stone-900 sm:text-6xl">Pequeños platos.<br /><em>Grandes ganas de volver.</em></h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-stone-600">La carta completa de Karuma: sushi, cocina asiática, especialidades a la brasa, postres y bebidas.</p>
        </section>

        <section className="rounded-3xl border border-[#ddd4c1] bg-white/70 p-5 shadow-sm sm:p-8">
          <div className="flex flex-col gap-6 border-b border-[#e8e1d2] pb-6 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#7d5d38]">Karuma Sushi &amp; Grill</p><h2 className="mt-2 font-serif text-2xl sm:text-3xl">Carta completa</h2></div>
            <div className="text-left text-sm leading-6 text-stone-600 sm:text-right">{navidad === null ? <span>Buffet · Comida y cena</span> : navidad ? (
                <span className="mb-1 inline-block rounded-xl bg-[#f7efe1] px-4 py-2 text-[#704422]">
                  <strong>Hoy, 25 de diciembre · Navidad</strong><br />
                  Buffet de comida y cena<br />
                  <strong className="text-xl">29,90 €</strong> por adulto
                </span>
              ) : (
                <>Buffet comida · L–V no festivo <strong className="text-stone-900">19,90 €</strong><br />Buffet noche · lunes a jueves <strong className="text-stone-900">24,90 €</strong><br />Fin de semana · viernes noche, sábado, domingo y festivos <strong className="text-stone-900">26,50 €</strong></>
              )}<br />Menú infantil · <strong className="text-stone-900">12,50 €</strong></div>
          </div>
          <AllergyNotice />
          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {CARTA.map((grupo) => {
              const isOpen = abierta === grupo.cat;
              return <div key={grupo.cat} className="overflow-hidden rounded-2xl border border-[#e8e1d2] bg-[#fffdf8]">
                <button type="button" aria-expanded={isOpen} onClick={() => setAbierta(isOpen ? null : grupo.cat)} className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left">
                  <span className="font-semibold text-stone-900">{grupo.cat}</span><span className="flex items-center gap-2 text-xs text-stone-400"><span>{grupo.items.length}</span><ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} /></span>
                </button>
                {/* Siempre en el HTML, aunque esté plegado, para que buscadores e IA lean los platos. */}
                <div hidden={!isOpen} className="border-t border-[#e8e1d2] px-4 pb-3">{grupo.items.map((item) => <div key={item.n} className="border-b border-[#eee8dc] py-3 last:border-0"><div className="font-medium text-stone-900">{item.n}</div>{item.d && <p className="mt-1 text-xs leading-5 text-stone-500">{item.d}</p>}<MenuAllergens info={item} /></div>)}</div>
              </div>;
            })}
          </div>
          <p className="mt-6 text-center text-xs leading-5 text-stone-500">El precio corresponde al buffet. Bebidas no incluidas. Consulta al equipo sobre alérgenos y disponibilidad.</p>
        </section>

        <div className="flex justify-center py-10"><Link href="/reservas" className="inline-flex items-center gap-2 rounded-full bg-[#263f35] px-5 py-3 text-sm font-semibold text-white">Elige tu mesa <ArrowRight className="h-4 w-4" /></Link></div>
      </main>
    </div>
  );
}
