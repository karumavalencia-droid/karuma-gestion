import assert from "node:assert/strict";
import test from "node:test";
import { asignarMesa, calcularSlotsDisponibles } from "../lib/reservas/disponibilidad";
import { canMarkNoShow } from "../lib/reservas/helpers";
import type { Mesa, Reserva, ReservasConfig } from "../lib/reservas/types";
import { staffTableConflicts, staffTableIds } from "../lib/reservas/staff-tables";

const config: ReservasConfig = {
  reservas_online_activas: true,
  max_personas_online: 6,
  intervalo_min: 15,
  turno_gap_min: 0,
  duracion_1_2_min: 90,
  duracion_3_4_min: 120,
  duracion_5_6_min: 150,
  dias_max_antelacion: 7,
  capacidad_online_pct: 100,
  comida_inicio: "13:00",
  comida_fin: "15:00",
  cena_inicio: "20:00",
  cena_fin: "22:00",
  telefono: null,
  whatsapp: null,
  google_review_link: null,
};

function mesa(id: number, capacidad: number, adyacentes: number[]): Mesa {
  return {
    id,
    numero: id,
    capacidad,
    zona: "Interior",
    combinable: true,
    activa: true,
    pos_x: null,
    pos_y: null,
    adjacent_mesa_ids: adyacentes,
  };
}

function reserva(mesaIds: number[], hora = "14:00", duracion = 60): Reserva {
  return {
    id: `reserva-${mesaIds.join("-")}`,
    cliente_id: null,
    fecha: "2026-08-01",
    hora_inicio: hora,
    duracion_min: duracion,
    servicio: "comida",
    personas: 2,
    mesa_ids: mesaIds,
    estado: "Confirmada",
    notas: null,
    origen: "telefono",
    confirmation_email_sent_at: null,
    review_email_sent_at: null,
    created_at: "2026-07-20T00:00:00Z",
  };
}

test("6 guests can use a connected row of three free two-person tables", () => {
  const mesas = [
    mesa(1, 2, [2]),
    mesa(2, 2, [1, 3]),
    mesa(3, 2, [2]),
  ];
  assert.deepEqual(asignarMesa(mesas, [], "2026-08-01", "13:00", 150, 6, config), [1, 2, 3]);
});

test("6 guests prefer an adjacent four-person plus two-person table pair", () => {
  const mesas = [mesa(1, 4, [2]), mesa(2, 2, [1])];
  assert.deepEqual(asignarMesa(mesas, [], "2026-08-01", "13:00", 150, 6, config), [1, 2]);
});

test("5 guests use an adjacent pair only when both tables are free for the entire booking", () => {
  const mesas = [mesa(1, 4, [2]), mesa(2, 2, [1])];
  assert.deepEqual(asignarMesa(mesas, [], "2026-08-01", "13:00", 150, 5, config), [1, 2]);
  for (const id of [1, 2]) {
    assert.equal(asignarMesa(mesas, [reserva([id], "14:30")], "2026-08-01", "13:00", 150, 5, config), null);
  }
});

test("four scattered two-person tables cannot be combined", () => {
  const mesas = [mesa(1, 2, []), mesa(2, 2, []), mesa(3, 2, []), mesa(4, 2, [])];
  assert.equal(asignarMesa(mesas, [], "2026-08-01", "13:00", 150, 6, config), null);
});

test("a conflict anywhere in the requested interval rejects the whole combination", () => {
  const mesas = [
    mesa(1, 2, [2]),
    mesa(2, 2, [1, 3]),
    mesa(3, 2, [2]),
  ];
  const conflicto = reserva([2], "14:30", 60);
  assert.equal(
    asignarMesa(mesas, [conflicto], "2026-08-01", "13:00", 150, 6, config),
    null,
  );
});

test("only 19:00 stays open when every table is occupied; 19:15 and 19:30 close", () => {
  const full = [{ ...reserva([12], "19:00", 150), servicio: "cena" as const }];
  const slots = calcularSlotsDisponibles([mesa(12, 2, [])], full,
    { ...config, cena_inicio: "19:00" }, "2026-08-01", "cena", 2);
  assert.deepEqual(slots.slice(0, 4), [
    { hora: "19:00", disponible: true }, { hora: "19:15", disponible: false },
    { hora: "19:30", disponible: false }, { hora: "19:45", disponible: false },
  ]);
});

