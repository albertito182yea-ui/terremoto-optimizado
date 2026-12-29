# Notas de rendimiento

Qué se cambió, por qué y cómo medirlo. Todo lo que sigue está en `src/perf.js`,
`tools/server.mjs` y en los puntos de integración de `src/main.js`.

## El problema

El original asumía hardware bueno:

1. `new WebGLRenderer({antialias:true})` con MSAA 4× en el target HDR.
2. Presupuesto de píxeles fijo en 2,18 MP (`setPixelRatio`), sin importar la GPU.
3. Atlas de sombras de 2048×1536 re-renderizado **en cada cuadro**.
4. Pass HDR de posproceso (5 reducciones + composición con 6 muestras por píxel)
   siempre activo, con 4× MSAA.
5. Sonda de luz PMREM de 192 px por cara (6 renders de la escena + prefiltrado)
   antes del primer cuadro.
6. Espejos en vivo dentro de la cabina: hasta 30 renders por segundo de la escena
   completa a resolución completa.
7. Recuperación de física de hasta **250 ms** por cuadro: en una máquina lenta un
   tirón se convierte en una ráfaga de pasos de física que provoca el siguiente
   tirón.
8. En modo servidor, **todos** los assets quedaban en base64 dentro de `game.js`:
   29,8 MB de JavaScript a parsear antes del primer cuadro, más 19 MP3 decodificados
   en serie antes de arrancar el reloj.

En una notebook de 2016 eso da entre 5 y 12 cuadros por segundo en la primera
media hora de juego, y la primera impresión es un congelamiento de varios segundos.

## Los cuatro niveles

Un nivel es un paquete coherente de presupuestos, no un número de "calidad":

| Campo | Significado |
| --- | --- |
| `detail` | 0–2, la escala de LOD que ya entendían el mundo, el puente, la flota y los efectos |
| `pixels` | techo de píxeles sombreados (`radio² × área`) |
| `scale` / `minScale` | escala de resolución que mueve el regulador |
| `post` | pass HDR con floración, viñeta, grade y flares |
| `msaa` | muestras del target HDR |
| `shadows` / `shadowEvery` / `shadowMap` | sin sombras, atlas chico cada N cuadros, o el original |
| `probe` | lado del cubo PMREM |
| `mirrorRes` / `mirrorRate` | resolución y periodo de los espejos en vivo |
| `audioExtra` | decodificar los 18 impactos ElevenLabs (84 MB de PCM en RAM) |
| `catchUp` | segundos de física que un cuadro puede recuperar |

| Nivel | detail | MP | post | sombras | sonda | espejos |
| --- | --- | --- | --- | --- | --- | --- |
| `potato` | 0 | 0,46 | no | no | 64 | 0,5× @ 2,6× más lento |
| `low` | 1 | 0,82 | sí | 1024×768 / 2 cuadros | 96 | 0,7× @ 1,7× |
| `balanced` | 2 | 1,40 | sí | 1536×1152 | 128 | 0,85× @ 1,25× |
| `full` | 2 | 2,18 | sí | 2048×1536 PCF suave | 192 | 1× @ 1× |

`?quality=0|1|2` sigue significando exactamente lo del original (0,82 MP sin
pass HDR / 1,38 MP / 2,18 MP con 4× MSAA, sombras completas siempre, sonda de 192,
impactos decodificados): esos presets están en `PRESETS` y se fijan sin regulador,
porque las capturas, `?dev` y `?scene=` dependen de ellos.

## Detección

`probeGPU()` abre un contexto descartable, lee `WEBGL_debug_renderer_info` y
cierra el contexto; así el renderer real se crea una sola vez, con el
`antialias` correcto (no se puede cambiar después).

`classify()` puntúa:

- `swiftshader`, `llvmpipe`, `Microsoft Basic Render`, `HD Graphics 1/2/3/4xxx`,
  Mali-4xx/T, Adreno 2xx/3xx, PowerVR SGX, Tegra 2–4 → **potato**.
- `UHD Graphics`, `HD Graphics 5xx–9xx`, `Iris`, `Radeon R2–R5 M`, Adreno 5xx–7xx,
  Mali-G/T 5+ , Apple GPU → **low**.
- `GeForce`, `Radeon RX/Pro/Vega`, `Apple M*`, `Quadro`, `Arc A/B` → **full**.
- Cualquier otra cosa con WebGL 2 → **balanced**.

Ajustes: 2 núcleos o menos, `deviceMemory <= 4`, `devicePixelRatio > 2` o falta de
WebGL 2 bajan el puntaje; 8 núcleos o más lo suben. `?perf=auto` fuerza solo la
detección sin preset.

