import PlayApp from "./PlayApp";
import { mesaValida } from "@/lib/club/registro";
import { clubRegistroActivo } from "@/lib/club/config";

export const dynamic = "force-dynamic";

// /play?mesa=12 — cada QR lleva su número de mesa (1–21).
// Un número fuera de rango, vacío o raro se trata como "mesa desconocida":
// el juego funciona igual y la estadística lo cuenta sin mesa.
export default async function PlayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.mesa) ? sp.mesa[0] : sp.mesa;
  return <PlayApp mesa={mesaValida(raw)} clubActivo={clubRegistroActivo()} />;
}
