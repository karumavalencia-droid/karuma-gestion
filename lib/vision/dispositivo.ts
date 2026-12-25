import { createHash, timingSafeEqual } from "node:crypto";

/**
 * ¿La petición viene del equipo del restaurante?
 *
 * El equipo genera su propia clave y nunca la enseña. Aquí solo se configura su
 * huella SHA-256 (VISION_DEVICE_SHA256), que no sirve para suplantarlo.
 */
export function esDispositivo(autorizacion: string | null): boolean {
  const huella = (process.env.VISION_DEVICE_SHA256 ?? "").trim().toLowerCase();
  const clave = autorizacion?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!/^[0-9a-f]{64}$/.test(huella) || !clave) return false;
  return timingSafeEqual(createHash("sha256").update(clave).digest(), Buffer.from(huella, "hex"));
}
