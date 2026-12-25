import type { NextRequest } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifyActiveSessionToken,
  type SessionUser,
} from "@/lib/auth/session";

const PUBLIC_RESERVATION_API_REQUESTS = new Set([
  "GET /api/reservas/config",
  "GET /api/reservas/disponibilidad",
  "POST /api/reservas/crear",
  "POST /api/reservas/discovery",
  "POST /api/reservas/lista-espera",
  // Enlace del cliente para cambiar o cancelar (protegido por la firma del enlace)
  "GET /api/reservas/cliente",
  "POST /api/reservas/cliente",
]);

const RESERVATION_STAFF_PAGES = new Set([
  "/dashboard/frente", "/dashboard/recepcion", "/dashboard/reservas", "/dashboard/sala", "/dashboard/hoy", "/dashboard/mesa-view",
]);
const RESERVATION_STAFF_APIS = new Set([
  "/api/reservas/historial-dia", "/api/reservas/frente", "/api/reservas/recepcion", "/api/reservas/pos",
  "/api/reservas/voice-move", "/api/reservas/voz/oir", "/api/reservas/voz/entender", "/api/reservas/dia", "/api/reservas/clientes",
  "/api/reservas/actualizar", "/api/reservas/actualizar-estado", "/api/reservas/historial",
  "/api/reservas/lista-espera", "/api/reservas/reenviar-confirmacion", "/api/reservas/enviar-review",
]);
export function isReservationStaffPath(pathname: string): boolean {
  return RESERVATION_STAFF_PAGES.has(pathname) || RESERVATION_STAFF_APIS.has(pathname);
}

const RESERVATION_ORIGINS = new Set(["online", "telefono", "walkin", "manual"]);

export type ReservationOrigin = "online" | "telefono" | "walkin" | "manual";

export function isPublicReservationApiRequest(pathname: string, method: string): boolean {
  return PUBLIC_RESERVATION_API_REQUESTS.has(`${method.toUpperCase()} ${pathname}`);
}

export function isReservationOrigin(value: unknown): value is ReservationOrigin {
  return typeof value === "string" && RESERVATION_ORIGINS.has(value);
}

export function canManageReservations(user: SessionUser | null): boolean {
  return Boolean(user && user.authMethod !== "legacy_pin" && (user.role === "owner" || user.role === "manager"));
}

export async function isReservationStaffRequest(request: NextRequest): Promise<boolean> {
  const user = await verifyActiveSessionToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value,
  );
  return canManageReservations(user);
}

export function reservationCreationNeedsStaff(input: {
  origen?: unknown;
  bloqueo?: unknown;
  forceMesaIds?: unknown;
  duracionMin?: unknown;
  confirmarConflicto?: unknown;
}): boolean {
  const origen = input.origen ?? "online";
  return (
    origen !== "online" ||
    input.bloqueo === true ||
    typeof input.confirmarConflicto !== "undefined" ||
    typeof input.forceMesaIds !== "undefined" ||
    typeof input.duracionMin !== "undefined"
  );
}
