import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isReservationStaffRequest } from "@/lib/reservas/security";
import { restaurantDate, serviceDate } from "@/lib/reservas/view-time";
import { summarize } from "@/lib/reservas/pos-snapshot";

const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(req: NextRequest) {
  if (!await isReservationStaffRequest(req)) return reply(null,401);
  const db = getSupabaseAdmin();
  if (!db) return reply(null,503);
  const { data, error } = await db.from("karuma_pos_snapshot" as never)
    .select("captured_at,tables_data").eq("id",1).maybeSingle();
  if (error) return reply(null,503);
  const snapshot = data as { captured_at: string; tables_data: unknown } | null;
  if (!snapshot) return reply(null);
  const captured = new Date(snapshot.captured_at);
  const age = Date.now() - captured.getTime();
  return reply({ age, bills: age >= 0 && age < 150000 && serviceDate(captured) === serviceDate() ? snapshot.tables_data : [] });
}

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("x-karuma-report") !== "1" ||
      !await isReservationStaffRequest(req)) return reply(null,403);
  const db = getSupabaseAdmin();
  if (!db) return reply(null,503);
  const raw = await req.text();
  if (raw.length > 65000) return reply(null,413);
  try {
    const { day, started, rows } = JSON.parse(raw);
    if (!Number.isSafeInteger(started) || started > Date.now()+5000 || Date.now()-started > 90000 ||
        typeof day !== "string") return reply(null,422);
    // El lector puede mandar la fecha de calendario o la del servicio (tras medianoche difieren).
    const service = serviceDate(new Date(started));
    if (serviceDate() !== service || (day !== service && day !== restaurantDate(new Date(started)))) return reply(null,422);
    const entries = summarize(rows);
    const { data,error } = await db.rpc("save_karuma_pos_snapshot" as never,
      { at_time: new Date(started).toISOString(), entries } as never);
    return reply({ ok: !!data }, error ? 503 : data ? 200 : 409);
  } catch { return reply(null,400); }
}
