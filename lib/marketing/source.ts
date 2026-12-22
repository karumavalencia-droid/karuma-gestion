export const channels = ["google_ads","google_maps","organic_search","instagram","facebook","tiktok","thefork","ai","direct_unknown","other"] as const;
export type Channel = typeof channels[number];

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
  if (["chatgpt","chatgpt.com","perplexity","perplexity.ai","gemini","copilot","claude","claude.ai"].includes(source)) return "ai";
  if (["tiktok","thefork"].includes(source)) return source as Channel;
  if (source) return source==="google" && medium==="organic" ? "organic_search" : "other";
  let host = "";
  try { host = new URL(referrer).hostname; } catch { return "direct_unknown"; }
  if (/^(www\.)?karuma\.es$/.test(host)) return "direct_unknown";
  // Antes que Google: gemini.google.com no es una búsqueda.
  if (/(^|\.)(chatgpt\.com|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|claude\.ai)$/.test(host)) return "ai";
  if (/(^|\.)maps\.google\.(es|com)$/.test(host)) return "google_maps";
  if (/(^|\.)(google|bing|duckduckgo)\.(es|com)$/.test(host)) return "organic_search";
  return channels.find(k=>["instagram","facebook","tiktok","thefork"].includes(k) &&
    [".com",".es"].some(s=>("."+host).endsWith("."+k+s))) || "other";
}
export function validSource(input: unknown): input is Channel {
  return typeof input === "string" && channels.some(k=>k===input);
}
