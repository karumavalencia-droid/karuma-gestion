import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSessionUser } from "@/lib/auth/guards";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/** Solo propietario y encargado (sin cuentas de empleado) gestionan socios y datos de PLAY. */
export async function requireClubAdmin(req: NextRequest):
  Promise<{ ok: true; sb: SupabaseClient; actor: string } | { ok: false; status: number; error: string }> {
  const user = await getSessionUser(req);
  if (!user || user.employeeId || !["owner", "manager"].includes(user.role)) {
    return { ok: false, status: 403, error: "Solo propietario y encargado" };
  }
  const sb = getSupabaseAdmin();
  if (!sb) return { ok: false, status: 503, error: "Supabase no configurado" };
  return { ok: true, sb: sb as unknown as SupabaseClient, actor: user.email };
}
