"use client";

import { useEffect, useState } from "react";

import { publicEnglish } from "@/components/public/english";
import { menuEnglish } from "@/components/public/menuEnglish";

type Locale = "es" | "en";

const STORAGE_KEY = "karuma-reservation-language";

const TEXT_EN: Record<string, string> = {
  ...publicEnglish,
  "Karuma Sushi y Grill":"Karuma Sushi & Grill",
  "En menos de un minuto · hasta":"In under a minute · up to",
  "personas online":"guests online",
  "¿Sois más de":"More than",
  "? Para grupos grandes, llámanos o escríbenos por WhatsApp.":"? For large groups, call us or message us on WhatsApp.",
  "o escríbenos por":"or message us on",
  "Mes anterior":"Previous month", "Mes siguiente":"Next month",
  ...menuEnglish,
  "¿Cómo nos conociste?": "How did you hear about us?",
  "Opcional · Para saber cómo nos encuentran nuestros clientes": "Optional · Helps us understand how guests find us",
  "Búsqueda en Google": "Google search",
  "Me lo recomendó ChatGPT u otra IA": "ChatGPT or another AI recommended it",
  "Ya os conocía y consulté una IA": "I already knew you and checked with an AI",
  "Amigos o familiares": "Friends or family",
  "Pasé por delante": "I walked past",
  "Ya había venido": "I had been before",
  "Otro": "Other",
  "Omitir": "Skip",
  "Privacidad y cookies": "Privacy and cookies",
  "Guardando…": "Saving…",
  "¡Gracias por tu respuesta!": "Thanks for your answer!",
  "No se guardó la respuesta. Tu reserva sigue confirmada.": "Your answer was not saved. Your booking is still confirmed.",
  "Cocina japonesa, brasa y buffet libre en el corazón de Valencia.": "Japanese cuisine, charcoal grill and all-you-can-eat buffet in the heart of Valencia.",
  "Todos los días · 13:00–17:00 · 19:00–23:30 (V y S hasta 00:00)": "Every day · 13:00–17:00 · 19:00–23:30 (Fri & Sat until 00:00)",
  "Viernes y sábado hasta las 00:00": "Friday and Saturday until 00:00",
  "Reserva": "Booking",
  "Reserva tu mesa": "Book your table",
  "persona": "guest",
  "personas": "guests",
  "Llamar": "Call",
  "Horario": "Opening hours",
  "Horario y precios": "Opening hours & prices",
  "Abierto todos los días": "Open every day",
  "Última reserva de comida: 15:30": "Last lunch booking: 15:30",
  "Mediodía": "Lunch",
  "Lunes a viernes · 13:00 – 17:00": "Monday to Friday · 13:00 – 17:00",
  "Noche, fines de semana y festivos": "Evening, weekends & public holidays",
  "Noche": "Dinner",
  "Lunes a jueves · 19:00 – 23:30": "Monday to Thursday · 19:00 – 23:30",
  "Fin de semana y festivos": "Weekends & public holidays",
  "Viernes noche, sábado, domingo y festivos": "Friday evening, Saturday, Sunday & public holidays",
  "Niños": "Children",
  "Menú infantil": "Kids menu",
  "Buffet libre · bebidas no incluidas.": "All-you-can-eat buffet · drinks not included.",
  "Sobre Karuma": "About Karuma",
  "El sabor de Japón, hecho al momento": "The taste of Japan, freshly made",
  "En Karuma reunimos lo mejor de la cocina japonesa: sushi fresco preparado al momento, carnes y pescados a la brasa y un buffet libre para disfrutar sin límites. Un espacio sereno en el centro de Valencia donde cada plato se cuida al detalle.": "At Karuma we bring together the best of Japanese cuisine: freshly prepared sushi, grilled meat and fish, and an all-you-can-eat buffet to enjoy without limits. A relaxed space in central Valencia where every dish is prepared with care.",
  "Sushi fresco": "Fresh sushi",
  "Elaborado al momento": "Freshly prepared",
  "A la brasa": "From the grill",
  "Carnes y pescados": "Meat & fish",
  "Buffet libre": "All-you-can-eat",
  "Sin límites": "No limits",
  "Carta": "Menu",
  "Nuestra carta": "Our menu",
  "Toca una categoría para ver los platos": "Tap a category to see the dishes",
  "Entrantes fríos": "Cold starters",
  "Entrantes calientes": "Hot starters",
  "Baos y dim sum": "Bao & dim sum",
  "Salteados": "Stir-fried dishes",
  "Carta orientativa · pueden existir variaciones. Las bebidas no están incluidas en el buffet.": "Menu for reference · dishes may vary. Drinks are not included in the buffet.",
  "Cómo llegar": "Directions",
  "Dónde estamos": "Find us",
  "Abrir en Google Maps": "Open in Google Maps",
  "Teléfono": "Phone",
  "Volver": "Back",
  "Fecha de reserva": "Booking date",
  "Pers.": "Guests",
  "Fin de semana y festivos · 26,50 €": "Weekends & public holidays · 26,50 €",
  "Comidas de Nochebuena y Nochevieja 2026": "Christmas Eve and New Year’s Eve lunch 2026",
  "Mediodía del 24 y 31 de dic.": "Lunch on 24 & 31 Dec",
  "Comida del 24 y 31 de dic. de 2026 · 24,90 €": "Lunch on 24 & 31 Dec 2026 · 24,90 €",
  "Navidad y Año Nuevo": "Christmas & New Year",
  "Noche del 24 y 31 de dic. · 25 de dic. y 1 de ene. todo el día": "Evening of 24 & 31 Dec · 25 Dec & 1 Jan all day",
  "Noche del 24 y 31 de dic., 25 de dic. y 1 de ene. · 29,90 €": "Evening of 24 & 31 Dec, 25 Dec & 1 Jan · 29,90 €",
  "¿Qué día?": "Which day?",
  "¿Cuántos sois?": "How many guests?",
  "Llámanos": "Call us",
  "Elige comida o cena.": "Choose lunch or dinner.",
  "Tu reserva": "Your booking",
  "Cambiar fecha, hora o personas": "Change date, time or guests",
  "Cancelar reserva": "Cancel booking",
  "Reserva cancelada": "Booking cancelled",
  "¿Seguro que quieres cancelar la reserva?": "Are you sure you want to cancel your booking?",
  "Sí, cancelar": "Yes, cancel",
  "Día": "Day",
  "Hoy": "Today",
  "Confirmar cambio": "Confirm change",
  "Cargando…": "Loading…",
  "Enlace no válido": "Invalid link",
  "Ese servicio está cerrado.": "That service is closed.",
  "No quedan horas libres. Prueba otro día o servicio.": "No times left. Try another day or service.",
  "Tu reserva se ha cancelado. ¡Esperamos verte pronto!": "Your booking has been cancelled. We hope to see you soon!",
  "¡Listo! Tu reserva se ha cambiado.": "Done! Your booking has been changed.",
  "Esta reserva ya no se puede modificar.": "This booking can no longer be changed.",
  "No encontramos esta reserva. Si necesitas ayuda, llama al restaurante.": "We couldn't find this booking. If you need help, call the restaurant.",
  "Fecha": "Date",
  "¿Qué día reservas?": "Which day would you like to book?",
  "Hasta 7 días de antelación": "Book up to 7 days in advance",
  "Mañana": "Tomorrow",
  "Lun": "Mon", "Mar": "Tue", "Mié": "Wed", "Jue": "Thu", "Vie": "Fri", "Sáb": "Sat", "Dom": "Sun",
  "Servicio": "Service",
  "¿Comida o cena?": "Lunch or dinner?",
  "Comida": "Lunch",
  "Cena": "Dinner",
  "Hora": "Time",
  "¿A qué hora?": "What time?",
  "Comprobando disponibilidad…": "Checking availability…",
  "Estás en la lista de espera": "You are on the waiting list",
  "Lista de espera": "Waiting list",
  "Déjanos tu contacto y te avisamos si queda mesa libre.": "Leave your contact details and we’ll let you know if a table becomes available.",
  "Tu nombre *": "Your name *",
  "Teléfono / WhatsApp *": "Phone / WhatsApp *",
  "Apuntando…": "Joining…",
  "Apuntarme": "Join waiting list",
  "No hay disponibilidad": "No availability",
  "Elige otro día, contáctanos o apúntate a la lista de espera.": "Choose another day, contact us or join the waiting list.",
  "Tus datos": "Your details",
  "Casi está": "Almost there",
  "Necesitamos tus datos para confirmar": "We need your details to confirm the booking",
  "Nombre completo *": "Full name *",
  "Tu nombre": "Your name",
  "Email para confirmación *": "Email for confirmation *",
  "Notas (opcional)": "Notes (optional)",
  "Alergias, celebración, silla de bebé…": "Allergies, celebration, high chair…",
  "Día y hora": "Date & time",
  "Personas": "Guests",
  "Precio buffet": "Buffet price",
  "Nombre": "Name",
  "Mesa": "Table",
  "Nº reserva": "Booking no.",
  "Confirmando…": "Confirming…",
  "Confirmar reserva": "Confirm booking",
  "Al confirmar aceptas que usaremos tu teléfono y email para gestionar tu reserva.": "By confirming, you agree that we may use your phone number and email to manage your booking.",
  "Reserva confirmada": "Booking confirmed",
  "Guarda esta pantalla como confirmación de tu reserva.": "Keep this screen as confirmation of your booking.",
  "Hacer otra reserva": "Make another booking",
  "El teléfono es obligatorio": "Phone number is required",
  "El email es obligatorio para enviar la confirmación": "Email is required to send the confirmation",
  "Introduce un email válido": "Enter a valid email address",
  "Error al reservar": "Booking error",
  "Necesitamos tu nombre y teléfono para avisarte.": "We need your name and phone number to contact you.",
  "No se pudo apuntar a la lista de espera": "Could not join the waiting list",
};

