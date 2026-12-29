# Terremoto optimizado · San Francisco: The Big One

Adaptación de bajo consumo de **San Francisco: The Big One**, el juego WebGL de
**[@diegocp01](https://github.com/diegocp01)**, pensada para notebooks antiguas,
GPUs integradas y equipos que mueven el original a pocos cuadros por segundo.

> **El juego, su arte, su simulación y sus assets son obra de diegocp01.**
> Este repositorio es un fork no oficial que solo cambia *cómo y cuánto se dibuja*,
> nunca la historia, el modelado ni la física. Créditos completos, licencias de
> cada asset y enlaces al material original: [CREDITOS.md](CREDITOS.md).
> Repositorio original:
> [diegocp01/experiments_and_benchmarks · sf-earthquake-gpt-6.3-astra-persistent](https://github.com/diegocp01/experiments_and_benchmarks/tree/main/sf-earthquake-gpt-6.3-astra-persistent)
> · README original íntegro en inglés: [README.upstream.md](README.upstream.md)

---

## Qué es

Viernes, 17:42. La SUV cruza el Golden Gate hacia el sur a 25 mph. La cámara se
mueve sola, hay sonido, espejos en vivo y una sacudida de magnitud 8.2 que
todavía no ocurrió. A los 24,5 segundos el juego te entrega el volante.

Todo eso sigue igual. Lo que cambia es el costo de dibujarlo.

**Aviso de ficción.** El sismo, la transmisión, los daños y la fuga son
inventados. El juego no predice nada sobre el puente real y no da instrucciones de
emergencia. Hay movimiento de cámara, luces intermitentes y sonidos repentinos.

## Arrancar

```bash
npm ci
npm start
```

Abrí <http://127.0.0.1:8230/>. El servidor escucha en `0.0.0.0` (cambiable con
`HOST` y `PORT`) para que también funcione desde el navegador de otra máquina de
la red local.

`npm test` corre las pruebas del regulador de rendimiento. `npm run build`
genera las dos ediciones offline en `deliverables/` (idénticas a las del
original: un único HTML autocontenido por edición).

### Edición reducida

Las dos ediciones offline incluyen todos los assets en base64 dentro del HTML
(28 MiB). Para una notebook antigua conviene `npm start`, que sirve el mismo
juego con los assets como archivos sueltos y cacheables. Si necesitás una
edición de un solo archivo más chica, `npm run build` y luego abrí
`deliverables/San Francisco - The Big One - Clean.html`, que omite los 18
efectos ElevenLabs y pesa 2 MiB menos.

## Modos de rendimiento

El juego elige un presupuesto según la GPU que detecta y después lo ajusta solo
mientras manejás. Los cuatro niveles son:

| Nivel | Para qué hardware | Detalle | Píxeles | HDR / floración | Sombras | Espejos |
| --- | --- | --- | --- | --- | --- | --- |
| `potato` | Render por software, GPUs de 2012 o anteriores, netbooks | mínimo (0) | 0,46 MP | no | no | 1/2 resolución, 2,6× más lentos |
| `low` | Intel HD/UHD 520-620, Iris, Radeon R2-R5, tablets | 1 | 0,82 MP | sí | 1024×768, un cuadro por medio | 0,7× resolución, 1,7× más lentos |
| `balanced` | Integradas recientes y placas de gama baja | 2 | 1,40 MP | sí | 1536×1152 | 0,85×, 1,25× más lentos |
| `full` | El original, sin cambios | 2 | 2,18 MP | sí | 2048×1536 con PCF suave | completos |

Forzar uno:

```
http://127.0.0.1:8230/?perf=potato
http://127.0.0.1:8230/?perf=low
http://127.0.0.1:8230/?perf=balanced
http://127.0.0.1:8230/?perf=full
http://127.0.0.1:8230/?perf=auto     ← detección + regulador automático
```

`?perf=` fija el nivel y apaga el regulador (útil para comparar). Sin parámetros
el juego detecta el hardware y deja el regulador activo.

Los niveles del original siguen funcionando igual que antes, para capturas,
escenas de prueba y comparaciones:

```
?quality=0   →  0,82 MP, sin pass HDR, LOD mínimo
?quality=1   →  1,38 MP, con pass HDR
?quality=2   →  2,18 MP, HDR con 4× MSAA  (el original por defecto)
```

Extras: `?scale=0.75` fuerza la escala de resolución del regulador, y
`?capture`, `?paused`, `?demo=metal`, `?dev`, `?scene=…` siguen funcionando
como en el original.

### Cómo saber qué te tocó

En la consola del navegador, una vez que el juego cargó (`window.bigOne.ready`):

```js
bigOne.inspect().perf
// {tier:'low', detail:1, scale:0.88, pixels:820000, post:true, shadows:1,
//  fixed:false, frameMs:21.4, target:34.0, gpu:'ANGLE (Intel, Intel(R) UHD Graphics 620…)',
//  reason:'detected'}

bigOne.quality('auto')   // devolver el control al regulador
bigOne.quality(0)        // fijar el detalle mínimo, como antes
```

`frameMs` es el intervalo medido y `target` el que persigue el regulador
(17 ms si el equipo sostiene 60 Hz, 34 ms si conviene un 30 estable).

## Qué se optimizó

Todo medido en este fork, sin tocar la simulación:

| Cambio | Antes | Ahora |
| --- | --- | --- |
| `game.js` en modo servidor | 29,8 MB de JS con todos los assets en base64 | 5,1 MiB de JS; texturas y audio van como archivos cacheables |
| Decodificación de audio al arrancar | 19 archivos, bloqueando el primer cuadro | 2 (los lechos del motor); los 18 impactos se decodifican en segundo plano |
| Presupuesto de píxeles | siempre 2,18 MP, el regulador bajaba de a un paso cada 4,5 s | elegido por GPU, y el regulador baja resolución de forma proporcional |
| Cadencia | persecución fija de 60 Hz | 60 Hz si se sostiene, 30 Hz estables si no (mejor imagen, menos recortes) |
| Sombras | 2048×1536, re-renderizadas en cada cuadro | 1024×768 un cuadro por medio, o apagadas |
| Pass HDR (floración + grade) | siempre | solo si el equipo lo banca; se puede soltar al final |
| Sonda de luz (PMREM) | cubo de 192 px por cara | 96 / 64 px en equipos chicos |
| Espejos en vivo | 24–30 refrescos por segundo a resolución completa | 14–17 por segundo a 0,7×, o 2,6× más lentos a 0,5× |
| Recuperación tras un tirón | hasta 250 ms de física acumulada por cuadro (espiral de tirones) | 33 ms en equipos lentos: la simulación cede, la imagen no se congela |

Detalle técnico, curvas de convergencia y cómo ajustar los presupuestos:
[docs/RENDIMIENTO.md](docs/RENDIMIENTO.md).

## Compatibilidad

- WebGL 2 (Chrome, Edge, Firefox, Safari 16.4+). Sin WebGL 2 el juego avisa en
  pantalla, igual que el original.
- Firefox necesita `dom.webgpu`/WebGL normal; no se usa nada propietario.
- Audio: el primer clic, toque o tecla desbloquea Web Audio. Una pestaña en
  segundo plano suspende el reloj.
- Probado con Node 22. El original usaba Node 26; el código no depende de eso.

## Controles

Los mismos del original, en inglés dentro del juego:

| Entrada | Acción |
| --- | --- |
| Arrastrar · rueda · doble clic | Mirar, acercar, recentrar |
| W o ↑ · S o ↓ | Acelerar, frenar y retroceder |
| A o ← · D o → | Girar |
| Espacio | Freno de mano |
| C · mantener B | Cambiar vista (conductor, capó, persecución) o mirar atrás |
| P · H · M | Pausa, ocultar la interfaz, silenciar |
| R · recargar | Reintentar desde la entrega del volante |
| V en el resultado | Repetir los últimos instantes |

Guía de manejo y notas del original: [references/driving.md](references/driving.md).

## Créditos

- **Juego original, dirección de arte, simulación, modelos, audio y código:**
  [diegocp01](https://github.com/diegocp01) —
  [experiments_and_benchmarks](https://github.com/diegocp01/experiments_and_benchmarks).
- **Adaptación de bajo consumo (este fork):** presupuestos por GPU, regulador
  de cuadro, carga diferida de assets y audio, servidor con archivos sueltos.
- **Assets de terceros:** NAIP 2022 (CC BY 4.0), USGS 3DEP, NOAA NCEI CUDEM,
  Building Footprints de San Francisco (PDDL 1.0), Poly Haven (CC0),
  VitruvianGodot (CC0), Piper John / Bryce Beattie (CC0), Three.js (MIT).
- **Efectos de sonido ElevenLabs V3:** solo en la edición «enhanced», para uso
  no comercial, manteniendo el crédito a [elevenlabs.io](https://elevenlabs.io/)
  en el título. La edición Clean no los incluye.

El detalle completo, con autores, licencias y enlaces, está en
[CREDITOS.md](CREDITOS.md); las notas de producción del autor, en
[references/credits.md](references/credits.md), [references/audio.md](references/audio.md),
[src/world/README.md](src/world/README.md), [src/fleet/CREDITS.md](src/fleet/CREDITS.md)
y [src/cabin/README.md](src/cabin/README.md).

## Licencia

El código hereda lo que declare el proyecto original (ver [CREDITOS.md](CREDITOS.md)
y el repositorio de origen). Los assets mantienen sus licencias individuales:
CC BY 4.0, PDDL 1.0, CC0 y MIT. Los efectos ElevenLabs V3 son para uso no
comercial. Si reutilizás este fork, conservá el crédito a diegocp01 y a
elevenlabs.io cuando corresponda.
