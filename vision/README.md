# KARUMA Vision — V0.1

Servicio Linux independiente que lee cámaras (RTSP o simuladas), mantiene en
memoria el último fotograma de cada una y se recupera solo de los cortes. Es la
base para el análisis de las versiones siguientes; todavía **no analiza nada**.

El servicio de cámaras no comparte código ni datos con la aplicación Next.js,
Supabase o RestoSuite. Un proceso aparte envía a la aplicación qué cámaras funcionan.

- Uso diario para el personal: [docs/OPERACION.md](docs/OPERACION.md)
- Página del propietario: `/vision` en la aplicación (solo sesión de Admin)
- Instalación en el equipo (en chino): [docs/INSTALACION.zh.md](docs/INSTALACION.zh.md)
- Requisitos: Ubuntu 24.04, Python ≥ 3.11 y ffmpeg. Sin dependencias de pip.

## Uso en desarrollo

```bash
cd vision
python3 -m karuma_vision run --config deploy/config.simulada.toml
python3 -m karuma_vision status      # en otra terminal
python3 -m unittest -v               # ~6 min, incluye un grabador RTSP falso
```

## Cómo funciona

| Módulo | Función |
|---|---|
| `config.py` | Lee y valida el TOML |
| `fuente.py` | Orden de ffmpeg para cada tipo de cámara; oculta secretos |
| `puerta.py` | Turno de entrada al grabador y bloqueo tras una contraseña rechazada |
| `registro.py` | Registro con las contraseñas ocultas |
| `captura.py` | Un hilo por cámara: conexión, cortes, congelados y reintentos |
| `salud.py` | `/healthz`, `/readyz` y `/status` en `127.0.0.1` |
| `servicio.py` | Une todo y avisa a systemd (watchdog) |

Códigos de `karuma-vision status`: 0 todo bien, 2 no responde, 3 servicio sano con
cámaras sin imagen, 4 servicio en mal estado. El 1 es un fallo del propio programa.
`install.sh` no usa esa orden, sino `deploy/consultar.py`, que lee `/status`: así
funciona con cualquier versión instalada. **Los campos `sano`, `camaras`, `id`, `estado`
e `imagen_vigente` de `/status` no deben cambiar de nombre ni de significado.**

El análisis futuro debe leer `HiloCamara.ultimo_fotograma()`, que devuelve
`None` si no hay una imagen de los últimos `vigencia_segundos` (5 por defecto).
**`None` significa «desconocido», nunca «mesa vacía».**

| Situación | `/healthz` | `/readyz` | ¿Reinicia systemd? |
|---|---|---|---|
| Todo bien | 200 | 200 | No |
| Grabador apagado o imagen vieja | 200 | 503 | No |
| Contraseña rechazada | 200 | 503 | No |
| Hilo de cámara atascado | 503 | 503 | Sí |
| El HTTP no responde | — | — | Sí |

## Aviso al panel del propietario (V0.2)

```
cámaras → karuma-vision ──/status──> avisar.py ──https──> /api/vision/estado → /vision
          sin internet               sin red local
```

- `deploy/avisar.py` se ejecuta cada minuto con otro usuario. No tiene acceso a las
  imágenes, a la contraseña del grabador ni a la red del restaurante.
- Solo salen: identificador, estado y si hay imagen de cada cámara, la versión y si el
  servicio está sano. La API rechaza cualquier campo de más.
- `deploy/conectar.sh` genera la clave en el equipo. La aplicación solo conoce su
  huella SHA-256 (`VISION_DEVICE_SHA256`).
- Requiere la migración `20261225180000_vision_estado.sql`. Sin ella, la página dice
  que aún no está activado.

## Decisiones que conviene revisar

- **Contraseña.** Llega por `LoadCredential` de systemd y pasa a ffmpeg por la
  entrada estándar, no por la línea de órdenes, donde se vería con `ps`.
- **Bloqueo de cuenta.** Las cámaras entran de una en una. Si el grabador
  rechaza la contraseña, ninguna otra la prueba durante 30 minutos. El bloqueo se
  guarda en `/var/lib/karuma-vision`, así que reiniciar no lo salta; solo lo quita
  `install.sh --password`.
- **Privacidad.** Los fotogramas solo están en memoria, ninguna ruta HTTP los
  devuelve y se borran al perder la conexión.
- **Rechazo de la cuenta.** Se busca en la línea original de ffmpeg (sin las
  direcciones) y se anota aparte; ocultar secretos o tener muchas líneas no lo borra.
- **Instalador.** `config.toml` es un borrador; el servicio usa `config.aplicada.toml`,
  que solo cambia `install.sh` a la vez que el filtro de red. Código, unidad, filtro,
  configuración aplicada y contraseña vuelven atrás juntos. `set -e` no actúa en
  funciones llamadas desde un `if`, así que cada paso comprueba su resultado.
- **Red.** systemd solo permite el propio equipo y, con cámaras reales, la IP del
  grabador. Ambas cosas se cambian siempre juntas.
- **Registro.** Todo pasa por `FormatoSeguro`, también las trazas de Python.

## Límites conocidos

- Solo se ha probado con fuentes simuladas, no con el Dahua real.
- «Congelado» significa que dejan de llegar fotogramas. Si el grabador repite
  siempre la misma imagen, no se detecta.
- La antigüedad de una imagen se cuenta desde que llega al equipo; el retraso
  propio del grabador no se conoce.
- El filtro de red limita por IP, no por puerto.
- Si el Dahua responde a una cuenta bloqueada de otra forma que 401 o 403, se
  tratará como un corte normal. Hay que comprobarlo con el equipo real.
- Decodifica por CPU; no usa todavía la GPU Intel.
