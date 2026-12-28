import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth/session";
import { canViewKitchenForecast } from "@/lib/kitchen/access";
import { loadKitchenForecast } from "@/lib/kitchen/forecast-data";
import { ForecastPanel } from "./ForecastPanel";

export const dynamic = "force-dynamic";

export default async function KitchenForecastPage() {
  const session = await verifySessionToken((await cookies()).get(SESSION_COOKIE_NAME)?.value);
  if (!session) redirect("/login");
  if (!canViewKitchenForecast(session.role)) redirect(session.employeeId ? "/my-attendance" : "/dashboard");

  const result = await loadKitchenForecast();
  return <ForecastPanel {...result} employee={Boolean(session.employeeId)} />;
}
