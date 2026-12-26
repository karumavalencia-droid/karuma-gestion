import { NextRequest } from "next/server";
import type OpenAI from "openai";
import { cleanWord, PROMPT, REPLY_SCHEMA, type AiContext, type AiGroup } from "@/lib/reservas/voice-ai";
import { failed, openVoice, reply, THINK_MODEL } from "@/lib/reservas/voice-server";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

const int = (v: unknown, max: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
/** Rehace el contexto campo a campo: a OpenAI solo sale lo previsto, venga lo que venga del navegador. */
function readContext(raw: unknown): AiContext | null {
  const c = raw as AiContext;
  if (!c || !/^\d\d:\d\d$/.test(String(c.ahora)) || !Array.isArray(c.mesas) || c.mesas.length > 60 || !Array.isArray(c.grupos) || c.grupos.length > 200) return null;
  const mesas = c.mesas.map((m) => ({ id: m?.id, plazas: m?.plazas }));
  const grupos: AiGroup[] = c.grupos.map((g) => ({ g: g?.g, nombre: cleanWord(String(g?.nombre ?? "")), hora: String(g?.hora ?? "").slice(0, 5), personas: g?.personas, mesas: Array.isArray(g?.mesas) ? g.mesas.slice(0, 21) : [], estado: g?.estado === "en mesa" ? "en mesa" : "por llegar" }));
  if (!mesas.every((m) => int(m.id, 200) && int(m.plazas, 50)) || !grupos.every((g) => int(g.g, 200) && int(g.personas, 200) && g.mesas.every((x) => int(x, 200)))) return null;
  return { ahora: c.ahora, mesas, grupos };
}

// De texto a propuesta. La página comprueba la propuesta contra el tablero antes de hacer nada.
export async function POST(req: NextRequest) {
  const open = await openVoice(req);
  if ("stop" in open) return open.stop;
  const body = (await req.json().catch(() => null)) as { texto?: unknown; contexto?: unknown; idioma?: unknown } | null;
  const contexto = readContext(body?.contexto);
  // Un teléfono dictado no hace falta para entender la orden.
  const texto = typeof body?.texto === "string" ? body.texto.trim().slice(0, 400).replace(/\d(?:[ -]?\d){8,}/g, "[teléfono]") : "";
  if (!texto || !contexto) return reply({ error: "datos" }, 400);
  try {
    const params = {
      model: THINK_MODEL, store: false, max_output_tokens: 1200, reasoning: { effort: "low" }, instructions: PROMPT,
      input: JSON.stringify({ idioma: body?.idioma === "es" ? "español" : "chino simplificado", turno: contexto, frase: texto }),
      text: { format: { type: "json_schema", name: "orden", strict: true, schema: REPLY_SCHEMA } },
    };
    const res = await open.client.responses.create(params as unknown as OpenAI.Responses.ResponseCreateParamsNonStreaming);
    return reply({ propuesta: JSON.parse(res.output_text) });
  } catch (e) { return failed("entender", e); }
}

/** Solo para tener la función despierta cuando se termine de hablar. */
export const GET = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
