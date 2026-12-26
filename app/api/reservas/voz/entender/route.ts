import { NextRequest } from "next/server";
import type OpenAI from "openai";
import { cleanWord, PROMPT, REPLY_SCHEMA, type AiContext, type AiGroup, type OtherDay, type Turn } from "@/lib/reservas/voice-ai";
import { precioBuffet } from "@/lib/reservas/precio";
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
  const n = (v: unknown) => (int(v, 1000) ? v : 0);
  const t = c.totales;
  return { fecha: day(c.fecha) ? c.fecha : "", turno: c.turno === "comida" ? "comida" : "cena", ahora: c.ahora, mesas, grupos, libres: ids(c.libres),
    totales: { por_llegar: n(t?.por_llegar), personas_por_llegar: n(t?.personas_por_llegar), en_mesa: n(t?.en_mesa), personas_en_mesa: n(t?.personas_en_mesa) } };
}
const day = (v: unknown): v is string => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && !Number.isNaN(Date.parse(String(v)));
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x) => int(x, 200)).slice(0, 60) : []);
const noPhone = (s: string) => s.replace(/\d(?:[ -]?\d){8,}/g, "[teléfono]");
const readTalk = (raw: unknown): Turn[] => (Array.isArray(raw) ? raw.slice(-8).map((x) => ({ yo: noPhone(String(x?.yo ?? "").slice(0, 400)), tu: noPhone(String(x?.tu ?? "").slice(0, 500)) })) : []);
function readOther(raw: unknown): OtherDay | null {
  const o = raw as OtherDay;
  if (!o || !day(o.fecha) || !Array.isArray(o.turnos)) return null;
  const n = (v: unknown) => (int(v, 2000) ? v : 0);
  return { fecha: o.fecha, turnos: o.turnos.slice(0, 2).map((t) => ({ turno: t?.turno === "comida" ? "comida" : "cena", reservas: n(t?.reservas), personas: n(t?.personas), canceladas: n(t?.canceladas), no_vinieron: n(t?.no_vinieron),
    grupos: (Array.isArray(t?.grupos) ? t.grupos : []).slice(0, 60).map((g) => ({ nombre: cleanWord(String(g?.nombre ?? "")), hora: String(g?.hora ?? "").slice(0, 5), personas: n(g?.personas), mesas: ids(g?.mesas), estado: String(g?.estado ?? "").slice(0, 20) })) })) };
}
/** Una semana atrás y dos por delante, para que «el sábado» sea una fecha exacta. */
function days(fecha: string): string[] {
  const base = Date.parse(`${fecha}T12:00:00Z`);
  const name = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });
  return Array.from({ length: 22 }, (_, i) => new Date(base + (i - 7) * 86400_000)).map((d) => `${d.toISOString().slice(0, 10)} ${name.format(d)}`);
}

// De texto a propuesta. La página comprueba la propuesta contra el tablero antes de hacer nada.
export async function POST(req: NextRequest) {
  const open = await openVoice(req);
  if ("stop" in open) return open.stop;
  const body = (await req.json().catch(() => null)) as { texto?: unknown; contexto?: unknown; idioma?: unknown; conversacion?: unknown; otroDia?: unknown } | null;
  const contexto = readContext(body?.contexto);
  // Un teléfono dictado no hace falta para entender la orden.
  const texto = typeof body?.texto === "string" ? noPhone(body.texto.trim().slice(0, 400)) : "";
  if (!texto || !contexto) return reply({ error: "datos" }, 400);
  const otro = readOther(body?.otroDia);
  try {
    const params = {
      model: THINK_MODEL, store: false, max_output_tokens: 1200, reasoning: { effort: "low" }, instructions: PROMPT,
      input: JSON.stringify({ idioma: body?.idioma === "es" ? "español" : "chino simplificado", conversacion: readTalk(body?.conversacion), turno: contexto,
        ...(contexto.fecha ? { hoy: contexto.fecha, dias: days(contexto.fecha), precio_bufe_hoy: { comida: precioBuffet(contexto.fecha, "14:00"), cena: precioBuffet(contexto.fecha, "20:00"), bebidas: "aparte" } } : {}),
        horario: "13:00–17:00 y 19:00–23:30 (viernes y sábado hasta las 00:00)", ...(otro ? { otro_dia: otro } : {}), frase: texto }),
      text: { format: { type: "json_schema", name: "orden", strict: true, schema: REPLY_SCHEMA } },
    };
    const res = await open.client.responses.create(params as unknown as OpenAI.Responses.ResponseCreateParamsNonStreaming);
    return reply({ propuesta: JSON.parse(res.output_text) });
  } catch (e) { return failed("entender", e); }
}

/** Solo para tener la función despierta cuando se termine de hablar. */
export const GET = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
