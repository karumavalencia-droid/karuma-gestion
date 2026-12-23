import Link from "next/link";
import { ArrowRight, Clock3, MapPin } from "lucide-react";
import { RestaurantSchema } from "@/components/public/RestaurantSchema";
import { PublicShell, ReservationCta, RESTAURANT } from "@/components/public/PublicSite";

export const metadata = {
  title: "Buffet libre de sushi y brasa en Valencia centro | Karuma Sushi & Grill",
  description: "Buffet libre japonés en el centro de Valencia: sushi al momento y carnes y pescados a la brasa. Comida 19,90 €, cena desde 24,90 €. Abierto todos los días.",
  alternates: { canonical: "https://www.karuma.es", languages: { es: "https://www.karuma.es", en: "https://www.karuma.es/en", it: "https://www.karuma.es/it", fr: "https://www.karuma.es/fr" } },
  openGraph: { title: "Karuma Sushi & Grill · Valencia", description: "Buffet libre de sushi y brasa en el centro de Valencia.", url: "https://www.karuma.es", images: ["https://www.karuma.es/images/karuma/restosuite/046-crazy-salmon.jpg"], locale: "es_ES", type: "website" },
};

// Cartel de Navidad: visible hasta el 1 de enero de 2027 incluido (hora de Madrid).
export const revalidate = 3600;
const NAVIDAD_HASTA = "2027-01-01";
function mostrarNavidad() {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
  return hoy <= NAVIDAD_HASTA;
}

const categories = [
  { name: "Sushi", description: "Rolls, nigiris y tus favoritos", image: "/images/karuma/restosuite/046-crazy-salmon.jpg", className: "category-sushi" },
  { name: "Brasa", description: "El sabor de nuestra parrilla", image: "/images/karuma/restosuite/029-entrecort.jpeg", className: "category-grill" },
  { name: "Para compartir", description: "Un poco de todo, al centro", image: "/images/karuma/restosuite/079-takoyaki.jpeg", className: "category-share" },
  { name: "Postres", description: "Un final para disfrutar", image: "/images/karuma/restosuite/126-couran-de-chocolate.jpeg", className: "category-dessert" },
];
const menus = [
  { name: "Buffet comida", price: "19,90 €", detail: "Lunes a viernes no festivos" },
  { name: "Buffet noche", price: "24,90 €", detail: "Noches de lunes a jueves" },
  { name: "Buffet fin de semana", price: "26,50 €", detail: "Viernes noche, sábado, domingo y festivos" },
  { name: "Menú infantil", price: "12,50 €", detail: "Para los más pequeños" },
];
const questions = [
  { question: "¿Qué postres incluye el buffet?", answer: <>La tarta de queso y el brownie están incluidos en el buffet, según disponibilidad. Las bebidas se pagan aparte.</> },
  { question: "¿Y si alguien no come pescado crudo?", answer: <>Podéis compartir mesa y pedir platos distintos. Hay carnes a la brasa, platos calientes y opciones como el maki de aguacate.</> },
  { question: "¿Qué es Karuma?", answer: <>Karuma Sushi &amp; Grill es un buffet libre japonés en el centro de Valencia. Pides a la carta sushi, platos calientes y carnes y pescados a la brasa, y todo se prepara al momento.</> },
  { question: "¿Cuál es el horario?", answer: <>Abrimos todos los días, de 13:00 a 17:00 y de 19:00 a 23:30 (viernes y sábado, hasta las 00:00). La última reserva online es a las 15:30 para comer y a las 22:15 para cenar.</> },
  { question: "¿Cuánto cuesta el buffet?", answer: <>19,90 € a mediodía de lunes a viernes no festivos, 24,90 € en las cenas de lunes a jueves y 26,50 € el viernes noche, sábados, domingos y festivos. El menú infantil cuesta 12,50 €.</> },
  { question: "¿Se puede ir con niños o en grupo?", answer: <>Sí. Hay menú infantil y puedes reservar online hasta 12 personas. Para grupos más grandes, llámanos o escríbenos por WhatsApp.</> },
  { question: "¿Hay platos sin carne ni pescado?", answer: <>En la carta hay opciones como edamame, maki de aguacate, maki de pepino y puerro a la brasa. Consulta los ingredientes y alérgenos con nuestro equipo antes de pedir.</> },
  { question: "¿Cómo puedo reservar una mesa?", answer: <>Puedes <Link href="/reservas">reservar online</Link> o llamarnos al <a href="tel:+34676706776">{RESTAURANT.phone}</a>.</> },
  { question: "¿Las bebidas están incluidas?", answer: <>Las bebidas no están incluidas en el precio del buffet. Puedes consultar nuestra selección con el equipo del restaurante.</> },
  { question: "¿Dónde está Karuma?", answer: <>{RESTAURANT.address}. <a href={RESTAURANT.maps}>Ver cómo llegar</a>.</> },
  { question: "¿Dónde puedo consultar los alérgenos?", answer: <>Consulta con nuestro equipo sobre alérgenos y disponibilidad antes de pedir.</> },
];

