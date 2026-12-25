"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Bot,
  Calculator,
  CalendarCheck,
  CalendarDays,
  Cctv,
  ChefHat,
  ChevronDown,
  Crown,
  Database,
  Flame,
  FolderLock,
  Inbox,
  LayoutDashboard,
  Leaf,
  Megaphone,
  MessageSquare,
  Package,
  PackageSearch,
  PanelLeftClose,
  PieChart,
  Settings,
  ShoppingBasket,
  Snowflake,
  Sparkles,
  Store,
  Star,
  Target,
  Timer,
  Truck,
  Users,
  UserCheck,
  Wallet,
  X,
} from "lucide-react";
import { ERP_NAV_ROUTES, type ErpNavRoute } from "@/lib/layout/navigation";
import { KarumaLogo } from "@/components/brand/KarumaLogo";
import { useAuth } from "@/lib/auth/AuthProvider";
import { isAdminSession } from "@/lib/auth/admin-session";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { ROUTE_NAV_KEY } from "@/lib/i18n/translations";

// Módulos confidenciales: la entrada solo se muestra en la sesión de Admin
// (el middleware bloquea además el acceso directo por URL).
const ADMIN_ONLY_ROUTES = new Set<ErpNavRoute>([
  "/ceo",
  "/ai-gerente",
  "/datos",
  "/objetivo",
  "/profit",
  "/finanzas",
  "/documentos",
  "/vision",
]);

// Módulos todavía no utilizados: mantenemos sus páginas disponibles, pero
// ocultamos sus accesos del menú hasta que el restaurante decida activarlos.
const HIDDEN_NAV_ROUTES = new Set<ErpNavRoute>([
  "/dashboard",
  "/attendance",
  "/marketing",
  "/mensajes",
  "/reviews",
  "/delivery",
  "/food-cost",
  "/cocina",
  "/announcements",
  "/coach",
]);

const NAV_ICONS: Record<ErpNavRoute, LucideIcon> = {
  "/dashboard": LayoutDashboard,
  "/ceo": Crown,
  "/ai-gerente": Sparkles,
  "/datos": Database,
  "/objetivo": Target,
  "/profit": PieChart,
  "/finanzas": Wallet,
  "/documentos": FolderLock,
  "/vision": Cctv,
  "/attendance": UserCheck,
  "/staff": Users,
  "/schedule": CalendarDays,
  "/marketing": Megaphone,
  "/mensajes": Inbox,
  "/reviews": Star,
  "/delivery": Truck,
  "/facturas": ShoppingBasket,
  "/food-cost": Calculator,
  "/recetas": ChefHat,
  "/cocina": Flame,
  "/dashboard/reservas": CalendarCheck,
  "/announcements": MessageSquare,
  "/coach": Bot,
  "/dashboard/stock": Package,
  "/configuracion": Settings,
};

const RESERVAS_ROUTES = ["/dashboard/sala", "/dashboard/hoy", "/dashboard/reservas", "/dashboard/mesa-view", "/dashboard/clientes", "/dashboard/config"];

// Cada proveedor tiene su ficha propia en /compras/<slug>. El slug sale del
// registro de lib/compras/suppliers.ts, así que el menú no puede volver a
// apuntar a una ruta inexistente.
const SUPPLIER_LINKS = [
  {
    href: "/compras/cominport",
    labelKey: "cominport",
    icon: PackageSearch,
  },
  {
    href: "/compras/jet-extramar",
    labelKey: "jetExtramar",
    icon: Snowflake,
  },
  {
    href: "/compras/kanyo",
    labelKey: "kankyo",
    icon: Leaf,
  },
  {
    href: "/compras/yongxing",
    labelKey: "yongxing",
    icon: Store,
  },
] as const;

interface SidebarProps {
  open: boolean;
  /** Menú oculto en pantalla grande (se comporta como cajón, igual que en móvil). */
  collapsed?: boolean;
  onClose: () => void;
  onCollapse?: () => void;
}

