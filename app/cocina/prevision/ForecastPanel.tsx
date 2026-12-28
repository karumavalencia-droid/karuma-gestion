"use client";

import { useState } from "react";
import { PortalTabs } from "@/components/portal/PortalTabs";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import type { forecastKitchen } from "@/lib/kitchen/forecast";

type Forecast = ReturnType<typeof forecastKitchen>;
type Filter = "all" | "fish" | "shrimp";

export function ForecastPanel({ forecast, historyUnavailable, employee }: {
  forecast: Forecast;
  historyUnavailable: boolean;
  employee: boolean;
}) {
  const { locale } = useLanguage();
  const zh = locale === "zh";
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase();
  const results = forecast.dishes.filter((dish) =>
    (filter === "all" || dish.ingredients.includes(filter)) &&
    [dish.name, dish.variant, dish.category].join(" ").toLocaleLowerCase().includes(q),
  );
  const filters = [
    { id: "all", label: zh ? "全部菜品" : "Todos los platos" },
    { id: "fish", label: zh ? "鱼类" : "Pescado" },
    { id: "shrimp", label: zh ? "虾类" : "Langostinos y gambas" },
  ] as const;
  const stats = [
    { label: zh ? "预计客人数" : "Comensales previstos", value: forecast.guests },
    { label: zh ? "有效预订人数" : "Comensales reservados", value: forecast.reserved },
    { label: zh ? "预计出品总份数" : "Raciones previstas", value: forecast.dates.length ? forecast.totalUnits : null },
  ];

  return (
    <div className={employee ? "min-h-dvh space-y-5 bg-gray-50 p-4 pb-24" : "space-y-5"}>
      <PageHeader title={zh ? "今日出品预测" : "Previsión de cocina de hoy"} description={forecast.date} />
      <dl className="grid grid-cols-3 gap-2 sm:gap-4">
        {stats.map(({ label, value }) => (
          <div key={label} className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4">
            <dt className="text-sm text-gray-600">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums text-gray-900">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {historyUnavailable ? (
        <p role="status" className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          {zh ? "暂时无法读取销售历史。" : "El historial de ventas no está disponible en este momento."}
        </p>
      ) : forecast.dates.length ? (
        <p className="text-sm text-gray-600">
          {zh
            ? `参考 ${forecast.dates.length} 个同星期营业日。菜品记录更新至 ${forecast.latestDate}。份数按收银系统的点单单位计算。`
            : `Referencia de ${forecast.dates.length} días del mismo día de la semana. Datos de platos hasta el ${forecast.latestDate}. Las raciones usan la unidad de pedido del TPV.`}
        </p>
      ) : (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-900">
          {zh ? "缺少同星期几的菜品销量和客流数据，暂时无法预测每道菜。" :
            "Faltan datos de platos y comensales del mismo día de la semana para estimar las raciones."}
        </p>
      )}
      {forecast.dates.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {filters.map(({ id, label }) => (
              <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
                className={`rounded-lg border px-3 py-2 text-sm ${filter === id ? "border-karuma-600 bg-karuma-50 text-karuma-700" : "border-gray-200 bg-white text-gray-700"}`}>
                {label}
              </button>
            ))}
            <input type="search" aria-label={zh ? "搜索菜品" : "Buscar plato"}
              placeholder={zh ? "搜索菜品" : "Buscar plato"}
              value={query} onChange={(event) => setQuery(event.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm sm:ml-auto sm:w-56" />
          </div>
          {filter !== "all" && (
            <p className="text-sm text-gray-600">
              {zh ? "按菜名筛选。份数为成品份数。" : "Filtro por nombre del plato. Cantidades en raciones de plato terminado."}
            </p>
          )}
          <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-gray-600">
                <tr>
                  <th scope="col" className="px-4 py-3">{zh ? "菜品" : "Plato"}</th>
                  <th scope="col" className="px-4 py-3 text-right">{zh ? "预计份数" : "Raciones previstas"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {results.map((dish) => (
                  <tr key={dish.key}>
                    <th scope="row" className="px-4 py-3 text-left font-medium text-gray-900">
                      {dish.name} {dish.variant && <span className="font-normal text-gray-600">· {dish.variant}</span>}
                    </th>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{dish.units}</td>
                  </tr>
                ))}
                {!results.length && <tr><td colSpan={2} className="p-4 text-gray-600">
                  {zh ? "没有符合筛选条件的菜品。" : "No hay platos que coincidan con el filtro."}
                </td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {employee && <PortalTabs />}
    </div>
  );
}