export default function HomePage() {
  return (
    <PublicShell>
      <RestaurantSchema />
      <main id="inicio" className="public-page home-page">
        <section className="home-hero" aria-label="Karuma Sushi y Grill">
          <video className="hero-video" autoPlay muted loop playsInline preload="metadata" poster="/images/karuma/restosuite/046-crazy-salmon.jpg" aria-hidden="true"><source src="/videos/home-hero.mp4" type="video/mp4" /></video>
          <div className="hero-content">
            <p className="eyebrow">Valencia · Sushi &amp; grill</p>
            <div className="hero-bottom"><h1>Karuma<br className="hero-break" /> sushi &amp; brasa</h1><Link href="/carta" className="button button-light">Ver la carta <ArrowRight size={18} /></Link></div>
          </div>
        </section>
        {mostrarNavidad() && (
          <section className="christmas-section section-space" aria-label="Menú especial de Navidad y Año Nuevo">
            <Link href="/reservas" className="christmas-poster"><img src="/images/karuma/navidad-2026.jpg" alt="Menú especial Karuma: 24 de diciembre noche, 25 de diciembre, 31 de diciembre noche y 1 de enero, 29,90 € por persona" width={1122} height={1402} loading="lazy" /></Link>
            <div className="christmas-copy">
              <p className="eyebrow">Navidad y Año Nuevo</p>
              <h2>Abrimos en las fiestas</h2>
              <p>Celebra con nosotros Nochebuena, Navidad, Nochevieja y Año Nuevo con nuestro menú especial.</p>
              <ul>
                <li><span>24 de diciembre</span><span>Noche</span></li>
                <li><span>25 de diciembre</span><span>Comida y cena</span></li>
                <li><span>31 de diciembre</span><span>Noche</span></li>
                <li><span>1 de enero</span><span>Comida y cena</span></li>
              </ul>
              <p className="christmas-price">29,90 € <small>/ persona · bebidas no incluidas</small></p>
              <p>Comida del 24 de diciembre de 2026: <strong>19,90 € por adulto</strong>. Comida del 31 de diciembre de 2026: <strong>24,90 € por adulto</strong>. Bebidas no incluidas.</p>
              <Link href="/reservas" className="button button-outline">Reserva tu mesa <ArrowRight size={17} /></Link>
            </div>
          </section>
        )}
        <section className="buffet-section section-space">
          <div className="section-top"><div><p className="eyebrow">Para probar y repetir</p><h2>Nuestro buffet</h2></div><Link href="/carta" className="button button-outline">Descubre la carta <ArrowRight size={17} /></Link></div>
          <div className="category-grid">{categories.map((category) => <Link key={category.name} href="/carta" className={`category-card ${category.className}`} style={{ backgroundImage: `url(${category.image})` }}><div><h3>{category.name}</h3><p>{category.description}</p></div><ArrowRight size={21} aria-hidden="true" /></Link>)}</div>
        </section>
        <section className="signature-section">
          <div className="signature-copy"><p className="eyebrow">El fuego de Karuma</p><h2>De la parrilla.<br /><em>Al centro de la mesa.</em></h2><p>El sushi pone el comienzo. La brasa, el siguiente plato. Descubre una carta pensada para compartir y encontrar nuevos favoritos.</p><Link href="/carta" className="button button-outline">Prueba nuestra brasa <ArrowRight size={17} /></Link></div>
          <div className="signature-image" role="img" aria-label="Especialidades a la parrilla" />
        </section>
        <section className="menus-section section-space">
          <div className="section-top"><div><p className="eyebrow">Cada momento tiene su mesa</p><h2>Nuestros menús</h2><p className="section-description">Elige tu momento y disfruta de tus favoritos. Bebidas no incluidas.</p></div><Link href="/carta" className="button button-outline">Ver la carta completa <ArrowRight size={17} /></Link></div>
          <div className="menu-summary">{menus.map(menu => <div className="menu-summary-item" key={menu.name}><Clock3 size={21} aria-hidden="true" /><div><h3>{menu.name} <span>· {menu.price}</span></h3><p>{menu.detail}</p></div></div>)}<a className="menu-summary-item" href={RESTAURANT.maps}><MapPin size={21} aria-hidden="true" /><div><h3>Dónde estamos</h3><p>{RESTAURANT.address}</p></div></a></div>
        </section>
        <section className="editorial-section" aria-label="La experiencia Karuma"><p>Sushi al momento.<br />El fuego de la <span className="inline-food inline-grill" role="img" aria-label="Plato a la brasa" /> brasa.<br />Una mesa para <span className="inline-food inline-sushi" role="img" aria-label="Sushi para compartir" /><br /><em>compartir sin prisa.</em></p><Link href="/restaurante" className="text-link">Así es Karuma <ArrowRight size={18} /></Link></section>
        <section className="about-banner"><div><p className="eyebrow">Nosotros</p><h2>Japón, brasa<br />y Valencia.</h2><p>Una carta para descubrir nuevos sabores y volver a los de siempre. Te esperamos en el centro de la ciudad.</p><Link href="/restaurante" className="button button-light">Conócenos <ArrowRight size={17} /></Link></div></section>
        <section className="section-space"><h2>Cumpleaños y comidas en grupo</h2><p className="section-description">Junto a la plaza del Ayuntamiento de Valencia, podéis reservar online para hasta 12 personas. Para más de 12, consultad disponibilidad por WhatsApp o teléfono.</p><Link className="text-link" href="/grupos">Ver precios para grupos <ArrowRight size={17} /></Link></section>
        <section className="faq-section section-space"><div className="section-top"><div><p className="eyebrow">Antes de venir</p><h2>Preguntas frecuentes</h2><p className="section-description">Lo que necesitas saber antes de sentarte a la mesa.</p></div></div><div className="faq-layout"><div className="faq-list">{questions.map(item => <details key={item.question}><summary>{item.question}<span aria-hidden="true">+</span></summary><p>{item.answer}</p></details>)}</div><aside className="faq-contact"><p className="eyebrow">¿Nos vemos en Karuma?</p><h3>Tu próxima mesa<br />empieza aquí.</h3><ReservationCta /><a className="text-link" href="tel:+34676706776">{RESTAURANT.phone} <ArrowRight size={16} /></a></aside></div></section>
      </main>
    </PublicShell>
  );
}
