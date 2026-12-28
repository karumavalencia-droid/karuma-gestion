# KARUMA PLAY · Especificación para nuevos juegos

Todo juego nuevo se entrega como **un componente React (TypeScript, cliente)** que cumple
este contrato. Así se integra en el sistema sin reescribirlo.

Ejemplo completo y ejecutable: `app/play/juegos/_plantilla/Plantilla.tsx`.

## 1. Estructura

```
app/play/
  PlayApp.tsx          anfitrión: portada, fin de partida, club, estadística
  comun.tsx            contrato (JuegoProps, Resultado) y piezas comunes
  i18n.ts              idiomas requeridos (es, en, zh) y traducción
  i18n-ext.ts          idiomas extendidos (fr, it, de, ru, ar)
  content.ts           textos compartidos y contenido de los juegos sociales
  play.css             estilos (todo bajo .kp)
  juegos/
    index.ts           REGISTRO de juegos y qué sale en la portada
    Sociales.tsx       Quién es más probable, Impostor, Verdad o mito, Quién paga
    Duelos.tsx         Duelo de palillos, Duelo de sushi
    textos-duelos.ts
    Blaster.tsx        Sushi Blaster (disparos neón, 2 jugadores o contra el móvil)
    textos-blaster.ts
    Wasabi.tsx         ¡Wasabi! (respuestas por turnos, 3–10 jugadores)
    textos-wasabi.ts
    NoTeRias.tsx       No te rías (leer en serio una frase absurda)
    textos-noterias.ts
    _plantilla/        plantilla de ejemplo (no registrada)
```

Un juego nuevo = `juegos/MiJuego.tsx` (+ `juegos/textos-mijuego.ts` si tiene muchos textos).

## 2. Props que recibe el juego (`JuegoProps`, en `comun.tsx`)

| Prop | Tipo | Uso |
|---|---|---|
| `t` | `(v: Tri) => string` | Traduce un texto al idioma actual |
| `lang` | `Lang` | Idioma actual (para fechas o números) |
| `idiomas` | `ReactNode` | Selector de idioma ya hecho, para la cabecera |
| `modo?` | `string` | Modo elegido en la portada, si el juego tiene modos |
| `onInicio(modo?)` | | Empieza una partida **real** (no al ver las reglas) |
| `onRonda(n)` | | Ronda n terminada (opcional) |
| `onCompletada(resultado?)` | | La partida terminó de verdad. Una vez por partida |
| `onFinal()` | | Ir a la pantalla de fin (encuesta y club) |
| `onSalir()` | | Volver a la portada. Si no hubo `onCompletada`, cuenta como abandono |

`Resultado = { puntos?: number[]; ganador?: "abajo" | "arriba" | "cpu" | "empate" }`

**El juego nunca llama a la API ni guarda datos** (única excepción: Mesa contra mesa, abajo). El anfitrión convierte estos avisos en
eventos anónimos (`game_started`, `round_completed`, `game_completed`, `game_exited`) con
juego, modo, mesa, idioma y sesión. Mesa e idioma ya los conoce el anfitrión.

Revancha dentro del juego: vuelve a llamar a `onInicio()` al empezar la nueva partida.

## 3. Registro (`juegos/index.ts`)

```ts
import { MiJuego } from "./MiJuego";
import { TXT_MIJUEGO as M } from "./textos-mijuego";

export const JUEGOS = {
  // ...
  mijuego: { id: "mijuego", nombre: M.nombre, desc: M.desc, jugadores: [2, 6], moviles: 1, componente: MiJuego },
} satisfies Record<string, JuegoDef>;
```

La portada no pide elegir antes de jugar. `DESTACADOS` son las tres tarjetas que empiezan con
un toque: el juego recibe `modo` (`"dos"`, `"cpu"` o `"directo"`) y se salta sus reglas. `SOLO`
son los que se pueden jugar contra el móvil. Los clics en reseña y redes se guardan como
`category_selected` con `categoria` = `link_resena`, `link_instagram` o `link_tiktok`.
(Hasta dic. 2026 `category_selected` también guardaba las escenas `dos`, `amigos` y `familia`.)

