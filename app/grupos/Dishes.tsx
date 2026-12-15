"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Dices, Pause, Play, X } from "lucide-react";
import { useLanguage } from "@/app/reservas/ReservationLanguage";
import { dishes } from "./dishList";

const sushi = dishes.filter(d => d.tags.includes("sushi"));
const choices = [
  ["all", "Sorpresa", "Surprise me"], ["sushi", "Sushi", "Sushi"],
  ["grill", "Brasa", "Grill"], ["spicy", "Picante", "Spicy"],
];

export default function Dishes() {
  const en = useLanguage() === "en";
  const strip = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [auto, setAuto] = useState(false);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState("all");
  const [dish, setDish] = useState(sushi[0]);
  const [rolling, setRolling] = useState(false);

  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setAuto(!media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  function move(direction: number) {
    const row = strip.current!;
    const step = row.children[1].getBoundingClientRect().left - row.children[0].getBoundingClientRect().left;
    const max = row.scrollWidth - row.clientWidth;
    const left = direction > 0 && row.scrollLeft >= max - 2 ? 0
      : direction < 0 && row.scrollLeft <= 2 ? max : row.scrollLeft + step * direction;
    row.scrollTo({ left, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  useEffect(() => {
    if (!auto || open) return;
    const timer = setInterval(() => {
      const row = strip.current!;
      const box = row.getBoundingClientRect();
      if (!document.hidden && box.top < innerHeight && box.bottom > 0 && !row.matches(":hover,:focus-within")) move(1);
    }, 4200);
    return () => clearInterval(timer);
  }, [auto, open]);

  useEffect(() => {
    if (!rolling) return;
    const timer = setTimeout(() => setRolling(false), 680);
    return () => clearTimeout(timer);
  }, [rolling]);

  function pick(tag: string) {
    const pool = dishes.filter(d => (!open || d !== dish) && (tag === "all" || d.tags.includes(tag)));
    setCategory(tag);
    setDish(pool[Math.floor(Math.random() * pool.length)]);
    setRolling(!matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function show(item?: typeof dish) {
    if (item) { setDish(item); setCategory("all"); }
    else pick("all");
    setOpen(true);
    dialog.current!.showModal();
  }

  return <div className="dish-browser">
    <div className="dish-tools">
      <Link href="/carta">Ver la carta <ArrowUpRight size={16}/></Link>
      <button aria-label={en ? "Previous dish" : "Plato anterior"} onClick={() => {setAuto(false); move(-1)}}><ChevronLeft size={18}/></button>
      <button aria-label={auto ? (en ? "Pause carousel" : "Pausar carrusel") : (en ? "Play carousel" : "Iniciar carrusel")} onClick={() => setAuto(!auto)}>{auto ? <Pause size={15}/> : <Play size={15}/>}</button>
      <button aria-label={en ? "Next dish" : "Plato siguiente"} onClick={() => {setAuto(false); move(1)}}><ChevronRight size={18}/></button>
    </div>
    <div ref={strip} className="dish-strip" onPointerDown={() => setAuto(false)}>
      {sushi.map(item => <button key={item.name} onClick={() => show(item)} aria-haspopup="dialog">
        <img src={item.image} alt={item.name} width="230" height="174"/>
      </button>)}
    </div>
    <button className="dish-surprise" onClick={() => show()} aria-haspopup="dialog"><Dices size={20}/>{en ? "What should we try today?" : "¿Qué comemos hoy?"}</button>
    <dialog ref={dialog} aria-labelledby="dish-name" onClose={() => {setOpen(false); setRolling(false)}} onClick={e => {if (e.target === e.currentTarget) dialog.current?.close()}}>
      <div className="dish-card">
        <button className="dish-close" aria-label={en ? "Close" : "Cerrar"} onClick={() => dialog.current?.close()}><X size={20}/></button>
        <div className="dish-photo">
          <img key={dish.name} src={dish.image} alt="" />
          {rolling && <div className="dish-reel" aria-hidden="true">{sushi.slice(0,4).map(d => <img key={d.name} src={d.image} alt=""/>)}</div>}
        </div>
        <div className="dish-info">
          <div aria-live="polite" aria-busy={rolling}>
            <h2 id="dish-name">{dish.name}</h2>
            <p>{dish.description}</p>
          </div>
          <div className="dish-types">{choices.map(([tag,es,english]) =>
            <button key={tag} disabled={rolling} aria-pressed={category===tag} onClick={() => pick(tag)}>{en ? english : es}</button>)}</div>
          <button disabled={rolling} className="dish-surprise" onClick={() => pick(category)}><Dices size={20}/>{en ? "Try another dish" : "Probar otro plato"}</button>
          <Link href="/reservas">Reservar mesa <ArrowUpRight size={16}/></Link>
        </div>
      </div>
    </dialog>
  </div>;
}
