import Link from "next/link";
import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import { RestaurantSchema } from "@/components/public/RestaurantSchema";

export const metadata = {
  title: "Sushi all you can eat nel centro di Valencia | Karuma Sushi & Grill",
  description: "A due passi da Plaza del Ayuntamiento, scegli dal menu sushi preparato al momento, carne e pesce alla brace. Preferisci evitare il pesce crudo? Prova i maki di avocado e i piatti caldi.",
  alternates: { canonical: "https://www.karuma.es/it", languages: { es: "https://www.karuma.es", en: "https://www.karuma.es/en", it: "https://www.karuma.es/it", fr: "https://www.karuma.es/fr" } },
};

export default function Page() {
  return <PublicShell><RestaurantSchema /><main lang="it" className="public-page">
    <section className="subpage-hero">
      <p className="eyebrow">Karuma · Valencia</p>
      <h1>Sushi all you can eat nel centro di Valencia</h1>
      <p>A due passi da Plaza del Ayuntamiento, scegli dal menu sushi preparato al momento, carne e pesce alla brace. Preferisci evitare il pesce crudo? Prova i maki di avocado e i piatti caldi.</p>
      <Link href="/reservas" className="button button-primary">Prenota un tavolo</Link>
    </section>
    <section className="section-space" style={{maxWidth:"70ch",margin:"auto",lineHeight:1.6}}>
      <h2>Buffet</h2>
      <p>Dal lunedì al venerdì a pranzo 19,90 €, dal lunedì al giovedì a cena 24,90 €. Venerdì sera, weekend e festivi 26,50 €. Menu bambini 12,50 €. Cheesecake e brownie inclusi secondo disponibilità. Bevande escluse.</p>
      <Link className="text-link" href="/carta">Vedi il menu →</Link>
      <p>Per un compleanno o una cena tra amici puoi prenotare online fino a 12 persone. Per gruppi più grandi chiamaci. Controlla le tariffe speciali per Natale e Capodanno.</p>
      <Link className="text-link" href="/grupos">Prezzi per data e gruppi →</Link>
      <p><a href={RESTAURANT.maps}>{RESTAURANT.address}</a> · <a href="tel:+34676706776">{RESTAURANT.phone}</a></p>
    </section>
  </main></PublicShell>;
}