test("19:15 and 19:30 ignore the online quota while a table is free; 19:45 keeps it", () => {
  const day = "2026-08-01";
  const booked = [{ ...reserva([12], "19:00", 150), servicio: "cena" as const, origen: "online" as const, personas: 2 }];
  const slots = calcularSlotsDisponibles([mesa(12, 2, []), mesa(13, 2, [])], booked,
    { ...config, cena_inicio: "19:00", capacidad_online_pct: 50 }, day, "cena", 2);
  assert.deepEqual(slots.slice(0, 4).map((s) => s.disponible), [true, true, true, false]);
});

test("a booking can be marked as no-show only once its Madrid time has passed", () => {
  const now = new Date("2026-12-24T20:10:00Z"); // 21:10 en Madrid
  const r = { estado: "confirmada", fecha: "2026-12-24", hora: "21:00" };
  assert.equal(canMarkNoShow(r, now), true);
  assert.equal(canMarkNoShow({ ...r, hora: "21:15" }, now), false);
  assert.equal(canMarkNoShow({ ...r, fecha: "2026-12-25", hora: "13:00" }, now), false);
  for (const estado of ["sentada", "walkin", "finished", "cancelada", "no-show", "llegada"]) {
    assert.equal(canMarkNoShow({ ...r, estado }, now), false);
  }
});

test("lunch occupancy does not block dinner; ordinary reservation holds expire at 150 minutes", () => {
  const day = "2026-08-01";
  const lunch = { ...reserva([12], "17:45", 180), estado: "Sentado" as const };
  assert.deepEqual(asignarMesa([mesa(12, 2, [])], [lunch], day, "19:45", 90, 2, config, "cena"), [12]);
  const dinner = { ...lunch, hora_inicio: "19:00", servicio: "cena" as const };
  assert.deepEqual(asignarMesa([mesa(12, 2, [])], [dinner], day, "21:30", 90, 2, { ...config, turno_gap_min: 30 }, "cena"), [12]);
});

test("staff confirm overlaps on manual assignments but an upcoming booking does not prevent physical seating", () => {
  const day = "2026-08-01";
  const upcoming = { ...reserva([12], "19:45", 90), servicio: "cena" as const };
  assert.equal(staffTableConflicts([upcoming], day, "cena", "19:00", 90, [12, 13]), true);
  assert.equal(staffTableConflicts([upcoming], day, "cena", "19:00", 90, [12, 13], undefined, true), false);
  assert.equal(staffTableConflicts([{ ...upcoming, estado: "WalkIn" }], day, "cena", "19:00", 90, [12, 13], undefined, true), true);
  assert.equal(staffTableConflicts([{ ...upcoming, estado: "Sentado", servicio: "comida" }], day, "cena", "19:00", 90, [12, 13], undefined, true), false);
  assert.deepEqual(staffTableIds([12, 13, 12]), [12, 13]);
  assert.equal(staffTableIds([12, "13"]), null);
});

test("staff table blocks validate their full duration without extending ordinary reservation holds", () => {
  const day = "2026-08-01";
  const lateBooking = { ...reserva([12], "22:00", 90), servicio: "cena" as const };
  const existingBlock = { ...reserva([12], "19:00", 240), servicio: "cena" as const,
    personas: 0, notas: "[BLOQUEO_MESA]", origen: "manual" as const };

  assert.equal(staffTableConflicts([lateBooking], day, "cena", "19:00", 240, [12], undefined, false, true), true);
  assert.equal(staffTableConflicts([lateBooking], day, "cena", "18:00", 240, [12], undefined, false, true), false);
  assert.equal(staffTableConflicts([lateBooking], day, "cena", "19:00", 240, [12]), false);
  assert.equal(staffTableConflicts([existingBlock], day, "cena", "22:00", 90, [12]), true);
});
