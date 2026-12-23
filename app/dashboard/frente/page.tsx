import { FrentePage } from "@/components/reservas/FrentePage";

export const dynamic = "force-dynamic";

// En las previews de Vercel se abre siempre con datos inventados: nunca toca reservas reales.
export default function Page() {
  return <FrentePage demo={process.env.VERCEL_ENV === "preview"} />;
}
