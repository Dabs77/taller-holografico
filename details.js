// Fichas técnicas (ficticias) de cada pieza, para la vista de detalle. La clave es la de la pieza sin el lado (-1 / 1).
export const DETAILS = {
  // ---------- Guantelete
  estructura: {
    desc: "Chasis interno que sostiene todo el antebrazo. Lleva los sensores que leen la intención de los músculos antes de que la mano se mueva.",
    specs: { Material: "Fibra de carbono y polímero", Función: "Soporte y lectura muscular", Sensores: "32 mioeléctricos", Latencia: "4 ms" },
  },
  dorsal: {
    desc: "Blindaje exterior de la parte de arriba del antebrazo. Las franjas de luz muestran el flujo de energía que va del módulo a la mano.",
    specs: { Material: "Titanio laminado", Espesor: "4 mm", Protección: "Impactos y calor", Capas: "3" },
  },
  ventral: {
    desc: "Cubre la cara interna del antebrazo con placas segmentadas que se deslizan entre sí para que la muñeca pueda doblarse.",
    specs: { Segmentos: "4", Flexión: "70°", Material: "Titanio-niobio", Espesor: "3 mm" },
  },
  hidraulica: {
    desc: "Dos pistones a los lados del antebrazo multiplican la fuerza de agarre. Las mangueras llevan el fluido a presión hasta la mano.",
    specs: { Pistones: "2 × 1 200 N", Presión: "210 bar", Fluido: "Sintético de alta temperatura", Carrera: "6 cm" },
  },
  modulo: {
    desc: "Batería de estado sólido que alimenta el repulsor y los motores de los dedos. Las ranuras luminosas indican el nivel de carga.",
    specs: { Capacidad: "1,8 kWh", Carga: "87 %", Recarga: "20 min", Autonomía: "4 h" },
  },
  muneca: {
    desc: "Rodamiento de dos ejes que une el antebrazo con la mano y deja girar la muñeca sin abrir huecos en el blindaje.",
    specs: { Ejes: "2", Giro: "180°", Segmentos: "14", Lubricación: "Seca (grafeno)" },
  },
  palma: {
    desc: "Esqueleto articulado de la mano: aloja los actuadores de cada dedo y las conexiones de energía del repulsor.",
    specs: { Actuadores: "19", Material: "Aleación de aluminio-litio", Conexiones: "Fibra óptica" },
  },
  placapalma: {
    desc: "Placa de la palma con un disipador de calor que rodea al repulsor y lo protege cuando dispara.",
    specs: { Material: "Titanio-niobio", "Temp. máxima": "900 °C", Espesor: "5 mm" },
  },
  repulsor: {
    desc: "Emisor de plasma en la palma. Concentra la energía en un haz que sirve para estabilizar el vuelo o como defensa.",
    specs: { Potencia: "900 kW", "Tiempo de carga": "0,4 s", Enfriamiento: "Aletas radiales", Alcance: "40 m" },
  },
  placadorso: {
    desc: "Blindaje del dorso de la mano con dos ranuras en V que expulsan el calor del repulsor hacia atrás.",
    specs: { Ranuras: "2", Material: "Titanio laminado", Flujo: "12 L/s de aire" },
  },
  nudillos: {
    desc: "Cuatro placas de impacto sobre los nudillos, unidas por una barra que reparte la fuerza de un golpe.",
    specs: { Placas: "4", Absorción: "85 %", Material: "Cerámica reforzada" },
  },
  indice: {
    desc: "Dedo de tres falanges con un motor en cada articulación y sensor táctil en la punta. Es el más preciso de la mano.",
    specs: { Falanges: "3", Motores: "4", Precisión: "0,1 mm", "Sensor táctil": "Sí" },
  },
  medio: {
    desc: "El dedo más largo y fuerte. Tres falanges con motores independientes y blindaje en cada segmento.",
    specs: { Falanges: "3", Motores: "4", Fuerza: "120 N" },
  },
  anular: {
    desc: "Dedo de tres falanges que acompaña al medio para el agarre de fuerza.",
    specs: { Falanges: "3", Motores: "4", Fuerza: "100 N" },
  },
  menique: {
    desc: "El dedo más pequeño: da estabilidad al agarre y cierra el puño.",
    specs: { Falanges: "3", Motores: "3", Fuerza: "70 N" },
  },
  pulgar: {
    desc: "Pulgar oponible de tres falanges. Se enfrenta a los demás dedos y da la fuerza principal de agarre.",
    specs: { Falanges: "3", Oposición: "90°", "Fuerza de agarre": "300 N" },
  },
  // ---------- Armadura completa
  casco: {
    desc: "Casco con careta, cresta y protectores laterales. El visor proyecta la información del traje frente a los ojos.",
    specs: { Material: "Aleación de titanio", Visor: "HUD de 360°", Sensores: "14", "Soporte vital": "12 h" },
  },
  pecho: {
    desc: "Coraza del torso: pectorales que rodean el núcleo, costillas laterales y placa de espalda sobre el traje interior.",
    specs: { Placas: "11", Material: "Titanio laminado", Resistencia: "Clase IV", Masa: "8,4 kg" },
  },
  nucleo: {
    desc: "Celda de fusión compacta en el centro del pecho. Alimenta todos los sistemas de la armadura.",
    specs: { Salida: "3 GW", Temperatura: "412 °C", "Vida útil": "15 años", Estado: "Estable" },
  },
  abdomen: {
    desc: "Ocho placas articuladas que protegen el abdomen sin impedir doblar el torso.",
    specs: { Placas: "8", Flexión: "35°", Masa: "3,2 kg" },
  },
  cadera: {
    desc: "Cinturón con la unidad de control de vuelo, placa frontal y faldones laterales.",
    specs: { "Control de vuelo": "Sí", Baterías: "4 auxiliares", Masa: "4,0 kg" },
  },
  propulsores: {
    desc: "Mochila con dos toberas que dan el empuje principal para despegar y mantenerse en el aire.",
    specs: { Empuje: "2 × 4,5 kN", Combustible: "Iónico", Masa: "6,8 kg" },
  },
  hombro: {
    desc: "Hombrera de tres capas superpuestas que desvían golpes sin limitar el movimiento del brazo.",
    specs: { Capas: "3", Rotación: "210°", Masa: "1,6 kg" },
  },
  brazo: {
    desc: "Blindaje del brazo superior sobre un traje con servomotores que multiplican la fuerza.",
    specs: { Servomotores: "6", Fuerza: "1,8 t", Masa: "2,4 kg" },
  },
  antebrazo: {
    desc: "Antebrazo con pistones hidráulicos y franja de energía hacia el guantelete.",
    specs: { Pistones: "2", Microactuadores: "12", Masa: "1,7 kg" },
  },
  guante: {
    desc: "Mano blindada con dedos articulados y repulsor en la palma.",
    specs: { Repulsor: "900 kW", Ejes: "14", Masa: "0,9 kg" },
  },
  muslo: {
    desc: "Blindaje del muslo con actuador hidráulico para saltos y aterrizajes.",
    specs: { Carga: "2,5 t", Actuador: "Hidráulico", Masa: "3,1 kg" },
  },
  pierna: {
    desc: "Rodillera y espinillera con amortiguación activa para absorber impactos al caer.",
    specs: { "Impacto máx.": "40 kN", Amortiguación: "Activa", Masa: "2,2 kg" },
  },
  bota: {
    desc: "Bota con puntera reforzada y propulsor de estabilización en el talón.",
    specs: { Empuje: "3 kN", Suela: "Antideslizante", Masa: "2,6 kg" },
  },
};
