import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { canMoveReservation, isTableBlockReservation, normalizeReservationName } from "@/lib/reservas/helpers";
import { MAX_RESERVATION_HOLD_MIN } from "@/lib/reservas/disponibilidad";
import { staffTableConflicts, staffTableIds } from "@/lib/reservas/staff-tables";
import type { EstadoReserva, Reserva, ReservasConfig } from "@/lib/reservas/types";
import type { DbReserva } from "@/lib/supabase/types";
import { isReservationStaffRequest } from "@/lib/reservas/security";
import { actorPersonal, estadoLegible, registrarEvento } from "@/lib/reservas/historial";

type ActualizarReservaBody = {
  action: "seat" | "liberar" | "estado" | "cambiar-mesa" | "intercambiar" | "editar" | "renombrar" | "asistencia";
  id: string;
  /** Solo en "intercambiar": la otra reserva. */
  otraId?: string;
  estado?: EstadoReserva;
  /** Solo en "asistencia": true si el cliente ha confirmado por teléfono que viene; false lo quita. */
  confirmada?: boolean;
  mesaIds?: number[];
  reactivar?: boolean;
  desdeCancelada?: boolean;
  confirmarConflicto?: boolean;
  servicio?: Reserva["servicio"];
  personas?: number;
  /** Solo al deshacer un cambio de personas: la duración que tenía la reserva. */
  duracionMin?: number;
  nombre?: unknown;
  telefono?: unknown;
  notas?: unknown;
  fecha?: string;
  hora?: string;
};

type ReservaUpdate = Partial<Omit<DbReserva, "id" | "created_at" | "updated_at">>;

function duracionPorPersonas(personas: number, config: ReservasConfig): number {
  return Math.min(MAX_RESERVATION_HOLD_MIN, personas <= 2 ? config.duracion_1_2_min : (personas <= 4 ? config.duracion_3_4_min : config.duracion_5_6_min));
}

