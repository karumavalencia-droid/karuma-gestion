"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, LayoutDashboard, LayoutGrid, Users, Settings, Armchair, Gamepad2 } from "lucide-react";

const TABS = [
  { href: "/dashboard/recepcion", label: "Recepción", icon: Armchair },
  { href: "/dashboard/sala", label: "Sala", icon: Armchair },
  { href: "/dashboard/hoy", label: "Hoy", icon: LayoutDashboard },
  { href: "/dashboard/reservas", label: "Lista", icon: CalendarCheck },
  { href: "/dashboard/mesa-view", label: "Mesas", icon: LayoutGrid },
  { href: "/dashboard/clientes", label: "Clientes", icon: Users },
  { href: "/dashboard/club", label: "Club", icon: Gamepad2 },
  { href: "/dashboard/config", label: "Config", icon: Settings },
];

export function ReservasNav() {
  const pathname = usePathname();
  return (
    <div className="tema-fijo-claro mb-4 flex overflow-x-auto gap-1 rounded-xl border border-gray-800 bg-gray-900 p-1">
      {TABS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors sm:gap-2 sm:text-sm ${
              active
                ? "bg-karuma-600 text-white"
                : "text-gray-400 hover:bg-gray-800 hover:text-gray-200"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span>{label}</span>
          </Link>
        );
      })}
    </div>
  );
}
