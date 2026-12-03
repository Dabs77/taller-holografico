// Taller holográfico: manipula con las manos las piezas de un guantelete o de una armadura completa.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { HandTracker, makeScreenMap } from "./hands.js";
import { buildArmor, HOLO } from "./armor.js";
import { DETAILS } from "./details.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FOV = 40;

// Ajustes del control con las manos (pensados para que nada se dispare por accidente)
const CFG = {
  pinchOn: 0.03, // m entre la punta del pulgar y la del índice para empezar a pellizcar…
  pinchOff: 0.055, // …y para soltar (histéresis)
  pinchOnTime: 0.06, // s que debe sostenerse para contar
  pinchOffTime: 0.1,
  hoverSwitch: 0.18, // s señalando otra pieza para cambiar la selección
  hoverLose: 0.35, // s sin pieza bajo el dedo para perder la selección
  hoverLookback: 0.18, // al pellizcar se toma la pieza señalada justo antes (el dedo se mueve al pellizcar)
  orbit: 0.0045, // rad por px al girar
  throwSpeed: 2000, // px/s de la palma al soltar para lanzar la pieza
  throwDist: 110, // px recorridos en los últimos 150 ms
  fistTime: 0.8, // s de puño para reensamblar
  dwell: 0.9, // s apuntando a un botón para activarlo
  idleSpin: 6, // s sin manos antes de girar sola
  spreadTime: 0.35, // s con las dos manos abiertas para empezar a separar las piezas
};

const $ = (s) => document.querySelector(s);
const video = $("#video");
const canvas = $("#three");
const hud = $("#hud");
const hctx = hud.getContext("2d");
const log = (window.__holoLog = []);

// ---------------------------------------------------------------- Sonido
const sfx = {
  ctx: null,
  out: null,
  muted: false,
  init() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.22;
    this.out.connect(this.ctx.destination);
  },
  tone(f0, f1, dur, type = "sine", vol = 0.5, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  },
  whoosh(dur = 0.5) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * dur, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    n.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(3000, t + dur);
    const g = this.ctx.createGain();
    g.gain.value = 0.6;
    n.connect(f).connect(g).connect(this.out);
    n.start(t);
  },
  hover: () => sfx.tone(2200, 2600, 0.05, "sine", 0.12),
  grab: () => (sfx.tone(600, 900, 0.08, "square", 0.12), sfx.tone(900, 1350, 0.1, "square", 0.1, 0.06)),
  drop: () => sfx.tone(900, 500, 0.12, "triangle", 0.2),
  throw: () => (sfx.whoosh(0.45), sfx.tone(700, 120, 0.4, "sawtooth", 0.08)),
  assemble: () => [0, 0.07, 0.14, 0.21].forEach((d, i) => sfx.tone(400 * 1.26 ** i, 800 * 1.26 ** i, 0.15, "triangle", 0.18, d)),
  expand: () => sfx.tone(300, 1200, 0.35, "sine", 0.15),
  click: () => sfx.tone(1200, 1800, 0.07, "square", 0.1),
};

// ---------------------------------------------------------------- Escena
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
camera.position.set(0, 0, 8);

// luces para la vista de blindaje metálico (el holograma no las usa)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
keyLight.position.set(2.5, 4, 5);
const rim = new THREE.DirectionalLight(0x5fd8ff, 2.5);
rim.position.set(-3, 2, -4);
scene.add(keyLight, rim, new THREE.HemisphereLight(0x9fdcff, 0x101418, 0.6));

// fondo: la cámara en espejo, oscura y teñida de azul, con una retícula tenue
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
const bgMat = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: { uVideo: { value: videoTex }, uScale: { value: new THREE.Vector2(1, 1) }, uHas: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uVideo; uniform vec2 uScale; uniform float uHas; uniform vec2 uRes;
    varying vec2 vUv;
    void main() {
      vec2 uv = (vec2(1.0 - vUv.x, vUv.y) - 0.5) * uScale + 0.5;
      vec3 cam = uHas > 0.5 ? texture2D(uVideo, uv).rgb : vec3(0.0);
      float l = dot(cam, vec3(0.299, 0.587, 0.114));
      vec3 col = mix(cam * 0.06, vec3(0.01, 0.06, 0.1) * l, 0.6);
      vec2 p = vUv * uRes;
      float grid = max(step(0.97, fract(p.x / 48.0)), step(0.97, fract(p.y / 48.0)));
      col += vec3(0.004, 0.018, 0.028) * grid;
      col += vec3(0.0, 0.008, 0.016) * (1.0 - length(vUv - 0.5) * 1.3);
      col *= 1.0 - 0.6 * pow(length(vUv - 0.5) * 1.35, 2.0);
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const bgScene = new THREE.Scene();
bgScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bgMat));
const bgCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(bgScene, bgCam));
const mainPass = new RenderPass(scene, camera);
mainPass.clear = false;
composer.addPass(mainPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.35, 0.6);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const model = new THREE.Group();
model.rotation.order = "XYZ";
scene.add(model);

