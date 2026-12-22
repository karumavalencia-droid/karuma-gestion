import type { Metadata } from "next";
import { PublicShell } from "@/components/public/PublicSite";
import { PrivacyText } from "./PrivacyText";

export const metadata: Metadata = {
  title: "Privacidad y cookies · Karuma Sushi & Grill",
  description: "Qué datos usa Karuma Sushi & Grill al reservar, para qué, durante cuánto tiempo y cómo ejercer tus derechos.",
  alternates: { canonical: "https://www.karuma.es/privacidad" },
};

export default function PrivacyPage() {
  return <PublicShell><main className="public-page"><PrivacyText /></main></PublicShell>;
}
