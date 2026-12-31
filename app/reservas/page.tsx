"use client";

import { AllergyNotice, MenuAllergens, type AllergenInfo } from "@/components/public/MenuAllergens";

import { GoogleTagManager } from "@/components/public/GoogleTagManager";
import { bookingDetail, bookingOrigin, confirmed } from "@/components/public/measurement";
import { useState, useEffect, useMemo } from "react";
import { esFestivo, esDiaEspecial } from "@/lib/reservas/festivos";
import { precioBuffet } from "@/lib/reservas/precio";
import { Phone, MessageCircle, MapPin, Navigation, ChevronLeft, ChevronRight, ChevronDown, Clock, CalendarDays, Users } from "lucide-react";
import { MAX_ONLINE_PARTY_SIZE, MIN_ONLINE_PARTY_SIZE } from "@/lib/reservas/config";

type Servicio = "comida" | "cena";
type Step = "inicio" | "personas" | "hora" | "datos" | "confirmado";

const DIRECCION = "C/ de Roger de Llòria, 2 · Valencia";
const MAPS_QUERY = "Karuma Sushi & Grill, Carrer de Roger de Llòria, 2, Valencia";
// Abre la ficha del local en Google Maps
const MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(MAPS_QUERY)}`;
// Abre la navegación paso a paso hasta el restaurante
const DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(MAPS_QUERY)}`;
const FALLBACK_TEL = "+34676706776";

// Tipografías: serif elegante para titulares · mincho para los acentos en kanji
const WORDMARK = '"Optima","Optima Nova LT Pro","Gill Sans","Gill Sans MT","Trebuchet MS",sans-serif';
const SERIF = 'Georgia,"Times New Roman","Songti SC",serif';
const KANJI = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","Songti SC",serif';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// "13:00:00" → "13:00" (quita los segundos para mostrar la hora limpia)
const hhmm = (t?: string | null) => (t ? t.slice(0, 5) : "");


interface PublicConfig {
  reservas_online_activas: boolean;
  max_personas_online: number;
  dias_max_antelacion: number;
  telefono: string | null;
  whatsapp: string | null;
  comida_inicio: string;
  comida_fin: string;
  cena_inicio: string;
  cena_fin: string;
}

