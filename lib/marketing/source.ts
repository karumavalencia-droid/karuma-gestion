export const channels = ["google_ads","google_maps","organic_search","instagram","facebook","tiktok","thefork","ai","direct_unknown","other"] as const;
export type Channel = typeof channels[number];

export const platforms = ["chatgpt","gemini","claude","perplexity","copilot"] as const;
export type SourceDetail = {
  platform: typeof platforms[number];
  // "unknown" cuando sabemos la plataforma pero no si fue anuncio o recomendación.
  traffic: "paid" | "organic" | "unknown";
  method: "utm" | "referrer" | "click_id";
  campaign?: string;
  ad?: string;
};
const adId = /^[a-z0-9_-]{1,80}$/i;
const aiSources: Record<string, SourceDetail["platform"]> = {
  chatgpt:"chatgpt", "chatgpt.com":"chatgpt", perplexity:"perplexity", "perplexity.ai":"perplexity",
  gemini:"gemini", copilot:"copilot", claude:"claude", "claude.ai":"claude"
};
const aiHosts: [RegExp, SourceDetail["platform"]][] = [
  [/(^|\.)chatgpt\.com$/,"chatgpt"], [/(^|\.)perplexity\.ai$/,"perplexity"], [/(^|\.)gemini\.google\.com$/,"gemini"],
  [/(^|\.)copilot\.microsoft\.com$/,"copilot"], [/(^|\.)claude\.ai$/,"claude"]
];
// OpenAI añade oppref a los clics de sus anuncios. Solo se mira si está; su valor nunca se guarda.
function adClick(params: URLSearchParams) {
  const value = params.get("oppref") || "";
  return value !== "preview_mock" && /^[a-z0-9._~=-]{6,4000}$/i.test(value);
}

export function getSource(search: string, referrer: string) {
  const params = new URLSearchParams(search);
  const source = params.get("utm_source")?.toLowerCase() || "";
  const medium = params.get("utm_medium")?.toLowerCase() || "";
  // Do not store or forward click identifiers, arbitrary URLs or free-form campaign values.
  if (["gclid","gbraid","wbraid"].some(k => /^[a-z0-9._~-]{6,300}$/i.test(params.get(k) || ""))) return "google_ads";
  if (source === "google" && ["cpc","ppc","paidsearch"].includes(medium)) return "google_ads";
  // Los enlaces de la ficha de Google llevan utm_campaign=gbp con medium=organic.
  if (source === "google" && params.get("utm_campaign")?.toLowerCase() === "gbp") return "google_maps";
  if (["maps","google_maps","gbp","google_business"].includes(source) || (source==="google" && ["maps","gbp"].includes(medium))) return "google_maps";
  if (["ig","instagram"].includes(source)) return "instagram";
  if (["fb","facebook"].includes(source)) return "facebook";
  if (Object.hasOwn(aiSources, source) || adClick(params)) return "ai";
  if (["tiktok","thefork"].includes(source)) return source as Channel;
  if (source) return source==="google" && medium==="organic" ? "organic_search" : "other";
  let host = "";
  try { host = new URL(referrer).hostname; } catch { return "direct_unknown"; }
  if (/^(www\.)?karuma\.es$/.test(host)) return "direct_unknown";
  // Antes que Google: gemini.google.com no es una búsqueda.
  if (aiHosts.some(([pattern])=>pattern.test(host))) return "ai";
  if (/(^|\.)maps\.google\.(es|com)$/.test(host)) return "google_maps";
  if (/(^|\.)(google|bing|duckduckgo)\.(es|com)$/.test(host)) return "organic_search";
  return channels.find(k=>["instagram","facebook","tiktok","thefork"].includes(k) &&
    [".com",".es"].some(s=>("."+host).endsWith("."+k+s))) || "other";
}
// Qué asistente fue y si el clic era de pago. Solo para el canal "ai".
export function getSourceDetail(search: string, referrer: string): SourceDetail | undefined {
  if (getSource(search, referrer) !== "ai") return undefined;
  const params = new URLSearchParams(search);
  const source = params.get("utm_source")?.toLowerCase() || "";
  const tagged = Object.hasOwn(aiSources, source) ? aiSources[source] : undefined;
  const click = adClick(params);
  let platform = click ? "chatgpt" : tagged;
  if (!platform) {
    // Sin utm_source, getSource solo devuelve "ai" si la referencia es una URL válida de un asistente.
    const host = new URL(referrer).hostname;
    platform = aiHosts.find(([pattern])=>pattern.test(host))?.[1];
    if (!platform) return undefined;
  }
  const preview = params.get("oppref") === "preview_mock";
  const paidTag = ["paid","cpc","ppc"].includes(params.get("utm_medium")?.toLowerCase() || "");
  if (!preview && (paidTag || click)) {
    const campaign = params.get("utm_campaign") || "", ad = params.get("utm_content") || "";
    return {platform, traffic:"paid", method:paidTag ? "utm" : "click_id",
      ...(paidTag && adId.test(campaign) ? {campaign} : {}), ...(paidTag && adId.test(ad) ? {ad} : {})};
  }
  if (!tagged) return {platform, traffic:"unknown", method:"referrer"};
  // ChatGPT marca así sus enlaces normales. Los demás casos no se adivinan.
  return {platform, traffic:!preview && source==="chatgpt.com" ? "organic" : "unknown", method:"utm"};
}
// Revalida en el servidor lo que manda el navegador; descarta todo si algo no cuadra.
export function cleanDetail(channel: unknown, input: unknown): SourceDetail | undefined {
  if (channel !== "ai" || !input || typeof input !== "object") return undefined;
  const {platform, traffic, method, campaign, ad} = input as Record<string, unknown>;
  if (!platforms.some(k=>k===platform) || !["paid","organic","unknown"].some(k=>k===traffic) ||
      !["utm","referrer","click_id"].some(k=>k===method)) return undefined;
  // Mismas reglas que las restricciones de booking_sources.
  if (method==="click_id" && (traffic!=="paid" || platform!=="chatgpt")) return undefined;
  if (method==="referrer" && traffic!=="unknown") return undefined;
  const id = (value: unknown) => traffic==="paid" && typeof value==="string" && adId.test(value) ? value : undefined;
  return {platform, traffic, method, campaign:id(campaign), ad:id(ad)} as SourceDetail;
}
export function validSource(input: unknown): input is Channel {
  return typeof input === "string" && channels.some(k=>k===input);
}
