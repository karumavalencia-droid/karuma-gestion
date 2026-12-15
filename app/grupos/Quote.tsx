"use client";
import { measure } from "@/components/public/measurement";
import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { esFestivo, esTarifaEspecial } from "@/lib/reservas/festivos";
import { esComidaEspecial2026, precioBuffetCentimos } from "@/lib/reservas/precio";

const rates = [
  ["Comida de lunes a viernes",1990],
  ["Cena de lunes a jueves",2490],
  ["Viernes noche, fines de semana y festivos",2650],
  ["Comidas del 24 y 31 de diciembre de 2026",2490],
  ["Navidad y Año Nuevo: cenas del 24 y 31 de dic.; 25 de dic. y 1 de ene. todo el día",2990],
] as const;
const euros = (cents:number) => (cents/100).toFixed(2).replace(".",",")+" €";
const today = () => new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Madrid"}).format(new Date());

export default function Quote(){
  const [day,date] = useState("");
  const [dinner,meal] = useState(false);
  const [holiday,festive] = useState(false);
  const [people,count] = useState("10");
  const special = day && (esTarifaEspecial(day, !dinner) || (!dinner && esComidaEspecial2026(day)));
  const officialHoliday = day && esFestivo(day);
  const rate = precioBuffetCentimos(day, dinner ? "19:00" : "13:00", holiday);
  const valid = day && Number.isSafeInteger(+people) && +people>0;
  const total = euros(rate * Number(people));
  return <form className="group-quote"
    onSubmit={event=>{
      event.preventDefault();
      if(!valid) return;
      const msg = "Hola, Karuma. ¿Tenéis sitio para una "+(dinner?"cena":"comida")+" de empresa el "+day.split("-").reverse().join("/")+" para "+people+" personas? ¿Podéis confirmar el precio y los horarios disponibles?";
      measure("whatsapp_click");
      window.location.assign("https://wa.me/34676706776?text="+encodeURIComponent(msg));
    }}>
    <h2>Calcula tu presupuesto</h2>
    <details>
      <summary>Tarifas del buffet · desde 19,90 €</summary>
    <div>{rates.map(([label,price])=><p key={label} className="flex justify-between gap-3 border-b border-stone-300 py-2 text-sm"><span>{label}</span><b className="whitespace-nowrap">{euros(price)}</b></p>)}</div>
    </details>
    <label className="min-w-0">Fecha<input required type="date" min={today()} value={day} onChange={e=>{date(e.target.value);festive(false)}}/></label>
    <div className="grid grid-cols-2 gap-3">
      <label>Turno<select onChange={e=>meal(e.target.value==="Cena")}><option>Comida</option><option>Cena</option></select></label>
      <label>Adultos<input required type="number" min="1" step="1" value={people} onChange={e=>count(e.target.value)}/></label>
    </div>
    {special ? <p className="text-sm font-semibold">Tarifa especial de Navidad y Año Nuevo</p> : (
      <label className="group-holiday"><input type="checkbox" checked={Boolean(officialHoliday || holiday)} disabled={Boolean(officialHoliday)} onChange={e=>festive(e.target.checked)}/> Es festivo (26,50 € por persona)</label>
    )}
    <output aria-live="polite">
      <span>Total estimado<small>{valid ? people+" × "+euros(rate) : "Elige fecha y número de adultos"}</small></span>
      <strong>{valid ? total : "—"}</strong>
    </output>
    <p>Precio para adultos · Bebidas aparte · Menú infantil 12,50 €. Los festivos de València y las fechas especiales se aplican automáticamente.</p>
    <button type="submit"><MessageCircle size={20}/>Consultar por WhatsApp</button>
    <p>Envía el mensaje y espera nuestra confirmación. También puedes llamar al <a href="tel:+34676706776">676 706 776</a>.</p>
  </form>;
}
