import { isActiveReservation, isTableBlockReservation } from "@/lib/reservas/helpers";
import { getDefaultLocationId } from "@/lib/sales-sync/config";
import { readDailySales } from "@/lib/sales-sync/supabaseRepo";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { forecastKitchen, FORECAST_WEEKS, shiftBusinessDate } from "./forecast";

export async function loadKitchenForecast(now = new Date()) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid",
    year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const locationId = getDefaultLocationId();
  const startDate = shiftBusinessDate(date, -FORECAST_WEEKS * 7);
  const endDate = shiftBusinessDate(date, -1);
  const supabase = getSupabaseAdmin();
  if (!supabase) return { forecast: forecastKitchen(date, [], null), historyUnavailable: true };

  const [detail, sales, reservations] = await Promise.all([
    supabase.from("kitchen_dish_sales").select("business_date,dishes").eq("location_id", locationId)
      .gte("business_date", startDate).lte("business_date", endDate),
    readDailySales({ startDate, endDate, locationId }).catch(() => null),
    supabase.from("reservas").select("personas,estado,notas").eq("fecha", date),
  ]);
  const guestsByDate = new Map(sales?.map((row) => [row.date, row.customers]));
  const history = (detail.data ?? []).map((day) => ({
    date: day.business_date,
    customers: guestsByDate.get(day.business_date) ?? 0,
    dishes: day.dishes,
  }));
  const reserved = reservations.error ? null : reservations.data
    .filter((row) => isActiveReservation(row.estado) && !isTableBlockReservation(row))
    .reduce((sum, row) => sum + (row.personas ?? 0), 0);

  return { forecast: forecastKitchen(date, history, reserved), historyUnavailable: Boolean(detail.error || !sales) };
}
