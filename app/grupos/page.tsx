import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import Image from "next/image";
import Link from "next/link";
import Grill from "./Grill";
import Quote from "./Quote";

export const metadata = {
  title: "Buffet de sushi y brasa en Valencia | Karuma Sushi & Grill",
  description: "Buffet de sushi y brasa en Valencia centro. Consulta los precios y reserva tu mesa online.",
  alternates: { canonical: "https://www.karuma.es/grupos" },
};

import { ArrowUpRight, MapPin } from "lucide-react";
import "./groups.css";

export default function Groups() {
  return <PublicShell>
    <main className="groups">
      <section>
        <div className="group-cover">
          <Grill />
          <div>
            <p>Karuma · Valencia centro</p>
            <h1>Sushi <em>y brasa</em></h1>
          </div>
        </div>
        <div className="sushi-selection">
          {[
            ["046-crazy-salmon.jpg", "Crazy salmón"],
            ["052-dragon-roll.jpg", "Dragon roll"],
            ["035-nigiri-salmon.jpg", "Nigiri de salmón"],
          ].map(([src, name]) => (
            <Image key={src} src={"/images/karuma/restosuite/"+src} alt={name}
              width={320} height={240} sizes="(max-width:760px) 31vw, 185px" />
          ))}
        </div>
        <div className="group-links">
          <Link href="/carta">Ver la carta <ArrowUpRight size={17}/></Link>
          <a href={RESTAURANT.maps}><MapPin size={16}/>{RESTAURANT.address}</a>
        </div>
      </section>
      <Quote />
    </main>
  </PublicShell>;
}