// base: anillos y rejilla polar
const base = new THREE.Group();
base.position.y = -1.2;
const polar = new THREE.PolarGridHelper(1.1, 16, 6, 64);
polar.material = new THREE.LineBasicMaterial({ color: HOLO, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
base.add(polar);
const rings = [1.25, 1.4].map((r, i) => {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(r, r + 0.015 + i * 0.01, 96, 1, 0, Math.PI * (1.2 + i * 0.5)),
    new THREE.MeshBasicMaterial({ color: HOLO, transparent: true, opacity: 0.6, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  base.add(ring);
  return ring;
});
model.add(base);

// ---------------------------------------------------------------- Estado
const saved = JSON.parse(localStorage.getItem("taller.settings") || "{}");
const S = {
  model: saved.model ?? "guante",
  view: saved.view ?? "holo",
  explode: 0,
  explodeT: 0,
  yaw: 0.5,
  pitch: 0.12,
  vyaw: 0,
  scale: 1,
  callout: null,
  calloutA: 0,
  lastInteract: -100,
  lastHands: -100,
  mode: "",
  detail: null, // pieza en la vista de detalle
  dExplode: 0, // despiece interno de la pieza en detalle
  dExplodeT: 0,
  lastPointed: null,
};
const save = () => localStorage.setItem("taller.settings", JSON.stringify({ model: S.model, view: S.view }));
const models = {};
let parts = [];
let hitMeshes = [];
const hands = new Map(); // id de mano → estado de control (pellizco, cursor, selección, acción)
let zoom = null; // las dos manos pellizcando
let spread = null; // las dos manos abiertas: separar o juntar
let spreadT = 0;
let prevDetail = null;
const REAL_HEIGHT = { guante: 52, armadura: 192 }; // cm, para las medidas de la ficha
let lastAssemble = -10;

const raycaster = new THREE.Raycaster();
let W = 0;
let H = 0;
const ndc = (p) => new THREE.Vector2((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1);
const pxToWorld = (depth) => (2 * depth * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / H;
const alive = (p) => p.state !== "gone" && p.state !== "thrown";

function pick(p) {
  if (S.detail) return null;
  raycaster.setFromCamera(ndc(p), camera);
  const hits = raycaster.intersectObjects(hitMeshes.filter((m) => alive(m.userData.part)), false);
  if (hits.length) return hits[0].object.userData.part;
  // tolerancia: la pieza más cercana a menos de 35 px
  let best = null;
  for (const part of parts) {
    if (!alive(part)) continue;
    const sp = screenOf(part);
    const d = Math.hypot(sp.x - p.x, sp.y - p.y);
    if (d < 35 && (!best || d < best.d)) best = { part, d };
  }
  return best?.part ?? null;
}
function centerOf(part) {
  return new THREE.Box3().setFromObject(part.group).getCenter(new THREE.Vector3());
}
function screenOf(part) {
  const c = centerOf(part);
  const dist = c.distanceTo(camera.position);
  c.project(camera);
  return { x: (c.x + 1) * 0.5 * W, y: (1 - c.y) * 0.5 * H, dist };
}

function setModel(kind) {
  for (const p of parts) p.group.removeFromParent();
  for (const hs of hands.values()) hs.action = null;
  models[kind] ??= buildArmor(kind);
  parts = models[kind];
  for (const p of parts) {
    p.state = "model";
    p.alpha = 1;
    p.group.visible = true;
    p.group.position.copy(p.home);
    p.group.quaternion.identity();
    p.group.scale.set(1, 1, 1);
    p.setMode(S.view);
    model.add(p.group);
  }
  hitMeshes = parts.flatMap((p) => p.hit);
  if (S.detail) closeDetail();
  model.updateMatrixWorld(true);
  const all = new THREE.Box3();
  for (const p of parts) {
    prepPart(p);
    all.union(p.lbox.clone().translate(p.home));
  }
  S.cmPerUnit = REAL_HEIGHT[kind] / all.getSize(new THREE.Vector3()).y;
  S.lastPointed = null;
  S.model = kind;
  S.explode = S.explodeT = 0;
  S.scale = kind === "guante" ? 1.3 : 1;
  S.callout = null;
  save();
  buildList();
  $("#modelName").textContent = kind === "guante" ? "Guantelete · G-07" : "Armadura completa · A-01";
  log.push({ type: "model", model: kind });
}

function setView(v) {
  S.view = v;
  for (const p of parts) p.setMode(v);
  const metal = v === "metal";
  renderer.toneMapping = metal ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = metal ? 0.95 : 1;
  bloom.strength = metal ? 0.35 : 0.55;
  bloom.threshold = metal ? 1.0 : 0.6;
  save();
  log.push({ type: "view", view: v });
}

function reassemble(t) {
  lastAssemble = t;
  if (S.detail) {
    // en la vista de detalle el puño solo junta el despiece
    S.dExplodeT = 0;
    sfx.assemble();
    log.push({ type: "assemble" });
    return;
  }
  S.explodeT = 0;
  for (const hs of hands.values()) if (hs.action?.type === "grab") hs.action = null;
  for (const p of parts) {
    if (p.state === "model") continue;
    if (p.state === "gone") {
      p.group.visible = true;
      p.alpha = 0;
    }
    model.attach(p.group);
    p.state = "model";
  }
  sfx.assemble();
  log.push({ type: "assemble" });
}
function toggleExplode() {
  if (S.detail) S.dExplodeT = S.dExplodeT > 0.5 ? 0 : 1;
  else S.explodeT = S.explodeT > 0.5 ? 0 : 1;
  sfx.expand();
  log.push({ type: "explode", value: S.explodeT });
}

// ---------------------------------------------------------------- Vista de detalle
/** Caja de la pieza en su propio sistema y la dirección en que se aparta cada componente en el despiece. */
function prepPart(p) {
  if (p.lbox) return;
  const inv = p.group.matrixWorld.clone().invert();
  const lbox = new THREE.Box3();
  const comps = [];
  p.group.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const rel = inv.clone().multiply(o.matrixWorld);
    const box = o.geometry.boundingBox.clone().applyMatrix4(rel);
    lbox.union(box);
    const parentQ = new THREE.Quaternion();
    inv.clone().multiply(o.parent.matrixWorld).decompose(new THREE.Vector3(), parentQ, new THREE.Vector3());
    comps.push({ m: o, home: o.position.clone(), c: box.getCenter(new THREE.Vector3()), parentQ: parentQ.invert() });
  });
  const center = lbox.getCenter(new THREE.Vector3());
  const size = lbox.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  comps.forEach((c, i) => {
    const d = c.c.clone().sub(center);
    if (d.length() < maxDim * 0.04) {
      const a = i * 2.39996;
      d.set(Math.cos(a), Math.sin(a * 0.7) * 0.6, Math.sin(a));
    }
    const len = d.length();
    // en el sistema de la pieza: hacia afuera, proporcional a la distancia al centro
    const v = d.normalize().multiplyScalar(maxDim * 0.16 + len * 0.65);
    c.off = v.applyQuaternion(c.parentQ);
  });
  Object.assign(p, { lbox, comps, center, size, maxDim, fit: THREE.MathUtils.clamp(1.9 / maxDim, 0.5, 14) });
}
function applyDespiece(p, k) {
  for (const c of p.comps) c.m.position.copy(c.home).addScaledVector(c.off, k);
}
function openDetail(part) {
  if (!part) return;
  if (!alive(part)) part = parts.find(alive);
  if (!part) return;
  for (const hs of hands.values()) hs.action = null;
  if (S.detail) {
    applyDespiece(S.detail, 0);
    S.detail.state = "model";
  } else S.savedScale = S.scale;
  if (part.state !== "model") model.attach(part.group);
  part.state = "detail";
  S.detail = part;
  S.dExplode = S.dExplodeT = 0;
  S.scale = 1;
  Object.assign(S, { yaw: 0.45, pitch: 0.15, vyaw: 0 }); // vista de tres cuartos
  prevDetail = null;
  resetButtons();
  fillDetailCard(part);
  document.body.classList.add("detail");
  sfx.expand();
  log.push({ type: "detail", part: part.key });
}
function closeDetail() {
  const p = S.detail;
  if (!p) return;
  p.state = "model";
  prevDetail = p;
  S.detail = null;
  S.dExplodeT = 0;
  S.scale = S.savedScale ?? 1;
  resetButtons();
  document.body.classList.remove("detail");
  log.push({ type: "detailClose" });
}
function stepDetail(dir) {
  const list = parts.filter((p) => alive(p));
  const i = list.indexOf(S.detail);
  openDetail(list[(i + dir + list.length) % list.length]);
}
const fmtCm = (u) => {
  const cm = u * S.cmPerUnit;
  return (cm < 10 ? cm.toFixed(1) : Math.round(cm)).toString().replace(".", ",") + " cm";
};
function fillDetailCard(p) {
  const d = DETAILS[p.key.replace(/-?1$/, "")] ?? { desc: "", specs: {} };
  const list = parts.filter((q) => alive(q));
  $("#dIndex").textContent = `Pieza ${list.indexOf(p) + 1} de ${list.length}`;
  $("#dName").textContent = p.name;
  $("#dDesc").textContent = d.desc;
  const rows = Object.entries(d.specs).map(([k, v]) => [k, v]);
  rows.push(["Medidas", `${fmtCm(p.size.x)} × ${fmtCm(p.size.y)} × ${fmtCm(p.size.z)}`]);
  rows.push(["Componentes", `${p.comps.length}`]);
  $("#dSpecs").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
}
function setExplodeTarget(v) {
  if (S.detail) S.dExplodeT = v;
  else S.explodeT = v;
}

// ---------------------------------------------------------------- Botones que se activan apuntando
const toggleView = () => {
  setView(S.view === "holo" ? "metal" : "holo");
  if (S.detail) fillDetailCard(S.detail);
};
const detailTarget = () => (S.lastPointed && alive(S.lastPointed) ? S.lastPointed : parts.find(alive));
const VIEW_BTN = { id: "view", icon: () => (S.view === "holo" ? "🔩" : "🧊"), label: () => (S.view === "holo" ? "Ver blindaje" : "Ver holograma"), run: toggleView };
const NORMAL_BUTTONS = [
  { id: "explode", icon: () => (S.explodeT > 0.5 ? "🧲" : "💥"), label: () => (S.explodeT > 0.5 ? "Juntar" : "Expandir"), run: toggleExplode },
  { id: "detail", icon: () => "🔍", label: () => "Ver detalle", sub: () => detailTarget()?.name, run: () => openDetail(detailTarget()) },
  { id: "assemble", icon: () => "↺", label: () => "Reensamblar", run: (t) => reassemble(t) },
  VIEW_BTN,
  { id: "model", icon: () => (S.model === "guante" ? "🦾" : "🧤"), label: () => (S.model === "guante" ? "Armadura" : "Guantelete"), run: () => setModel(S.model === "guante" ? "armadura" : "guante") },
];
const DETAIL_BUTTONS = [
  { id: "despiece", icon: () => (S.dExplodeT > 0.5 ? "🧲" : "💥"), label: () => (S.dExplodeT > 0.5 ? "Juntar" : "Despiece"), run: () => toggleExplode() },
  { id: "next", icon: () => "▶", label: () => "Siguiente", run: () => stepDetail(1) },
  { id: "prev", icon: () => "◀", label: () => "Anterior", run: () => stepDetail(-1) },
  VIEW_BTN,
  { id: "back", icon: () => "✖", label: () => "Volver", run: () => closeDetail() },
];
const buttons = () => (S.detail ? DETAIL_BUTTONS : NORMAL_BUTTONS);
function layoutButtons() {
  const w = 150;
  const h = 54;
  const gap = 10;
  for (const set of [NORMAL_BUTTONS, DETAIL_BUTTONS]) {
    const total = set.length * h + (set.length - 1) * gap;
    set.forEach((b, i) => Object.assign(b, { x: W - w - 18, y: Math.max(80, H / 2 - total / 2 + 20) + i * (h + gap), w, h, p: b.p ?? 0, armed: b.armed ?? true }));
  }
}
/** Al cambiar de pantalla otro botón puede quedar bajo el dedo: hay que salir de él antes de usarlo. */
function resetButtons() {
  for (const b of [...NORMAL_BUTTONS, ...DETAIL_BUTTONS]) Object.assign(b, { p: 0, armed: false });
}
const inButton = (b, c) => c.x >= b.x && c.x <= b.x + b.w && c.y >= b.y && c.y <= b.y + b.h;
function updateButtons(t, dt, cursors) {
  for (const b of buttons()) {
    const over = cursors.some((c) => inButton(b, c));
    if (!over) {
      b.armed = true;
      b.p = Math.max(0, b.p - dt * 3);
      continue;
    }
    if (!b.armed) continue;
    b.p += dt / CFG.dwell;
    if (b.p >= 1) {
      b.p = 0;
      b.armed = false; // hay que salir del botón para volver a usarlo
      sfx.click();
      b.run(t);
      log.push({ type: "button", id: b.id });
    }
  }
}

// ---------------------------------------------------------------- Manos
const tracker = new HandTracker();

/** Filtro One Euro ajustado para un cursor quieto cuando la mano tiembla y rápido cuando se mueve. */
class Smooth {
  constructor(minCutoff = 0.9, beta = 0.006) {
    Object.assign(this, { minCutoff, beta, x: null, dx: 0, t: 0 });
  }
  static a(c, dt) {
    return 1 / (1 + 1 / (2 * Math.PI * c * dt));
  }
  f(x, t) {
    if (this.x === null) {
      this.x = x;
      this.t = t;
      return x;
    }
    const dt = Math.max(t - this.t, 1e-3);
    this.t = t;
    this.dx += Smooth.a(1, dt) * ((x - this.x) / dt - this.dx);
    this.x += Smooth.a(this.minCutoff + this.beta * Math.abs(this.dx), dt) * (x - this.x);
    return this.x;
  }
}
class Smooth2 {
  constructor(mc, b) {
    this.x = new Smooth(mc, b);
    this.y = new Smooth(mc, b);
  }
  f(p, t) {
    return { x: this.x.f(p.x, t), y: this.y.f(p.y, t) };
  }
}

function pinchDistance(h) {
  if (h.wl) return Math.hypot(h.wl[4].x - h.wl[8].x, h.wl[4].y - h.wl[8].y, h.wl[4].z - h.wl[8].z);
  return (Math.hypot(h.P[4].x - h.P[8].x, h.P[4].y - h.P[8].y) / h.size) * 0.09;
}

function handState(h, t) {
  let hs = hands.get(h.id);
  if (!hs) {
    hs = { pinch: false, pinchT: 0, cur: new Smooth2(0.9, 0.006), palmF: new Smooth2(1.2, 0.01), hover: null, cand: null, candT: 0, hist: [], action: null, fist: 0, palmHist: [] };
    hands.set(h.id, hs);
  }
  hs.seen = t;
  return hs;
}

function startGrab(hs, part, t) {
  for (const o of hands.values()) if (o.action?.part === part) o.action = null;
  scene.attach(part.group);
  part.state = "held";
  const depth = part.group.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position);
  hs.action = { type: "grab", part, depth, start: part.group.position.clone(), palm0: { ...hs.palm } };
  sfx.grab();
  log.push({ type: "grab", part: part.key });
}

function release(hs, t) {
  const a = hs.action;
  hs.action = null;
  if (a?.type !== "grab") return;
  const p = a.part;
  // velocidad máxima de la palma en los últimos 0,3 s (al confirmar que soltaste, la mano ya pudo frenar)
  const recent = hs.palmHist.filter((s) => t - s.t < 0.3);
  let best = null;
  for (let i = 0; i < recent.length; i++) {
    const j = recent.findIndex((s) => s.t - recent[i].t >= 0.06);
    if (j < 0) break;
    const dtv = recent[j].t - recent[i].t;
    const vx = (recent[j].x - recent[i].x) / dtv;
    const vy = (recent[j].y - recent[i].y) / dtv;
    if (!best || Math.hypot(vx, vy) > best.v) best = { vx, vy, v: Math.hypot(vx, vy) };
  }
  const travel = recent.length ? Math.hypot(recent.at(-1).x - recent[0].x, recent.at(-1).y - recent[0].y) : 0;
  let fast = false;
  if (best && best.v > CFG.throwSpeed && travel > CFG.throwDist) {
    const k = pxToWorld(a.depth) * 1.3;
    p.vel.set(best.vx * k, -best.vy * k, -1.5);
    p.spin.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
    fast = true;
  }
  if (fast) {
    p.state = "thrown";
    sfx.throw();
    log.push({ type: "throw", part: p.key });
  } else {
    p.state = "float";
    sfx.drop();
    log.push({ type: "drop", part: p.key });
  }
}

function updateHands(t, dt) {
  const list = tracker.hands;
  if (list.length) S.lastHands = t;
  // manos que desaparecieron: soltar lo que tenían
  const ids = new Set(list.map((h) => h.id));
  for (const [id, hs] of hands)
    if (!ids.has(id) && t - hs.seen > 0.25) {
      release(hs, t);
      hands.delete(id);
    }

  for (const h of list) {
    const hs = handState(h, t);
    hs.h = h;
    hs.cursor = hs.cur.f(h.P[8], t); // el cursor siempre es la punta del índice, suavizada
    hs.palm = hs.palmF.f(h.palm, t); // las piezas siguen la palma: no se mueve al pellizcar
    hs.palmHist.push({ x: hs.palm.x, y: hs.palm.y, t });
    while (hs.palmHist.length && t - hs.palmHist[0].t > 0.3) hs.palmHist.shift();
    // pellizco en 3D con histéresis y un tiempo mínimo
    const d = pinchDistance(h);
    const fist = h.gesture === "fist";
    const want = !fist && (hs.pinch ? d < CFG.pinchOff : d < CFG.pinchOn);
    hs.pinchT = want === hs.pinch ? 0 : hs.pinchT + dt;
    const prev = hs.pinch;
    if (hs.pinchT >= (want ? CFG.pinchOnTime : CFG.pinchOffTime)) {
      hs.pinch = want;
      hs.pinchT = 0;
    }
    hs.started = !prev && hs.pinch;
    hs.ended = prev && !hs.pinch;
    // selección estable: cambia solo si señalas otra pieza un momento
    if (S.detail) hs.hover = null;
    else if (!hs.pinch && !fist) {
      const cand = pick(hs.cursor);
      if (cand === hs.hover) hs.candT = 0;
      else {
        if (cand !== hs.cand) hs.candT = 0;
        hs.cand = cand;
        hs.candT += dt;
        if (hs.candT >= (cand ? CFG.hoverSwitch : CFG.hoverLose)) {
          hs.hover = cand;
          hs.candT = 0;
          if (cand) {
            sfx.hover();
            S.lastPointed = cand;
          }
          log.push({ type: "hover", part: cand?.key ?? null });
        }
      }
    }
    hs.hist.push({ t, part: hs.hover });
    while (hs.hist.length && t - hs.hist[0].t > 0.5) hs.hist.shift();
    // puño sostenido: reensamblar
    hs.fist = fist ? hs.fist + dt : 0;
    if (hs.fist >= CFG.fistTime && hs.fist - dt < CFG.fistTime && t - lastAssemble > 1.5) reassemble(t);
  }

  const states = list.map((h) => hands.get(h.id));
  // dos manos pellizcando sin piezas agarradas: acercar o alejar
  const pinchers = states.filter((hs) => hs.pinch && hs.action?.type !== "grab");
  if (pinchers.length >= 2) {
    const [a, b] = pinchers;
    const d = Math.hypot(a.palm.x - b.palm.x, a.palm.y - b.palm.y);
    if (!zoom) {
      zoom = { d0: d, s0: S.scale };
      for (const hs of pinchers) hs.action = null;
      log.push({ type: "zoom" });
    }
    S.scale = THREE.MathUtils.clamp((zoom.s0 * d) / Math.max(zoom.d0, 1), 0.4, 3);
    S.lastInteract = t;
    S.mode = "🤏🤏 Acercar / alejar";
  } else zoom = null;

  // dos manos abiertas: al abrirlas se separa todo; separarlas o juntarlas abre o cierra más
  const opens = states.filter((hs) => hs.h.gesture === "open" && !hs.pinch && !hs.action);
  if (opens.length >= 2 && !zoom) {
    const [a, b] = opens;
    const d = Math.hypot(a.palm.x - b.palm.x, a.palm.y - b.palm.y);
    spreadT += dt;
    if (!spread && spreadT >= CFG.spreadTime) {
      spread = { d0: Math.max(d, 120) };
      setExplodeTarget(1);
      sfx.expand();
      log.push({ type: "spread" });
    }
    if (spread) {
      setExplodeTarget(THREE.MathUtils.clamp((d / spread.d0 - 0.35) / 0.65, 0, 1.6));
      S.lastInteract = t;
    }
  } else {
    spreadT = 0;
    spread = null;
  }

  for (const hs of states) {
    if (hs.ended) release(hs, t);
    if (zoom && hs.pinch) continue;
    if (hs.started && !hs.action) {
      // la pieza que estabas señalando un instante antes de pellizcar
      const before = hs.hist.find((s) => t - s.t <= CFG.hoverLookback + 0.02)?.part;
      const target = before ?? hs.hover;
      if (target && alive(target)) startGrab(hs, target, t);
      else hs.action = { type: "orbit", last: { ...hs.palm } };
    }
    const a = hs.action;
    if (!a || !hs.pinch) continue;
    S.lastInteract = t;
    if (a.type === "grab") {
      const k = pxToWorld(a.depth);
      const target = a.start.clone().add(new THREE.Vector3((hs.palm.x - a.palm0.x) * k, -(hs.palm.y - a.palm0.y) * k, 0));
      a.part.group.position.lerp(target, 0.45);
      hs.hover = a.part;
      S.mode = "🤏 Moviendo pieza · suelta rápido para lanzarla";
    } else {
      const dx = hs.palm.x - a.last.x;
      const dy = hs.palm.y - a.last.y;
      if (Math.abs(dx) + Math.abs(dy) > 0.6) {
        S.yaw += dx * CFG.orbit;
        S.pitch = THREE.MathUtils.clamp(S.pitch + dy * CFG.orbit * 0.7, -1.1, 1.1);
        S.vyaw = (dx * CFG.orbit) / Math.max(dt, 1 / 120);
      }
      a.last = { ...hs.palm };
      S.mode = "🤏 Girando";
    }
  }
  if (!states.some((hs) => hs.pinch)) {
    const fisting = states.find((hs) => hs.fist > 0.15);
    if (fisting) S.mode = S.detail ? "✊ Sostén el puño para juntar el despiece" : "✊ Sostén el puño para reensamblar";
    else if (spread) S.mode = "🖐🖐 Separa las manos para abrir más · júntalas para cerrar";
    else if (S.detail) S.mode = states.length ? "🖐🖐 Abre las dos manos: despiece · 🤏 gira · ▶ siguiente pieza" : "";
    else S.mode = states.length ? "☝️ Señala una pieza · 🤏 agárrala · 🖐🖐 abre las dos manos: separar" : "";
  }
  const shown = states.find((hs) => hs.action?.type === "grab")?.action.part ?? states.find((hs) => hs.hover)?.hover;
  if (shown) S.callout = shown;
  S.hoverParts = new Set(states.map((hs) => hs.hover).filter(Boolean));
  updateButtons(t, dt, spread ? [] : states.filter((hs) => !hs.action).map((hs) => hs.cursor));
}

// ---------------------------------------------------------------- Ratón y teclado
let mouse = null;
hud.addEventListener("pointerdown", (e) => {
  sfx.init();
  const c = { x: e.clientX, y: e.clientY };
  const t = performance.now() / 1000;
  const btn = buttons().find((b) => inButton(b, c));
  if (btn) {
    sfx.click();
    btn.run(t);
    return;
  }
  hud.setPointerCapture(e.pointerId);
  const part = pick(c);
  mouse = { palm: c, hist: [], palmHist: [{ ...c, t }] };
  if (part) startGrab(mouse, part, t);
  else mouse.action = { type: "orbit", last: c };
});
hud.addEventListener("pointermove", (e) => {
  const c = { x: e.clientX, y: e.clientY };
  const t = performance.now() / 1000;
  if (!mouse) {
    const p = pick(c);
    if (p && p !== S.mouseHover) sfx.hover();
    S.mouseHover = p;
    if (p) S.callout = S.lastPointed = p;
    return;
  }
  mouse.palm = c;
  mouse.palmHist.push({ ...c, t });
  while (t - mouse.palmHist[0].t > 0.3) mouse.palmHist.shift();
  S.lastInteract = t;
  const a = mouse.action;
  if (a?.type === "grab") {
    const k = pxToWorld(a.depth);
    a.part.group.position.copy(a.start.clone().add(new THREE.Vector3((c.x - a.palm0.x) * k, -(c.y - a.palm0.y) * k, 0)));
    S.callout = a.part;
  } else if (a) {
    S.yaw += (c.x - a.last.x) * 0.009;
    S.pitch = THREE.MathUtils.clamp(S.pitch + (c.y - a.last.y) * 0.006, -1.1, 1.1);
    a.last = c;
  }
});
hud.addEventListener("pointerup", () => {
  if (mouse) release(mouse, performance.now() / 1000);
  mouse = null;
});
hud.addEventListener("dblclick", (e) => {
  if (!S.detail) openDetail(pick({ x: e.clientX, y: e.clientY }));
});
hud.addEventListener("wheel", (e) => {
  S.scale = THREE.MathUtils.clamp(S.scale * Math.exp(-e.deltaY * 0.001), 0.4, 3);
  S.lastInteract = performance.now() / 1000;
});
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  const t = performance.now() / 1000;
  if (k === "v") toggleView();
  else if (k === "g" && !S.detail) setModel(S.model === "guante" ? "armadura" : "guante");
  else if (k === "e") toggleExplode();
  else if (k === "d") S.detail ? closeDetail() : openDetail(detailTarget());
  else if (k === "escape") closeDetail();
  else if (S.detail && (k === "arrowright" || k === "arrowleft")) stepDetail(k === "arrowright" ? 1 : -1);
  else if (k === "r" || k === " ") {
    e.preventDefault();
    reassemble(t);
  } else if (k === "m") toggleMute();
  else if (k === "h") $("#help").classList.toggle("hidden");
});
function toggleMute() {
  sfx.muted = !sfx.muted;
  $("#muteBtn").textContent = sfx.muted ? "🔇" : "🔊";
}
$("#muteBtn").addEventListener("click", toggleMute);
$("#helpBtn").addEventListener("click", () => $("#help").classList.toggle("hidden"));

// ---------------------------------------------------------------- Lista de piezas
function buildList() {
  const ul = $("#parts");
  ul.innerHTML = "";
  for (const p of parts) {
    const li = document.createElement("li");
    li.innerHTML = `<i></i>${p.name}`;
    li.addEventListener("mouseenter", () => (S.callout = S.mouseHover = S.lastPointed = p));
    li.addEventListener("click", () => openDetail(p));
    li.title = "Ver detalle";
    li.addEventListener("mouseleave", () => (S.mouseHover = null));
    ul.appendChild(li);
    p.li = li;
  }
}
function updateList() {
  let sep = 0;
  let gone = 0;
  for (const p of parts) {
    const st = !alive(p) ? "gone" : p.state === "model" || p.state === "detail" ? "ok" : "sep";
    if (st === "sep") sep++;
    if (st === "gone") gone++;
    if (p.li.dataset.st !== st) p.li.dataset.st = st;
    p.li.classList.toggle("hot", S.hoverParts?.has(p) || p === S.mouseHover || p.state === "held");
  }
  $("#stats").innerHTML =
    `<span>Piezas <b>${parts.length}</b></span><span>Fuera de lugar <b>${sep}</b></span><span>Descartadas <b>${gone}</b></span>` +
    `<span>Expansión <b>${Math.round(S.explode * 100)}%</b></span><span>Escala <b>${Math.round(S.scale * 100)}%</b></span>`;
}

// ---------------------------------------------------------------- Animación
function animate(t, dt) {
  const k = 1 - Math.exp(-dt * 8);
  S.explode += (S.explodeT - S.explode) * k;
  S.dExplode += (S.dExplodeT - S.dExplode) * (1 - Math.exp(-dt * 6));
  if (S.detail) applyDespiece(S.detail, S.dExplode);
  else if (prevDetail) {
    applyDespiece(prevDetail, S.dExplode);
    if (S.dExplode < 0.002) {
      applyDespiece(prevDetail, 0);
      S.dExplode = 0;
      prevDetail = null;
    }
  }
  const orbiting = [...hands.values()].some((hs) => hs.action?.type === "orbit" && hs.pinch) || mouse?.action?.type === "orbit";
  if (!orbiting) {
    S.yaw += S.vyaw * dt;
    S.vyaw *= Math.exp(-dt * 6); // poca inercia
    if (t - S.lastHands > CFG.idleSpin && t - S.lastInteract > CFG.idleSpin && !mouse) S.yaw += dt * 0.2;
  }
  model.rotation.set(S.pitch, S.yaw, 0);
  model.scale.setScalar(THREE.MathUtils.lerp(model.scale.x, S.scale, k));

  const scanY = model.position.y + Math.sin(t * 1.4) * 1.15 * model.scale.x;
  const ident = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  const detailPos = new THREE.Vector3();
  for (const p of parts) {
    const g = p.group;
    p.dim = (p.dim ?? 1) + ((S.detail && p !== S.detail ? 0 : 1) - (p.dim ?? 1)) * (1 - Math.exp(-dt * 7));
    if (p.state !== "gone") g.visible = p.dim > 0.02;
    if (p.state === "detail") {
      // la pieza pasa al centro, grande y sola
      detailPos.copy(p.center).multiplyScalar(-p.fit);
      detailPos.y += 0.05;
      g.position.lerp(detailPos, 1 - Math.exp(-dt * 6));
      g.quaternion.slerp(ident, 1 - Math.exp(-dt * 6));
      g.scale.lerp(new THREE.Vector3(p.fit, p.fit, p.fit), 1 - Math.exp(-dt * 6));
      p.alpha = Math.min(1, p.alpha + dt * 1.5);
    } else if (p.state === "model") {
      g.position.lerp(p.home.clone().addScaledVector(p.dir, S.explode), 1 - Math.exp(-dt * 7));
      g.quaternion.slerp(ident, 1 - Math.exp(-dt * 6));
      g.scale.lerp(one, 1 - Math.exp(-dt * 6));
      p.alpha = Math.min(1, p.alpha + dt * 1.5);
    } else if (p.state === "float") {
      g.rotation.y += dt * 0.4;
    } else if (p.state === "thrown") {
      g.position.addScaledVector(p.vel, dt);
      g.rotation.x += p.spin.x * dt;
      g.rotation.y += p.spin.y * dt;
      g.rotation.z += p.spin.z * dt;
      p.alpha -= dt * 1.2;
      if (p.alpha <= 0) {
        p.alpha = 0;
        p.state = "gone";
        g.visible = false;
      }
    }
    const target = p.state === "held" ? 1 : !S.detail && (S.hoverParts?.has(p) || p === S.mouseHover) ? 0.75 : 0;
    p.hi += (target - p.hi) * (1 - Math.exp(-dt * 12));
    p.setLook(p.hi, Math.max(0, p.alpha) * p.dim, t, scanY);
  }
  rings[0].rotation.z = t * 0.35;
  rings[1].rotation.z = -t * 0.22;
}

// ---------------------------------------------------------------- HUD 2D
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
/** Cotas como en un plano: alto a la izquierda y ancho abajo de la pieza en detalle. */
function drawDims(p) {
  const b = p.lbox;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(p.group.matrixWorld).project(camera);
    const sx = (v.x + 1) * 0.5 * W;
    const sy = (1 - v.y) * 0.5 * H;
    x0 = Math.min(x0, sx);
    x1 = Math.max(x1, sx);
    y0 = Math.min(y0, sy);
    y1 = Math.max(y1, sy);
  }
  const a = Math.min(1, Math.max(0, 1 - S.dExplode * 2)) * 0.9;
  if (a < 0.05) return;
  hctx.save();
  hctx.globalAlpha = a;
  hctx.strokeStyle = "#ffb347";
  hctx.fillStyle = "#ffcf85";
  hctx.lineWidth = 1;
  hctx.setLineDash([4, 4]);
  hctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
  hctx.setLineDash([]);
  const lx = x0 - 28;
  const ly = y1 + 28;
  hctx.beginPath();
  hctx.moveTo(lx, y0);
  hctx.lineTo(lx, y1);
  hctx.moveTo(lx - 6, y0);
  hctx.lineTo(lx + 6, y0);
  hctx.moveTo(lx - 6, y1);
  hctx.lineTo(lx + 6, y1);
  hctx.moveTo(x0, ly);
  hctx.lineTo(x1, ly);
  hctx.moveTo(x0, ly - 6);
  hctx.lineTo(x0, ly + 6);
  hctx.moveTo(x1, ly - 6);
  hctx.lineTo(x1, ly + 6);
  hctx.stroke();
  hctx.font = "600 12px ui-monospace, Menlo, monospace";
  hctx.textAlign = "center";
  hctx.fillText(`Ancho ${fmtCm(p.size.x)}`, (x0 + x1) / 2, ly + 18);
  hctx.translate(lx - 10, (y0 + y1) / 2);
  hctx.rotate(-Math.PI / 2);
  hctx.fillText(`Alto ${fmtCm(p.size.y)}`, 0, 0);
  hctx.restore();
}
function drawHUD(t) {
  hctx.clearRect(0, 0, W, H);
  // botones
  for (const b of buttons()) {
    hctx.beginPath();
    hctx.roundRect(b.x, b.y, b.w, b.h, 6);
    hctx.fillStyle = b.p > 0 ? "rgba(56,214,255,0.16)" : "rgba(4,16,24,0.6)";
    hctx.fill();
    hctx.strokeStyle = "rgba(56,214,255,0.45)";
    hctx.lineWidth = 1;
    hctx.stroke();
    if (b.p > 0) {
      hctx.fillStyle = "rgba(56,214,255,0.45)";
      hctx.fillRect(b.x, b.y + b.h - 5, b.w * Math.min(1, b.p), 5);
    }
    hctx.fillStyle = "#cff4ff";
    hctx.font = "20px system-ui";
    hctx.fillText(b.icon(), b.x + 10, b.y + b.h / 2 + 7);
    const sub = b.sub?.();
    hctx.font = "600 12px ui-monospace, Menlo, monospace";
    hctx.fillText(b.label(), b.x + 40, b.y + b.h / 2 + (sub ? -2 : 5));
    if (sub) {
      hctx.font = "10px ui-monospace, Menlo, monospace";
      hctx.fillStyle = "#ffcf85";
      hctx.fillText(sub.length > 15 ? sub.slice(0, 14) + "…" : sub, b.x + 40, b.y + b.h / 2 + 13);
    }
  }
  if (S.detail) drawDims(S.detail);
  // manos
  for (const hs of hands.values()) {
    const h = hs.h;
    if (!h || t - hs.seen > 0.2) continue;
    hctx.strokeStyle = "rgba(120,230,255,0.4)";
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    for (const [a, b] of BONES) {
      hctx.moveTo(h.P[a].x, h.P[a].y);
      hctx.lineTo(h.P[b].x, h.P[b].y);
    }
    hctx.stroke();
    const c = hs.cursor;
    const grab = hs.action?.type === "grab";
    hctx.strokeStyle = grab ? "#ffb347" : hs.pinch ? "#7cf0ff" : "rgba(124,240,255,0.75)";
    hctx.fillStyle = hctx.strokeStyle;
    hctx.lineWidth = 2;
    hctx.beginPath();
    hctx.arc(c.x, c.y, hs.pinch ? 7 : 12, 0, Math.PI * 2);
    if (hs.pinch) hctx.fill();
    else hctx.stroke();
    if (!hs.pinch) {
      hctx.beginPath();
      hctx.arc(c.x, c.y, 2.5, 0, Math.PI * 2);
      hctx.fill();
    }
    // progreso de las dos manos abiertas
    if (!spread && spreadT > 0.05 && h.gesture === "open") {
      hctx.strokeStyle = "#7cf0ff";
      hctx.lineWidth = 4;
      hctx.beginPath();
      hctx.arc(h.palm.x, h.palm.y, 46, -Math.PI / 2, -Math.PI / 2 + Math.min(1, spreadT / CFG.spreadTime) * Math.PI * 2);
      hctx.stroke();
    }
    // progreso del puño
    if (hs.fist > 0.1) {
      hctx.strokeStyle = "#ffb347";
      hctx.lineWidth = 4;
      hctx.beginPath();
      hctx.arc(h.palm.x, h.palm.y, 40, -Math.PI / 2, -Math.PI / 2 + Math.min(1, hs.fist / CFG.fistTime) * Math.PI * 2);
      hctx.stroke();
    }
  }
  // ficha técnica de la pieza señalada o agarrada
  const active = S.callout && (S.hoverParts?.has(S.callout) || S.mouseHover === S.callout || S.callout.state === "held");
  S.calloutA += ((active ? 1 : 0) - S.calloutA) * 0.2;
  if (S.callout && S.calloutA > 0.02 && alive(S.callout) && !S.detail) {
    const p = S.callout;
    const sp = screenOf(p);
    const right = sp.x < W * 0.55;
    const bw = 230;
    const bx = right ? Math.min(W - bw - 170, sp.x + 110) : Math.max(240, sp.x - 340);
    const by = Math.max(70, Math.min(H - 170, sp.y - 90));
    const bh = 34 + p.info.length * 19 + 26;
    hctx.save();
    hctx.globalAlpha = S.calloutA;
    hctx.strokeStyle = "#ffb347";
    hctx.fillStyle = "#ffb347";
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    hctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
    hctx.fill();
    hctx.beginPath();
    hctx.arc(sp.x, sp.y, 14 + Math.sin(t * 6) * 2, 0, Math.PI * 2);
    hctx.stroke();
    const ax = right ? bx : bx + bw;
    hctx.beginPath();
    hctx.moveTo(sp.x, sp.y);
    hctx.lineTo((sp.x + ax) / 2, by + 16);
    hctx.lineTo(ax, by + 16);
    hctx.stroke();
    hctx.fillStyle = "rgba(20,14,4,0.6)";
    hctx.fillRect(bx, by, bw, bh);
    hctx.strokeRect(bx, by, bw, bh);
    hctx.fillStyle = "#ffcf85";
    hctx.font = "700 14px ui-monospace, Menlo, monospace";
    hctx.fillText(p.name.toUpperCase(), bx + 12, by + 22);
    hctx.font = "12px ui-monospace, Menlo, monospace";
    hctx.fillStyle = "#ffe6c2";
    p.info.forEach((line, i) => hctx.fillText(line, bx + 12, by + 44 + i * 19));
    const integ = 0.82 + ((p.key.length * 7) % 17) / 100;
    const yb = by + bh - 16;
    hctx.fillText("Integridad", bx + 12, yb + 4);
    hctx.strokeRect(bx + 100, yb - 5, 116, 9);
    hctx.fillRect(bx + 100, yb - 5, 116 * integ, 9);
    hctx.restore();
  }
}

