"use client";
import { useLanguage } from "@/app/reservas/ReservationLanguage";

const EMAIL = "karumavalencia@gmail.com";
type Section = { title: string; text?: string; items?: [string, string][]; after?: string };

// Si cambian los datos que se guardan, los proveedores o el plazo, actualizar los dos idiomas y la fecha.
const es: { title: string; updated: string; sections: Section[] } = {
  title: "Privacidad y cookies",
  updated: "Última actualización: 25 de diciembre de 2026",
  sections: [
    { title: "Quién es el responsable", text: `KOSUSHI GROUP SL, NIF B09856667. Domicilio social: Calle Ruzafa 55, 46006 València. Restaurante KARUMA SUSHI & GRILL: Calle Roger de Llòria 2, 46002 València. Contacto: ${EMAIL}.` },
    { title: "Qué datos usamos y para qué", items: [
      ["Reserva", "nombre, teléfono, email, fecha, hora, número de personas y notas. Los usamos para gestionar tu reserva y avisarte sobre ella. Base legal: atender tu solicitud de reserva."],
      ["Alergias", "solo si las escribes en las notas. Las usamos para atenderte de forma segura. Base legal: tu consentimiento explícito al indicarlas. Puedes comunicarlas en el restaurante si lo prefieres."],
      ["Valoración después de la visita", "podemos enviarte un email para pedirte tu opinión. Base legal: nuestro interés legítimo en mejorar. Puedes oponerte escribiéndonos."],
      ["«¿Cómo nos conociste?»", "es voluntario y la respuesta se guarda con tu reserva para saber cómo nos encuentran los clientes. Base legal: tu consentimiento. No responder no afecta a tu reserva."],
      ["Origen de la visita", "solo si aceptas las cookies, guardamos con tu reserva el canal o anuncio por el que llegaste. Base legal: tu consentimiento."],
    ] },
    { title: "Cuánto tiempo los guardamos", text: "Guardamos los datos de las reservas durante 2 años desde tu última visita o reserva. Después los borramos o los hacemos anónimos, salvo que la ley obligue a conservarlos." },
    { title: "Quién más los trata", text: "No vendemos tus datos. Usamos proveedores que los tratan por nuestra cuenta: Vercel (web), Supabase (base de datos), Resend y Google (email), y OpenAI (convierte en texto y ayuda a entender las indicaciones de voz que da nuestro personal para gestionar las mesas; pueden incluir tu nombre, la hora y el número de personas). Si aceptas las cookies, también Google Analytics y Google Ads. Algunos pueden tratar datos fuera de la Unión Europea, con las garantías previstas en la normativa europea." },
    { title: "Tus derechos", text: `Puedes pedir acceso, rectificación, supresión, oposición, limitación o portabilidad, y retirar tu consentimiento, escribiendo a ${EMAIL}. También puedes reclamar ante la Agencia Española de Protección de Datos (www.aepd.es).` },
    { title: "Cookies y almacenamiento", items: [
      ["Necesarios", "recuerdan tu idioma y tu decisión sobre las cookies."],
      ["Medición, solo si aceptas", "Google Analytics y Google Ads miden visitas y reservas. Sus cookies pueden durar hasta 2 años. Además, guardamos en tu navegador el origen de la visita mientras la pestaña está abierta y lo usamos durante un máximo de 30 minutos."],
    ], after: "Puedes cambiar tu decisión en cualquier momento con el botón «Configurar cookies». Puedes reservar sin aceptarlas." },
  ],
};
const en: typeof es = {
  title: "Privacy and cookies",
  updated: "Last updated: 25 December 2026",
  sections: [
    { title: "Who is responsible", text: `KOSUSHI GROUP SL, tax ID (NIF) B09856667. Registered office: Calle Ruzafa 55, 46006 València, Spain. KARUMA SUSHI & GRILL restaurant: Calle Roger de Llòria 2, 46002 València. Contact: ${EMAIL}.` },
    { title: "What we use and why", items: [
      ["Booking", "name, phone, email, date, time, party size and notes. We use them to manage your booking and contact you about it. Legal basis: handling your booking request."],
      ["Allergies", "only if you write them in the notes. We use them to serve you safely. Legal basis: your explicit consent when you provide them. You can tell us at the restaurant instead."],
      ["Feedback after your visit", "we may email you to ask for your opinion. Legal basis: our legitimate interest in improving. You can object by writing to us."],
      ["“How did you hear about us?”", "this is voluntary, and we save the answer with your booking to learn how guests find us. Legal basis: your consent. Skipping it does not affect your booking."],
      ["Where your visit came from", "only if you accept cookies, we save with your booking the channel or ad that brought you here. Legal basis: your consent."],
    ] },
    { title: "How long we keep it", text: "We keep booking data for 2 years after your last visit or booking. We then delete it or make it anonymous, unless the law requires us to keep it." },
    { title: "Who else handles it", text: "We do not sell your data. These providers handle it on our behalf: Vercel (website), Supabase (database), Resend and Google (email), and OpenAI (turns our staff’s spoken instructions for managing tables into text and helps interpret them; these may include your name, time and party size). If you accept cookies, Google Analytics and Google Ads do too. Some may handle data outside the European Union, with the safeguards required by European law." },
    { title: "Your rights", text: `You can ask for access, correction, deletion, objection, restriction or portability, and withdraw your consent, by writing to ${EMAIL}. You can also complain to the Spanish Data Protection Agency (www.aepd.es).` },
    { title: "Cookies and storage", items: [
      ["Necessary", "they remember your language and your cookie choice."],
      ["Measurement, only if you accept", "Google Analytics and Google Ads measure visits and bookings. Their cookies can last up to 2 years. We also keep the source of your visit in your browser while the tab is open and use it for up to 30 minutes."],
    ], after: "You can change your choice at any time with the “Cookie settings” button. You can book without accepting them." },
  ],
};

export function PrivacyText() {
  const locale = useLanguage();
  const page = locale === "en" ? en : es;
  // key: el traductor automático modifica el texto en su sitio; al cambiar de idioma se crea de nuevo.
  return <article key={locale} lang={locale} className="mx-auto max-w-3xl px-6 py-14 text-base leading-7">
    <h1 className="text-3xl font-semibold">{page.title}</h1>
    <p className="mt-2 text-sm text-stone-600">{page.updated}</p>
    {page.sections.map(s => <section key={s.title} className="mt-9">
      <h2 className="mb-2 text-xl font-semibold">{s.title}</h2>
      {s.text && <p className="break-words">{s.text}</p>}
      {s.items && <ul className="list-disc space-y-2 pl-5">{s.items.map(([name, text]) => <li key={name}><strong>{name}:</strong> {text}</li>)}</ul>}
      {s.after && <p className="mt-3">{s.after}</p>}
    </section>)}
  </article>;
}
