import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { PublicShell, RESTAURANT } from "@/components/public/PublicSite";
import { RestaurantSchema } from "@/components/public/RestaurantSchema";
import { MAX_ONLINE_PARTY_SIZE } from "@/lib/reservas/config";

// Versión en inglés servida ya en el HTML: el botón ES/EN traduce en el
// navegador y los asistentes de IA y buscadores pueden no llegar a verlo.
export const metadata: Metadata = {
  title: "All-you-can-eat sushi & grill in Valencia city centre | Karuma",
  description: "Japanese all-you-can-eat buffet in central Valencia: sushi made to order and charcoal-grilled meat and fish. Lunch 19,90 €, dinner from 24,90 €. Open every day.",
  alternates: { canonical: "https://www.karuma.es/en", languages: { es: "https://www.karuma.es", en: "https://www.karuma.es/en", it: "https://www.karuma.es/it", fr: "https://www.karuma.es/fr" } },
  openGraph: { title: "Karuma Sushi & Grill · Valencia", description: "All-you-can-eat sushi and charcoal grill in central Valencia.", url: "https://www.karuma.es/en", images: ["https://www.karuma.es/images/karuma/restosuite/046-crazy-salmon.jpg"], locale: "en_GB", type: "website" },
};

const prices = [
  ["Lunch buffet", "19,90 €", "Monday to Friday, excluding public holidays"],
  ["Dinner buffet", "24,90 €", "Monday to Thursday"],
  ["Weekend buffet", "26,50 €", "Friday dinner, Saturday, Sunday and public holidays"],
  ["Children’s menu", "12,50 €", "For younger diners"],
];
const questions = [
  ["Which desserts are included?", "Cheesecake and brownies are included in the buffet, subject to availability. Drinks cost extra."],
  ["What if someone doesn’t eat raw fish?", "Share a table and order different dishes, from grilled meats and hot dishes to avocado maki."],
  ["What is Karuma?", "Karuma Sushi & Grill is an all-you-can-eat Japanese restaurant in central Valencia. You order sushi, hot dishes and charcoal-grilled meat and fish from the menu, and everything is made to order."],
  ["What are the opening hours?", "We are open every day, 13:00–17:00 and 19:00–23:30 (until 00:00 on Friday and Saturday). The last online booking is at 15:30 for lunch and 22:15 for dinner."],
  ["Are drinks included?", "No. Drinks are priced separately."],
  ["Can we come with children or as a group?", `Yes. There is a children’s menu for 12,50 €. You can book online for up to ${MAX_ONLINE_PARTY_SIZE} people; for larger groups, call or message us on WhatsApp.`],
  ["Are there dishes without meat or fish?", "The menu includes options such as edamame, avocado maki, cucumber maki and grilled leek. Please ask our team about ingredients and allergens before ordering."],
  ["Where is it?", `${RESTAURANT.address}, in the city centre.`],
];

export default function EnglishPage() {
  return <PublicShell><RestaurantSchema /><main lang="en" className="public-page">
    <section className="subpage-hero"><p className="eyebrow">Valencia city centre</p><h1>All-you-can-eat<br /><em>sushi &amp; grill.</em></h1><p>Sushi made to order and charcoal-grilled meat and fish, in the heart of Valencia. Open every day for lunch and dinner.</p><Link href="/reservas" className="button button-primary">Book a table <ArrowRight size={17} /></Link></section>
    <section className="menus-section section-space"><div className="section-top"><div><h2>Buffet prices</h2><p className="section-description">Per person. Drinks not included.</p></div><Link href="/carta" className="button button-outline">View menu <ArrowRight size={17} /></Link></div>
      <div className="menu-summary">{prices.map(([name, price, detail]) => <div className="menu-summary-item" key={name}><div><h3>{name} <span>· {price}</span></h3><p>{detail}</p></div></div>)}</div></section>
    <section className="section-space"><h2>Birthdays and group meals</h2><p className="section-description">Near Valencia Town Hall Square, you can book online for up to 12 guests. For larger parties, check availability by phone or WhatsApp.</p><Link className="text-link" href="/grupos">Check group prices <ArrowRight size={17} /></Link></section>
        <section className="faq-section section-space"><div className="section-top"><h2>Frequently asked questions</h2></div><div className="faq-list">{questions.map(([q, a]) => <details key={q}><summary>{q}<span aria-hidden="true">+</span></summary><p>{a}</p></details>)}</div></section>
  </main></PublicShell>;
}
