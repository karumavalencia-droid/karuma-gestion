import { NextResponse } from "next/server";

// Campaña puntual de 26,50 € ya cerrada. Devuelve 410 también a clientes
// con una pestaña antigua abierta para que no puedan reenviar la campaña.
function avisoRetirado() {
  return NextResponse.json({ error: "Este aviso de precio ya no está disponible." }, { status: 410 });
}

export const GET = avisoRetirado;
export const POST = avisoRetirado;
