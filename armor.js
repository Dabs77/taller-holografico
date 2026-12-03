// Armadura de diseño propio, armada con piezas sencillas y dibujada como holograma.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export const HOLO = new THREE.Color("#38d6ff");
export const HOT = new THREE.Color("#ffb347");

const holoShader = {
  uniforms: {
    uColor: { value: HOLO.clone() },
    uHiColor: { value: HOT.clone() },
    uHi: { value: 0 },
    uTime: { value: 0 },
    uScan: { value: 0 },
    uAlpha: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vN;
    varying vec3 vView;
    varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      vec4 mv = viewMatrix * w;
      vView = -mv.xyz;
      vN = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor, uHiColor;
    uniform float uHi, uTime, uScan, uAlpha;
    varying vec3 vN;
    varying vec3 vView;
    varying vec3 vWorld;
    void main() {
      vec3 n = normalize(vN);
      vec3 v = normalize(vView);
      float f = pow(1.0 - abs(dot(n, v)), 2.2);
      float lines = smoothstep(0.9, 1.0, sin(vWorld.y * 150.0 - uTime * 3.0) * 0.5 + 0.5) * 0.22;
      float scan = exp(-pow((vWorld.y - uScan) / 0.035, 2.0));
      vec3 c = mix(uColor, uHiColor, uHi);
      float a = (0.015 + f * 0.32 + lines * 0.5 + scan * 0.35 + uHi * 0.08) * uAlpha;
      gl_FragColor = vec4(c * (0.35 + f * 0.9 + scan * 1.4), a);
    }`,
};

const PARTS = [
  {
    key: "casco", name: "Casco", pos: [0, 0.95, 0], dir: [0, 1, 0.25],
    info: ["Visor HUD de 360°", "Aleación titanio-oro", "Masa: 2,1 kg", "Sensores: 14"],
    build(b) {
      b.piece((q) => new THREE.SphereGeometry(0.19, s(32, q), s(24, q)), [0, 0, 0], { scale: [1, 1.12, 1.05] });
      b.piece((q) => new THREE.SphereGeometry(0.2, s(24, q), s(12, q), Math.PI / 2 - 0.95, 1.9, 0.55, 1.5), [0, 0, 0.006], { scale: [1, 1.12, 1.08] });
      b.piece((q) => new RoundedBoxGeometry(0.2, 0.08, 0.17, s(2, q), 0.03), [0, -0.16, 0.04]);
      for (const x of [-1, 1]) b.glow(new THREE.BoxGeometry(0.065, 0.016, 0.01), [x * 0.062, 0.025, 0.205], [0, x * 0.28, 0]);
    },
  },
  {
    key: "pecho", name: "Coraza pectoral", pos: [0, 0.52, 0], dir: [0, 0.15, 1],
    info: ["Blindaje de capas", "Aleación titanio-oro", "Masa: 8,4 kg", "Resistencia: clase IV"],
    build(b) {
      b.piece((q) => new THREE.CylinderGeometry(0.3, 0.24, 0.42, s(32, q), 3), [0, 0, 0], { scale: [1, 1, 0.62] });
      for (const x of [-1, 1]) b.piece((q) => new RoundedBoxGeometry(0.19, 0.14, 0.06, s(2, q), 0.02), [x * 0.12, 0.08, 0.165], { rot: [0, x * 0.3, 0] });
      b.piece((q) => new THREE.TorusGeometry(0.15, 0.022, s(8, q), s(32, q)), [0, 0.22, 0], { rot: [Math.PI / 2, 0, 0], scale: [1, 0.65, 1] });
    },
  },
  {
    key: "nucleo", name: "Núcleo de energía", pos: [0, 0.55, 0.19], dir: [0, 0, 1.7],
    info: ["Celda de fusión compacta", "Salida: 3 GW", "Temperatura: 412 °C", "Estado: estable"],
    build(b) {
      b.piece((q) => new THREE.TorusGeometry(0.065, 0.014, s(8, q), s(32, q)), [0, 0, 0]);
      b.piece((q) => new THREE.TorusGeometry(0.042, 0.006, s(6, q), s(24, q)), [0, 0, 0.004]);
      b.glow(new THREE.CircleGeometry(0.05, 32), [0, 0, 0.006]);
    },
  },
  {
    key: "abdomen", name: "Placas abdominales", pos: [0, 0.17, 0], dir: [0, -0.1, 1],
    info: ["Segmentos articulados", "Flexión: 35°", "Masa: 3,2 kg"],
    build(b) {
      [0.23, 0.215, 0.2].forEach((r, i) => b.piece((q) => new THREE.CylinderGeometry(r, r - 0.012, 0.07, s(32, q), 1), [0, 0.08 - i * 0.08, 0], { scale: [1, 1, 0.62] }));
    },
  },
  {
    key: "cadera", name: "Cinturón y cadera", pos: [0, -0.04, 0], dir: [0, -0.5, 0.8],
    info: ["Unidad de control de vuelo", "Baterías auxiliares: 4", "Masa: 4,0 kg"],
    build(b) {
      b.piece((q) => new THREE.CylinderGeometry(0.22, 0.18, 0.14, s(32, q), 1), [0, 0, 0], { scale: [1, 1, 0.65] });
      b.piece((q) => new RoundedBoxGeometry(0.12, 0.1, 0.04, s(2, q), 0.015), [0, -0.02, 0.125]);
    },
  },
  {
    key: "propulsores", name: "Propulsores dorsales", pos: [0, 0.5, -0.19], dir: [0, 0.15, -1.3],
    info: ["Empuje: 2 × 4,5 kN", "Combustible: iónico", "Masa: 6,8 kg"],
    build(b) {
      b.piece((q) => new RoundedBoxGeometry(0.3, 0.3, 0.05, s(2, q), 0.02), [0, 0, 0]);
      for (const x of [-1, 1]) {
        b.piece((q) => new THREE.CylinderGeometry(0.05, 0.065, 0.3, s(20, q), 2), [x * 0.09, -0.02, -0.06]);
        b.glow(new THREE.CircleGeometry(0.045, 24), [x * 0.09, -0.172, -0.06], [Math.PI / 2, 0, 0]);
      }
    },
  },
  ...[-1, 1].flatMap((x) => {
    const lado = x < 0 ? "der." : "izq."; // en espejo: a la izquierda de la pantalla queda el lado derecho de la armadura
    return [
      {
        key: `hombro${x}`, name: `Hombrera ${lado}`, pos: [x * 0.37, 0.67, 0], dir: [x, 0.6, 0],
        info: ["Placa deflectora", "Rotación: 210°", "Masa: 1,6 kg"],
        build(b) {
          b.piece((q) => new THREE.SphereGeometry(0.13, s(24, q), s(12, q), 0, Math.PI * 2, 0, Math.PI / 2), [0, 0, 0], { scale: [1.1, 0.9, 1], rot: [0, 0, -x * 0.35] });
        },
      },
      {
        key: `brazo${x}`, name: `Brazo ${lado}`, pos: [x * 0.41, 0.44, 0], dir: [x * 1.2, 0.1, 0],
        info: ["Servomotores: 6", "Fuerza: 1,8 t", "Masa: 2,4 kg"],
        build(b) {
          b.piece((q) => new THREE.CapsuleGeometry(0.068, 0.2, s(6, q), s(16, q)), [0, 0, 0], { rot: [0, 0, x * 0.08] });
          b.piece((q) => new THREE.SphereGeometry(0.06, s(16, q), s(10, q)), [x * 0.012, -0.17, 0]);
        },
      },
      {
        key: `guante${x}`, name: `Guantelete ${lado}`, pos: [x * 0.43, 0.06, 0.02], dir: [x * 1.3, -0.3, 0.4],
        info: ["Repulsor de palma", "Potencia: 900 kW", "Masa: 1,9 kg"],
        build(b) {
          b.piece((q) => new THREE.CapsuleGeometry(0.066, 0.18, s(6, q), s(16, q)), [0, 0.06, 0]);
          b.piece((q) => new THREE.CylinderGeometry(0.08, 0.07, 0.08, s(20, q), 1), [0, -0.06, 0]);
          b.piece((q) => new RoundedBoxGeometry(0.09, 0.11, 0.055, s(2, q), 0.015), [0, -0.18, 0]);
          for (let f = 0; f < 4; f++) b.piece((q) => new RoundedBoxGeometry(0.018, 0.07, 0.022, s(1, q), 0.006), [-0.03 + f * 0.02, -0.27, 0]);
          b.glow(new THREE.CircleGeometry(0.026, 24), [0, -0.18, 0.029]);
        },
      },
      {
        key: `muslo${x}`, name: `Muslo ${lado}`, pos: [x * 0.13, -0.33, 0], dir: [x * 0.8, -0.4, 0.2],
        info: ["Actuador hidráulico", "Carga: 2,5 t", "Masa: 3,1 kg"],
        build(b) {
          b.piece((q) => new THREE.CapsuleGeometry(0.095, 0.26, s(6, q), s(18, q)), [0, 0, 0]);
          b.piece((q) => new RoundedBoxGeometry(0.05, 0.22, 0.12, s(2, q), 0.015), [x * 0.085, 0.02, 0]);
        },
      },
      {
        key: `pierna${x}`, name: `Espinillera ${lado}`, pos: [x * 0.13, -0.76, 0.01], dir: [x * 0.8, -0.9, 0.3],
        info: ["Amortiguación activa", "Impacto máx.: 40 kN", "Masa: 2,2 kg"],
        build(b) {
          b.piece((q) => new THREE.CapsuleGeometry(0.08, 0.26, s(6, q), s(16, q)), [0, 0, 0]);
          b.piece((q) => new THREE.SphereGeometry(0.065, s(16, q), s(10, q)), [0, 0.2, 0.035]);
        },
      },
      {
        key: `bota${x}`, name: `Bota ${lado}`, pos: [x * 0.13, -1.08, 0.03], dir: [x * 0.5, -1.2, 0.5],
        info: ["Propulsor de estabilización", "Empuje: 3 kN", "Masa: 2,6 kg"],
        build(b) {
          b.piece((q) => new RoundedBoxGeometry(0.14, 0.1, 0.26, s(2, q), 0.03), [0, 0, 0]);
          b.glow(new THREE.CircleGeometry(0.04, 24), [0, -0.052, -0.04], [Math.PI / 2, 0, 0]);
        },
      },
    ];
  }),
];

function s(n, q) {
  return Math.max(q < 1 ? 3 : 1, Math.round(n * q));
}

/** Crea las piezas: cada una es un grupo con superficie holográfica, contorno de líneas y partes que brillan. */
export function buildArmor() {
  return PARTS.map((def) => {
    const holo = new THREE.ShaderMaterial({
      ...holoShader,
      uniforms: THREE.UniformsUtils.clone(holoShader.uniforms),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.LineBasicMaterial({ color: HOLO.clone(), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color("#c8f6ff"), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const group = new THREE.Group();
    group.position.fromArray(def.pos);
    const hit = [];
    const b = {
      piece(make, pos, opt = {}) {
        const g = new THREE.Group();
        const mesh = new THREE.Mesh(make(1), holo);
        g.add(mesh, new THREE.LineSegments(new THREE.EdgesGeometry(make(0.4), 14), line));
        g.position.fromArray(pos);
        if (opt.rot) g.rotation.fromArray(opt.rot);
        if (opt.scale) g.scale.fromArray(opt.scale);
        group.add(g);
        hit.push(mesh);
      },
      glow(geo, pos, rot) {
        const m = new THREE.Mesh(geo, glow);
        m.position.fromArray(pos);
        if (rot) m.rotation.fromArray(rot);
        group.add(m);
      },
    };
    def.build(b);
    const part = {
      key: def.key,
      name: def.name,
      info: def.info,
      group,
      hit,
      home: group.position.clone(),
      dir: new THREE.Vector3(...def.dir).normalize().multiplyScalar(new THREE.Vector3(...def.dir).length() > 1.2 ? 0.75 : 0.55),
      state: "model",
      alpha: 1,
      hi: 0,
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      mats: { holo, line, glow },
      setLook(hi, alpha, time, scan) {
        holo.uniforms.uHi.value = hi;
        holo.uniforms.uAlpha.value = alpha;
        holo.uniforms.uTime.value = time;
        holo.uniforms.uScan.value = scan;
        line.color.copy(HOLO).lerp(HOT, hi);
        line.opacity = 0.5 * alpha + hi * 0.3;
        glow.opacity = alpha;
        glow.color.set(hi > 0.5 ? "#ffe2b0" : "#c8f6ff");
      },
    };
    for (const m of hit) m.userData.part = part;
    return part;
  });
}
