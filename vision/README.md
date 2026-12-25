# KARUMA Vision — V0.1

Servicio Linux independiente que lee cámaras (RTSP o simuladas), mantiene en
memoria el último fotograma de cada una y se recupera solo de los cortes. Es la
base para el análisis de las versiones siguientes; todavía **no analiza nada**.

No comparte código ni datos con la aplicación Next.js, Supabase o RestoSuite.

- Instalación en el equipo (en chino): [docs/INSTALACION.zh.md](docs/INSTALACION.zh.md)
- Requisitos: Ubuntu 24.04, Python ≥ 3.11 y ffmpeg. Sin dependencias de pip.

## Uso en desarrollo

```bash
cd vision
python3 -m karuma_vision run --config deploy/config.simulada.toml
python3 -m karuma_vision status      # en otra terminal
python3 -m unittest -v               # ~65 s, incluye un grabador RTSP falso
```

## Cómo funciona

| Módulo | Función |
|---|---|
| `config.py` | Lee y valida el TOML |
| `fuente.py` | Orden de ffmpeg para cada tipo de cámara; oculta secretos |
| `captura.py` | Un hilo por cámara: conexión, cortes, congelados y reintentos |
| `salud.py` | `/healthz`, `/readyz` y `/status` en `127.0.0.1` |
| `servicio.py` | Une todo y avisa a systemd (watchdog) |

El análisis futuro debe leer `HiloCamara.ultimo_fotograma()`, que devuelve
`None` cuando no hay imagen actual: nunca una imagen vieja.

## Decisiones que conviene revisar

- **Contraseña.** Llega por `LoadCredential` de systemd y pasa a ffmpeg por la
  entrada estándar, no por la línea de órdenes, donde se vería con `ps`.
- **Bloqueo de cuenta.** Las cámaras entran de una en una. Si el grabador
  rechaza la contraseña, ninguna otra la prueba durante 30 minutos.
- **Privacidad.** Los fotogramas solo están en memoria, ninguna ruta HTTP los
  devuelve y systemd impide al servicio conectarse fuera de la red local.
- **Vida frente a disponibilidad.** Una cámara caída da 503 en `/readyz`, pero
  no en `/healthz`, y no provoca el reinicio del servicio.

## Límites conocidos

- Solo se ha probado con fuentes simuladas, no con el Dahua real.
- «Congelado» significa que dejan de llegar fotogramas. Si el grabador repite
  siempre la misma imagen, no se detecta.
- Decodifica por CPU; no usa todavía la GPU Intel.
