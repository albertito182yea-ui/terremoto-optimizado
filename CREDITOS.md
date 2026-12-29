# Créditos y licencias

Este fork no existiría sin el trabajo de otras personas. Lo que sigue distingue
tres capas: el juego original, los assets de terceros que el original usa, y los
cambios de esta adaptación.

---

## 1. El juego original

**San Francisco: The Big One** — concepto, dirección de arte, simulación,
geometría, shaders, sonido y código original:

- **Autor:** [diegocp01](https://github.com/diegocp01) (cuenta de GitHub del
  creador original)
- **Repositorio:** [diegocp01/experiments_and_benchmarks](https://github.com/diegocp01/experiments_and_benchmarks)
- **Proyecto:** [`sf-earthquake-gpt-6.3-astra-persistent`](https://github.com/diegocp01/experiments_and_benchmarks/tree/main/sf-earthquake-gpt-6.3-astra-persistent)
- **README original:** [README.upstream.md](README.upstream.md) (inglés, sin
  modificar)

El original documenta su propio proceso, decisiones de ingeniería y límites en
`references/`:

- [references/credits.md](references/credits.md) — registro de investigación,
  fuentes y assets
- [references/audio.md](references/audio.md) — síntesis, grabaciones y mezcla
- [references/driving.md](references/driving.md) — guía de manejo
- [src/world/README.md](src/world/README.md) — fuentes del terreno y la bahía
- [src/fleet/CREDITS.md](src/fleet/CREDITS.md) — vehículos y personajes
- [src/cabin/README.md](src/cabin/README.md) — estudios del interior

## 2. Cambios de esta adaptación

Solo rendimiento. La historia, el modelado, los shaders de arte, la física y el
audio son del original.

- `src/perf.js` (nuevo): detección de GPU, tabla de presupuestos por nivel,
  regulador adaptativo de cuadro y resolución.
- `src/main.js`: creación del contexto con el presupuesto elegido, tamaño del
  atlas de sombras, cadencia de actualización de sombras, tope de recuperación
  de física, sonda de luz por nivel.
- `src/photography.js`: muestras del pass HDR y resolución de la sonda de luz
  según el nivel; el pass se puede apagar en caliente.
- `src/cabin/mirrors.js`: resolución y frecuencia de los espejos en vivo según
  el nivel.
- `src/sound.js`: decodificación en dos fases (lechos primero, impactos en
  segundo plano) y opción de omitir los takes extendidos en equipos chicos.
- `src/world/air.js`: `binary()` acepta tanto data URLs (edición offline) como
  rutas (modo servidor).
- `tools/server.mjs`: los assets se sirven como archivos con caché y gzip en vez
  de quedar embebidos en base64 dentro de `game.js`.
- `tests/perf.mjs` (nuevo): pruebas del regulador sin necesidad de GPU.
- `README.md`, `CREDITOS.md`, `docs/RENDIMIENTO.md`: documentación en español.

## 3. Assets de terceros usados por el original

Ninguno de estos assets fue modificado por esta adaptación.

| Asset | Origen y licencia |
| --- | --- |
| Imágenes aéreas | USDA National Agriculture Imagery Program, **NAIP 2022 60 cm California**, publicado por California Department of Fish and Wildlife. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Recortadas, reproyectadas, remuestreadas y recoloreadas por el autor original; sombras del puente retocadas. |
| Elevación y batimetría | [USGS 3D Elevation Program](https://www.usgs.gov/3d-elevation-program); profundidades de la bahía de [NOAA NCEI CUDEM](https://coast.noaa.gov/htdata/raster2/elevation/NCEI_ninth_Topobathy_2014_8483/CA/). Dominio público. |
| Huellas de edificios | City and County of San Francisco, [Building Footprints](https://data.sf.gov/Geographic-Locations-and-Boundaries/Building-Footprints/ynuv-fyni), [PDDL 1.0](https://opendatacommons.org/licenses/pddl/1-0/). |
| Cielo, roca y materiales del puente | [Poly Haven](https://polyhaven.com/license) **CC0**: Qwantani Sunset (Pure Sky) de Greg Zaal y Jarod Guest; Cliff Side de James Ray Cock, Dario Barresi y Jenelle van Heerden; Rocky Terrain de Amal Kumar; Asphalt 01 y Worn Asphalt; Rusty Painted Metal. |
| Personajes del tráfico y piel | [VitruvianGodot](https://github.com/ibrews/VitruvianGodot/blob/8b643c3e72f39cb2f775ddeeac1612f70a9e1606/NOTICE.md), **CC0 1.0**. Base Vitruvian de Sean Buckley y Olaf Delgado-Friedrichs sobre Antonia Polygon; créditos adicionales de SirMaxim, Upliner, Mindfront y J Hill. |
| Voz de radio | Pacific FM es ficción, locutada localmente con **Piper John** de [Bryce Beattie](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/john/medium/MODEL_CARD), **CC0**. |
| Grabaciones de audio | Excerpts **CC0** de Freesound y BigSoundBank: «Breath» de mcroce, «Frightened Breathing» de nickrave, «Crowd in panic» de IENBA, «Sea Waves and Splash, Big #1» de Joseph Sardin. Motor, viento, radio, puente, fragmentos, impactos y alarmas son síntesis original del autor. |
| Efectos ElevenLabs | **ElevenLabs SFX V3** en la edición «enhanced», uso **no comercial**, con el crédito a [elevenlabs.io](https://elevenlabs.io/) en el título según la [guía de publicación](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform). La edición «Clean» los omite y pesa menos. |
| Three.js | [r180](https://github.com/mrdoob/three.js/blob/r180/LICENSE), **MIT**, © 2010–2025 three.js authors. Las ediciones offline incluyen el texto de la licencia. |

## 4. Cómo compartir

- Mantené el crédito a **diegocp01** y el enlace al repositorio original.
- Si compartís la edición «enhanced», conservá el crédito **elevenlabs.io** en el
  título y hacelo sin fines comerciales.
- Respetá las licencias de cada asset de la tabla anterior (CC BY 4.0 exige
  atribución; PDDL 1.0 y CC0 son permisivas; MIT exige el aviso de copyright).

## 5. Contenido de ficción

El terremoto de magnitud 8.2, la transmisión, los daños, el colapso y la fuga son
inventados. El juego no predice el comportamiento del Golden Gate real ni ofrece
indicaciones de emergencia. Las fuerzas, umbrales de rotura y el peralte de la
calzada no tienen calibración ingenieril.