// ---------------------------------------------------------------- Tamaños y bucle
function resize() {
  W = innerWidth;
  H = innerHeight;
  renderer.setSize(W, H, false);
  composer.setSize(W, H);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  hud.width = W * dpr;
  hud.height = H * dpr;
  hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  bgMat.uniforms.uRes.value.set(W, H);
  layoutButtons();
}
function updateBg() {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  bgMat.uniforms.uHas.value = vw > 0 && video.readyState >= 2 ? 1 : 0;
  if (!vw) return;
  const sa = W / H;
  const va = vw / vh;
  bgMat.uniforms.uScale.value.set(sa > va ? 1 : sa / va, sa > va ? va / sa : 1);
}

let landmarker = null;
let lastVideoTime = -1;
let last = performance.now();
let frames = 0;
let fpsT = last;
let listT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  let res = null;
  if (window.__holoTestDetect) res = window.__holoTestDetect(now);
  else if (landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    res = landmarker.detectForVideo(video, now);
  }
  if (res) tracker.update(res, makeScreenMap(video.videoWidth || 1280, video.videoHeight || 720, W, H), t);
  updateHands(t, dt);
  animate(t, dt);
  updateBg();
  composer.render();
  drawHUD(t);
  $("#mode").textContent = S.mode;
  if (now - listT > 150) {
    updateList();
    listT = now;
  }
  frames++;
  if (now - fpsT > 1000) {
    window.__holoFps = Math.round((frames * 1000) / (now - fpsT));
    frames = 0;
    fpsT = now;
  }
}

