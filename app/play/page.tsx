import PlayApp from "./PlayApp";

export const dynamic = "force-dynamic";

// /play?mesa=12 — el QR de cada mesa puede llevar su número.
export default async function PlayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.mesa) ? sp.mesa[0] : sp.mesa;
  const n = Number(raw);
  const mesa = Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
  return <PlayApp mesa={mesa} />;
}
