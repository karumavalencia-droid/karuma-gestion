import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { calcularSlotsDisponibles } from "@/lib/reservas/disponibilidad";
import type { Mesa, Reserva, ReservasConfig, HorarioDia } from "@/lib/reservas/types";
import { isValidOnlinePartySize, MAX_ONLINE_PARTY_SIZE } from "@/lib/reservas/config";
import { horarioEfectivo } from "@/lib/reservas/horario-publico";
import { NOCHEVIEJA_HASTA, ofertaNavidad, ofertaNochevieja } from "@/lib/reservas/turno-navidad";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const fecha = searchParams.get("fecha");
  const servicio = searchParams.get("servicio") as "comida" | "cena" | null;
  const personas = parseInt(searchParams.get("personas") ?? "2", 10);

  if (!fecha || (servicio !== "comida" && servicio !== "cena")) {
    return NextResponse.json({ error: "fecha y servicio son requeridos" }, { status: 400 });
  }
  if (!isValidOnlinePartySize(personas)) {
    return NextResponse.json({ error: `El número de personas debe estar entre 1 y ${MAX_ONLINE_PARTY_SIZE}` }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase no configurado" }, { status: 503 });
  }

  // dia 0=Dom…6=Sáb — JS getDay() matches
  const diaSemana = new Date(fecha + "T12:00:00").getDay();

  const [
    { data: mesas },
    { data: reservas },
    { data: configData },
    { data: cierres },
    { data: horarioData },
  ] = await Promise.all([
    supabase.from("mesas").select("*").eq("activa", true),
    supabase.from("reservas").select("*").eq("fecha", fecha),
    supabase.from("reservas_config").select("*").eq("id", 1).single(),
    supabase.from("cierres_servicio").select("servicio,motivo").eq("fecha", fecha),
    supabase.from("horario_semanal").select("*").eq("dia", diaSemana).single(),
  ]);

  if (!mesas || !configData) {
    return NextResponse.json({ error: "Error al cargar datos" }, { status: 500 });
  }

  const horarioDia = horarioData as HorarioDia | null;

  // Restaurante cerrado ese día
  if (horarioDia && !horarioDia.activo) {
    return NextResponse.json({ slots: [], cerrado: true });
  }

  // Servicio desactivado para ese día
  if (horarioDia) {
    if (servicio === "comida" && !horarioDia.comida_activa) {
      return NextResponse.json({ slots: [], cerrado: true });
    }
    if (servicio === "cena" && !horarioDia.cena_activa) {
      return NextResponse.json({ slots: [], cerrado: true });
    }
  }

  if (fecha === "2026-12-24" && servicio === "cena") {
    const pair = personas === 2;
    const end = pair ? "20:45" : "21:30"; // pairs at 19:30 stay 75 min
    const open = configData.reservas_online_activas &&
      (pair ? configData.duracion_1_2_min === 90 : [3,4].includes(personas) && configData.duracion_3_4_min === 120) &&
      cierres?.length === 1 && cierres[0].servicio === "cena" && cierres[0].motivo === "Solo 2 personas de 19:30 a 21:00 · mesas 2 y 6" &&
      Date.now() <= Date.parse("2026-12-24T19:00:00+01:00") && reservas &&
      (pair ? [2,6,18,19] : [15,16,17]).some(id=>mesas.some(m=>m.id===id && m.capacidad===(pair ? 2 : 4)) && !reservas.some(r=>r.estado!=="Cancelada" && r.mesa_ids?.includes(id) && r.hora_inicio >= "17:00" && r.hora_inicio < end));
    // 19:00–20:30 for two, only on the tables that are free until the 20:30 turn.
    const early = pair && configData.reservas_online_activas && configData.duracion_1_2_min === 90 &&
      cierres?.length === 1 && cierres[0].servicio === "cena" && cierres[0].motivo === "Solo 2 personas de 19:30 a 21:00 · mesas 2 y 6" &&
      Date.now() <= Date.parse("2026-12-24T18:30:00+01:00") && reservas &&
      [3,4,12,18,19,21].some(id=>mesas.some(m=>m.id===id && m.capacidad===2) && !reservas.some(r=>r.servicio==="cena" && r.estado!=="Cancelada" && r.mesa_ids?.includes(id) && r.hora_inicio < "20:30"));
    const slots = [...(early ? ["19:00"] : []), ...(open ? ["19:30"] : [])].map(hora=>({hora,disponible:true}));
    return NextResponse.json({slots,cerrado:!slots.length});
  }

  // Cierre puntual (override manual)
  const cerrado = (cierres ?? []).some(
    (c) => c.servicio === servicio || c.servicio === "todo",
  );
  if (cerrado) {
    if (!(cierres ?? []).some((c) => c.servicio === "todo")
      && ofertaNochevieja(mesas as Mesa[], (reservas ?? []) as Reserva[], configData as ReservasConfig, fecha, servicio, "20:00", personas)) {
      return NextResponse.json({ slots: [{ hora: "20:00", disponible: true, hasta: NOCHEVIEJA_HASTA }] });
    }
    return NextResponse.json({ slots: [], cerrado: true });
  }

  // Build effective config — override global times with per-day horario
  const config = configData as ReservasConfig;
  const effectiveConfig: ReservasConfig = horarioEfectivo(config, horarioDia);

  let slots: { hora: string; disponible: boolean; hasta?: string }[] = calcularSlotsDisponibles(
    mesas as Mesa[],
    (reservas ?? []) as Reserva[],
    effectiveConfig,
    fecha,
    servicio,
    personas,
  );

  // 25/12 a las 13:00: turno corto hasta la siguiente reserva (el cliente ve la hora límite).
  slots = slots.map((s) => {
    const oferta = s.disponible ? null : ofertaNavidad(mesas as Mesa[], (reservas ?? []) as Reserva[], effectiveConfig, fecha, servicio, s.hora, personas);
    return oferta ? { ...s, disponible: true, hasta: oferta.hasta } : s;
  });

  // Filter past/too-soon slots for today
  const now = new Date();
  const madrid = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const todayStr = madrid.slice(0, 10);
  if (fecha === todayStr) {
    const nowMin = Number(madrid.slice(11, 13)) * 60 + Number(madrid.slice(14, 16));
    const minAdvanceMin = 30;
    slots = slots.map((s) => {
      const [h, m] = s.hora.split(":").map(Number);
      const slotMin = h * 60 + m;
      if (slotMin < nowMin + minAdvanceMin) {
        return { ...s, disponible: false };
      }
      return s;
    });
  }

  return NextResponse.json({ slots });
}
