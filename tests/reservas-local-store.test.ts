import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { compareReservationListOrder, nombreDePila, tableCardFollowUps } from "../lib/reservas/helpers";
import {
  getMesasConEstado,
  loadMesas,
  canonicalMesaIds,
  cambiarMesas,
  choquesAlMover,
  saveReservas,
  createTableBlock,
  createReserva,
  editReserva,
  renombrarReserva,
  updateEstado,
  loadReservas,
  servicioParaHora,
  storeCreatedReservation,
  type ServicioLocal,
} from "../lib/reservas/local-store";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();

  get length() {
    return this.data.size;
  }

  clear() {
    this.data.clear();
  }

  getItem(key: string) {
    return this.data.get(key) ?? null;
  }

  key(index: number) {
    return Array.from(this.data.keys())[index] ?? null;
  }

  removeItem(key: string) {
    this.data.delete(key);
  }

  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

function setupBrowserStorage() {
  const storage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: globalThis,
  });
}

function futureDate(daysFromNow = 1): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  return date.toISOString().split("T")[0];
}

function reservaInput(
  overrides: Partial<Parameters<typeof createReserva>[0]> = {},
): Parameters<typeof createReserva>[0] {
  return {
    fecha: futureDate(),
    hora: "13:30",
    servicio: "comida" as ServicioLocal,
    personas: 2,
    nombre: "Cliente",
    telefono: "600000000",
    notas: "",
    origen: "manual",
    forceMesaIds: ["T1"],
    ...overrides,
  };
}

beforeEach(() => {
  setupBrowserStorage();
});

test("service switches after lunch closes at 17:00", () => {
  assert.equal(servicioParaHora("16:30"), "comida");
  assert.equal(servicioParaHora("16:59"), "comida");
  assert.equal(servicioParaHora("17:00"), "cena");
  assert.equal(servicioParaHora("19:00"), "cena");
});

test("a server-created walk-in is stored immediately for an optimistic table update", () => {
  storeCreatedReservation({
    id: "walkin-1",
    fecha: futureDate(),
    hora: "20:15",
    servicio: "cena",
    personas: 2,
    mesaIds: ["T12"],
    nombre: "Walk-In",
    origen: "walkin",
  });

  const stored = loadReservas().find((r) => r.id === "walkin-1");
  assert.equal(stored?.estado, "walkin");
  assert.equal(stored?.mesaIds[0], "T12");
  assert.ok(stored?.seatedAt);
});

test("manual table assignment blocks another reservation inside the 90-minute table window", () => {
  const fecha = futureDate();
  const first = createReserva(reservaInput({ fecha, hora: "13:30", forceMesaIds: ["T1"] }));
  assert.equal(first.ok, true);

  const conflict = createReserva(reservaInput({ fecha, hora: "14:30", forceMesaIds: ["T1"] }));
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.match(conflict.error, /1h30/);

  const allowed = createReserva(reservaInput({ fecha, hora: "15:00", forceMesaIds: ["T1"] }));
  assert.equal(allowed.ok, true);
});

test("larger parties keep the table blocked for their configured duration", () => {
  const fecha = futureDate();
  const first = createReserva(reservaInput({ fecha, hora: "13:30", personas: 4, forceMesaIds: ["T7"] }));
  assert.equal(first.ok, true);

  const conflict = createReserva(reservaInput({ fecha, hora: "15:00", personas: 4, forceMesaIds: ["T7"] }));
  assert.equal(conflict.ok, false);

  const allowed = createReserva(reservaInput({ fecha, hora: "15:30", personas: 4, forceMesaIds: ["T7"] }));
  assert.equal(allowed.ok, true);
});

test("editing a reservation cannot move it into another turn on the same table", () => {
  const fecha = futureDate();
  const first = createReserva(reservaInput({ fecha, hora: "13:30", forceMesaIds: ["T1"] }));
  const second = createReserva(reservaInput({ fecha, hora: "15:00", forceMesaIds: ["T1"] }));
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!second.ok) return;

  const edit = editReserva(second.reserva.id, { hora: "14:30" });
  assert.equal(edit.ok, false);

  const stored = loadReservas().find((r) => r.id === second.reserva.id);
  assert.equal(stored?.hora, "15:00");
});

