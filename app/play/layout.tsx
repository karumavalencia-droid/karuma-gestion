import type { Metadata, Viewport } from "next";
import "./play.css";

export const metadata: Metadata = {
  title: "KARUMA PLAY · Juegos en la mesa",
  description: "Juegos para jugar en la mesa de Karuma Sushi & Grill Valencia con un solo móvil.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#fbf8f6",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Mismas fuentes de sistema que karuma.es: no se descarga ninguna fuente.
export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return <div className="kp">{children}</div>;
}
