import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import OpenAI from "openai";
import { isReservationStaffRequest } from "@/lib/reservas/security";

/** gpt-transcribe es el dictado que recomienda OpenAI (gpt-4o-transcribe se retira en febrero de 2027). */
export const LISTEN_MODEL = process.env.RESERVAS_VOZ_MODELO_OIR || "gpt-transcribe";
export const THINK_MODEL = process.env.RESERVAS_VOZ_MODELO_ENTENDER || "gpt-6-luna";

export const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

// Freno por instancia contra un bucle o un botón atascado. El tope de gasto de verdad se pone en OpenAI.
const MAX_PER_MINUTE = 40;
let recent: number[] = [];

/** Personal con sesión, desde nuestra propia página, con la IA encendida. RESERVAS_VOZ_IA=off la apaga sin publicar código. */
export async function openVoice(req: NextRequest): Promise<{ client: OpenAI } | { stop: NextResponse }> {
  if (!(await isReservationStaffRequest(req))) return { stop: reply({ error: "sesion" }, 401) };
  if (req.headers.get("origin") !== req.nextUrl.origin) return { stop: reply({ error: "origen" }, 403) };
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || process.env.RESERVAS_VOZ_IA === "off") return { stop: reply({ error: "apagada" }, 503) };
  const now = Date.now();
  recent = recent.filter((t) => now - t < 60_000);
  if (recent.length >= MAX_PER_MINUTE) return { stop: reply({ error: "limite" }, 429) };
  recent.push(now);
  return { client: new OpenAI({ apiKey, maxRetries: 0, timeout: 9000, ...(process.env.RESERVAS_VOZ_BASE_URL ? { baseURL: process.env.RESERVAS_VOZ_BASE_URL } : {}) }) };
}

/** Al registro va el código del fallo, nunca lo que se dijo ni los nombres. */
export function failed(where: string, error: unknown): NextResponse {
  const e = error as { status?: number; code?: string; name?: string };
  console.error(`[voz] ${where}`, e?.status ?? "", e?.code ?? e?.name ?? "");
  return reply({ error: e?.status === 429 ? "limite" : "ia" }, e?.status === 429 ? 429 : 502);
}
