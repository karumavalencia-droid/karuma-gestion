import type { KitchenDishSale } from "@/lib/supabase/types";

export const FORECAST_WEEKS = 6;

export function shiftBusinessDate(day: string, days: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

type KitchenHistory = {
  date: string;
  customers: number;
  dishes: KitchenDishSale[];
};

type IngredientFilter = "fish" | "shrimp";

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "")
    .replace(/^[.\s]+|[.\s]+$/g, "").replace(/\s+/g, " ").toUpperCase();
}

function isKitchenDish(name: string, category: string) {
  return name && !/^(?:CARTA|BUFFET\b|WASABI$|GENGIBRE$)/.test(name) &&
    !/^(?:REFRESCOS|VINOS?|CERVEZAS?|CAFE\/INFUSIONES|BEBIDAS)$/.test(category);
}

function ingredientFilters(name: string): IngredientFilter[] {
  const matches: IngredientFilter[] = [];
  if (/\b(?:SALMON|SALMOM|ATUN|TUNA|PESCADO|BACALAO|LUBINA|DORADA|ANGUILA|UNAGI|CABALLA)\b/.test(name)) {
    matches.push("fish");
  }
  if (/\b(?:LANGOSTINOS?|GAMBAS?|CAMARONES?|EBI|SHRIMPS?|PRAWNS?)\b/.test(name) || /虾/.test(name)) {
    matches.push("shrimp");
  }
  return matches;
}

export function forecastKitchen(date: string, history: KitchenHistory[], reserved: number | null) {
  const eligible = history.filter((day) => day.date < date && day.customers > 0);
  const recentDates = new Set(
    Array.from({ length: FORECAST_WEEKS }, (_, index) => shiftBusinessDate(date, -(index + 1) * 7)),
  );
  const reference = eligible.filter((day) => recentDates.has(day.date));
  const historicalCustomers = reference.reduce((total, day) => total + day.customers, 0);
  const guests = historicalCustomers
    ? Math.max(Math.round(historicalCustomers / reference.length), reserved ?? 0)
    : reserved;
  const dishes = new Map<string, { name: string; variant: string; category: string; quantity: number }>();

  for (const day of reference) {
    for (const dish of day.dishes) {
      const name = normalize(dish.name);
      const category = normalize(dish.category);
      if (!isKitchenDish(name, category) || dish.units <= 0) continue;
      const key = JSON.stringify([name, normalize(dish.variant)]);
      const item = dishes.get(key);
      if (item) {
        item.quantity += dish.units;
        if (item.category === "--" && category !== "--") item.category = dish.category;
      } else {
        dishes.set(key, { name: dish.name.trim().replace(/^\.+|\.+$/g, ""), variant: dish.variant,
          category: dish.category, quantity: dish.units });
      }
    }
  }

  const items = [...dishes.entries()].map(([key, dish]) => ({
    ...dish,
    key,
    units: Math.round(dish.quantity * (guests ?? 0) / historicalCustomers),
    ingredients: ingredientFilters(normalize(dish.name)),
  })).sort((a, b) => b.units - a.units || a.name.localeCompare(b.name, "es"));

  return {
    date,
    reserved,
    guests,
    dates: reference.map((day) => day.date).sort().reverse(),
    latestDate: eligible.map((day) => day.date).sort().at(-1) ?? null,
    dishes: items,
    totalUnits: items.reduce((total, dish) => total + dish.units, 0),
  };
}
