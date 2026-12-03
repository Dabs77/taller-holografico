# 🛠️ Taller holográfico

Una armadura en holograma que se maneja con las manos frente a la cámara, al estilo de los talleres holográficos de las películas de ciencia ficción.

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
| 🤏 Pellizcar una pieza | La agarras: muévela y gira la muñeca para rotarla. Al soltarla queda flotando |
| 💨 Soltarla lanzándola rápido | Sale volando y queda descartada |
| 🤏 Pellizcar en el vacío y arrastrar | Gira la armadura (con inercia) |
| 🤏🤏 Pellizcar con las dos manos | Mueve y escala toda la armadura |
| 🖐🖐 Abrir las dos manos y separarlas | Vista expandida; al juntarlas se cierra |
| ✊ Puño medio segundo | Reensambla: las piezas sueltas y descartadas vuelven a su lugar |

**Ratón y teclado:**

- Arrastra una pieza para moverla, o el vacío para girar la armadura.
- La rueda cambia la escala.
- `V` holograma o blindaje · `E` expande · `R` reensambla · `M` sonido · `H` ayuda.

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

- señalar
- agarrar y soltar
- lanzar y descartar
- girar
- escalar con dos manos
- expandir
- reensamblar con el puño
