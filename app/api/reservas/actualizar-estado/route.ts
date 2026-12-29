import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { staffTableConflicts, staffTableIds } from "@/lib/reservas/staff-tables";
import { canMoveReservation, isTableBlockReservation } from "@/lib/reservas/helpers";
import type { EstadoReserva, Reserva } from "@/lib/reservas/types";
import { isReservationStaffRequest } from "@/lib/reservas/security";
import { actorPersonal, estadoLegible, registrarEvento } from "@/lib/reservas/historial";

function mapLocalToSb(estado: string): EstadoReserva | null {
  switch (estado) {
    case "confirmada":  return "Confirmada";
    case "llegada":     return "EnEspera";
    case "sentada":     return "Sentado";
    case "finished":    return "Finalizada";
    case "cancelada":   return "Cancelada";
    case "no-show":     return "NoShow";
    case "walkin":      return "WalkIn";
    default:            return null;
  }
}

/** Margen para deshacer un «se fue». */
const DESHACER_MS = 10 * 60_000;

export async function POST(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const { id, estado, mesaIds, confirmarConflicto, deshacer, sentadaDesde } = await req.json() as { sentadaDesde?: unknown; id: string; estado: string; mesaIds?: unknown; confirmarConflicto?: boolean; deshacer?: boolean };
  if (!id || !estado) return NextResponse.json({ error: "id y estado requeridos" }, { status: 400 });

  const sb = getSupabaseAdmin();
  if (!sb) return NextResponse.json({ ok: false, error: "no admin" });

  const nuevoEstado = mapLocalToSb(estado);
  if (!nuevoEstado) return NextResponse.json({ error: "Estado no válido" }, { status: 400 });

  const { data: actual } = await sb
    .from("reservas")
    .select("*")
    .eq("id", id)
    .single();

  if (!actual) return NextResponse.json({ ok: false, error: "Reserva no encontrada" }, { status: 404 });
  if (nuevoEstado === "Cancelada" && ["Sentado", "WalkIn", "Finalizada"].includes(actual.estado)) {
    return NextResponse.json({ ok: false, error: "El grupo ya se ha sentado o ha terminado. Actualiza el plano." }, { status: 409 });
  }
  if (nuevoEstado === "EnEspera" && (isTableBlockReservation(actual) || !["Confirmada", "EnEspera"].includes(actual.estado))) {
    return NextResponse.json({ ok: false, error: "Esta reserva no puede pasar a En espera" }, { status: 409 });
  }

  // «Deshacer» de «se fue»: solo si se acaba de cerrar y nadie ocupa ya la mesa. Conserva la hora de entrada.
  const reabrir = deshacer === true;
  if (reabrir) {
    const cerrada = Date.parse(actual.finished_at ?? "");
    if ((nuevoEstado !== "Sentado" && nuevoEstado !== "WalkIn") || actual.estado !== "Finalizada" || isTableBlockReservation(actual) || !(Date.now() - cerrada < DESHACER_MS)) {
      return NextResponse.json({ ok: false, error: "Ya no se puede deshacer." }, { status: 409 });
    }
  }

  let assigned: number[] | undefined;
  if (nuevoEstado === "Sentado" || nuevoEstado === "WalkIn") {
    const reserva = actual as Reserva;
    if (isTableBlockReservation(reserva) || (!reabrir && !canMoveReservation(reserva.estado))) {
      return NextResponse.json({ error: "Esta reserva no se puede sentar" }, { status: 409 });
    }
    const ids = staffTableIds(reabrir || typeof mesaIds === "undefined" ? reserva.mesa_ids : mesaIds);
    if (!ids) return NextResponse.json({ error: "Selecciona la mesa donde se sentará al cliente" }, { status: 400 });
    const [{ data: tables, error: tableError }, { data: bookings, error: bookingError }] = await Promise.all([
      sb.from("mesas").select("id").eq("activa", true).in("id", ids),
      sb.from("reservas").select("*").eq("fecha", reserva.fecha).eq("servicio", reserva.servicio),
    ]);
    if (tableError || bookingError) return NextResponse.json({ error: "No se pudieron validar las mesas" }, { status: 500 });
    if (tables?.length !== ids.length) return NextResponse.json({ error: "Mesa no válida" }, { status: 400 });
    const horaMadrid = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date());
    if (staffTableConflicts((bookings ?? []) as Reserva[], reserva.fecha, reserva.servicio, horaMadrid, 15, ids, reserva.id, true) && confirmarConflicto !== true) {
      return NextResponse.json({ error: "La mesa sigue ocupada o bloqueada.", requiereConfirmacion: true }, { status: 409 });
    }
    assigned = ids;
  }

  // Al deshacer un «vuelve a por llegar», el grupo recupera su hora de entrada real (hoy y nunca futura).
  const desde = typeof sentadaDesde === "string" ? Date.parse(sentadaDesde) : NaN;
  const entrada = desde <= Date.now() && Date.now() - desde < 12 * 3600_000 ? new Date(desde) : new Date();

  const seatedAtUpdate = reabrir
    ? { finished_at: null }
    : nuevoEstado === "Sentado" || nuevoEstado === "WalkIn"
      ? { seated_at: entrada.toISOString() }
      : nuevoEstado === "Confirmada" || nuevoEstado === "EnEspera"
        ? { seated_at: null }
        : {};

  const { data: saved, error } = await sb
    .from("reservas")
    .update({
      estado: nuevoEstado,
      ...seatedAtUpdate,
      ...(assigned ? { mesa_ids: assigned } : {}),
      ...(nuevoEstado === "Finalizada" ? { finished_at: new Date().toISOString() } : {}),
    })
    .eq("id", id).eq("updated_at", actual.updated_at)
    .select("id").maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: "No se pudo actualizar la reserva" }, { status: 500 });
  if (!saved) return NextResponse.json({ ok: false, error: "La reserva cambió. Actualiza el tablero e inténtalo de nuevo." }, { status: 409 });

  if (actual?.estado !== nuevoEstado || assigned) {
    await registrarEvento(sb, {
      reservaId: id,
      accion: nuevoEstado === "Cancelada" ? "cancelada" : "estado",
      detalle: `${estadoLegible(actual?.estado)} → ${estadoLegible(nuevoEstado)}${assigned ? ` · mesa ${assigned.join("+")}` : ""}${reabrir ? " · deshecho" : ""}${confirmarConflicto === true ? " · conflicto confirmado" : ""}`,
      actor: await actorPersonal(req),
    });
  }

  // Mantener el contador de no-shows del cliente al entrar o salir del estado NoShow.
  const clienteId = actual?.cliente_id;
  const antes = actual?.estado;
  if (clienteId && antes !== nuevoEstado && (antes === "NoShow" || nuevoEstado === "NoShow")) {
    const delta = nuevoEstado === "NoShow" ? 1 : -1;
    const { data: cliente } = await sb
      .from("clientes_reservas")
      .select("no_shows")
      .eq("id", clienteId)
      .single();
    if (cliente) {
      await sb
        .from("clientes_reservas")
        .update({ no_shows: Math.max(0, (cliente.no_shows ?? 0) + delta) })
        .eq("id", clienteId);
    }
  }

  return NextResponse.json({ ok: true });
}
