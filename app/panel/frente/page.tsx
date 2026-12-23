import { FrentePage } from "@/components/reservas/FrentePage";

export const dynamic = "force-dynamic";

export default function Page() {
  return <FrentePage demo={process.env.VERCEL_ENV === "preview"} />;
}
