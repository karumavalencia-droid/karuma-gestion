import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { canViewKitchenForecast, KITCHEN_FORECAST_PATH } from "@/lib/kitchen/access";
import { isAdminSession } from "@/lib/auth/admin-session";
import {
  SESSION_COOKIE_NAME,
  verifyActiveSessionToken,
} from "@/lib/auth/session";
import { canManageReservations, isPublicReservationApiRequest, isReservationStaffPath } from "@/lib/reservas/security";

const PUBLIC_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/login/otp/request",
  "/api/auth/login/otp/verify",
  "/api/auth/register",
  "/api/auth/session",
  "/api/auth/logout",
  "/api/auth/password/request",
  "/api/auth/password/reset",
  // Id del despliegue activo: lo consulta cualquier pestaña, también la de
  // login, para avisar de que hay una versión nueva. No expone nada nuevo (ese
  // id ya viaja en la query ?dpl= de los assets).
  "/api/version",
]);

// Módulos confidenciales: SOLO la sesión de Admin (usuario + contraseña + SMS).
// No basta el rol owner: las cuentas de oficina entran por OTP con el rol de su
// ficha, y la única que existe hoy tiene rol owner, así que filtrar por rol no
// las dejaría fuera.
const ADMIN_ONLY_PREFIXES = [
  "/ceo",
  "/ai-gerente",
  "/datos",
  "/objetivo",
  "/profit",
  "/finanzas",
  "/documentos",
  "/vision",
  // APIs que alimentan solo a esos módulos. /api/sales/daily NO entra: lo usa
  // el dashboard, que la oficina sí ve.
  "/api/ceo",
  "/api/sales/status",
  "/api/sales/import",
  "/api/sales/migrate-blob",
  "/api/gastos",
  "/api/documentos",
  "/api/finanzas",
  "/api/profit",
  "/api/vision",
];

// Inbox (mensajes y reseñas): gestión, nunca cuentas de empleado.
const GESTION_ONLY_PREFIXES = ["/mensajes", "/api/inbox"];
const ROLES_GESTION = new Set(["owner", "manager"]);

// Portal del empleado: rutas permitidas para cuentas con employeeId.
const EMPLOYEE_PAGES = new Set([
  "/my-attendance",
  "/my-schedule",
  "/my-payroll",
  "/announcements",
  "/coach",
  "/recetas",
]);
const EMPLOYEE_API_PREFIXES = [
  // Registrar su propio correo: lo pide el portal nada más entrar.
  "/api/portal/correo",
  "/api/attendance/me",
  "/api/attendance/colleagues",
  "/api/schedule/me",
  "/api/announcements/me",
  "/api/coach/",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const host = request.nextUrl.hostname.toLowerCase();

  // La web del restaurante es pública, también para usuarios con sesión.
  if (pathname === "/" && ["karuma.es", "www.karuma.es", "localhost"].includes(host)) {
    return NextResponse.rewrite(new URL("/web", request.url));
  }


  if (
    ["/web", "/en", "/it", "/fr", "/restaurante", "/contacto", "/privacidad"].includes(pathname) ||
    PUBLIC_PATHS.has(pathname) ||
    // Endpoints de login (OTP, admin 2FA, registro): siempre públicos.
    pathname.startsWith("/api/auth/login") ||
    pathname === "/api/auth/register" ||
    pathname === "/reservas" ||
    pathname.startsWith("/reservas/") ||
    pathname === "/carta" ||
    pathname === "/grupos" ||
    // KARUMA PLAY: juegos de mesa y alta en Club KARUMA, sin sesión.
    pathname === "/play" ||
    (request.method === "POST" && ["/api/club/registro", "/api/play/evento", "/api/play/feedback"].includes(pathname)) ||
    pathname.startsWith("/carta/") ||
    isPublicReservationApiRequest(pathname, request.method) ||
    // El equipo de las cámaras no tiene sesión: se identifica con su clave.
    (request.method === "POST" && pathname === "/api/vision/estado") ||
    pathname.startsWith("/api/cron/") ||
    pathname === "/api/stock/import-template" ||
    pathname === "/api/stock/from-invoices"
  ) {
    return NextResponse.next();
  }

  const user = await verifyActiveSessionToken(
    request.cookies.get(SESSION_COOKIE_NAME)?.value,
  );

  if (
    pathname === "/api/attendance/kiosk" ||
    pathname === "/kiosk" ||
    pathname.startsWith("/kiosk/")
  ) {
    if (user?.employeeId && !pathname.startsWith("/api/")) {
      return NextResponse.redirect(new URL("/my-attendance", request.url));
    }
    return NextResponse.next();
  }

  if (pathname === "/login") {
    return user
      ? NextResponse.redirect(
          new URL(user.employeeId ? "/my-attendance" : "/dashboard", request.url),
        )
      : NextResponse.next();
  }

  if (user) {
    // A legacy PIN proves only possession of the old shared code. Until the
    // employee verifies an email and creates a private password, it can be
    // used only for activation and attendance — never for payroll.
    if (
      user.employeeId &&
      user.authMethod === "legacy_pin" &&
      pathname !== "/my-attendance" &&
      pathname !== "/api/portal/correo" &&
      !pathname.startsWith("/api/portal/correo/") &&
      !pathname.startsWith("/api/attendance/") &&
      pathname !== "/api/auth/session" &&
      pathname !== "/api/auth/logout"
    ) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "Debes verificar tu correo y crear tu contraseña" },
          { status: 403 },
        );
      }
      return NextResponse.redirect(new URL("/my-attendance", request.url));
    }

    // Módulos confidenciales: solo la sesión de Admin.
    if (
      ADMIN_ONLY_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      ) &&
      !isAdminSession(user)
    ) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "Solo el administrador puede acceder a este módulo" },
          { status: 403 },
        );
      }
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    // Inbox: owner y encargado. Los endpoints repiten la comprobación con
    // requireInbox, para no depender de una sola capa.
    if (
      GESTION_ONLY_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      ) &&
      (!ROLES_GESTION.has(user.role) || user.employeeId)
    ) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "Solo propietario y encargado pueden acceder a los mensajes" },
          { status: 403 },
        );
      }
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }

    // Los anuncios (tablero de traspaso) y Karuma Coach también son visibles
    // para cuentas de gestión.
    if (
      !user.employeeId &&
      EMPLOYEE_PAGES.has(pathname) &&
      pathname !== "/announcements" &&
      pathname !== "/coach"
    ) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
    if (
      user.employeeId &&
      !(canManageReservations(user) && isReservationStaffPath(pathname)) &&
      !EMPLOYEE_PAGES.has(pathname) &&
      !(pathname === KITCHEN_FORECAST_PATH && canViewKitchenForecast(user.role)) &&
      !(request.method === "GET" && (pathname === "/api/nominas" || /^\/api\/nominas\/[0-9a-f-]+(?:\/download)?$/i.test(pathname))) &&
      !EMPLOYEE_API_PREFIXES.some((prefix) => pathname.startsWith(prefix)) &&
      !(pathname === "/api/recetas" && request.method === "GET")
    ) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "当前员工账号只能使用个人打卡功能" },
          { status: 403 },
        );
      }
      return NextResponse.redirect(new URL("/my-attendance", request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }

  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|.*\\..*).*)",
  ],
};
