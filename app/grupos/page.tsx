import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import Image from "next/image";
import Link from "next/link";
import Quote from "./Quote";

export const metadata = {
  title: "Comidas y cenas de empresa en Valencia | Karuma Sushi & Grill",
  description: "Buffet de sushi y brasa para grupos en Valencia centro. Calcula el precio y consulta disponibilidad por WhatsApp.",
  alternates: { canonical: "https://www.karuma.es/grupos" },
};

import { ArrowUpRight, Download, MapPin } from "lucide-react";
import "./groups.css";

export default function Groups() {
  return <PublicShell>
    <main className="groups">
      <section>
        <div className="group-cover">
          <Image src="/images/karuma/restosuite/029-entrecort.jpeg" priority fill sizes="(max-width: 760px) 100vw, 55vw" alt="Entrecot a la brasa de Karuma" />
          <div>
            <p>Grupos · Valencia centro</p>
            <h1>Comidas y cenas<br/><em>de empresa</em></h1>
          </div>
        </div>
        <p className="group-intro">Sushi y brasa para compartir con tu equipo. El mismo precio de buffet, también para grupos.</p>
        <div className="group-links">
          <Link href="/carta">Ver la carta <ArrowUpRight size={17}/></Link>
          <a href="/karuma-grupos.pdf" download>Descargar PDF <Download size={16}/></a>
          <a href={RESTAURANT.maps}><MapPin size={16}/>{RESTAURANT.address}</a>
        </div>
      </section>
      <Quote />
    </main>
  </PublicShell>;
}
