import { APERTURA } from "@/lib/reservas/horario-publico";

const DIAS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FIN_DE_SEMANA = ["Friday", "Saturday"]; // cierran a las 00:00

// Ficha legible por buscadores. Solo datos que también se ven en la web.
export const restaurantSchema = {
  "@context": "https://schema.org",
  "@type": "Restaurant",
  "@id": "https://www.karuma.es/#restaurant",
  name: "Karuma Sushi & Grill",
  url: "https://www.karuma.es",
  image: "https://www.karuma.es/images/karuma/restosuite/046-crazy-salmon.jpg",
  telephone: "+34676706776",
  address: {
    "@type": "PostalAddress",
    streetAddress: "C/ de Roger de Llòria, 2",
    postalCode: "46002",
    addressLocality: "Valencia",
    addressCountry: "ES",
  },
  servesCuisine: ["Japanese", "Sushi", "Grill"],
  priceRange: "19,90 € - 26,50 €",
  currenciesAccepted: "EUR",
  hasMenu: "https://www.karuma.es/carta",
  acceptsReservations: "https://www.karuma.es/reservas",
  openingHoursSpecification: [
    { "@type": "OpeningHoursSpecification", dayOfWeek: DIAS, opens: APERTURA.comida.inicio, closes: "17:00" },
    { "@type": "OpeningHoursSpecification", dayOfWeek: DIAS.filter((d) => !FIN_DE_SEMANA.includes(d)), opens: APERTURA.cena.inicio, closes: APERTURA.cena.cierre },
    { "@type": "OpeningHoursSpecification", dayOfWeek: FIN_DE_SEMANA, opens: APERTURA.cena.inicio, closes: APERTURA.cena.cierreViernesSabado },
  ],
  sameAs: ["https://www.instagram.com/karuma.valencia", "https://www.tiktok.com/@karuma.valencia"],
};

export function RestaurantSchema() {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(restaurantSchema).replace(/</g, "\\u003c") }} />;
}
