import { NextRequest, NextResponse } from "next/server";
import { requireClubAdmin } from "@/lib/club/guard";
import { calcularMetricas } from "@/lib/club/metricas";
import { clubRegistroActivo } from "@/lib/club/config";

// Resumen de KARUMA PLAY para el panel (propietario y encargado).
export async function GET(req: NextRequest) {
  const g = await requireClubAdmin(req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });

  const dias = Math.min(Math.max(Number(req.nextUrl.searchParams.get("dias")) || 14, 1), 90);
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();

  const [ev, fb, so, er] = await Promise.all([
    g.sb.from("play_eventos").select("evento, sesion, juego, idioma, mesa, created_at").gte("created_at", desde).limit(100000),
    g.sb.from("play_feedback").select("conocido, primera_vez").gte("created_at", desde).limit(20000),
    g.sb.from("club_miembros").select("origen_primero, created_at").gte("created_at", desde).limit(20000),
    g.sb.from("play_errores").select("tipo, cantidad").gte("created_at", desde).limit(5000),
  ]);
  for (const r of [ev, fb, so, er]) if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 });

  return NextResponse.json({
    dias,
    clubRegistroActivo: clubRegistroActivo(),
    // Si se llega al límite de filas, el panel avisa de que las cifras están recortadas.
    recortado: (ev.data?.length ?? 0) >= 100000,
    ...calcularMetricas(ev.data ?? [], fb.data ?? [], so.data ?? [], er.data ?? []),
  });
}
