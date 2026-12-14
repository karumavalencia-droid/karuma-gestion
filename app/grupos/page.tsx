import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import Image from "next/image";
import Link from "next/link";
import Quote from "./Quote";

export const metadata = {
  title: "Comidas y cenas de empresa en Valencia | Karuma Sushi & Grill",
  description: "Buffet de sushi y brasa para grupos en Valencia centro. Calcula el precio y consulta disponibilidad por WhatsApp.",
  alternates: { canonical: "https://www.karuma.es/grupos" },
};

export default function Groups() {
  return <PublicShell>
    <main className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-12 md:grid-cols-2 md:py-20">
      <section>
        <p className="mb-5 text-xs uppercase tracking-widest">Karuma · Valencia centro</p>
        <h1 className="font-serif text-5xl leading-tight lg:text-6xl">Comidas y cenas de empresa</h1>
        <p className="my-6 text-lg">Reúne al equipo en torno a una mesa de sushi y brasa. Para grupos mantenemos los precios de siempre.</p>
        <div className="mb-6 grid grid-cols-3 gap-1">
          {["046-crazy-salmon.jpg","029-entrecort.jpeg","035-nigiri-salmon.jpg"].map((src,i)=>
            <Image key={src} src={"/images/karuma/restosuite/"+src} alt={["Roll de salmón","Carne a la brasa","Nigiri de salmón"][i]} width={240} height={240} className="aspect-square w-full object-cover" />)}
        </div>
        <a className="underline" href={RESTAURANT.maps}>{RESTAURANT.address}</a>
        <div className="mt-5 flex flex-wrap gap-5 font-semibold">
          <Link href="/carta">Ver carta →</Link><a href="/karuma-grupos.pdf" download>Descargar PDF ↓</a>
        </div>
      </section>
      <Quote />
    </main>
  </PublicShell>;
}