const MONTHS: Record<string, string> = {
  enero: "January", febrero: "February", marzo: "March", abril: "April", mayo: "May", junio: "June",
  julio: "July", agosto: "August", septiembre: "September", octubre: "October", noviembre: "November", diciembre: "December",
};
const DAYS: Record<string, string> = {
  Domingo: "Sunday", Lunes: "Monday", Martes: "Tuesday", Miércoles: "Wednesday", Jueves: "Thursday", Viernes: "Friday", Sábado: "Saturday",
};

const originalText = new WeakMap<Text, { source: string; rendered: string }>();
const originalAttributes = new WeakMap<Element, Map<string, { source: string; rendered: string }>>();

let sessionLocale: Locale | undefined;
function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "es" || saved === "en") return saved;
  } catch { /* ignore storage errors */ }
  if (sessionLocale) return sessionLocale;
  const preferred = navigator.languages?.[0] ?? navigator.language ?? "";
  return preferred.toLowerCase().startsWith("es") ? "es" : "en";
}

function englishText(value: string): string {
  const exact = TEXT_EN[value];
  if (typeof exact === "string") return exact;

  const month = MONTHS[value.toLowerCase()];
  if (typeof month === "string") return month;
  const shortDate = value.match(/^(\d+) (ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)$/);
  if (shortDate) {
    const key = Object.keys(MONTHS).find(name => name.startsWith(shortDate[2]));
    if (key) return shortDate[1] + " " + MONTHS[key].slice(0, 3);
  }
  let text = value;
  text = text.replace(/^En menos de un minuto · hasta (\d+) personas online$/, "In under a minute · up to $1 guests online");
  text = text.replace(/^¿Sois más de (\d+)\? Para grupos grandes, llámanos o escríbenos por WhatsApp\.$/, "More than $1 guests? For large groups, call us or message us on WhatsApp.");
  text = text.replace(/^Hemos enviado la confirmación a (.+)$/, "We sent the confirmation to $1");
  text = text.replace(/^Si queda una mesa libre para (\d+) persona(s)? te\s*llamaremos o escribiremos por WhatsApp al (.+)\.$/, "If a table becomes available for $1 guest$2, we’ll call or message you on WhatsApp at $3.");
  text = text.replace(/(\d+) personas\b/g, "$1 guests").replace(/(\d+) persona\b/g, "$1 guest");
  text = text.replace(/\/ persona\b/g, "/ guest");
  text = text.replace(/^Hola (.+)$/, "Hi $1");
  text = text.replace(/^(\d+) pers\.$/, "$1 guests");
  { const M: Record<string, string> = { Enero: "January", Febrero: "February", Marzo: "March", Abril: "April", Mayo: "May", Junio: "June", Julio: "July", Agosto: "August", Septiembre: "September", Octubre: "October", Noviembre: "November", Diciembre: "December" };
    text = text.replace(/^(Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Octubre|Noviembre|Diciembre) (\d{4})$/, (_, a, b) => `${M[a]} ${b}`); }
  text = text.replace(/^Puedes cambiarla o cancelarla hasta (\d+) horas antes\.$/, "You can change or cancel it up to $1 hours before.");
  text = text.replace(/^Hoy, /, "Today, ").replace(/^Mañana, /, "Tomorrow, ");
  for (const [es, en] of Object.entries(DAYS)) text = text.replace(new RegExp(`^${es}, `), `${en}, `);
  for (const [es, en] of Object.entries(MONTHS)) text = text.replace(new RegExp(` de ${es}\\b`, "g"), ` ${en}`);
  text = text.replace(/ · Comida · /g, " · Lunch · ").replace(/ · Cena · /g, " · Dinner · ");
  return text;
}

