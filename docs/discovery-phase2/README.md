# KARUMA · Origen de reservas · Revisión de fase 2

Borrador sobre 864b34e. Sin despliegue. No aplicar hasta estabilizar la fase 1, probar en PostgreSQL aislado y recibir autorización del propietario.

## Maquetas con datos ficticios

Vistas ilustrativas del selector y del informe. Los textos y las filas proceden de los componentes con datos de prueba. Falta validar en la aplicación completa y en dispositivos reales.

![Registro y detalle](mobile.svg)

![Informe del propietario](tablet.svg)

## Criterios

- Fecha de servicio, intervalo mensual semiabierto. A incluye todas las reservas reales y entradas sin reserva, también cancelaciones y ausencias en el denominador. Numerador de la tasa = respuestas de cliente o sala.
- B separa clic y declaración. Los registros sin clic se agrupan como en el informe histórico. Cada gasto aparece una sola vez en B. No sumar A y B ni las filas de detalle de IA al total.
- Mismos tickets verificados por reserva y día. Las ventas pueden ser parciales. Sin ticket verificado la celda muestra un guion. Se conservan channel_report y channel_cohorts. Pueden diferir por bloqueos o ausencias con seated_at residual.
- Autorización existente de reservas para sala. Se distingue el origen de la respuesta, con auditoría de correcciones mediante ID de empleado o seudónimo HMAC de cuenta. Cualquier gestor de reservas autorizado puede corregir una respuesta de sala. Una respuesta del cliente queda protegida. La primera respuesta web sustituye la de sala y queda protegida. Revisar también el acceso y plazo de conservación de la auditoría con asesoría.
- Recepción registra el dato al sentar, cuando existe el identificador de reserva. La función recepcion_seat_id reproduce las comprobaciones de recepcion_accion de esta revisión. Revisar ambas si cambian las reglas de sala. Si falta la función, se usa la anterior. Nunca reintentar un alta con resultado ambiguo.

## Pruebas y vuelta atrás

Ejecutar `node tests/discovery-phase2.cjs` en Node 24. Simula sesión, servicios y Supabase. SQLite ejecuta el conflicto y los CTE adaptados. No cubre permisos SQL reales ni el planificador de recepción.

Comprobar en una instancia desechable las dos versiones antes y después de la migración, el acceso denegado para anon y authenticated, concurrencia de inserciones, políticas RLS, propietario y la cola de recepción. Ensayar teléfonos y tabletas en ambas orientaciones.

Orden obligatorio de retirada. Primero restaurar la aplicación de fase 1 con el POST público de encuesta y verificar que no queda ninguna instancia de fase 2. Revocar antes puede provocar un 503 al sentar con origen en Recepción. Después se puede revocar el acceso a las funciones de fase 2 y conservar la columna con su valor predeterminado. No eliminar datos ni revertir las migraciones de fase 1. Para desactivar también los cinco RPC tras retirar la aplicación nueva, ejecutar únicamente en el entorno autorizado

```sql
revoke execute on function public.discovery_guest(uuid,text), public.discovery_edit(uuid,text,text), public.discovery_staff(uuid,text), public.discovery_month(date,date),
 public.recepcion_seat_id(text,uuid,int[],int,text) from service_role;
```

Para reactivarlos, volver a aplicar únicamente el GRANT de la migración.

## Cuestiones para asesoría jurídica · Pendiente de redacción

- ¿Cómo explicar antes de responder, tanto en web como por teléfono y en sala, que es voluntario, se vincula a la reserva y rechazar la pregunta no afecta al servicio?
- ¿Qué texto distingue la declaración del cliente, la transcripción del personal y la medición de clics con consentimiento? ¿Cómo explicar la vinculación estadística con asistencia, ticket y plataforma publicitaria?
- ¿Qué finalidad y base jurídica corresponden a cada tratamiento? ¿Qué debe decir el aviso de cookies y qué versiones deben conservarse?
- ¿Qué plazos, borrado o anonimización, destinatarios, proveedores, transferencias, responsable, contacto y procedimiento de acceso, rectificación, supresión u oposición deben figurar?
