import { NextRequest, NextResponse } from "next/server";
import { requireClubAdmin } from "@/lib/club/guard";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Derechos del socio, ejecutados por el personal cuando el cliente lo pide:
// - baja_marketing: deja de recibir ofertas (sigue siendo socio).
// - baja: deja de ser socio y de recibir ofertas; los datos se conservan
//   bloqueados por si hay que acreditar el consentimiento.
// - borrado: supresión completa del socio.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await requireClubAdmin(req);
  if (!g.ok) return NextResponse.json({ error: g.error }, { status: g.status });
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "id no válido" }, { status: 400 });

  const { accion } = (await req.json().catch(() => ({}))) as { accion?: string };
  const ahora = new Date().toISOString();

  if (accion === "baja_marketing" || accion === "baja") {
    const cambios =
      accion === "baja"
        ? { baja_at: ahora, acepta_marketing: false, marketing_revocado_at: ahora }
        : { acepta_marketing: false, marketing_revocado_at: ahora };
    const { error } = await g.sb.from("club_miembros").update(cambios).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  } else if (accion === "borrado") {
    // Primero el registro (con miembro_id), luego el borrado lo deja en null.
    await g.sb.from("club_acciones").insert({ miembro_id: id, accion, actor: g.actor });
    const { error } = await g.sb.from("club_miembros").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } else {
    return NextResponse.json({ error: "acción no válida" }, { status: 400 });
  }

  await g.sb.from("club_acciones").insert({ miembro_id: id, accion, actor: g.actor });
  return NextResponse.json({ ok: true });
}