function translateNode(node: Text, locale: Locale) {
  const current = node.data;
  const previous = originalText.get(node);
  const source = previous?.rendered === current ? previous.source : current;
  const leading = source.match(/^\s*/)?.[0] ?? "";
  const trailing = source.match(/\s*$/)?.[0] ?? "";
  const core = source.trim();
  if (!core) return;
  const rendered = locale === "en" ? `${leading}${englishText(core)}${trailing}` : source;
  originalText.set(node, {source, rendered});
  if (current !== rendered) node.data = rendered;
}

function translateElement(element: Element, locale: Locale) {
  for (const attr of ["placeholder", "aria-label", "title", "alt"]) {
    const current = element.getAttribute(attr);
    if (current == null) continue;
    let saved = originalAttributes.get(element);
    if (!saved) {
      saved = new Map();
      originalAttributes.set(element, saved);
    }
    const previous = saved.get(attr);
    const source = previous?.rendered === current ? previous.source : current;
    const rendered = locale === "en" ? englishText(source) : source;
    saved.set(attr, {source, rendered});
    if (rendered !== current) element.setAttribute(attr, rendered);
  }
}

function applyLocale(root: Element, locale: Locale) {
  translateElement(root, locale);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    translateNode(node as Text, locale);
    node = walker.nextNode();
  }
  root.querySelectorAll("[placeholder],[aria-label],[title],[alt]").forEach((el) => translateElement(el, locale));
}

