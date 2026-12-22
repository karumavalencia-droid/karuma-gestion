export const answers: Record<string,string> = {
  "maps": "Google Maps",
  "search": "Búsqueda en Google",
  "ai": "Me lo recomendó ChatGPT u otra IA",
  "ai_known": "Ya os conocía y consulté una IA",
  "instagram": "Instagram",
  "tiktok": "TikTok",
  "friends": "Amigos o familiares",
  "street": "Pasé por delante",
  "returning": "Ya había venido",
  "other": "Otro"
};

export function validAnswer(value: unknown): value is string {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(answers, value);
}

const platforms: Record<string,string> = {chatgpt:"ChatGPT",gemini:"Gemini",claude:"Claude",perplexity:"Perplexity",copilot:"Copilot"};
export function aiLabel(platform?: string | null, traffic?: string | null) {
  return (platforms[platform ?? ""] ?? "IA sin identificar") + " · " +
    (traffic === "paid" ? "Publicidad" : traffic === "organic" ? "Orgánico" : "Incierto");
}