// Carta completa (importada del menú de Karuma · RestoSuite). Orientativa.
interface PlatoCarta extends AllergenInfo { n: string; d?: string; p: string }
export const CARTA: { cat: string; items: PlatoCarta[] }[] = [
  {
    cat: "Entrantes fríos",
    items: [
      { n: "Carpaccio de atún en salsa ponzu", d: "Atún, salsa ponzu, cebollino", p: "3,95 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Carpaccio de salmón en salsa ponzu", d: "Salmón, salsa ponzu, cebollino", p: "3,95 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Carpaccio de salmón en salsa maracuyá", p: "3,95 €", contiene: ["pescado"] },
      { n: "Ensalada de la casa", d: "Lechuga, cebolla, pepino, mango, ponzu, salsa de mostaza y miel, sésamo", p: "3,95 €", contiene: ["sésamo", "mostaza", "almendra"], consultar: ["gluten", "soja"] },
      { n: "Ensalada de pollo crujiente", d: "Pollo, aguacate, ponzu, salsa de maracuyá, mostaza y miel, sésamo", p: "3,95 €", contiene: ["sésamo", "mostaza", "almendra"], consultar: ["huevo", "gluten", "soja"] },
      { n: "Ensalada de langostino tempura", d: "Langostino, aguacate, ponzu, salsa de maracuyá, mostaza y miel, sésamo", p: "3,95 €", contiene: ["crustáceos", "sésamo", "mostaza", "almendra"], consultar: ["huevo", "gluten", "soja"] },
      { n: "Ensalada de salmón ahumado", p: "4,50 €", contiene: ["pescado", "almendra"], consultar: ["gluten", "soja"] },
      { n: "Wakame", d: "Wakame, pepino, sésamo", p: "3,50 €", contiene: ["sésamo"], consultar: ["soja"] },
      { n: "Edamame", p: "3,50 €", contiene: ["soja"] },
      { n: "Wontón de salmón", d: "Wontón crujiente, tartar de salmón, queso crema, salsa teriyaki, cebollino", p: "3,95 €", contiene: ["pescado", "leche"], consultar: ["gluten", "soja"] },
      { n: "Alistada de gamba", p: "3,95 €", contiene: ["crustáceos"] },
    ],
  },
  {
    cat: "Entrantes calientes",
    items: [
      { n: "Sopa miso", d: "Tofu, cebolla, pimiento verde y rojo, alga wakame", p: "3,95 €", contiene: ["soja"], consultar: ["pescado"] },
      { n: "Takoyaki", d: "Salsa mayo teriyaki, virutas de bonito", p: "4,50 €", contiene: ["pescado", "huevo"], consultar: ["gluten", "soja", "moluscos"] },
      { n: "Croqueta", p: "4,50 €", consultar: ["huevo", "gluten", "leche"] },
      { n: "Alita original", d: "Alita, salsa mayonesa", p: "3,95 €", contiene: ["huevo"] },
      { n: "Alita picante", d: "Alita picante, mayonesa japonesa", p: "4,20 €", contiene: ["huevo"] },
      { n: "Alita miel y mostaza", d: "Alita, salsa de miel y mostaza", p: "4,20 €", contiene: ["mostaza"] },
      { n: "Rollo primavera (3 ud)", d: "Repollo, guisantes, zanahoria, fideos, cebolla, soja, aceite de sésamo", p: "3,90 €", contiene: ["soja", "sésamo"], consultar: ["gluten"] },
      { n: "Langostino tempura", d: "Langostino en tempura, salsa chile dulce", p: "4,50 €", contiene: ["crustáceos"], consultar: ["gluten"] },
      { n: "Pollo karaage", d: "Pollo marinado y rebozado, salsa chile dulce", p: "4,50 €", consultar: ["gluten", "soja"] },
      { n: "Torrezno con mango", d: "Torrezno, mango, salsa de mango", p: "4,50 €" },
      { n: "Pollo al limón", d: "Pollo, salsa de limón", p: "4,80 €", contiene: ["almendra"], consultar: ["gluten"] },
      { n: "Costilla de maíz", d: "Maíz horneado, sal, aceite", p: "3,90 €" },
      { n: "Brocheta de pollo teriyaki", p: "3,90 €", consultar: ["gluten", "soja"] },
    ],
  },
  {
    cat: "Baos y dim sum",
    items: [
      { n: "Bao de chorizo criollo", d: "Chorizo criollo a la brasa, pepino encurtido, mézclum, mayo chimichurri", p: "4,50 €", contiene: ["huevo"], consultar: ["gluten"] },
      { n: "Bao pulled pork", d: "Pulled pork, mézclum, pepino encurtido, spicy mayo", p: "3,90 €", contiene: ["huevo"], consultar: ["gluten"] },
      { n: "Bao de langostino", d: "Langostino, lechuga, mézclum, salsa mayo trufa", p: "3,90 €", contiene: ["crustáceos", "huevo"], consultar: ["gluten"] },
      { n: "Bao de pollo", d: "Contramuslo a la brasa, lechuga, mézclum, mayo japonesa", p: "3,90 €", contiene: ["huevo"], consultar: ["gluten"] },
      { n: "Xiaolong bao", d: "Carne de cerdo", p: "3,50 €", consultar: ["gluten"] },
      { n: "Shumai de cerdo", p: "3,50 €", consultar: ["gluten"] },
      { n: "Gyoza al vapor", d: "Carne de pollo", p: "3,50 €", consultar: ["gluten"] },
      { n: "Gyoza frita", d: "Carne de pollo, salsa pesto", p: "3,50 €", consultar: ["gluten", "leche", "frutos de cáscara"] },
    ],
  },
  {
    cat: "Salteados",
    items: [
      { n: "Arroz frito", d: "Arroz, maíz, guisantes, zanahoria, huevo", p: "5,90 €", contiene: ["gluten", "huevo"], consultar: ["soja"] },
      { n: "Tallarines fritos", d: "Fideos, zanahoria, brotes de soja, cebolla, bok choy, huevo", p: "5,90 €", contiene: ["soja", "gluten", "huevo"] },
      { n: "Champiñón con salsa miso", p: "4,50 €", consultar: ["soja"] },
    ],
  },
  {
    cat: "A la brasa",
    items: [
      { n: "Secreto ibérico", d: "Secreto ibérico a la parrilla, patata frita", p: "5,90 €" },
      { n: "Entrecot", d: "Entrecot a la parrilla, patata frita", p: "6,50 €" },
      { n: "Costilla de cerdo", d: "Costilla de cerdo, patata frita", p: "4,50 €" },
      { n: "Contramuslo de pollo", d: "Pollo a la parrilla, patata frita", p: "4,20 €" },
      { n: "Chorizo criollo", d: "Chorizo criollo a la parrilla, patata frita", p: "4,90 €" },
      { n: "Churrasco", p: "4,50 €" },
      { n: "Gamba al ajillo", d: "Gamba a la parrilla, salsa mery (ajo, perejil, guindilla, aceite)", p: "5,90 €", contiene: ["crustáceos"] },
      { n: "Almeja", d: "Almeja a la parrilla, salsa mery", p: "5,50 €", contiene: ["moluscos"] },
      { n: "Vieira", d: "Vieira a la parrilla, salsa mery", p: "4,50 €", contiene: ["moluscos"] },
      { n: "Puerro a la brasa", p: "4,50 €" },
      { n: "Piña a la brasa", p: "4,50 €" },
    ],
  },
  {
    cat: "Nigiri",
    items: [
      { n: "Nigiri salmón", p: "3,50 €", contiene: ["pescado"] },
      { n: "Nigiri salmón flameado", d: "Salmón flameado, teriyaki, cebollino", p: "3,90 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Nigiri salmón cheese flameado", d: "Salmón flameado, queso mascarpone, teriyaki, tobiko", p: "3,90 €", contiene: ["pescado", "leche"], consultar: ["gluten", "soja"] },
      { n: "Nigiri atún", p: "3,90 €", contiene: ["pescado"] },
      { n: "Nigiri atún flameado", d: "Atún flameado, teriyaki, cebollino", p: "3,90 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Nigiri atún cheese", d: "Atún flameado, salsa de mascarpone, salsa de azafrán, tobiko", p: "3,90 €", contiene: ["pescado", "leche"] },
      { n: "Nigiri anguila", d: "Anguila flameada, teriyaki, sésamo", p: "3,90 €", contiene: ["pescado", "sésamo"], consultar: ["gluten", "soja"] },
      { n: "Nigiri ebi", d: "Ebi, queso, teriyaki, kataifi", p: "3,90 €", contiene: ["crustáceos", "leche"], consultar: ["gluten", "soja"] },
    ],
  },
  {
    cat: "Maki",
    items: [
      { n: "Maki salmón", p: "3,90 €", contiene: ["pescado"] },
      { n: "Maki atún", p: "3,90 €", contiene: ["pescado"] },
      { n: "Maki aguacate", p: "3,50 €" },
      { n: "Maki pepino", p: "3,50 €" },
      { n: "Maki tempura salmón", d: "Salmón cocido, tartar de salmón, teriyaki, kataifi", p: "4,90 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Maki tempura fresa", d: "Salmón cocido, queso, fresa, salsa de fresa", p: "4,90 €", contiene: ["pescado", "leche"], consultar: ["gluten"] },
      { n: "Maki tempura mango", d: "Salmón cocido, queso, mango, salsa de mango", p: "4,90 €", contiene: ["pescado", "leche"], consultar: ["gluten"] },
      { n: "Combo 1", p: "9,50 €" },
      { n: "Combo 2", p: "14,50 €" },
    ],
  },
  {
    cat: "Uramaki",
    items: [
      { n: "Uramaki salmón", d: "Salmón, aguacate, queso, sésamo, teriyaki, cebollino", p: "4,50 €", contiene: ["pescado", "leche", "sésamo", "frutos de cáscara"], consultar: ["gluten", "soja"] },
      { n: "Crazy salmón", d: "Relleno de salmón y aguacate, salmón flameado, teriyaki, kataifi", p: "4,90 €", contiene: ["pescado"], consultar: ["gluten", "soja"] },
      { n: "Spicy salmón", d: "Relleno de salmón y aguacate, tartar de salmón picante, mayonesa, kataifi", p: "4,90 €", contiene: ["pescado", "huevo", "almendra"], consultar: ["gluten"] },
      { n: "Samba salmón", d: "Salmón, aguacate, queso, tobiko, salsa de azafrán", p: "4,90 €", contiene: ["pescado", "leche", "frutos de cáscara"] },
      { n: "Uramaki atún", d: "Relleno de atún y aguacate, queso, sésamo, cebollino", p: "4,90 €", contiene: ["pescado", "leche", "sésamo"] },
      { n: "Spicy tuna", d: "Relleno de atún y aguacate, tartar de salmón picante, mayonesa, kataifi", p: "4,90 €", contiene: ["pescado", "huevo", "almendra"], consultar: ["gluten"] },
      { n: "Foxy surimi", d: "Aguacate, palitos de cangrejo, salmón flameado, mayonesa, teriyaki, kataifi", p: "4,90 €", contiene: ["pescado", "huevo"], consultar: ["gluten", "soja", "crustáceos"] },
      { n: "Dragon roll", d: "Tempura de langostino, queso, aguacate, tobiko, teriyaki", p: "4,90 €", contiene: ["pescado", "crustáceos", "leche"], consultar: ["gluten", "soja"] },
      { n: "Tiger roll", d: "Tempura de langostino, aguacate, salmón, queso, mayo trufa, cebollino", p: "4,90 €", contiene: ["pescado", "crustáceos", "leche", "huevo"], consultar: ["gluten"] },
      { n: "Ebi cheese", d: "Ebi tempura, queso brie caramelizado, mascarpone, teriyaki, tobiko", p: "4,90 €", contiene: ["pescado", "crustáceos", "leche"], consultar: ["gluten", "soja"] },
      { n: "Crazy surimi", d: "Palito de cangrejo, aguacate, salmón, mango, ponzu, mayonesa, kataifi", p: "4,50 €", contiene: ["pescado", "huevo"], consultar: ["gluten", "soja", "crustáceos"] },
      { n: "Veggie roll", d: "Pepino, aguacate, queso, teriyaki, kataifi", p: "4,50 €", contiene: ["leche", "almendra", "frutos de cáscara"], consultar: ["gluten", "soja"] },
      { n: "Pollo cheese", d: "Pollo rebozado, aguacate, queso cheddar, kataifi, salsa miel y mostaza", p: "4,50 €", contiene: ["leche", "mostaza"], consultar: ["gluten"] },
      { n: "Love roll", p: "4,90 €" },
    ],
  },
  {
    cat: "Gunkan y temaki",
    items: [
      { n: "Gunkan salmón", d: "Tartar de salmón, cebollino, arroz, alga nori", p: "3,90 €", contiene: ["pescado"] },
      { n: "Gunkan atún", d: "Tartar de atún, cebollino, arroz, alga nori", p: "3,90 €", contiene: ["pescado"] },
      { n: "Gunkan tobiko", d: "Arroz, alga nori, huevas de tobiko", p: "3,90 €", contiene: ["pescado"] },
      { n: "Temaki salmón", d: "Salmón, aguacate, queso, teriyaki, sésamo", p: "3,90 €", contiene: ["pescado", "leche", "sésamo"], consultar: ["huevo", "gluten", "soja"] },
      { n: "Temaki atún", d: "Atún, aguacate, queso, teriyaki, sésamo", p: "3,90 €", contiene: ["pescado", "leche", "sésamo"], consultar: ["gluten", "soja"] },
      { n: "Temaki langostino", d: "Tempura de langostino, aguacate, queso, mayo trufa, sésamo", p: "3,90 €", contiene: ["crustáceos", "leche", "sésamo", "huevo"], consultar: ["gluten"] },
      { n: "Temaki vegano", d: "Pepino, aguacate, salsa de pesto", p: "3,50 €", contiene: ["leche", "frutos de cáscara"] },
    ],
  },
  {
    cat: "Tartar",
    items: [
      { n: "Tartar de salmón", d: "Arroz, aguacate, salmón, ponzu, teriyaki, sésamo", p: "4,50 €", contiene: ["pescado", "sésamo"], consultar: ["gluten", "soja"] },
      { n: "Tartar de atún", d: "Arroz, aguacate, atún, ponzu, teriyaki, sésamo", p: "4,50 €", contiene: ["pescado", "sésamo"], consultar: ["gluten", "soja"] },
    ],
  },
  {
    cat: "Postres",
    items: [
      { n: "Mochi (fresa o té matcha · 2 u)", p: "3,95 €", consultar: ["huevo", "leche", "frutos de cáscara"] },
      { n: "Coulant de chocolate", p: "4,95 €", consultar: ["huevo", "gluten", "leche", "frutos de cáscara"] },
      { n: "Helado de vainilla", p: "2,00 €", consultar: ["huevo", "leche"] },
    ],
  },
  {
    cat: "Refrescos",
    items: [
      { n: "Agua", p: "1,90 €" },
      { n: "Agua con gas", p: "2,95 €" },
      { n: "Coca-Cola", p: "2,95 €" },
      { n: "Coca-Cola Zero", p: "2,95 €" },
      { n: "Fanta Limón", p: "2,95 €" },
      { n: "Aquarius Limón", p: "2,90 €" },
      { n: "Aquarius Naranja", p: "2,95 €" },
      { n: "Fuze Tea", p: "2,95 €" },
      { n: "Fuze Tea Maracuyá", p: "2,95 €" },
    ],
  },
  {
    cat: "Cervezas",
    items: [
      { n: "Amstel", p: "2,90 €", consultar: ["gluten"] },
      { n: "Cerveza con limón", p: "2,95 €", consultar: ["gluten"] },
      { n: "Kirin Ichiban", p: "3,50 €", consultar: ["gluten"] },
    ],
  },
  {
    cat: "Vinos y licores",
    items: [
      { n: "Copa de vino tinto", p: "2,80 €", consultar: ["sulfitos"] },
      { n: "Copa de vino blanco", p: "2,80 €", consultar: ["sulfitos"] },
      { n: "Botella vino tinto", p: "7,50 €", consultar: ["sulfitos"] },
      { n: "Botella vino blanco", p: "7,50 €", consultar: ["sulfitos"] },
      { n: "Ramón Bilbao tinto", p: "16,80 €", consultar: ["sulfitos"] },
      { n: "Ramón Bilbao blanco", p: "16,80 €", consultar: ["sulfitos"] },
      { n: "Sanz blanco", p: "15,80 €", consultar: ["sulfitos"] },
      { n: "Pago de los Capellanes", p: "44 €", consultar: ["sulfitos"] },
      { n: "Chupito Beefeater", p: "2,50 €" },
      { n: "Chupito Red Label", p: "2,50 €" },
      { n: "Chupito whisky escocés", p: "2,50 €" },
    ],
  },
  {
    cat: "Cafés",
    items: [
      { n: "Café solo", p: "1,70 €" },
      { n: "Cortado", p: "1,90 €", contiene: ["leche"] },
      { n: "Café con leche", p: "2,20 €", contiene: ["leche"] },
      { n: "Bombón", p: "1,90 €", contiene: ["leche"] },
      { n: "Capuchino", p: "2,20 €", contiene: ["leche"] },
      { n: "Café solo descafeinado", p: "1,70 €" },
      { n: "Cortado descafeinado", p: "1,90 €", contiene: ["leche"] },
      { n: "Café con leche descafeinado", p: "2,20 €", contiene: ["leche"] },
      { n: "Bombón descafeinado", p: "1,90 €", contiene: ["leche"] },
    ],
  },
];