test("table blocks reserve the selected table for their configured duration", () => {
  const fecha = futureDate();
  const block = createTableBlock({
    fecha,
    hora: "13:00",
    servicio: "comida",
    duracionMin: 60,
    mesaIds: ["T2"],
    notas: "Mantenimiento",
  });
  assert.equal(block.ok, true);

  const conflict = createReserva(reservaInput({ fecha, hora: "13:30", forceMesaIds: ["T2"] }));
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.match(conflict.error, /1h30|disponible/);

  const allowed = createReserva(reservaInput({ fecha, hora: "14:00", forceMesaIds: ["T2"] }));
  assert.equal(allowed.ok, true);
});


test("selected table time excludes a later walk-in and ends the historical window", () => {
  storeCreatedReservation({ id: "historical-walkin", fecha: "2026-08-26", hora: "20:30", servicio: "cena", personas: 2, mesaIds: ["T1"], nombre: "Test", origen: "walkin" });
  saveReservas(loadReservas().map(r => ({ ...r, seatedAt: "2026-08-26T18:30:00Z" })));
  const status = (hora: string) => getMesasConEstado("2026-08-26", "cena", hora).find(m => m.id === "T1")?.status;
  assert.equal(status("19:30"), "available");
  assert.equal(status("20:30"), "occupied");
  assert.equal(status("22:00"), "available");
  assert.equal(getMesasConEstado("2026-08-26", "cena").find(m => m.id === "T1")?.status, "occupied");
});

test("historical occupancy does not round a later arrival back into an earlier slot", () => {
  storeCreatedReservation({ id: "arrival-between-slots", fecha: "2026-08-26", hora: "19:37", servicio: "cena", personas: 2, mesaIds: ["T1"], nombre: "Test", origen: "walkin" });
  saveReservas(loadReservas().map(r => ({ ...r, seatedAt: "2026-08-26T17:37:00Z" })));
  assert.equal(getMesasConEstado("2026-08-26", "cena", "19:30").find(m => m.id === "T1")?.status, "available");
  assert.equal(getMesasConEstado("2026-08-26", "cena", "19:45").find(m => m.id === "T1")?.status, "occupied");
});

test("renaming a reservation only changes that reservation even with a shared phone", () => {
  const fecha = futureDate();
  const common = { fecha, hora: "19:00", servicio: "cena" as const, personas: 2, telefono: "600000001", nombre: "Nombre común", origen: "online" as const };
  storeCreatedReservation({ ...common, id: "booking-a", mesaIds: ["T1"] });
  storeCreatedReservation({ ...common, id: "booking-b", mesaIds: ["T2"] });
  assert.equal(renombrarReserva("booking-a", "  Ana López  ").ok, true);
  assert.equal(renombrarReserva("booking-b", "  ").ok, false);
  assert.equal(loadReservas().find((r) => r.id === "booking-a")?.nombre, "Ana López");
  assert.equal(loadReservas().find((r) => r.id === "booking-b")?.nombre, "Nombre común");
});

test("En espera does not seat the guest and preserves the reserved table", () => {
  const fecha = futureDate();
  storeCreatedReservation({
    id: "arrived", fecha, hora: "19:00", servicio: "cena", personas: 2,
    mesaIds: ["T1"], nombre: "Ana", origen: "online",
  });
  updateEstado("arrived", "llegada");
  const booking = loadReservas().find((r) => r.id === "arrived");
  assert.equal(booking?.estado, "llegada");
  assert.equal(booking?.seatedAt, undefined);
  assert.deepEqual(booking?.mesaIds, ["T1"]);
  assert.equal(getMesasConEstado(fecha, "cena", "19:00").find((m) => m.id === "T1")?.status, "reserved");
});

test("the reservations list sorts canceled bookings last without hiding them or reordering other statuses", () => {
  const rows = [
    { id: "canceled-later", estado: "cancelada", hora: "13:15", servicio: "comida" },
    { id: "confirmed-evening", estado: "confirmada", hora: "19:00", servicio: "cena" },
    { id: "canceled-first", estado: "Cancelada", hora: "13:00", servicio: "comida" },
    { id: "no-show", estado: "no-show", hora: "14:00", servicio: "comida" },
    { id: "confirmed-first", estado: "confirmada", hora: "13:00", servicio: "comida" },
  ];
  assert.deepEqual([...rows].sort(compareReservationListOrder).map((r) => r.id),
    ["confirmed-first", "no-show", "confirmed-evening", "canceled-first", "canceled-later"]);
});

