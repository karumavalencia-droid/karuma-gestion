import type { MetadataRoute } from "next";

const SITE = "https://www.karuma.es";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/en", "/carta", "/grupos", "/reservas", "/restaurante", "/contacto"].map((path) => ({ url: SITE + path }));
}