export function Sidebar({ open, collapsed = false, onClose, onCollapse }: SidebarProps) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const { user } = useAuth();
  const isAdmin = isAdminSession(user);
  const visibleRoutes = ERP_NAV_ROUTES.filter(
    (route) =>
      !HIDDEN_NAV_ROUTES.has(route) &&
      (isAdmin || !ADMIN_ONLY_ROUTES.has(route)),
  );
  const isMesaView = pathname === "/dashboard/mesa-view";
  // Todo lo que cuelga de /compras abre el submenú: la lista y cada ficha.
  const supplierRouteActive =
    pathname === "/compras" || pathname.startsWith("/compras/");
  const [supplierMenuOpen, setSupplierMenuOpen] = useState(supplierRouteActive);

  useEffect(() => {
    if (supplierRouteActive) setSupplierMenuOpen(true);
  }, [supplierRouteActive]);

  return (
    <>
      {open && (
        <div
          className={`tema-fijo-claro fixed inset-0 z-40 bg-tinta/60 backdrop-blur-sm ${
            collapsed ? "" : isMesaView ? "2xl:hidden" : "lg:hidden"
          }`}
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`tema-fijo-claro fixed inset-y-0 left-0 z-50 flex w-[min(100vw-3rem,16rem)] flex-col bg-gray-900 transition-transform duration-300 ease-in-out ${
          collapsed
            ? ""
            : isMesaView
              ? "2xl:static 2xl:w-64 2xl:translate-x-0"
              : "lg:static lg:w-64 lg:translate-x-0"
        } ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-gray-800 px-4 sm:h-16 sm:px-5">
          <div className="flex min-w-0 items-center">
            <KarumaLogo tone="light" />
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`rounded-lg p-2 text-gray-400 hover:bg-tinta-suave hover:text-white ${
              collapsed ? "" : isMesaView ? "2xl:hidden" : "lg:hidden"
            }`}
            aria-label="Cerrar menú"
          >
            <X className="h-5 w-5" />
          </button>
          {!collapsed && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className={`hidden rounded-lg p-2 text-gray-400 hover:bg-tinta-suave hover:text-white ${
                isMesaView ? "2xl:block" : "lg:block"
              }`}
              aria-label="Ocultar menú"
              title="Ocultar menú"
            >
              <PanelLeftClose className="h-5 w-5" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {visibleRoutes.map((route) => {
            const isActive =
              route === "/dashboard"
                ? pathname === "/dashboard"
                : route === "/dashboard/reservas"
                  ? RESERVAS_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))
                  : pathname === route || pathname.startsWith(`${route}/`);
            const Icon = NAV_ICONS[route];
            const navKey = ROUTE_NAV_KEY[route];
            return (
              <Link
                key={route}
                href={route === "/dashboard/reservas" ? "/dashboard/mesa-view" : route}
                onClick={onClose}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-karuma-600 text-white"
                    : "text-gray-300 hover:bg-tinta-suave hover:text-white"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0 opacity-90" />
                {t(`nav.${navKey}`)}
              </Link>
            );
          })}

          <div className="pt-2">
            <button
              type="button"
              onClick={() => setSupplierMenuOpen((current) => !current)}
              aria-expanded={supplierMenuOpen}
              aria-controls="supplier-ordering-menu"
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                supplierRouteActive
                  ? "bg-tinta-suave text-white"
                  : "text-gray-300 hover:bg-tinta-suave hover:text-white"
              }`}
            >
              <ShoppingBasket className="h-5 w-5 shrink-0 opacity-90" />
              <span className="min-w-0 flex-1 truncate text-left">
                {t("nav.supplierOrders")}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform ${
                  supplierMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {supplierMenuOpen && (
              <div
                id="supplier-ordering-menu"
                className="ml-5 mt-1 space-y-1 border-l border-gray-700 pl-2"
              >
                <Link
                  href="/compras"
                  onClick={onClose}
                  className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                    pathname === "/compras"
                      ? "bg-karuma-600 text-white"
                      : "text-gray-400 hover:bg-tinta-suave hover:text-white"
                  }`}
                >
                  <Truck className="h-4 w-4 shrink-0 opacity-90" />
                  Todos los proveedores
                </Link>
                {SUPPLIER_LINKS.map(({ href, labelKey, icon: Icon }) => {
                  const isActive = pathname === href || pathname.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={onClose}
                      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-karuma-600 text-white"
                          : "text-gray-400 hover:bg-tinta-suave hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 opacity-90" />
                      {t(`nav.${labelKey}`)}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        <div className="border-t border-gray-800 px-3 py-3">
          <Link
            href="/kiosk"
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-400 transition-colors hover:bg-tinta-suave hover:text-white"
          >
            <Timer className="h-5 w-5 shrink-0 opacity-80" />
            Modo fichaje
          </Link>
          <Link
            href="/panel/reservas"
            onClick={onClose}
            className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-gray-400 transition-colors hover:bg-tinta-suave hover:text-white"
          >
            <CalendarCheck className="h-5 w-5 shrink-0 opacity-80" />
            Panel de reservas
          </Link>
        </div>
      </aside>
    </>
  );
}