/** Dos reservas se cambian las mesas en una sola petición: o cambian las dos, o ninguna. */
async function intercambiar(req: NextRequest, supabase: NonNullable<ReturnType<typeof getSupabaseAdmin>>, id: string, otraId?: string) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!otraId || otraId === id) return fail("Faltan las dos reservas del intercambio", 400);
  const { data: pair, error: pairError } = await supabase.from("reservas").select("*").in("id", [id, otraId]);
  if (pairError) return fail("No se pudieron cargar las reservas", 500);
  const a = pair?.find((r) => r.id === id), b = pair?.find((r) => r.id === otraId);
  if (!a || !b) return fail("Reserva no encontrada", 404);
  if ([a, b].some((r) => isTableBlockReservation(r as Reserva) || !canMoveReservation((r as Reserva).estado))) return fail("Una de las reservas no permite cambiar de mesa", 409);
  if (a.fecha !== b.fecha || a.servicio !== b.servicio) return fail("Las reservas no son del mismo servicio", 409);
  const idsA = staffTableIds(a.mesa_ids), idsB = staffTableIds(b.mesa_ids);
  if (!idsA || !idsB || idsA.some((x) => idsB.includes(x))) return fail("Las mesas han cambiado. Actualiza el plano.", 409);

  const [tables, bookings] = await Promise.all([
    supabase.from("mesas").select("id").eq("activa", true).in("id", [...idsA, ...idsB]),
    supabase.from("reservas").select("*").eq("fecha", a.fecha).eq("servicio", a.servicio),
  ]);
  if (tables.error || bookings.error) return fail("No se pudieron validar las mesas", 500);
  if (tables.data?.length !== idsA.length + idsB.length) return fail("Una de las mesas seleccionadas no está activa", 400);

  const others = ((bookings.data ?? []) as Reserva[]).filter((r) => r.id !== a.id && r.id !== b.id);
  const moves = [{ row: a, from: idsA, to: idsB }, { row: b, from: idsB, to: idsA }];
  const saved = await Promise.all(moves.map(({ row, to }) => supabase.from("reservas")
    .update({ mesa_ids: to }).eq("id", row.id).eq("updated_at", row.updated_at).select("id, updated_at").maybeSingle()));
  if (saved.some((x) => x.error || !x.data)) {
    // Una no entró: la que sí entró vuelve a su mesa.
    const undone = await Promise.all(moves.map(async ({ row, from }, i) => {
      const done = saved[i].data;
      if (!done) return true;
      const back = await supabase.from("reservas").update({ mesa_ids: from }).eq("id", row.id).eq("updated_at", done.updated_at).select("id").maybeSingle();
      return !back.error && Boolean(back.data);
    }));
    return undone.every(Boolean)
      ? fail("Una reserva cambió en otro dispositivo. No se ha intercambiado nada; inténtalo otra vez.", 409)
      : fail("El intercambio quedó a medias. Revisa las mesas de las dos reservas.", 500);
  }

  const actor = await actorPersonal(req);
  await Promise.all(moves.map(({ row, to }) => registrarEvento(supabase, {
    reservaId: row.id,
    accion: "mesa",
    detalle: [
      ...(staffTableConflicts(others, row.fecha, row.servicio as Reserva["servicio"], row.hora_inicio, row.duracion_min, to, row.id, ["Sentado", "WalkIn"].includes(row.estado)) ? ["solapamiento por edición manual"] : []),
      `mesa ${to.join("+")}`,
    ].join(" · "),
    actor,
  })));
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  if (!(await isReservationStaffRequest(req))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const body = await req.json() as ActualizarReservaBody;

  const { action, id, estado, mesaIds } = body;

  if (!action || !id) {
    return NextResponse.json({ error: "Faltan campos obligatorios" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase no configurado" }, { status: 503 });
  }

  if (action === "intercambiar") return intercambiar(req, supabase, id, body.otraId);

  let update: ReservaUpdate;
  let previousUpdatedAt: string | null = null;

  let manualOverlap = false;
  async function checkTables(reserva: Reserva, ids: number[], fecha: string, servicio: Reserva["servicio"], hora: string, duracion: number, live = false) {
    const [{ data: tables, error: tablesError }, { data: bookings, error: bookingsError }] = await Promise.all([
      supabase!.from("mesas").select("id").eq("activa", true).in("id", ids),
      supabase!.from("reservas").select("*").eq("fecha", fecha).eq("servicio", servicio),
    ]);
    if (tablesError || bookingsError) return NextResponse.json({ error: "No se pudieron validar las mesas" }, { status: 500 });
    if (tables?.length !== ids.length) return NextResponse.json({ error: "Una de las mesas seleccionadas no está activa" }, { status: 400 });
    if (staffTableConflicts((bookings ?? []) as Reserva[], fecha, servicio, hora, duracion, ids, reserva.id, live) && body.confirmarConflicto !== true) {
      if (action === "cambiar-mesa" || (action === "editar" && !body.reactivar)) {
        manualOverlap = true;
        return null;
      }
      return NextResponse.json({ error: "La mesa solapa con una reserva o una ocupación.", requiereConfirmacion: true }, { status: 409 });
    }
    return null;
  }

  switch (action) {
    case "renombrar": {
      const nombre = normalizeReservationName(body.nombre);
      if (!nombre) return NextResponse.json({ error: "Indica un nombre de entre 1 y 120 caracteres." }, { status: 400 });
      const { data: actual, error } = await supabase.from("reservas").select("id, notas").eq("id", id).maybeSingle();
      if (error) return NextResponse.json({ error: "No se pudo cargar la reserva" }, { status: 500 });
      if (!actual || isTableBlockReservation(actual)) return NextResponse.json({ error: "Reserva no encontrada" }, { status: 404 });
      update = { nombre_reserva: nombre };
      break;
    }

    case "asistencia": {
      if (typeof body.confirmada !== "boolean") return NextResponse.json({ error: "Falta indicar si viene" }, { status: 400 });
      const { data: actual, error } = await supabase.from("reservas").select("id, notas, estado, updated_at").eq("id", id).maybeSingle();
      if (error) return NextResponse.json({ error: "No se pudo cargar la reserva" }, { status: 500 });
      if (!actual || isTableBlockReservation(actual)) return NextResponse.json({ error: "Reserva no encontrada" }, { status: 404 });
      if (actual.estado !== "Confirmada") return NextResponse.json({ error: "Esta reserva ya no está pendiente de llegar. Actualiza el plano." }, { status: 409 });
      previousUpdatedAt = actual.updated_at;
      update = { attendance_confirmed_at: body.confirmada ? new Date().toISOString() : null };
      break;
    }

    case "seat":
      {
        const { data: actual } = await supabase
          .from("reservas")
          .select("id, notas")
          .eq("id", id)
          .single();
        if (actual && isTableBlockReservation(actual)) {
          return NextResponse.json({ error: "Un bloqueo de mesa no se puede sentar" }, { status: 409 });
        }
      }
      update = { estado: "Sentado" as EstadoReserva };
      break;
    case "liberar":
      update = { estado: "Finalizada" as EstadoReserva };
      break;
    case "estado":
      if (!estado) return NextResponse.json({ error: "Falta estado" }, { status: 400 });
      update = { estado };
      break;
    case "cambiar-mesa": {
      const ids = staffTableIds(mesaIds);
      if (!ids) return NextResponse.json({ error: "Mesas no válidas" }, { status: 400 });
      const { data: actual } = await supabase.from("reservas").select("*").eq("id", id).single();
      if (!actual) return NextResponse.json({ error: "Reserva no encontrada" }, { status: 404 });
      const reserva = actual as Reserva;
      if (isTableBlockReservation(reserva) || !canMoveReservation(reserva.estado)) {
        return NextResponse.json({ error: "Esta reserva no permite cambiar de mesa" }, { status: 409 });
      }
      const error = await checkTables(reserva, ids, reserva.fecha, reserva.servicio, reserva.hora_inicio, reserva.duracion_min, ["Sentado", "WalkIn"].includes(reserva.estado));
      if (error) return error;
      previousUpdatedAt = actual.updated_at;
      update = { mesa_ids: ids };
      break;
    }
    case "editar":
      {
        const [{ data: actual }, { data: configData }] = await Promise.all([
          supabase.from("reservas").select("*").eq("id", id).single(),
          supabase.from("reservas_config").select("*").eq("id", 1).single(),
        ]);
        if (!actual || !configData) {
          return NextResponse.json({ error: "Reserva o configuración no encontrada" }, { status: 404 });
        }

        const reserva = actual as Reserva;
        if (isTableBlockReservation(reserva)) {
          return NextResponse.json({ error: "Edita el bloqueo desde el plano de mesas" }, { status: 409 });
        }
        const restore = body.reactivar === true;
        if ((restore || body.desdeCancelada === true) && reserva.estado !== "Cancelada") {
          return NextResponse.json({ error: "La reserva ya no está cancelada. Actualiza el plano." }, { status: 409 });
        }
        const config = configData as ReservasConfig;
        const nextPersonas =
          typeof body.personas === "number" && body.personas > 0 ? body.personas : reserva.personas;
        const nextFecha = body.fecha && body.fecha.length >= 8 ? body.fecha : reserva.fecha;
        const nextHora = body.hora && body.hora.length >= 4 ? body.hora : reserva.hora_inicio;
        const nextDuracion = Number.isInteger(body.duracionMin) && body.duracionMin! >= 15 && body.duracionMin! <= 480 ? body.duracionMin! : duracionPorPersonas(nextPersonas, config);
        const nextServicio = body.servicio ?? reserva.servicio;
        if (nextServicio !== "comida" && nextServicio !== "cena") return NextResponse.json({ error: "Servicio no válido" }, { status: 400 });
        const currentIds = reserva.mesa_ids ?? [];
        const nextMesaIds = typeof mesaIds === "undefined" ? currentIds : staffTableIds(mesaIds);
        if (!nextMesaIds) return NextResponse.json({ error: "Mesas no válidas" }, { status: 400 });
        const mesaCambiada = nextMesaIds.length !== currentIds.length || nextMesaIds.some((mesaId) => !currentIds.includes(mesaId));
        if (restore && !nextMesaIds.length) return NextResponse.json({ error: "Selecciona una mesa para reactivar." }, { status: 400 });
        if (nextMesaIds.length && (restore || mesaCambiada || nextFecha !== reserva.fecha || nextHora.slice(0, 5) !== reserva.hora_inicio.slice(0, 5) || nextServicio !== reserva.servicio || nextPersonas !== reserva.personas)) {
          const error = await checkTables(reserva, nextMesaIds, nextFecha, nextServicio, nextHora, nextDuracion);
          if (error) return error;
        }
        previousUpdatedAt = actual.updated_at;

        update = {};
        if (body.nombre !== undefined) {
          const nombre = normalizeReservationName(body.nombre);
          if (!nombre) return NextResponse.json({ error: "Indica un nombre válido." }, { status: 400 });
          update.nombre_reserva = nombre;
        }
        if (body.notas !== undefined) {
          if (typeof body.notas !== "string" || isTableBlockReservation({ notas: body.notas.trim() })) {
            return NextResponse.json({ error: "Notas no válidas." }, { status: 400 });
          }
          update.notas = body.notas.trim();
        }
        if (body.telefono !== undefined) {
          const telefono = typeof body.telefono === "string" ? body.telefono.trim() : "";
          if (!/^\+?[\d ().-]{5,31}$/.test(telefono) || telefono.replace(/\D/g, "").length < 5 || !update.nombre_reserva) {
            return NextResponse.json({ error: "Revisa el teléfono y el nombre." }, { status: 400 });
          }
          // Relink this booking only. Never change another guest's contact details.
          const clients = supabase.from("clientes_reservas");
          const found = await clients.select("id").eq("telefono", telefono).maybeSingle();
          if (found.error) return NextResponse.json({ error: "No se pudo verificar el teléfono." }, { status: 409 });
          if (found.data) {
            update.cliente_id = found.data.id;
          } else {
            const created = await clients.insert({ nombre: update.nombre_reserva, telefono, email: null, visitas: 0 }).select("id").single();
            if (!created.data || created.error) return NextResponse.json({ error: "No se pudo guardar el teléfono." }, { status: 409 });
            update.cliente_id = created.data.id;
          }
        }
        if (restore) update.estado = "Confirmada";
        if (typeof body.personas === "number" && body.personas > 0) {
          update.personas = body.personas;
          update.duracion_min = nextDuracion;
        }
        if (body.fecha && body.fecha.length >= 8) update.fecha = body.fecha;
        if (body.hora && body.hora.length >= 4) update.hora_inicio = body.hora;
        if (body.servicio) update.servicio = nextServicio;
        if (mesaCambiada && nextMesaIds) update.mesa_ids = nextMesaIds;
      }
      if (Object.keys(update).length === 0) {
        return NextResponse.json({ error: "Nada que actualizar" }, { status: 400 });
      }
      break;
    default:
      return NextResponse.json({ error: "Acción desconocida" }, { status: 400 });
  }

  let mutation = supabase.from("reservas").update(update).eq("id", id);
  if (previousUpdatedAt) mutation = mutation.eq("updated_at", previousUpdatedAt);
  const { data: changed, error } = await mutation.select("id").maybeSingle();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!changed) return NextResponse.json({ error: "La reserva cambió. Actualiza la lista e inténtalo otra vez." }, { status: 409 });

  const partes: string[] = [];
  if (manualOverlap) partes.push("solapamiento por edición manual");
  else if (body.confirmarConflicto === true) partes.push("conflicto confirmado por el personal");
  if (update.cliente_id) partes.push("teléfono actualizado");
  if (update.notas !== undefined) partes.push("notas actualizadas");
  if (update.nombre_reserva) partes.push("nombre de la reserva actualizado");
  if (update.fecha) partes.push(`día ${update.fecha}`);
  if (update.hora_inicio) partes.push(`hora ${String(update.hora_inicio).slice(0, 5)}`);
  if (update.personas) partes.push(`${update.personas} pers.`);
  if (update.mesa_ids) partes.push(`mesa ${update.mesa_ids.join("+")}`);
  if (update.attendance_confirmed_at !== undefined) partes.push(update.attendance_confirmed_at ? "Asistencia confirmada por teléfono" : "Confirmación de asistencia quitada");
  if (update.estado) partes.push(estadoLegible(update.estado));
  await registrarEvento(supabase, {
    reservaId: id,
    accion: action === "cambiar-mesa" ? "mesa" : (action === "editar" || action === "renombrar") ? "cambiada" : update.estado === "Cancelada" ? "cancelada" : "estado",
    detalle: partes.join(" · "),
    actor: await actorPersonal(req),
  });

  return NextResponse.json({ ok: true });
}
