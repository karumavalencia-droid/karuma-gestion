import type { Metadata, Viewport } from "next";
import "./play.css";

export const metadata: Metadata = {
  title: "KARUMA PLAY · Juegos en la mesa",
  description: "Juegos para jugar en la mesa de Karuma Sushi & Grill Valencia con un solo móvil.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#17110f",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function PlayLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* React 19 sube estas etiquetas al <head>. */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Dela+Gothic+One&family=Rubik:wght@400;500;700&display=swap" precedence="default" />
      <div className="kp">{children}</div>
    </>
  );
}
