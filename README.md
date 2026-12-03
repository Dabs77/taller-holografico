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
- `E` expande · `R` reensambla · `M` sonido · `H` ayuda.

## Las 18 piezas
Casco, coraza pectoral, núcleo de energía, placas abdominales, cinturón, propulsores dorsales, y hombreras, brazos, guanteletes, muslos, espinilleras y botas de cada lado. Cada una tiene su ficha (ficticia) y su estado en el panel: en su lugar, fuera de lugar o descartada.

## Cómo funciona
- **[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker):** sigue las dos manos y reconoce pellizco, puño y mano abierta.
- **Selección:** un *raycast* desde el cursor de la mano decide qué pieza se señala o se agarra.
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