function hideIndividualDishPrices(root: Element) {
  const menuSection = Array.from(root.querySelectorAll("section")).find((section) => {
    const heading = section.querySelector("h2")?.textContent?.trim();
    return heading === "Nuestra carta" || heading === "Our menu";
  });
  if (!menuSection) return;

  menuSection.querySelectorAll("span").forEach((span) => {
    const text = span.textContent?.trim() ?? "";
    if (/^\d+(?:[.,]\d{2})?\s*€$/.test(text)) {
      (span as HTMLElement).style.display = "none";
    }
  });
}

export function useLanguage() {
  const [locale, setLocale] = useState<Locale>("es");

  useEffect(() => {
    const sync = () => setLocale(detectLocale());
    sync();
    window.addEventListener("karuma-language", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("karuma-language", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return locale;
}

export default function ReservationLanguage({ inline = false }: { inline?: boolean }) {
  const locale = useLanguage();
  useEffect(() => {
    const root = document.querySelector(inline ? "[data-public-root]" : "[data-reservation-root]");
    if (!root) return;

    document.documentElement.lang = locale;
    root.setAttribute("lang", locale);
    applyLocale(root, locale);
    if (!inline) hideIndividualDishPrices(root);

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "characterData") translateNode(mutation.target as Text, locale);
        if (mutation.type === "attributes") translateElement(mutation.target as Element, locale);
        mutation.addedNodes.forEach((added) => {
          if (added.nodeType === Node.TEXT_NODE) translateNode(added as Text, locale);
          if (added.nodeType === Node.ELEMENT_NODE) applyLocale(added as Element, locale);
        });
      }
      if (!inline) hideIndividualDishPrices(root);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributeFilter: ["aria-label","alt","title","placeholder"] });
    return () => observer.disconnect();
  }, [locale, inline]);

  const choose = (next: Locale) => {
    sessionLocale = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* ignore storage errors */ }
    window.dispatchEvent(new Event("karuma-language"));
  };

  return (
    <div
      data-reservation-language-control
      className={inline ? "site-language flex shrink-0 rounded-full border border-stone-200 p-0.5 text-xs font-semibold" : "fixed right-3 top-3 z-[100] flex overflow-hidden rounded-full border border-stone-300 bg-[#f6f3ec]/95 p-0.5 text-xs font-semibold shadow-sm backdrop-blur"}
      role="group"
      aria-label="Language / Idioma"
    >
      <button
        type="button"
        lang="es" title="Español" onClick={() => choose("es")}
        className={`rounded-full px-3 py-1.5 ${locale === "es" ? "bg-stone-900 text-white" : "text-stone-600"}`}
        aria-pressed={locale === "es"}
      >
        ES
      </button>
      <button
        type="button"
        lang="en" title="English" onClick={() => choose("en")}
        className={`rounded-full px-3 py-1.5 ${locale === "en" ? "bg-stone-900 text-white" : "text-stone-600"}`}
        aria-pressed={locale === "en"}
      >
        EN
      </button>
    </div>
  );
}
