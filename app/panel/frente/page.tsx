import { redirect } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<{ voz?: string }> }) {
  const { voz } = await searchParams;
  redirect("/panel/mesas" + (voz === "1" ? "?voz=1" : ""));
}