export default function ReservasPage() {
  return <><Booking /><GoogleTagManager /></>;
}

function Booking() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [step, setStep] = useState<Step>("inicio");
  const [personas, setPersonas] = useState(0);
  const [fecha, setFecha] = useState("");
  const [servicio, setServicio] = useState<Servicio | null>(null);
  const [hora, setHora] = useState("");
  const [hasta, setHasta] = useState(""); // hora límite si la mesa tiene otra reserva después
  const dinnerEnd = hasta || (personas === 2 ? (hora === "19:00" ? "20:30" : "20:45") : "21:30");
  const dinnerLength = hasta ? (hasta === "15:00" ? "2 h" : hasta === "21:30" ? "1 h 30 min" : "1 h 45 min") : personas === 2 ? (hora === "19:00" ? "1 h 30 min" : "1 h 15 min") : "2 h";
  const [acceptedTime,setAcceptedTime] = useState(false);
  const limitedDinner = Boolean(hasta) || (fecha === "2026-12-24" && servicio === "cena");
  const [slots, setSlots] = useState<{ hora: string; disponible: boolean; hasta?: string; servicio: Servicio }[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");
  const [notas, setNotas] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [survey, setSurvey] = useState("");
  const [reservaId, setReservaId] = useState("");
  const [mesasAsignadas, setMesasAsignadas] = useState<number[]>([]);
  const [emailSent, setEmailSent] = useState(false);
  const [error, setError] = useState("");
  const [cartaAbierta, setCartaAbierta] = useState<string | null>(null);

  // Lista de espera cuando no hay disponibilidad (estilo CoverManager)
  const [esperaForm, setEsperaForm] = useState(false);
  const [esperaEnviando, setEsperaEnviando] = useState(false);
  const [esperaOk, setEsperaOk] = useState(false);
  const [esperaError, setEsperaError] = useState("");

  async function apuntarseEspera() {
    if (!servicio) {
      setEsperaError("Elige comida o cena.");
      return;
    }
    if (!nombre.trim() || !telefono.trim()) {
      setEsperaError("Necesitamos tu nombre y teléfono para avisarte.");
      return;
    }
    setEsperaEnviando(true);
    setEsperaError("");
    try {
      const res = await fetch("/api/reservas/lista-espera", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha,
          servicio,
          nombre: nombre.trim(),
          telefono: telefono.trim(),
          personas,
          notas: notas.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo apuntar a la lista de espera");
      setEsperaOk(true);
    } catch (err) {
      setEsperaError(err instanceof Error ? err.message : "No se pudo apuntar a la lista de espera");
    } finally {
      setEsperaEnviando(false);
    }
  }

  useEffect(() => {
    fetch("/api/reservas/config", { cache: "no-store" })
      .then((r) => r.json())
      .then(setConfig)
      .catch(() => null);
  }, []);

  const TELEFONO = config?.telefono?.replace(/\s/g, "") || FALLBACK_TEL;
  const WHATSAPP = config?.whatsapp?.replace(/\s/g, "") || FALLBACK_TEL;
  const MAX_DIAS = 30; // se puede reservar hasta un mes antes

  const comidaInicio = hhmm(config?.comida_inicio) || "13:00";
  const comidaFin = "15:30";
  const cenaInicio = "19:00";
  const cenaFin = hhmm(config?.cena_fin) || "22:15";
  const horarioComida = `${comidaInicio} – ${comidaFin}`;
  const horarioCena = `${cenaInicio} – ${cenaFin}`;

  // Genera los días válidos (hoy + 30) para el selector visual, filtrados por días de apertura
  // Se calcula solo en el navegador y con la fecha de Madrid: si se calcula en el servidor
  // (UTC) cerca de medianoche saldría el día anterior.
  const [diasValidos, setDiasValidos] = useState<{ valor: string; etiqueta: string; arriba: string; num: number; mes: string }[]>([]);
  useEffect(() => { setDiasValidos((() => {
    const lista: { valor: string; etiqueta: string; arriba: string; num: number; mes: string }[] = [];
    const MESES_ES = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
    const DIAS_ES = ["domingo","lunes","martes","miércoles","jueves","viernes","sábado"];

    // Lee días de apertura desde localStorage (sin importar el módulo para evitar SSR issues)
    let diasAbiertos: number[] = [0,1,2,3,4,5,6];
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem("karuma_horario_v1") : null;
      if (raw) diasAbiertos = (JSON.parse(raw) as { diasAbiertos: number[] }).diasAbiertos;
    } catch { /* usa default */ }

    for (let i = 0; i <= MAX_DIAS; i++) {
      const hoyMadrid = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());
      const d = new Date(`${hoyMadrid}T12:00:00`); d.setDate(d.getDate() + i);
      if (!diasAbiertos.includes(d.getDay())) continue; // día cerrado, omitir
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      const valor = `${yyyy}-${mm}-${dd}`;
      const etiqueta = i === 0
        ? `Hoy, ${d.getDate()} de ${MESES_ES[d.getMonth()]}`
        : i === 1
        ? `Mañana, ${d.getDate()} de ${MESES_ES[d.getMonth()]}`
        : `${DIAS_ES[d.getDay()].charAt(0).toUpperCase() + DIAS_ES[d.getDay()].slice(1)}, ${d.getDate()} de ${MESES_ES[d.getMonth()]}`;
      const DIAS_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
      const arriba = i === 0 ? "Hoy" : i === 1 ? "Mañana" : DIAS_CORTO[d.getDay()];
      lista.push({ valor, etiqueta, arriba, num: d.getDate(), mes: MESES_ES[d.getMonth()].slice(0, 3) });
    }
    return lista;
  })()); }, []);

  // Carga las horas de comida y de cena a la vez: el cliente elige directamente la hora.
  async function cargarSlots(f: string, p: number) {
    setLoadingSlots(true);
    setSlots([]);
    setEsperaForm(false);
    setEsperaOk(false);
    setEsperaError("");
    try {
      const partes = await Promise.all((["comida", "cena"] as Servicio[]).map(async (s) => {
        const res = await fetch(`/api/reservas/disponibilidad?fecha=${f}&servicio=${s}&personas=${p}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        return ((data.slots ?? []) as { hora: string; disponible: boolean; hasta?: string }[]).map((x) => ({ ...x, servicio: s }));
      }));
      setSlots(partes.flat());
    } catch {
      setSlots([]);
    } finally {
      setLoadingSlots(false);
    }
  }

  async function confirmarReserva() {
    if (!telefono.trim()) {
      setError("El teléfono es obligatorio");
      return;
    }
    if (!email.trim()) {
      setError("El email es obligatorio para enviar la confirmación");
      return;
    }
    if (!EMAIL_RE.test(email.trim())) {
      setError("Introduce un email válido");
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const res = await fetch("/api/reservas/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acceptedTime, acceptedEnd: hasta || undefined, nombre, telefono, email: email.trim(), personas, fecha, hora, servicio, notas, bookingSource: bookingOrigin(), bookingDetail: bookingDetail(), origen: "online" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error al reservar");
      setSurvey(data.survey || "");
      setReservaId(data.reservaId);
      setMesasAsignadas(data.mesaIds ?? []);
      setEmailSent(Boolean(data.emailSent));
      setStep("confirmado");
      confirmed(data);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error al reservar");
    } finally {
      setEnviando(false);
    }
  }

  function reiniciar() {
    setStep("inicio");
    setPersonas(0);
    setFecha("");
    setServicio(null);
    setHora("");
    setNombre("");
    setTelefono("");
    setEmail("");
    setNotas("");
    setReservaId("");
    setMesasAsignadas([]);
    setEmailSent(false);
    setError("");
  }

  const slotsVisibles = slots.filter((s) => s.disponible);
  const hayAlgunSlot = slotsVisibles.length > 0;

  const formatFecha = (f: string) => {
    if (!f) return "";
    const [y, m, d] = f.split("-");
    return `${d}/${m}/${y}`;
  };

  // ───────────────────────── PANTALLA DE CONFIRMACIÓN ─────────────────────────
  if (step === "confirmado") {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-[#f6f3ec] px-6 py-12">
        <div className="w-full max-w-sm text-center">
          <Sello char="済" className="mx-auto" big />
          <p className="mt-5 text-sm tracking-[0.3em] text-stone-400" style={{ fontFamily: KANJI }}>
            ご予約ありがとうございます
          </p>
          <h1 className="mt-2 text-2xl font-semibold text-stone-900" style={{ fontFamily: SERIF }}>
            Reserva confirmada
          </h1>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-stone-500">
            {emailSent
              ? `Hemos enviado la confirmación a ${email}`
              : "Guarda esta pantalla como confirmación de tu reserva."}
          </p>

          <div className="mt-7 border-y border-[#e2dac9] py-2 text-left text-sm">
            <Fila etiqueta="Fecha" valor={formatFecha(fecha)} />
            <Fila etiqueta="Hora" valor={hora} />
            <Fila etiqueta="Personas" valor={String(personas)} />
            <Fila etiqueta="Servicio" valor={servicio === "comida" ? "Comida" : "Cena"} />
            <Fila etiqueta="Precio buffet" valor={`${precioBuffet(fecha, hora)} / persona`} />
            <Fila etiqueta="Nombre" valor={nombre} />
            <Fila etiqueta="Email" valor={email} />
            {mesasAsignadas.length > 0 && <Fila etiqueta="Mesa" valor={mesasAsignadas.join(", ")} />}
            {reservaId && <Fila etiqueta="Nº reserva" valor={reservaId.slice(0, 8).toUpperCase()} />}
          </div>

          {survey && <Discovery token={survey} />}
          <p className="mt-6 font-semibold text-stone-900">Karuma Sushi &amp; Grill</p>
          <p className="mt-0.5 text-sm text-stone-500">{DIRECCION}</p>
          <div className="mt-4 flex justify-center gap-2">
            <a
              href={MAPS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-[#f6f3ec] hover:bg-stone-800"
            >
              <MapPin className="h-3.5 w-3.5" /> Google Maps
            </a>
            <a
              href={DIRECTIONS_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 px-4 py-2 text-xs font-medium text-stone-700 hover:border-stone-900"
            >
              <Navigation className="h-3.5 w-3.5" /> Cómo llegar
            </a>
          </div>

          <button
            onClick={reiniciar}
            className="mt-8 text-sm text-stone-400 underline-offset-4 hover:text-stone-700 hover:underline"
          >
            Hacer otra reserva
          </button>
        </div>
      </div>
    );
  }

  // ───────────────────────────── LANDING / PORTADA ─────────────────────────────
  if (step === "inicio") {
    return (
      <div className="min-h-[100dvh] bg-[#f6f3ec] text-stone-900">
        {/* HERO */}
        <header className="relative overflow-hidden">
          {/* Kanji marca de agua */}
          <span
            aria-hidden
            className="pointer-events-none absolute -right-6 -top-10 select-none text-[14rem] leading-none text-stone-900/[0.035]"
            style={{ fontFamily: KANJI }}
          >
            鮨
          </span>

          <div className="relative mx-auto max-w-md px-6 pb-12 pt-16 text-center">
            <Sello char="旬" className="mx-auto" />
            <h1
              className="mt-6 text-[2.4rem] font-medium leading-none tracking-[0.22em] text-stone-900"
              style={{ fontFamily: WORDMARK }}
            >
              KARUMA
            </h1>
            <div className="mx-auto mt-4 h-px w-10 bg-karuma-700" />
            <p className="mt-4 text-[0.7rem] font-semibold uppercase tracking-[0.42em] text-stone-500">
              Sushi · Grill
            </p>
            <p className="mx-auto mt-4 max-w-xs text-[0.95rem] leading-relaxed text-stone-600">
              Cocina japonesa, brasa y buffet libre en el corazón de Valencia.
            </p>
            <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-stone-500">
              <MapPin className="h-3.5 w-3.5 text-karuma-700" /> {DIRECCION}
            </p>
            <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-karuma-700/30 bg-karuma-50/70 px-3 py-1 text-xs font-semibold text-karuma-700">
              <Clock className="h-3.5 w-3.5" /> Todos los días · 13:00–17:00 · 19:00–23:30 (V y S hasta 00:00)
            </p>
          </div>
        </header>

        <main className="mx-auto max-w-md px-6">
          {/* RESERVA */}
          <section className="border-t border-[#e2dac9] pt-10">
            <Kicker jp="ご予約" es="Reserva" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              Reserva tu mesa
            </h2>
            <p className="mb-6 mt-1 text-sm text-stone-500">
              En menos de un minuto · hasta {MAX_ONLINE_PARTY_SIZE} personas online
            </p>

            <Pasos actual="fecha" fecha="" personas={0} hora="" />
            <Calendario
              validos={new Set(diasValidos.map((d) => d.valor))}
              seleccion={fecha}
              onPick={(valor) => { setFecha(valor); setHora(""); setServicio(null); setError(""); setStep("personas"); }}
            />

            <div className="mt-5 rounded-xl border border-[#e2dac9] bg-white/40 p-4">
              <p className="text-sm text-stone-600">
                ¿Sois más de {MAX_ONLINE_PARTY_SIZE}? Para grupos grandes, llámanos o escríbenos por WhatsApp.
              </p>
              <div className="mt-3 flex gap-2">
                <a
                  href={`tel:${TELEFONO}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-3 py-2.5 text-sm font-medium text-[#f6f3ec] hover:bg-stone-800"
                >
                  <Phone className="h-4 w-4" /> Llamar
                </a>
                <a
                  href={`https://wa.me/${WHATSAPP.replace(/\D/g, "")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-300 px-3 py-2.5 text-sm font-medium text-stone-700 hover:border-stone-900"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
              </div>
            </div>
          </section>

          {/* HORARIO Y PRECIOS — destacado */}
          <section className="mt-14 border-t border-[#e2dac9] pt-10">
            <Kicker jp="営業時間" es="Horario" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              Horario y precios
            </h2>

            <div className="mt-5 overflow-hidden rounded-2xl border-2 border-karuma-700/30 bg-karuma-50/60">
              <div className="border-b border-karuma-700/15 px-5 py-5 text-center">
                <p className="inline-flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.28em] text-karuma-700">
                  <Clock className="h-3.5 w-3.5" /> Abierto todos los días
                </p>
                <p className="mt-2 text-[1.9rem] font-semibold leading-none text-stone-900" style={{ fontFamily: SERIF }}>
                  13:00 – 17:00
                </p>
                <p className="mt-1 text-[1.9rem] font-semibold leading-none text-stone-900" style={{ fontFamily: SERIF }}>
                  19:00 – 23:30
                </p>
                <p className="mt-2 text-sm font-medium text-stone-700">Viernes y sábado hasta las 00:00</p>
                <p className="mt-2 text-xs text-stone-500">Última reserva de comida: 15:30</p>
              </div>
              <div className="px-5 py-1">
                {[
                  { t: "Mediodía", sub: "Lunes a viernes · 13:00 – 17:00", precio: "19,90 €" },
                  { t: "Noche", sub: "Lunes a jueves · 19:00 – 23:30", precio: "24,90 €" },
                  { t: "Fin de semana y festivos", sub: "Viernes noche, sábado, domingo y festivos", precio: "26,50 €" },
                  { t: "Nochebuena 2026", sub: "Mediodía del 24 de dic.", precio: "19,90 €" },
                  { t: "Nochevieja 2026", sub: "Mediodía del 31 de dic.", precio: "24,90 €" },
                  { t: "Navidad y Año Nuevo", sub: "Noche del 24 y 31 de dic. · 25 de dic. y 1 de ene. todo el día", precio: "29,90 €" },
                  { t: "Niños", sub: "Menú infantil", precio: "12,50 €" },
                ].map((p) => (
                  <div key={p.t} className="flex items-start justify-between gap-4 border-t border-karuma-700/15 py-3.5 first:border-t-0">
                    <div className="min-w-0">
                      <p className="text-[0.95rem] font-semibold text-stone-900">{p.t}</p>
                      {p.sub && <p className="mt-0.5 text-xs text-stone-500">{p.sub}</p>}
                    </div>
                    <span className="shrink-0 text-base font-semibold text-karuma-700" style={{ fontFamily: SERIF }}>
                      {p.precio}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-stone-400">Buffet libre · bebidas no incluidas.</p>
          </section>

          {/* SOBRE NOSOTROS */}
          <section className="mt-14 border-t border-[#e2dac9] pt-10">
            <Kicker jp="こだわり" es="Sobre Karuma" />
            <h2 className="mt-3 text-2xl font-semibold leading-snug tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              El sabor de Japón, hecho al momento
            </h2>
            <p className="mt-4 text-[0.95rem] leading-relaxed text-stone-600">
              En Karuma reunimos lo mejor de la cocina japonesa: sushi fresco preparado al momento, carnes y
              pescados a la brasa y un buffet libre para disfrutar sin límites. Un espacio sereno en el centro de
              Valencia donde cada plato se cuida al detalle.
            </p>

            <div className="mt-7">
              {[
                { jp: "鮨", t: "Sushi fresco", d: "Elaborado al momento" },
                { jp: "炭火", t: "A la brasa", d: "Carnes y pescados" },
                { jp: "食べ放題", t: "Buffet libre", d: "Sin límites" },
              ].map((f) => (
                <div key={f.t} className="flex items-center gap-4 border-t border-[#e8e1d2] py-4 first:border-t-0">
                  <span
                    className="w-9 shrink-0 text-center text-lg text-karuma-700/80"
                    style={{ fontFamily: KANJI }}
                    aria-hidden
                  >
                    {f.jp}
                  </span>
                  <div>
                    <p className="text-base font-semibold text-stone-900">{f.t}</p>
                    <p className="text-sm text-stone-500">{f.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* CARTA COMPLETA */}
          <section className="mt-14 border-t border-[#e2dac9] pt-10">
            <Kicker jp="お品書き" es="Carta" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              Nuestra carta
            </h2>
            <p className="mb-5 mt-1 text-sm text-stone-500">Toca una categoría para ver los platos</p>

            <AllergyNotice />
            <div className="overflow-hidden rounded-2xl border border-[#ddd4c1] bg-white/50">
              {CARTA.map((c, idx) => {
                const abierta = cartaAbierta === c.cat;
                return (
                  <div key={c.cat} className={idx > 0 ? "border-t border-[#e8e1d2]" : ""}>
                    <button
                      onClick={() => setCartaAbierta(abierta ? null : c.cat)}
                      className="flex w-full items-center justify-between px-4 py-3.5 text-left"
                      aria-expanded={abierta}
                    >
                      <span className="text-[0.95rem] font-semibold text-stone-900">{c.cat}</span>
                      <span className="flex items-center gap-2">
                        <span className="text-xs text-stone-400">{c.items.length}</span>
                        <ChevronDown className={`h-4 w-4 text-stone-400 transition-transform ${abierta ? "rotate-180" : ""}`} />
                      </span>
                    </button>
                    {abierta && (
                      <div className="px-4 pb-2">
                        {c.items.map((it, i) => (
                          <div key={`${c.cat}-${i}`} className="flex items-start justify-between gap-4 border-t border-[#efe9dc] py-3 first:border-t-0">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-stone-900">{it.n}</p>
                              {it.d && <p className="mt-0.5 text-xs leading-snug text-stone-400">{it.d}</p>}<MenuAllergens info={it} />
                            </div>
                            <span className="shrink-0 text-sm font-semibold text-karuma-700" style={{ fontFamily: SERIF }}>{it.p}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-stone-400">Carta orientativa · pueden existir variaciones. Las bebidas no están incluidas en el buffet.</p>
          </section>

          {/* UBICACIÓN + GOOGLE MAPS */}
          <section className="mt-14 border-t border-[#e2dac9] pt-10">
            <Kicker jp="アクセス" es="Cómo llegar" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              Dónde estamos
            </h2>

            <div className="mt-5 rounded-2xl border border-[#ddd4c1] bg-white/60 p-6 text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-karuma-50 text-karuma-700">
                <MapPin className="h-6 w-6" />
              </span>
              <p className="mt-3 font-semibold text-stone-900">Karuma Sushi &amp; Grill</p>
              <p className="mt-0.5 text-sm text-stone-500">C/ de Roger de Llòria, 2</p>
              <p className="text-sm text-stone-500">46002 València · Ciutat Vella</p>

              <div className="mt-5 flex flex-col gap-2.5">
                <a
                  href={MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl bg-stone-900 py-3.5 text-sm font-semibold text-[#f6f3ec] hover:bg-stone-800"
                >
                  <MapPin className="h-4 w-4" /> Abrir en Google Maps
                </a>
                <a
                  href={DIRECTIONS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-xl border border-stone-300 py-3.5 text-sm font-semibold text-stone-800 hover:border-stone-900"
                >
                  <Navigation className="h-4 w-4" /> Cómo llegar
                </a>
              </div>
            </div>
          </section>

          {/* CONTACTO / REDES */}
          <section className="mt-14 border-t border-[#e2dac9] pt-8">
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-sm text-stone-600">
              <a href={`tel:${TELEFONO}`} className="hover:text-karuma-700">Teléfono</a>
              <span className="text-stone-300">·</span>
              <a
                href={`https://wa.me/${WHATSAPP.replace(/\D/g, "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-karuma-700"
              >
                WhatsApp
              </a>
              <span className="text-stone-300">·</span>
              <a
                href="https://www.instagram.com/karuma.valencia"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-karuma-700"
              >
                Instagram
              </a>
              <span className="text-stone-300">·</span>
              <a
                href="https://www.tiktok.com/@karuma.valencia"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-karuma-700"
              >
                TikTok
              </a>
            </div>
          </section>

          {/* PIE */}
          <footer className="mt-12 border-t border-[#e2dac9] py-9 text-center">
            <p className="text-lg font-medium tracking-[0.2em] text-stone-900" style={{ fontFamily: WORDMARK }}>
              KARUMA
            </p>
            <p className="mt-1 text-xs text-stone-400">{DIRECCION}</p>
            <p className="mt-3 text-[11px] text-stone-300">© {new Date().getFullYear()} Karuma Sushi &amp; Grill</p>
            <a href="/privacidad" className="mt-3 inline-block text-xs text-stone-600 underline">Privacidad y cookies</a>
          </footer>
        </main>
      </div>
    );
  }

  // ───────────────────── FLUJO DE RESERVA (pasos intermedios) ─────────────────────

  return (
    <div className="min-h-[100dvh] bg-[#f6f3ec] text-stone-900">
      {/* Header compacto */}
      <header className="px-4 pt-6 text-center">
        <button onClick={reiniciar} className="text-lg font-medium tracking-[0.2em] text-stone-900" style={{ fontFamily: WORDMARK }}>
          KARUMA
        </button>
        <div className="mx-auto mt-4 max-w-md px-2">
          <Pasos
            actual={step === "personas" ? "personas" : "hora"}
            fecha={fecha}
            personas={personas}
            hora={step === "datos" ? hora : ""}
            onIr={(p) => { if (p === "fecha") setStep("inicio"); else if (p === "personas") setStep("personas"); else if (personas) setStep("hora"); }}
          />
        </div>
      </header>

      <main className="mx-auto max-w-md px-6 py-9">
        {/* PASO 2: personas */}
        {step === "personas" && (
          <section>
            <BotonVolver onClick={() => setStep("inicio")} />
            <Kicker jp="人数" es="Personas" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              ¿Cuántos sois?
            </h2>
            <p className="mb-6 mt-1 text-sm text-stone-500">{diasValidos.find((d) => d.valor === fecha)?.etiqueta ?? formatFecha(fecha)}</p>
            <div className="grid grid-cols-4 gap-2">
              {Array.from(
                { length: MAX_ONLINE_PARTY_SIZE - MIN_ONLINE_PARTY_SIZE + 1 },
                (_, index) => MIN_ONLINE_PARTY_SIZE + index,
              ).map((n) => (
                <button
                  key={n}
                  onClick={() => {
                    setPersonas(n);
                    setHora("");
                    setServicio(null);
                    void cargarSlots(fecha, n);
                    setStep("hora");
                  }}
                  className={`group flex aspect-square flex-col items-center justify-center rounded-lg border transition-colors hover:border-karuma-700 hover:bg-white ${personas === n ? "border-karuma-700 bg-white" : "border-[#ddd4c1] bg-white/60"}`}
                >
                  <span className="text-3xl text-stone-900 transition-colors group-hover:text-karuma-700" style={{ fontFamily: SERIF }}>{n}</span>
                  <span className="mt-1 text-[10px] uppercase tracking-wider text-stone-400">{n === 1 ? "persona" : "personas"}</span>
                </button>
              ))}
            </div>
            <p className="mt-5 text-sm text-stone-500">
              ¿Sois más de {MAX_ONLINE_PARTY_SIZE}? <a href={`tel:${TELEFONO}`} className="font-semibold text-karuma-700 underline">Llámanos</a> o escríbenos por <a href={`https://wa.me/${WHATSAPP.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-karuma-700 underline">WhatsApp</a>.
            </p>
          </section>
        )}

        {/* PASO 4: hora */}
        {step === "hora" && (
          <section>
            <BotonVolver onClick={() => setStep("personas")} />
            <Kicker jp="お時間" es="Hora" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              ¿A qué hora?
            </h2>
            <p className="mb-6 mt-1 text-sm text-stone-500">
              {diasValidos.find((d) => d.valor === fecha)?.etiqueta ?? formatFecha(fecha)} · {personas} {personas === 1 ? "persona" : "personas"}
            </p>
            {loadingSlots ? (
              <div className="py-12 text-center">
                <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-stone-200 border-t-karuma-700" />
                <p className="mt-3 text-sm text-stone-500">Comprobando disponibilidad…</p>
              </div>
            ) : !hayAlgunSlot ? (
              <div className="border-y border-[#e2dac9] py-10 text-center">
                {esperaOk ? (
                  <>
                    <p className="text-base font-semibold text-stone-700">Estás en la lista de espera</p>
                    <p className="mx-auto mt-2 max-w-xs text-sm text-stone-500">
                      Si queda una mesa libre para {personas} {personas === 1 ? "persona" : "personas"} te
                      llamaremos o escribiremos por WhatsApp al {telefono}.
                    </p>
                  </>
                ) : esperaForm ? (
                  <div className="mx-auto max-w-xs text-left">
                    <p className="text-center text-base font-semibold text-stone-700">Lista de espera</p>
                    <p className="mt-1 text-center text-sm text-stone-500">
                      Déjanos tu contacto y te avisamos si queda mesa libre.
                    </p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {(["comida", "cena"] as Servicio[]).map((sv) => (
                        <button key={sv} type="button" onClick={() => setServicio(sv)}
                          className={`rounded-lg border py-2 text-sm font-semibold ${servicio === sv ? "border-karuma-700 bg-karuma-700 text-[#f6f3ec]" : "border-stone-300 text-stone-700"}`}>
                          {sv === "comida" ? "Comida" : "Cena"}
                        </button>
                      ))}
                    </div>
                    <div className="mt-5 space-y-4">
                      <input
                        type="text"
                        value={nombre}
                        onChange={(e) => setNombre(e.target.value)}
                        placeholder="Tu nombre *"
                        className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-400 focus:border-karuma-700 focus:outline-none"
                      />
                      <input
                        type="tel"
                        value={telefono}
                        onChange={(e) => setTelefono(e.target.value)}
                        placeholder="Teléfono / WhatsApp *"
                        className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-400 focus:border-karuma-700 focus:outline-none"
                      />
                    </div>
                    {esperaError && (
                      <p className="mt-3 border-l-2 border-karuma-700 bg-karuma-50 px-3 py-2 text-sm font-medium text-karuma-800">
                        {esperaError}
                      </p>
                    )}
                    <button
                      onClick={() => void apuntarseEspera()}
                      disabled={esperaEnviando}
                      className="mt-5 w-full rounded-xl bg-karuma-700 py-3 text-sm font-semibold text-[#f6f3ec] hover:bg-karuma-800 disabled:opacity-40"
                    >
                      {esperaEnviando ? "Apuntando…" : "Apuntarme"}
                    </button>
                    <button
                      onClick={() => setEsperaForm(false)}
                      className="mt-2 w-full py-2 text-xs text-stone-400 hover:text-stone-600"
                    >
                      Volver
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="text-base font-semibold text-stone-700">No hay disponibilidad</p>
                    <p className="mt-1 text-sm text-stone-500">
                      Elige otro día, contáctanos o apúntate a la lista de espera.
                    </p>
                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      <a
                        href={`tel:${TELEFONO}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-medium text-[#f6f3ec]"
                      >
                        <Phone className="h-4 w-4" /> Llamar
                      </a>
                      <a
                        href={`https://wa.me/${WHATSAPP.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700"
                      >
                        <MessageCircle className="h-4 w-4" /> WhatsApp
                      </a>
                    </div>
                    <button
                      onClick={() => setEsperaForm(true)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-karuma-700 px-4 py-2.5 text-sm font-semibold text-karuma-700 hover:bg-karuma-700 hover:text-[#f6f3ec]"
                    >
                      Lista de espera
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {(["comida", "cena"] as Servicio[]).map((sv) => {
                  const libres = slots.filter((x) => x.servicio === sv && x.disponible);
                  if (!libres.length) return null;
                  return (
                    <div key={sv}>
                      <p className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-stone-700">
                        <span className="text-stone-400" style={{ fontFamily: KANJI }} aria-hidden>{sv === "comida" ? "昼" : "夜"}</span>
                        {sv === "comida" ? "Comida" : "Cena"}
                      </p>
                      {fecha === "2026-12-24" && sv === "cena" && <p className="mb-3 font-semibold">Mesa para {personas} · {libres.map((x) => `${x.hora}–${personas === 2 ? (x.hora === "19:00" ? "20:30" : "20:45") : "21:30"}`).join(" o ")}. La mesa debe quedar libre al terminar el turno.</p>}
                      {libres.filter((x) => x.hasta).map((x) => <p key={x.hora} className="mb-3 font-semibold">Mesa para {personas} · {x.hora}–{x.hasta}. La mesa debe quedar libre a las {x.hasta}. / Table must be free by {x.hasta}.</p>)}
                      <div className="grid grid-cols-3 gap-2.5">
                        {libres.map((x) => (
                          <button
                            key={`${sv}-${x.hora}`}
                            onClick={() => { setAcceptedTime(false); setHasta(x.hasta ?? ""); setServicio(sv); setHora(x.hora); setStep("datos"); }}
                            className={`rounded-xl border py-3.5 text-base font-medium transition-colors ${
                              hora === x.hora && servicio === sv
                                ? "border-karuma-700 bg-karuma-700 text-[#f6f3ec]"
                                : "border-[#ddd4c1] bg-white/60 text-stone-900 hover:border-karuma-700 hover:text-karuma-700"
                            }`}
                            style={{ fontFamily: SERIF }}
                          >
                            {x.hora}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* PASO 5: datos personales */}
        {step === "datos" && (
          <section>
            <BotonVolver onClick={() => setStep("hora")} />
            <Kicker jp="お客様情報" es="Tus datos" />
            <h2 className="mt-3 text-2xl font-semibold tracking-tight text-stone-900" style={{ fontFamily: SERIF }}>
              Casi está
            </h2>
            <p className="mb-7 mt-1 text-sm text-stone-500">Necesitamos tus datos para confirmar</p>

            <div className="space-y-6">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-400">Nombre completo *</label>
                <input
                  type="text"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Tu nombre"
                  className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-300 focus:border-karuma-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-400">Teléfono / WhatsApp *</label>
                <input
                  type="tel"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="+34 600 000 000"
                  className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-300 focus:border-karuma-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-stone-400">Email para confirmación *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  autoComplete="email"
                  className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-300 focus:border-karuma-700 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-stone-400">Notas (opcional)</label>
                <textarea
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Alergias, celebración, silla de bebé…"
                  rows={2}
                  className="w-full border-0 border-b border-stone-300 bg-transparent pb-2 text-base text-stone-900 placeholder-stone-300 focus:border-karuma-700 focus:outline-none"
                />
              </div>
            </div>

            {/* Resumen */}
            <div className="mt-8 border-y border-[#e2dac9] py-2 text-sm">
              <Fila etiqueta="Día y hora" valor={`${formatFecha(fecha)} · ${hora}`} />
              <Fila etiqueta="Personas" valor={String(personas)} />
              <Fila etiqueta="Servicio" valor={servicio === "comida" ? "Comida" : "Cena"} />
              <Fila etiqueta="Precio buffet" valor={`${precioBuffet(fecha, hora)} / persona`} />
            </div>

            {error && (
              <p className="mt-4 border-l-2 border-karuma-700 bg-karuma-50 px-3 py-2 text-sm font-medium text-karuma-800">
                {error}
              </p>
            )}

            {limitedDinner && <label className="mt-4 block rounded-xl bg-amber-100 p-4 font-semibold text-stone-900"><input type="checkbox" checked={acceptedTime} onChange={e=>setAcceptedTime(e.target.checked)} /> Acepto el turno de {hora} a {dinnerEnd} (máximo {dinnerLength}). Dejaremos la mesa libre a las {dinnerEnd}, aunque lleguemos tarde.{hasta && ` / I agree to leave the table by ${hasta}, even if we arrive late.`}</label>}
            <button
              onClick={confirmarReserva}
              disabled={(limitedDinner && !acceptedTime) || !nombre.trim() || !telefono.trim() || !email.trim() || enviando}
              className="mt-7 w-full rounded-xl bg-karuma-700 py-4 text-base font-semibold text-[#f6f3ec] transition-colors hover:bg-karuma-800 disabled:opacity-40"
            >
              {enviando ? "Confirmando…" : "Confirmar reserva"}
            </button>

            <p className="mt-3 text-center text-xs text-stone-400">
              Al confirmar aceptas que usaremos tu teléfono y email para gestionar tu reserva.
            </p>
            <a href="/privacidad" target="_blank" className="mt-1 block text-center text-xs text-stone-600 underline">Privacidad y cookies</a>
          </section>
        )}
      </main>
    </div>
  );
}

// ───────────────────────────── PIEZAS REUTILIZABLES ─────────────────────────────

// Sello hanko (印章): cuadro rojo redondeado con un kanji
function Sello({ char, className = "", big = false }: { char: string; className?: string; big?: boolean }) {
  return (
    <span
      style={{ fontFamily: KANJI }}
      className={`inline-flex items-center justify-center rounded-[10px] bg-karuma-700 text-[#f6f3ec] ring-1 ring-inset ring-white/15 ${
        big ? "h-16 w-16 text-3xl" : "h-11 w-11 text-xl"
      } ${className}`}
      aria-hidden
    >
      {char}
    </span>
  );
}

// Etiqueta de sección: filete rojo + texto en español (primario) + kanji decorativo
function Kicker({ jp, es }: { jp: string; es: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="h-px w-6 bg-karuma-700" />
      <span className="text-xs font-semibold uppercase tracking-[0.28em] text-karuma-700">{es}</span>
      <span className="text-xs text-stone-400" style={{ fontFamily: KANJI }} aria-hidden>{jp}</span>
    </div>
  );
}

// Botón "Volver" minimalista
function BotonVolver({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="mb-7 flex items-center gap-1 text-sm text-stone-400 hover:text-stone-700">
      <ChevronLeft className="h-4 w-4" /> Volver
    </button>
  );
}

// Fila etiqueta/valor para los resúmenes
function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex justify-between gap-3 py-1.5">
      <span className="shrink-0 text-stone-500">{etiqueta}</span>
      <span className="min-w-0 truncate text-right font-medium text-stone-900">{valor}</span>
    </div>
  );
}

// ── Pestañas Fecha · Pers. · Hora (como en las reservas de restaurantes grandes) ──
type PasoId = "fecha" | "personas" | "hora";
function Pasos({ actual, fecha, personas, hora, onIr }: { actual: PasoId; fecha: string; personas: number; hora: string; onIr?: (p: PasoId) => void }) {
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fTxt = fecha ? `${Number(fecha.slice(8))} ${MES[Number(fecha.slice(5, 7)) - 1]}` : "Fecha";
  const items: { id: PasoId; txt: string; Icon: typeof Clock }[] = [
    { id: "fecha", txt: fTxt, Icon: CalendarDays },
    { id: "personas", txt: personas ? `${personas} pers.` : "Pers.", Icon: Users },
    { id: "hora", txt: hora || "Hora", Icon: Clock },
  ];
  return (
    <div className="mb-5 grid grid-cols-3 overflow-hidden rounded-full border border-[#ddd4c1] bg-white/60">
      {items.map(({ id, txt, Icon }, i) => (
        <button
          key={id}
          type="button"
          onClick={() => onIr?.(id)}
          className={`flex items-center justify-center gap-1.5 py-2.5 text-sm font-medium transition-colors ${i > 0 ? "border-l border-[#ddd4c1]" : ""} ${
            actual === id ? "bg-karuma-100 text-karuma-800" : "text-stone-500 hover:text-karuma-700"
          }`}
        >
          <Icon className="h-4 w-4" /> {txt}
        </button>
      ))}
    </div>
  );
}

// ── Calendario mensual: días disponibles en blanco, fin de semana y festivos con esquina roja ──
function Calendario({ validos, seleccion, onPick }: { validos: Set<string>; seleccion: string; onPick: (fecha: string) => void }) {
  const ordenados = [...validos].sort();
  const primero = ordenados[0] ?? new Date().toISOString().slice(0, 10);
  const ultimo = ordenados[ordenados.length - 1] ?? primero;
  const [mes, setMes] = useState(() => (seleccion || primero).slice(0, 7)); // "YYYY-MM"
  useEffect(() => { if (!seleccion && ordenados.length) setMes(primero.slice(0, 7)); }, [primero]); // eslint-disable-line react-hooks/exhaustive-deps
  const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
  const [y, m] = mes.split("-").map(Number);
  const diasMes = new Date(y, m, 0).getDate();
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7; // lunes = 0
  const mover = (n: number) => { const d = new Date(y, m - 1 + n, 1); setMes(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };
  const puedeAtras = mes > primero.slice(0, 7);
  const puedeAdelante = mes < ultimo.slice(0, 7);
  if (!validos.size) return <div className="h-72" aria-busy="true" />;
  const celdas: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: diasMes }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`)];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Mes anterior" disabled={!puedeAtras} onClick={() => mover(-1)}
          className="rounded-lg p-2 text-karuma-700 disabled:text-stone-300"><ChevronLeft className="h-5 w-5" /></button>
        <p className="text-lg font-semibold text-stone-900" style={{ fontFamily: SERIF }}>{MESES[m - 1]} {y}</p>
        <button type="button" aria-label="Mes siguiente" disabled={!puedeAdelante} onClick={() => mover(1)}
          className="rounded-lg border border-karuma-700/40 p-2 text-karuma-700 disabled:border-transparent disabled:text-stone-300"><ChevronRight className="h-5 w-5" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center">
        {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
          <div key={d} className="pb-1 text-[11px] font-semibold uppercase tracking-wide text-stone-400">{d}</div>
        ))}
        {celdas.map((f, i) => {
          if (!f) return <div key={`v${i}`} />;
          const ok = validos.has(f);
          const dow = new Date(`${f}T12:00:00`).getDay();
          const tarifaAlta = ok && (dow === 0 || dow === 5 || dow === 6 || esFestivo(f) || esDiaEspecial(f));
          const sel = f === seleccion;
          return (
            <button
              key={f}
              type="button"
              disabled={!ok}
              onClick={() => onPick(f)}
              className={`relative aspect-square overflow-hidden rounded-lg border text-base font-medium transition-colors ${
                sel ? "border-karuma-700 bg-karuma-700 text-[#f6f3ec]"
                  : ok ? "border-[#ddd4c1] bg-white text-stone-900 hover:border-karuma-700 hover:text-karuma-700"
                  : "border-transparent bg-stone-200/50 text-stone-300"
              }`}
              style={{ fontFamily: SERIF }}
            >
              {Number(f.slice(8))}
              {tarifaAlta && !sel && <span aria-hidden className="absolute right-0 top-0 h-0 w-0 border-l-[12px] border-t-[12px] border-l-transparent border-t-karuma-700" />}
            </button>
          );
        })}
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-stone-500">
        <span aria-hidden className="inline-block h-0 w-0 border-l-[10px] border-t-[10px] border-l-transparent border-t-karuma-700" />
        Fin de semana y festivos · 26,50 €
      </p>
      <p className="mt-1 pl-[18px] text-xs text-stone-500">Comida del 24 de dic. · 19,90 € · Comida del 31 de dic. · 24,90 € (2026)</p>
      <p className="mt-1 pl-[18px] text-xs text-stone-500">Noche del 24 y 31 de dic., 25 de dic. y 1 de ene. · 29,90 €</p>
    </div>
  );
}

function Discovery({ token }: { token: string }) {
  const [state, set] = useState("idle");
  if (state === "skip") return null;
  if (state === "done") return <p role="status" className="mt-4">¡Gracias por tu respuesta!</p>;
  async function answer(channel: string) {
    set("busy");
    try {
      const res = await fetch("/api/reservas/discovery", {
        method: "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify({ token, channel }), signal: AbortSignal.timeout(8000)
      });
      set(res.status === 204 ? "done" : "error");
    } catch { set("error"); }
  }
  return <section className="mt-5 rounded-xl bg-stone-50 p-3 text-sm text-stone-900">
    <h3 className="font-semibold">¿Cómo nos conociste?</h3>
    <p className="mb-2 text-xs">Opcional · Para saber cómo nos encuentran nuestros clientes</p>
    <div className="flex flex-wrap justify-center gap-2">
      {Object.entries({"maps":"Google Maps","search":"Búsqueda en Google","ai":"Me lo recomendó ChatGPT u otra IA","ai_known":"Ya os conocía y consulté una IA","instagram":"Instagram","tiktok":"TikTok","friends":"Amigos o familiares","street":"Pasé por delante","returning":"Ya había venido","other":"Otro"}).map(([key,label]) =>
        <button type="button" className="rounded-full border bg-white px-3 py-2 disabled:opacity-50" disabled={state==="busy"} key={key} onClick={()=>answer(key)}>{label}</button>)}
    </div>
    {state==="error" && <p role="alert">No se guardó la respuesta. Tu reserva sigue confirmada.</p>}
    <button type="button" className="mt-2 p-2 underline" disabled={state==="busy"} onClick={()=>set("skip")}>{state==="busy" ? "Guardando…" : "Omitir"}</button>
  </section>;
}
