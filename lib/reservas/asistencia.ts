import { createHmac, timingSafeEqual } from "node:crypto";

export type Asistencia = "confirmar" | "cancelar";
export type Cita = { id: string; fecha: string; hora_inicio: string; attendance_slot_version: number };

export function madridNow(now = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", weekday: "short", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return {
    fecha: `${values.year}-${values.month}-${values.day}`,
    minutos: Number(values.hour) * 60 + Number(values.minute),
    finDeSemana: values.weekday === "Fri" || values.weekday === "Sat",
  };
}

export function horaMinutos(hora: string): number {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

export function tocaEnviar(cita: Cita, ahora = madridNow()): boolean {
  const faltan = horaMinutos(cita.hora_inicio) - ahora.minutos;
  // Ejecutamos cada minuto. El pequeño margen permite recuperar un retraso del cron.
  return ahora.finDeSemana && cita.fecha === ahora.fecha && faltan <= 60 && faltan >= 50;
}

export function tokenAsistencia(cita: Cita, action: Asistencia): string | null {
  const secret = process.env.KARUMA_AUTH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) return null;
  return createHmac("sha256", secret)
    .update(JSON.stringify(["reserva-asistencia-v1", cita.id, cita.fecha, cita.hora_inicio, cita.attendance_slot_version, action]))
    .digest("base64url");
}

export function verificarTokenAsistencia(cita: Cita, action: Asistencia, token: string): boolean {
  const esperado = tokenAsistencia(cita, action);
  return Boolean(esperado && /^[a-zA-Z0-9_-]{43}$/.test(token)
    && timingSafeEqual(Buffer.from(esperado), Buffer.from(token)));
}

export function esAccionAsistencia(action: unknown): action is Asistencia {
  return action === "confirmar" || action === "cancelar";
}

export function esIdReserva(id: string): boolean {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}