async function createLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.7,
    minHandPresenceConfidence: 0.7,
    minTrackingConfidence: 0.6,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, opts("GPU"));
  } catch (e) {
    console.warn("GPU no disponible, usando CPU", e);
    return HandLandmarker.createFromOptions(fileset, opts("CPU"));
  }
}
const ready = createLandmarker().then((l) => (landmarker = l));

async function start() {
  const btn = $("#startBtn");
  btn.disabled = true;
  btn.textContent = "Iniciando…";
  sfx.init();
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    await video.play();
    await ready;
    $("#start").classList.add("hidden");
    sfx.assemble();
  } catch (e) {
    console.error(e);
    $("#start").classList.add("hidden");
    $("#hint").textContent = "Sin cámara: arrastra para girar o mover piezas · rueda: escala · E expandir · R reensamblar";
  }
  setTimeout(() => $("#help").classList.add("hidden"), 9000);
}

window.__holo = { S, CFG, setView, setModel, reassemble, openDetail, closeDetail, hands, tracker, get BUTTONS() { return buttons(); }, get parts() { return parts; }, screenOf: (key) => screenOf(parts.find((p) => p.key === key)) };
addEventListener("resize", resize);
$("#startBtn").addEventListener("click", start);
resize();
setModel(S.model);
setView(S.view);
requestAnimationFrame(loop);
