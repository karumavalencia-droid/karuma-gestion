import type { MetadataRoute } from "next";

// Buscadores y asistentes de IA pueden leer la web pública. El panel interno ya
// exige sesión; aquí solo se evita que pierdan tiempo en él.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/dashboard", "/login", "/reservas/gestionar"] },
    sitemap: "https://www.karuma.es/sitemap.xml",
  };
}
