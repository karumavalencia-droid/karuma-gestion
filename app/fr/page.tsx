import Link from "next/link";
import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import { RestaurantSchema } from "@/components/public/RestaurantSchema";

export const metadata = {
  title: "Sushis à volonté dans le centre de Valence | Karuma Sushi & Grill",
  description: "À deux pas de la Plaza del Ayuntamiento, commandez vos sushis à la carte, ainsi que des viandes et poissons grillés au charbon de bois. Vous préférez éviter le poisson cru ? Essayez les makis à l’avocat et les plats chauds.",
  alternates: { canonical: "https://www.karuma.es/fr", languages: { es: "https://www.karuma.es", en: "https://www.karuma.es/en", it: "https://www.karuma.es/it", fr: "https://www.karuma.es/fr" } },
};

export default function Page() {
  return <PublicShell><RestaurantSchema /><main lang="fr" className="public-page">
    <section className="subpage-hero">
      <p className="eyebrow">Karuma · Valencia</p>
      <h1>Sushis à volonté dans le centre de Valence</h1>
      <p>À deux pas de la Plaza del Ayuntamiento, commandez vos sushis à la carte, ainsi que des viandes et poissons grillés au charbon de bois. Vous préférez éviter le poisson cru ? Essayez les makis à l’avocat et les plats chauds.</p>
      <Link href="/reservas" className="button button-primary">Réserver une table</Link>
    </section>
    <section className="section-space" style={{maxWidth:"70ch",margin:"auto",lineHeight:1.6}}>
      <h2>Buffet</h2>
      <p>Déjeuner du lundi au vendredi 19,90 €, dîner du lundi au jeudi 24,90 €. Vendredi soir, week-end et jours fériés 26,50 €. Menu enfant 12,50 €. Cheesecake et brownie inclus selon disponibilité. Boissons en supplément.</p>
      <Link className="text-link" href="/carta">Voir la carte →</Link>
      <p>Pour un anniversaire ou un repas entre amis, réservez en ligne jusqu’à 12 personnes. Au-delà, appelez-nous. Pensez à vérifier les tarifs spéciaux de Noël et du Nouvel An.</p>
      <Link className="text-link" href="/grupos">Tarifs par date et pour les groupes →</Link>
      <p><a href={RESTAURANT.maps}>{RESTAURANT.address}</a> · <a href="tel:+34676706776">{RESTAURANT.phone}</a></p>
    </section>
  </main></PublicShell>;
}
