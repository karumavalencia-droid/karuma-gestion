"use client";
import { measure } from "@/components/public/measurement";
import { useLanguage } from "@/app/reservas/ReservationLanguage";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { esFestivo, esTarifaEspecial } from "@/lib/reservas/festivos";
import { esComidaEspecial2026, precioBuffetCentimos } from "@/lib/reservas/precio";

const rates = [
  ["Comida de lunes a viernes",1990],
  ["Cena de lunes a jueves",2490],
  ["Viernes noche, fines de semana y festivos",2650],
  ["Comidas del 24 y 31 de diciembre de 2026",2490],
  ["Cenas del 24 y 31 de diciembre · Todo el día el 25 de diciembre y el 1 de enero",2990],
] as const;
const euros = (cents:number) => (cents/100).toFixed(2).replace(".",",")+" €";
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid"}).format(new Date());

export default function Quote(){
  const locale = useLanguage();
  const [day,date] = useState("");
  const [dinner,meal] = useState(false);
  const [holiday,festive] = useState(false);
  const [people,count] = useState("2");
  const special = day && (esTarifaEspecial(day, !dinner) || (!dinner && esComidaEspecial2026(day)));
  const officialHoliday = day && esFestivo(day);
  const rate = precioBuffetCentimos(day, dinner ? "19:00" : "13:00", holiday);
  const valid = day >= today() && Number.isSafeInteger(+people) && +people>0;
  const total = euros(rate * Number(people));
  const spanish = valid
    ? "Hola, Karuma. ¿Tenéis sitio para una "+(dinner?"cena":"comida")+" el "+day.split("-").reverse().join("/")+" para "+people+" personas? ¿Podéis confirmar el precio y los horarios disponibles?"
    : "Hola, Karuma. Me gustaría consultar la disponibilidad para una mesa.";
  const english = valid
    ? `Hi Karuma, do you have a table for ${people} for ${dinner ? "dinner" : "lunch"} on ${day.split("-").reverse().join("/")}? Could you confirm the price and available times?`
    : "Hi Karuma, I’d like to check table availability.";
  const message = locale === "en" ? english : spanish;
  return <section className="group-quote">
    <h2>Precios del buffet</h2>
    <div>
      <h3>Por persona</h3>
      {rates.map(([label,price], index) => <div key={label}>
        {index === 3 && <h3 className="mt-4">Navidad y Año Nuevo</h3>}
        <p className="flex justify-between gap-3 border-b border-stone-300 py-2 text-sm">
          <span>{label}</span><b className="whitespace-nowrap text-base">{euros(price)}</b>
        </p>
      </div>)}
    </div>
    <p>Menú infantil 12,50 € · Bebidas no incluidas.</p>
    <details>
      <summary>Ver el total de la mesa</summary>
      <div className="grid gap-3 pt-3">
    <label className="min-w-0">Fecha<input required type="date" min={today()} value={day} onChange={e=>{date(e.target.value);festive(false)}}/></label>
    <div className="grid grid-cols-2 gap-3">
      <label>Turno<select onChange={e=>meal(e.target.value==="Cena")}><option value="Comida">Comida</option><option value="Cena">Cena</option></select></label>
      <label>Adultos<input required type="number" min="1" step="1" value={people} onChange={e=>count(e.target.value)}/></label>
    </div>
    {special ? <p className="text-sm font-semibold">Tarifa especial de Navidad y Año Nuevo</p> : (
      <label className="group-holiday"><input type="checkbox" checked={Boolean(officialHoliday || holiday)} disabled={Boolean(officialHoliday)} onChange={e=>festive(e.target.checked)}/> Es festivo (26,50 € por persona)</label>
    )}
    <output aria-live="polite">
      <span>Total adultos<small>{valid ? people+" × "+euros(rate) : "Elige fecha y número de adultos"}</small></span>
      <strong>{valid ? total : "—"}</strong>
    </output>
      </div>
    </details>
    <Link className="group-contact" href="/reservas"><CalendarDays size={20}/>Reservar mesa</Link>
    <p>También puedes contactar por <a href={"https://wa.me/34676706776?text="+encodeURIComponent(message)}
      onClick={() => measure("whatsapp_click")}>WhatsApp</a> o llamar al <a href="tel:+34676706776">676 706 776</a>.</p>
  </section>;
}
