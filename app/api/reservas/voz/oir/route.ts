import { NextRequest } from "next/server";
import type OpenAI from "openai";
import { cleanWord } from "@/lib/reservas/voice-ai";
import { failed, LISTEN_MODEL, openVoice, reply } from "@/lib/reservas/voice-server";

export const dynamic = "force-dynamic";
export const maxDuration = 15;
const MAX_BYTES = 1_500_000;
const EXT: Record<string, string> = { "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg", "audio/wav": "wav" };

// De audio a texto. El audio se manda a OpenAI y no se guarda aquí.
export async function POST(req: NextRequest) {
  const open = await openVoice(req);
  if ("stop" in open) return open.stop;
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 500 || audio.size > MAX_BYTES) return reply({ error: "audio" }, 400);
  const type = audio.type.split(";")[0];
  if (!EXT[type]) return reply({ error: "audio" }, 400);
  let words: unknown = [];
  try { words = JSON.parse(String(form?.get("palabras") ?? "[]")); } catch { /* sin vocabulario */ }
  const keywords = (Array.isArray(words) ? words : []).filter((w): w is string => typeof w === "string").map(cleanWord).filter(Boolean).slice(0, 80);
  try {
    const params = {
      model: LISTEN_MODEL, file: new File([audio], `orden.${EXT[type]}`, { type }),
      prompt: "Orden breve del personal de sala de un restaurante sobre mesas y clientes, en chino mandarín o español. 餐厅前台的简短口令。",
      keywords, languages: ["zh", "es"],
    };
    const res = await open.client.audio.transcriptions.create(params as unknown as OpenAI.Audio.TranscriptionCreateParamsNonStreaming);
    return reply({ texto: String(res.text ?? "").trim().slice(0, 400) });
  } catch (e) { return failed("oir", e); }
}

/** Solo para tener la función despierta cuando se termine de hablar. */
export const GET = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