test("T21 replaces stale tablet T28 and legacy bookings still mark the same table", () => {
  localStorage.setItem("karuma_tables_v4", JSON.stringify([
    { id: "T28", numero: 28, capacidad: 2, zona: "Interior" },
  ]));
  assert.deepEqual(loadMesas().map((m) => m.numero), Array.from({ length: 21 }, (_, i) => i + 1));
  assert.deepEqual(canonicalMesaIds(["T28", "T12", "T64", "T21"]), ["T21", "T12"]);

  const fecha = futureDate();
  const booking = createReserva(reservaInput({ fecha, forceMesaIds: ["T21"] }));
  assert.ok(booking.ok);
  saveReservas([{ ...booking.reserva, mesaIds: ["T64"] }]);
  assert.equal(getMesasConEstado(fecha, "comida", "13:45").find((m) => m.id === "T21")?.reserva?.id, booking.reserva.id);
});

test("staff can block T21 and move a reservation to it after the block is canceled", () => {
  const fecha = futureDate();
  const block = createTableBlock({ fecha, hora: "13:30", servicio: "comida", duracionMin: 90, mesaIds: ["T21"] });
  assert.ok(block.ok);
  const booking = createReserva(reservaInput({ fecha }));
  assert.ok(booking.ok);
  updateEstado(block.reserva.id, "cancelada");
  assert.ok(cambiarMesas(booking.reserva.id, ["T21"]).ok);
  assert.deepEqual(loadReservas().find((r) => r.id === booking.reserva.id)?.mesaIds, ["T21"]);
});

test("floor-plan cards show the next turn time and party size without repeating the current booking", () => {
  const current = { id: "in-service", hora: "13:07", estado: "walkin", personas: 7 };
  const future = { id: "next", hora: "15:15", estado: "confirmada", personas: 2 };
  const later = { id: "third", hora: "16:00", estado: "confirmada", personas: 4 };
  const canceled = { id: "canceled", hora: "14:30", estado: "cancelada", personas: 3 };
  const earlier = { id: "earlier", hora: "13:30", estado: "confirmada", personas: 1 };
  const agenda = [later, current, canceled, earlier, future];
  assert.deepEqual(tableCardFollowUps(agenda, current, "14:00").map((r) => [r.hora, r.personas]),
    [["15:15", 2], ["16:00", 4]]);
  assert.deepEqual(tableCardFollowUps(agenda, future, "14:00"), [later]);
  assert.deepEqual(tableCardFollowUps(agenda, later, "16:00"), []);
});

test("las tarjetas del plano muestran solo el nombre de pila", () => {
  assert.equal(nombreDePila("  Pablo Esteban Barco "), "Pablo");
  assert.equal(nombreDePila("Walk-In"), "Walk-In");
  assert.equal(nombreDePila("Sr. López Gil"), "Sr. López");
  assert.equal(nombreDePila(""), "Sin nombre");
  assert.equal(nombreDePila(null), "Sin nombre");
});

test("staff can move a booking onto a table where another party is seated", () => {
  const fecha = futureDate();
  const eva = createReserva(reservaInput({ fecha, nombre: "Eva", forceMesaIds: ["T13"] }));
  const samira = createReserva(reservaInput({ fecha, nombre: "Samira", forceMesaIds: ["T7"] }));
  assert.ok(eva.ok && samira.ok);
  updateEstado(eva.reserva.id, "sentada");
  assert.deepEqual(choquesAlMover(samira.reserva.id, "T13").map((r) => r.nombre), ["Eva"]);
  assert.ok(cambiarMesas(samira.reserva.id, ["T13"]).ok);
  const saved = loadReservas();
  assert.deepEqual(saved.find((r) => r.id === samira.reserva.id)?.mesaIds, ["T13"]);
  assert.deepEqual(saved.find((r) => r.id === eva.reserva.id)?.mesaIds, ["T13"]);
  assert.equal(saved.find((r) => r.id === eva.reserva.id)?.estado, "sentada");
});
