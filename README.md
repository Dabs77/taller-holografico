# 🛠️ Taller holográfico

Un **guantelete** (o una armadura completa) en holograma que se maneja con las manos frente a la cámara, al estilo de los talleres holográficos de las películas de ciencia ficción.

- Señala una pieza y aparece su ficha técnica.
- Agárrala, muévela y gírala.
- Lánzala para descartarla.
- Separa las manos para ver la armadura expandida, como un diagrama de despiece.
- Cierra el puño para que todo vuelva a su lugar.

La armadura es un diseño original, armado con piezas geométricas.

**Pruébalo:** https://dabs77.github.io/taller-holografico/

## Gestos

| Gesto | Qué hace |
| --- | --- |
| ☝️ Señalar una pieza con el índice | Se ilumina y muestra su ficha técnica |
| 🤏 Pellizcar | Agarra la pieza señalada; muévela con la mano. Al abrir los dedos queda flotando |
| 💨 Soltarla con un movimiento rápido | Sale volando y queda descartada |
| 🤏 Pellizcar en el vacío y mover la mano | Gira el modelo |
| 🤏🤏 Pellizcar con las dos manos | Acercar o alejar |
| ✊ Sostener el puño hasta que se llene el círculo | Reensambla: todo vuelve a su lugar |
| ☝️ Apuntar 1 s a un botón de la derecha | Expandir o juntar, reensamblar, holograma o blindaje, guantelete o armadura |

**Ratón y teclado:**

- Arrastra una pieza para moverla, o el vacío para girar.
- La rueda acerca o aleja.
- `E` expandir · `R` reensamblar · `V` vista · `G` modelo · `M` sonido · `H` ayuda.

## Control estable
El control está ajustado para que nada se dispare por accidente:

- **Puntero:** siempre es la punta del índice, con suavizado (filtro One Euro).
- **Pellizco:** se mide en 3D, en centímetros reales entre el pulgar y el índice, con margen para empezar y para soltar y un tiempo mínimo.
- **Selección:** solo cambia si señalas otra pieza un momento. Al pellizcar se agarra la pieza que señalabas justo antes, aunque el dedo se mueva al cerrar la pinza.
- **Movimiento:** la pieza agarrada sigue el centro de la palma, que no se mueve al pellizcar.
- **Giro:** es suave y casi sin inercia; el modelo solo gira solo tras 6 s sin manos.
- **Acciones grandes:** expandir o cambiar de modelo se hacen con botones que se activan al apuntarlos 1 s, no con poses que se hacen sin querer.

## El guantelete: 16 piezas
Estructura del antebrazo, carcasas dorsal y ventral, sistema hidráulico con pistones y mangueras, módulo de energía, muñequera con rodamiento, estructura de la mano, placa palmar, repulsor, placa del dorso con ranuras de ventilación, nudillera, y los cinco dedos articulados (tres falanges, cada uno con sus articulaciones).

## La armadura: 20 piezas
- **Cabeza y torso:** casco, coraza pectoral, núcleo de energía, placas abdominales, cinturón y propulsores dorsales.
- **De cada lado:** hombrera, brazo, antebrazo, guantelete, muslo, espinillera y bota.

Cada pieza tiene una ficha técnica ficticia y su estado en el panel: en su lugar, fuera de lugar o descartada.

**Diseño:**
- **Traje interior** con musculatura.
- **Placas curvas** que envuelven el cuerpo: pectorales alrededor del núcleo, 8 placas abdominales, placa dorsal, faldones de cadera y costillas laterales.
- **Casco:** careta con aberturas para los ojos, cresta, mejillas y protectores de oído.
- **Hombreras** de tres capas.
- **Brazos y piernas:** codos y rodillas articulados, y pistones hidráulicos en los antebrazos.
- **Manos** con dedos de tres falanges y repulsor en la palma.
- **Botas** con puntera y propulsor.

**Dos vistas** (botón 🧊/🔩 o tecla `V`):
- **Holograma**, con bordes y líneas de alambre.
- **Blindaje**, en metal real: grafito azulado y titanio con luces de energía.

## Cómo funciona
- **[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker):** sigue las dos manos y reconoce pellizco, puño y mano abierta.
- **Selección:** un *raycast* desde el cursor de la mano decide qué pieza se señala o se agarra.
- **Las piezas:** son superficies de revolución (*lathe*) para el cuerpo y placas extruidas con bisel, subdivididas y curvadas para envolver el torso y las extremidades.
- **Holograma:** cada pieza está hecha con **Three.js**:
  - un *shader* de borde (fresnel) con líneas de barrido y un escáner que sube y baja;
  - contornos de alambre;
  - *bloom* para el brillo.
- **Fondo:** la cámara en espejo, oscurecida y teñida de azul, con una retícula.
- **Sonidos:** sintetizados con Web Audio, sin archivos.

Todo corre en tu navegador; el video no sale de tu equipo.

## Correr localmente

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## Pruebas
`test/e2e_inject.js` reemplaza la cámara por manos sintéticas que se mueven desde fuera (`window.__hands = [{ pose: "pinch", x, y }]`). Con ellas se verifica cada gesto:

- señalar con temblor simulado de ±5 px, sin que salte la selección
- agarrar y soltar, sin soltadas por error
- lanzar y descartar
- girar
- escalar con dos manos
- expandir
- reensamblar con el puño
