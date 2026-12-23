import type { MetadataRoute } from "next";

const SITE = "https://www.karuma.es";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/en", "/it", "/fr", "/carta", "/grupos", "/reservas", "/restaurante", "/contacto", "/privacidad"].map((path) => ({ url: SITE + path }));
}
