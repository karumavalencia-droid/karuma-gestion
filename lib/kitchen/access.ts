export const KITCHEN_FORECAST_PATH = "/cocina/prevision";

export function canViewKitchenForecast(role: string | null | undefined) {
  return role === "owner" || role === "manager" || role === "kitchen" || role === "sushi";
}
