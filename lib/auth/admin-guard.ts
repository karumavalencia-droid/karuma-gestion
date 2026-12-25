import { NextResponse, type NextRequest } from "next/server";
import { isAdminSession } from "./admin-session";
import { SESSION_COOKIE_NAME, verifyActiveSessionToken } from "./session";

/**
 * Solo la sesión de Admin. Más estricto que `requireOwner`: el rol owner no
 * basta (ver admin-session.ts). Repite el bloqueo del middleware para que la
 * restricción no dependa de una sola capa. Devuelve null si puede pasar.
 */
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const user = await verifyActiveSessionToken(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!user) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  if (!isAdminSession(user)) {
    return NextResponse.json(
      { error: "Solo el administrador puede acceder a este módulo" },
      { status: 403 },
    );
  }
  return null;
}