## El regulador

Fuera de los presets fijos, `perf.frame(ms)` se llama una vez por cuadro y decide
con la mediana de una ventana de cuadros (24 mientras aprende, 42 después):

- **Cadencia.** Apunta a 60 Hz (17 ms). Si el costo mediano supera 26 ms, baja una
  sola vez a un objetivo de 30 Hz (34 ms): mantener 30 estables con el aspecto
  original es mejor que mutilar el arte para perseguir 60. El objetivo no vuelve a
  subir, porque un intervalo de `requestAnimationFrame` no distingue "sobra
  margen" de "el vsync está esperando".
- **Rescate proporcional.** Si el costo excede el objetivo × 1,25, estima la
  resolución que entraría con `escala × √(objetivo / costo)` y la aplica de una
  vez, en lugar de bajar de a un paso. Con 45 ms por cuadro eso lleva la escala de
  0,88 a 0,53 en cinco ventanas (~5 s) en vez de 20.
- **Costos fijos.** Cuando la escala ya está en el piso, cede en este orden:
  detalle (LOD) → presupuesto de píxeles ganado antes → pass HDR → sombras →
  espejos. Es el orden en que menos se nota.
- **Regreso.** Con la imagen estabilizada sube primero la resolución hasta el
  techo probado, después el detalle, después devuelve HDR, sombras y espejos, y
  por último el presupuesto de píxeles (hasta el del nivel siguiente). Cada
  intento registra el techo que aguantó y, si falla, no se repite: no hay
  oscilación.

Traza con reloj virtual (`tests/` usa el mismo mecanismo):

```
30 fps estables (33 ms)
 0,8 s   objetivo 60 → 30 Hz
 3,9 s   escala 0,88 → 0,94
10,9 s   escala 0,94 → 1,00
17,8 s   detalle 1 → 2
```

```
CPU agotada (45 ms fijos, sin que los recortes ayuden)
 1,0 s  escala 0,80    4,3 s  escala 0,59    16,7 s  HDR apagado
 5,4 s  escala 0,53    9,1 s  detalle 0      20,5 s  sombras apagadas
```

En hardware real los recortes bajan el costo, así que la cascada se detiene antes.

## Carga

`tools/server.mjs` resuelve los imports de `public/` a URLs en vez de base64
(excepto los cuatro `.bin` que se leen con `atob()` sincrónico en la construcción
de la cabina y la flota). Resultado medido en este repo:

| | Antes | Ahora |
| --- | --- | --- |
| `game.js` | 29,8 MB (28,5 MiB) | 5,1 MiB (2,4 MiB con gzip) |
| Assets como archivos | 0 | 47 |
| Audio bloqueante al arrancar | 19 archivos | 2 archivos |
| PMREM antes del primer cuadro | 192 px | 96 / 64 px |

El servidor además: escucha en `0.0.0.0` (`HOST`), comprime texto con gzip,
manda `Cache-Control` largo a `public/` y `no-store` a `index.html` y `game.js`,
y sirve los assets por stream en vez de leerlos enteros en memoria.

La edición offline (`npm run build`) no cambia: sigue siendo un HTML autocontenido
con todo en base64, para abrir sin servidor.

## Medir en tu máquina

```js
await new Promise(r=>{const i=setInterval(()=>{if(window.bigOne?.ready){clearInterval(i);r()}},100)})
bigOne.inspect().perf        // nivel, escala, frameMs, objetivo, GPU detectada
```

Para comparar niveles en el mismo equipo: abrí el mismo punto con
`?paused&t=40&perf=potato`, `?perf=low`, `?perf=balanced`, `?perf=full` y mirá
`stats.frameMs` en el panel `?dev` (tecla `` ` ``).

## Ajustar

Los números viven en un solo lugar, `TIERS` en `src/perf.js`. Reglas:

- `pixels` es lo primero que conviene tocar: bajar 30 % de píxeles se nota mucho
  menos que bajar el LOD.
- `post:false` ahorra el pass de posproceso completo; el juego sigue tone-mapped
  con ACES y recibe un 16 % más de ambiente para no quedar plano.
- `shadows:0` ahorra un render de la escena por cuadro; `shadowEvery:2` deja el
  atlas con un cuadro de atraso (invisible a 30 fps).
- `catchUp` por debajo de 1/30 puede hacer que la simulación avance más lento que
  el reloj de pared en equipos muy lentos: es preferible a los tirones, pero no lo
  bajes más.

Si agregás un nivel, `tests/perf.mjs` verifica que esté completo, que la escala no
caiga bajo su piso y que los niveles sigan ordenados por presupuesto.
