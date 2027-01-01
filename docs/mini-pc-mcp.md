# KARUMA · Despliegue del mini PC y MCP

Plan del 1 de enero de 2027. Pendiente de instalación en el local.

## 1. Recuperar la cobertura de RestoSuite

El último día en sales_daily es el 27 de diciembre y en kitchen_dish_sales el 8 de diciembre. Comprobación inicial global de presencia, sin acreditar cierre ni integridad por local.

```sql
select d::date as dia,
 exists(select 1 from public.sales_daily s where s.business_date=d::date) as ventas,
 exists(select 1 from public.kitchen_dish_sales k where k.business_date=d::date) as platos
from generate_series(date '2026-12-28',date '2026-12-31',interval '1 day') d;
```

Revisar las ejecuciones de /api/cron/restosuite (04:15 UTC) y su configuración sin imprimir secretos. La ruta puede quedar inactiva si falta la URL real. Verificar la exportación autorizada del local. Comparar primero el cierre del 31 con las ventas brutas con IVA, pedidos y comensales. Usar el día de negocio de RestoSuite en Europe/Madrid incluso tras medianoche. Preparar las fechas pendientes por local, excluir anulaciones y duplicados y validar antes de importar. Repetir la carga de prueba sin duplicar importes.

## 2. Captura en el local

Conectar el equipo a la red del restaurante con usuario dedicado y arranque automático. Comprobar si la cola de impresión o el historial de comandas es accesible desde el mini PC. No modificar la caja. Si no hay historial, indicar desde qué momento empieza la captura.

Probar una mesa con dos raciones de Maki, una de parrilla, una reimpresión y una anulación de Maki. Esperar una ración vigente por puesto. Conservar mesa, hora, ID de línea, evento, cantidad y destino. Separar comandas, reimpresiones y confirmaciones físicas. Sin confirmación, marcar impresión desconocida. Las ventas por plato solo permiten estimaciones por puesto con un mapa validado y excluyendo menús y bebidas.

## 3. Herramientas MCP de solo lectura

- estado_sync(día) devuelve cobertura, última actualización y fallos por fuente.
- cierre(día) devuelve totales y estado de conciliación.
- puestos(día) separa raciones por destino, estimaciones y líneas sin asignar.
- buscar_comanda(día, intervalo, plato) devuelve mesas candidatas y estado de impresión.

Fijar el local en el servidor. Empezar en local, sin puertos públicos ni acceso general a archivos o comandos. Para acceso remoto, autenticar cada cliente, restringir al propietario y registrar consultas sin datos personales. Validar cada cliente por separado.

## 4. Aceptación antes de usar el informe de las 10:00

Comparar tres cierres con el TPV. Simular pérdida de red, reinicio y reenvío. Verificar que un día ausente se muestra como pendiente y nunca como cero. Mantener el informe actual hasta validar. Para revertir, desconectar los clientes y detener el servicio local.