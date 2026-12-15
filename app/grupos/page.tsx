import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import Dishes from "./Dishes";
import Grill from "./Grill";
import Quote from "./Quote";

export const metadata = {
  title: "Buffet de sushi y brasa en Valencia | Karuma Sushi & Grill",
  description: "Buffet de sushi y brasa en Valencia centro. Consulta los precios y reserva tu mesa online.",
  alternates: { canonical: "https://www.karuma.es/grupos" },
};

import { MapPin } from "lucide-react";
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
        <Dishes />
        <div className="group-links">
          <a href={RESTAURANT.maps}><MapPin size={16}/>{RESTAURANT.address}</a>
        </div>
      </section>
      <Quote />
    </main>
  </PublicShell>;
}
