import { NextRequest, NextResponse } from "next/server";
import { requireClubAdmin } from "@/lib/club/guard";

// Resumen de KARUMA PLAY para el panel (propietario y encargado).
// Cuenta sesiones distintas por evento y reparte las respuestas de origen.
export async function GET(req: NextRequest) {
  const g = await requireClubAdmin(req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const dias = Math.min(Math.max(Number(req.nextUrl.searchParams.get("dias")) || 14, 1), 90);
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();

  const [ev, fb] = await Promise.all([
    g.sb.from("play_eventos").select("evento, sesion, juego, idioma, mesa").gte("created_at", desde).limit(50000),
    g.sb.from("play_feedback").select("conocido, primera_vez").gte("created_at", desde).limit(20000),
  ]);
  if (ev.error) return NextResponse.json({ error: ev.error.message }, { status: 500 });
  if (fb.error) return NextResponse.json({ error: fb.error.message }, { status: 500 });

  const sesiones = (evento: string) => new Set((ev.data ?? []).filter((e) => e.evento === evento).map((e) => e.sesion)).size;
  const contar = <K extends string>(filas: Record<string, unknown>[], campo: string) => {
    const m: Record<K, number> = {} as Record<K, number>;
    for (const f of filas) {
      const k = (f[campo] ?? "—") as K;
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  };
  const iniciados = (ev.data ?? []).filter((e) => e.evento === "game_started");
  const aperturas = (ev.data ?? []).filter((e) => e.evento === "play_open");

  return NextResponse.json({
    dias,
    embudo: {
      abiertas: sesiones("play_open"),
      escena: sesiones("category_selected"),
      juego: sesiones("game_started"),
      completado: sesiones("game_completed"),
      clubVisto: sesiones("club_viewed"),
      clubAlta: sesiones("club_registered"),
    },
    porJuego: contar(iniciados, "juego"),
    porIdioma: contar(aperturas, "idioma"),
    mesasDistintas: new Set(aperturas.map((e) => e.mesa).filter(Boolean)).size,
    conocido: contar((fb.data ?? []).filter((f) => f.conocido), "conocido"),
    primeraVez: {
      si: (fb.data ?? []).filter((f) => f.primera_vez === true).length,
      no: (fb.data ?? []).filter((f) => f.primera_vez === false).length,
    },
  });
}
