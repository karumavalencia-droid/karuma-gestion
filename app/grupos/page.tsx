import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import Dishes from "./Dishes";
import Grill from "./Grill";
import Quote from "./Quote";

export const metadata = {
  title: "Precios y reservas para grupos en Valencia centro | Karuma Sushi & Grill",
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
            <h1>Sushi y brasa para grupos en Valencia</h1>
          </div>
        </div>
        <div style={{margin:"1.5rem auto",maxWidth:"60ch",lineHeight:1.55}}><h2>Cumpleaños y comidas en grupo</h2><p>Junto a la plaza del Ayuntamiento de Valencia, podéis reservar online para hasta 12 personas. Para más de 12, consultad disponibilidad por WhatsApp o teléfono.</p><p>Podéis compartir mesa y pedir platos distintos. Hay carnes a la brasa, platos calientes y opciones como el maki de aguacate. La tarta de queso y el brownie están incluidos en el buffet, según disponibilidad. Las bebidas se pagan aparte.</p></div>
        <Dishes />
        <div className="group-links">
          <a href={RESTAURANT.maps}><MapPin size={16}/>{RESTAURANT.address}</a>
        </div>
      </section>
      <Quote />
    </main>
  </PublicShell>;
}