Coloca el juego nuevo en `MAS_JUEGOS` (o en `DESTACADOS`). Añade también el id a `PLAY_JUEGOS` en
`lib/club/registro.ts` (lista blanca del servidor) y su nombre en `app/dashboard/club/page.tsx`.

El `id`: minúsculas y `_`, máx. 24 caracteres.

### Mesa contra mesa (`mesas`)

`Mesas.tsx` empareja dos móviles por `/api/play/reto` (tabla `play_retos`, migración
`20261229010000_play_retos.sql`). Los dos juegan la misma partida (`lib/club/retos.ts`, misma
semilla) y cada segundo envían sus puntos. Sin rival, se juega contra el récord del día.
`RetoPortada.tsx` es el aviso de la portada: si la tabla no existe o la API falla, no aparece.

## 4. Textos e idiomas

- Cada texto visible es un `Tri = [español, inglés, chino]`. Si falta uno, **no compila**.
- Francés, italiano, alemán, ruso y árabe van en `i18n-ext.ts`, con **el texto en español
  exacto como clave**. Si falta, se muestra en inglés.
- `npm run test:club` falla si una clave de `i18n-ext.ts` ya no existe en español.
- Árabe se muestra en RTL. En juegos de pantalla compartida con posiciones físicas
  (arriba/abajo), mantén `direction: ltr` en la zona de juego.
- Nada de texto dentro de imágenes o canvas sin pasar por `t()`.

## 5. Reglas de diseño del juego

- Un solo móvil para toda la mesa. Partidas cortas (≤ 3 min), que se puedan dejar a medias.
- Que obligue a mirar a los demás: contar, señalar, hablar, enfrentarse.
- Nada de alcohol como premio o castigo. Nada que exija datos personales.
- Contenido para mayores solo tras confirmar que todos son adultos (ver modo Picante).

## 6. Táctil y móvil

- Usa `onPointerDown` (no `onClick`) para acciones rápidas; `e.preventDefault()`.
- Zonas de juego: `touch-action: none` y `overscroll-behavior: none` (clases `.kp-arena`,
  `.kp-duelo` ya lo hacen). Botones: mínimo 44 px de alto.
- Multitáctil (dos jugadores en la misma pantalla): `pointerdown` por pointerId, nunca
  `touchstart` global de `document`.
- Pausa en `visibilitychange` (pantalla bloqueada, llamada, WhatsApp).
- Al desmontar, limpia `requestAnimationFrame`, `setTimeout/setInterval`, listeners,
  `ResizeObserver` y `AudioContext`.
- Canvas: tamaño lógico fijo, escala uniforme, `devicePixelRatio` máx. 2.
- Sonido desactivado por defecto; vibración corta con `vibrar()`.
- Probar en iPhone (Safari) y Android (Chrome): dos dedos a la vez, bloqueo de pantalla,
  volver atrás y revancha.

## 7. Marca

| Uso | Valor |
|---|---|
| Fondo | `#fbf8f6` (blanco cálido), tarjetas `#ffffff`, borde `#e5dcda` |
| Marca | `#795655` (granate suave), oscuro `#59403e`, suave `#efe6e3` |
| Texto | `#25211f`, secundario `#88706c` |
| Jugador de abajo / arriba | `#795655` / `#4f7a52` |
| Acierto / fallo | `#4f7a52` / `#b3443a` |
| Títulos | Georgia (serif), sin negrita |
| Texto | Century Gothic / Avenir / Arial (fuentes del sistema, como karuma.es) |

Clases listas: `kp-screen`, `kp-primary` (botón principal), `kp-outline` (secundario),
`kp-link`, `kp-q` + `big` (pregunta grande), `kp-hold`, `kp-chips`, `kp-arena`, `kp-duelo`,
`kp-res` (resultado a pantalla completa). Componentes: `Cabecera`, `Pasos`, `CuentaAtras`,
`Marca`.

## 8. Lista de comprobación antes de entregar

- [ ] Compila (`npx tsc --noEmit`) y `npx eslint app/play` sin errores
- [ ] `onInicio` solo al empezar de verdad; `onCompletada` una vez por partida
- [ ] Salir a mitad no deja timers ni sonidos activos
- [ ] Probado en un iPhone y un Android, con dos dedos a la vez si es de dos jugadores
- [ ] Textos en es/en/zh; extendidos opcionales en `i18n-ext.ts`
