// Taller holográfico: manipula con las manos las piezas de una armadura dibujada como holograma.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { HandTracker, makeScreenMap, Point2Filter } from "./hands.js";
import { buildArmor, HOLO } from "./armor.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FOV = 40;
const THROW_SPEED = 1300; // px/s al soltar para lanzar (descartar) una pieza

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
  hover: () => sfx.tone(2200, 2600, 0.05, "sine", 0.15),
  grab: () => (sfx.tone(600, 900, 0.08, "square", 0.12), sfx.tone(900, 1350, 0.1, "square", 0.1, 0.06)),
  drop: () => sfx.tone(900, 500, 0.12, "triangle", 0.2),
  throw: () => (sfx.whoosh(0.45), sfx.tone(700, 120, 0.4, "sawtooth", 0.08)),
  assemble: () => [0, 0.07, 0.14, 0.21].forEach((d, i) => sfx.tone(400 * 1.26 ** i, 800 * 1.26 ** i, 0.15, "triangle", 0.18, d)),
  expand: () => sfx.tone(300, 1200, 0.35, "sine", 0.15),
};

// ---------------------------------------------------------------- Escena
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
camera.position.set(0, 0, 8);

// luces para la vista de blindaje metálico (el holograma no las usa)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(2.5, 4, 5);
const rim = new THREE.DirectionalLight(0x5fd8ff, 2.5);
rim.position.set(-3, 2, -4);
scene.add(key, rim, new THREE.HemisphereLight(0x9fdcff, 0x101418, 0.6));

// fondo: la cámara en espejo, oscura y teñida de azul, con una retícula tenue
const videoTex = new THREE.VideoTexture(video);
videoTex.colorSpace = THREE.SRGBColorSpace;
const bgMat = new THREE.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: { uVideo: { value: videoTex }, uScale: { value: new THREE.Vector2(1, 1) }, uHas: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uVideo; uniform vec2 uScale; uniform float uHas; uniform vec2 uRes; uniform float uTime;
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

// la armadura
const model = new THREE.Group();
model.rotation.order = "XYZ";
scene.add(model);
const parts = buildArmor();
for (const p of parts) model.add(p.group);
const hitMeshes = parts.flatMap((p) => p.hit);

// base: anillos y rejilla polar
const base = new THREE.Group();
base.position.y = -1.2;
const baseMat = new THREE.LineBasicMaterial({ color: HOLO, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
const polar = new THREE.PolarGridHelper(1.1, 16, 6, 64);
polar.material = baseMat;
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
const S = {
  explode: 0,
  explodeT: 0,
  yaw: 0.4,
  pitch: 0.08,
  vyaw: 0,
  vpitch: 0,
  scale: 1,
  pos: new THREE.Vector3(0, 0, 0),
  hovered: null,
  callout: null,
  calloutA: 0,
  lastInteract: -10,
  mode: "",
  view: "holo",
};
const roles = new Map(); // id de mano → { type: "grab" | "orbit", ... }
let two = null; // las dos manos pellizcando: mover y escalar todo el modelo
let spread = null; // las dos manos abiertas: expandir
const fistHold = new Map();
let lastAssemble = -10;

const raycaster = new THREE.Raycaster();
let W = 0;
let H = 0;
const ndc = (p) => new THREE.Vector2((p.x / W) * 2 - 1, -(p.y / H) * 2 + 1);
function rayAt(p) {
  raycaster.setFromCamera(ndc(p), camera);
  return raycaster.ray;
}
function pick(p) {
  raycaster.setFromCamera(ndc(p), camera);
  const hits = raycaster.intersectObjects(
    hitMeshes.filter((m) => m.userData.part.state !== "gone" && m.userData.part.state !== "thrown"),
    false,
  );
  if (hits.length) return { part: hits[0].object.userData.part, dist: hits[0].distance };
  // un poco de tolerancia: la pieza más cercana a menos de 45 px
  let best = null;
  for (const part of parts) {
    if (part.state === "gone" || part.state === "thrown") continue;
    const sp = screenOf(part);
    const d = Math.hypot(sp.x - p.x, sp.y - p.y);
    if (d < 45 && (!best || d < best.d)) best = { part, d, dist: sp.dist };
  }
  return best;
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

function reassemble(t) {
  lastAssemble = t;
  S.explodeT = 0;
  for (const p of parts) {
    if (p.state === "model") continue;
    for (const [id, r] of roles) if (r.part === p) roles.delete(id);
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

// ---------------------------------------------------------------- Manos
const tracker = new HandTracker();
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const pinchPoint = (h) => ({ x: (h.P[4].x + h.P[8].x) / 2, y: (h.P[4].y + h.P[8].y) / 2 });
const handAngle = (h) => Math.atan2(h.P[9].y - h.P[0].y, h.P[9].x - h.P[0].x);
const smoothers = new Map();
function cursorOf(h, t) {
  const raw = h.pinching ? pinchPoint(h) : h.P[8];
  if (!smoothers.has(h.id)) smoothers.set(h.id, new Point2Filter());
  return smoothers.get(h.id).filter(raw, t);
}

function startGrab(h, cur, hit, t) {
  const p = hit.part;
  for (const [id, r] of roles) if (r.part === p) roles.delete(id); // otra mano la soltaba
  scene.attach(p.group);
  p.state = "held";
  const point = rayAt(cur).at(hit.dist, new THREE.Vector3());
  roles.set(h.id, {
    type: "grab",
    part: p,
    depth: hit.dist,
    offset: p.group.position.clone().sub(point),
    ang0: handAngle(h),
    q0: p.group.quaternion.clone(),
    hist: [{ x: cur.x, y: cur.y, t }],
  });
  sfx.grab();
  log.push({ type: "grab", part: p.key });
}

function endRole(id, t) {
  const r = roles.get(id);
  roles.delete(id);
  if (!r || r.type !== "grab") return;
  const p = r.part;
  const h0 = r.hist.find((s) => t - s.t < 0.12) ?? r.hist[0];
  const h1 = r.hist.at(-1);
  const dtv = Math.max(h1.t - h0.t, 1 / 60);
  const vx = (h1.x - h0.x) / dtv;
  const vy = (h1.y - h0.y) / dtv;
  if (Math.hypot(vx, vy) > THROW_SPEED) {
    const k = (2 * r.depth * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / H;
    p.vel.set(vx * k * 1.4, -vy * k * 1.4, -1.5);
    p.spin.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3);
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
  const hands = tracker.hands;
  const alive = new Set(hands.map((h) => h.id));
  for (const id of [...roles.keys()]) if (id !== "mouse" && !alive.has(id)) endRole(id, t);
  const cursors = new Map(hands.map((h) => [h.id, cursorOf(h, t)]));
  let hover = null;

  // dos manos pellizcando sin piezas en la mano: mover y escalar la armadura
  const pinchers = hands.filter((h) => h.pinching && roles.get(h.id)?.type !== "grab");
  if (pinchers.length >= 2) {
    const [a, b] = pinchers.map((h) => cursors.get(h.id));
    const d = dist(a, b);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (!two) {
      two = { d0: d, s0: S.scale, mid0: mid, pos0: S.pos.clone() };
      for (const h of pinchers) roles.delete(h.id);
      log.push({ type: "two" });
    }
    S.scale = THREE.MathUtils.clamp((two.s0 * d) / Math.max(two.d0, 1), 0.35, 2.6);
    const k = (2 * 8 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / H;
    S.pos.set(two.pos0.x + (mid.x - two.mid0.x) * k, two.pos0.y - (mid.y - two.mid0.y) * k, 0);
    S.lastInteract = t;
    S.mode = "🤏🤏 Mover y escalar";
  } else two = null;

  // dos manos abiertas: separarlas expande la armadura, juntarlas la arma
  const opens = hands.filter((h) => h.gesture === "open" && !h.pinching);
  if (opens.length >= 2 && !two) {
    const d = dist(opens[0].palm, opens[1].palm);
    if (!spread) {
      spread = { d0: d, e0: S.explodeT };
      sfx.expand();
    }
    S.explodeT = THREE.MathUtils.clamp(spread.e0 + (d - spread.d0) / (H * 0.45), 0, 1);
    S.lastInteract = t;
    S.mode = "🖐🖐 Expandir";
  } else spread = null;

  for (const h of hands) {
    const cur = cursors.get(h.id);
    const role = roles.get(h.id);
    // puño sostenido: reensamblar
    const fh = h.gesture === "fist" ? (fistHold.get(h.id) ?? 0) + dt : 0;
    fistHold.set(h.id, fh);
    if (fh >= 0.5 && fh - dt < 0.5 && t - lastAssemble > 1.2) reassemble(t);

    if (two && h.pinching) continue;
    if (!h.pinching) {
      if (role) endRole(h.id, t);
      if (h.gesture !== "fist") {
        const hit = pick(cur);
        if (hit) hover = hit.part;
      }
      continue;
    }
    if (!role) {
      const hit = pick(cur);
      if (hit) startGrab(h, cur, hit, t);
      else roles.set(h.id, { type: "orbit", last: cur });
      continue;
    }
    S.lastInteract = t;
    if (role.type === "grab") {
      const p = role.part;
      const target = rayAt(cur).at(role.depth, new THREE.Vector3()).add(role.offset);
      p.group.position.lerp(target, 0.6);
      const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -(handAngle(h) - role.ang0));
      p.group.quaternion.copy(roll.multiply(role.q0));
      role.hist.push({ x: cur.x, y: cur.y, t });
      while (role.hist.length > 12) role.hist.shift();
      hover = p;
      S.mode = "🤏 Moviendo pieza";
    } else {
      S.vyaw = ((cur.x - role.last.x) * 0.009) / Math.max(dt, 1 / 120);
      S.vpitch = ((cur.y - role.last.y) * 0.006) / Math.max(dt, 1 / 120);
      S.yaw += (cur.x - role.last.x) * 0.009;
      S.pitch = THREE.MathUtils.clamp(S.pitch + (cur.y - role.last.y) * 0.006, -1.1, 1.1);
      role.last = cur;
      S.mode = "🤏 Girar";
    }
  }
  if (!hands.some((h) => h.pinching) && !spread) S.mode = hands.length ? "☝️ Señala una pieza" : "";
  if (hover !== S.hovered) {
    if (hover) sfx.hover();
    S.hovered = hover;
  }
  if (hover) S.callout = hover;
  return cursors;
}

// ---------------------------------------------------------------- Ratón y teclado (sin cámara)
let mouseRole = null;
let mouseCur = null;
hud.addEventListener("pointerdown", (e) => {
  sfx.init();
  hud.setPointerCapture(e.pointerId);
  const cur = { x: e.clientX, y: e.clientY };
  const t = performance.now() / 1000;
  const hit = pick(cur);
  if (hit) {
    startGrab({ id: "mouse", P: [{ x: 0, y: 0 }, , , , , , , , , { x: 0, y: -1 }] }, cur, hit, t);
    mouseRole = "grab";
  } else {
    roles.set("mouse", { type: "orbit", last: cur });
    mouseRole = "orbit";
  }
});
hud.addEventListener("pointermove", (e) => {
  mouseCur = { x: e.clientX, y: e.clientY };
  const r = roles.get("mouse");
  const t = performance.now() / 1000;
  if (!r) {
    const hit = pick(mouseCur);
    if (hit?.part !== S.hovered && hit) sfx.hover();
    S.hovered = hit?.part ?? null;
    if (hit) S.callout = hit.part;
    return;
  }
  S.lastInteract = t;
  if (r.type === "grab") {
    r.part.group.position.copy(rayAt(mouseCur).at(r.depth, new THREE.Vector3()).add(r.offset));
    r.hist.push({ x: mouseCur.x, y: mouseCur.y, t });
    while (r.hist.length > 12) r.hist.shift();
    S.callout = r.part;
  } else {
    S.yaw += (mouseCur.x - r.last.x) * 0.009;
    S.pitch = THREE.MathUtils.clamp(S.pitch + (mouseCur.y - r.last.y) * 0.006, -1.1, 1.1);
    r.last = mouseCur;
  }
});
hud.addEventListener("pointerup", () => {
  endRole("mouse", performance.now() / 1000);
  mouseRole = null;
});
hud.addEventListener("wheel", (e) => {
  S.scale = THREE.MathUtils.clamp(S.scale * Math.exp(-e.deltaY * 0.001), 0.35, 2.6);
  S.lastInteract = performance.now() / 1000;
});
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === "v") toggleView();
  else if (k === "e") {
    S.explodeT = S.explodeT > 0.5 ? 0 : 1;
    sfx.expand();
  } else if (k === "r" || k === " ") {
    e.preventDefault();
    reassemble(performance.now() / 1000);
  } else if (k === "m") toggleMute();
  else if (k === "h") $("#help").classList.toggle("hidden");
});
function setView(v) {
  S.view = v;
  for (const p of parts) p.setMode(v);
  const metal = v === "metal";
  renderer.toneMapping = metal ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = metal ? 0.95 : 1;
  bloom.strength = metal ? 0.35 : 0.55;
  bloom.threshold = metal ? 1.0 : 0.6;
  $("#viewBtn").textContent = metal ? "🔩" : "🧊";
  $("#viewBtn").title = metal ? "Vista: blindaje metálico (V)" : "Vista: holograma (V)";
  log.push({ type: "view", view: v });
}
function toggleView() {
  setView(S.view === "holo" ? "metal" : "holo");
}
$("#viewBtn").addEventListener("click", toggleView);
function toggleMute() {
  sfx.muted = !sfx.muted;
  $("#muteBtn").textContent = sfx.muted ? "🔇" : "🔊";
}
$("#muteBtn").addEventListener("click", toggleMute);
$("#resetBtn").addEventListener("click", () => {
  reassemble(performance.now() / 1000);
  S.scale = 1;
  S.pos.set(0, 0, 0);
});
$("#explodeBtn").addEventListener("click", () => {
  S.explodeT = S.explodeT > 0.5 ? 0 : 1;
  sfx.expand();
});

// ---------------------------------------------------------------- Lista de piezas
const list = $("#parts");
for (const p of parts) {
  const li = document.createElement("li");
  li.innerHTML = `<i></i>${p.name}`;
  li.addEventListener("mouseenter", () => (S.callout = S.hovered = p));
  li.addEventListener("mouseleave", () => (S.hovered = null));
  list.appendChild(li);
  p.li = li;
}
function updateList() {
  let sep = 0;
  let gone = 0;
  for (const p of parts) {
    const st = p.state === "gone" || p.state === "thrown" ? "gone" : p.state === "model" ? "ok" : "sep";
    if (st === "sep") sep++;
    if (st === "gone") gone++;
    if (p.li.dataset.st !== st) p.li.dataset.st = st;
    p.li.classList.toggle("hot", p === S.hovered || roles.get("mouse")?.part === p);
  }
  $("#stats").innerHTML =
    `<span>Piezas <b>${parts.length}</b></span><span>Fuera de lugar <b>${sep}</b></span><span>Descartadas <b>${gone}</b></span>` +
    `<span>Expansión <b>${Math.round(S.explode * 100)}%</b></span><span>Escala <b>${Math.round(S.scale * 100)}%</b></span>`;
}

// ---------------------------------------------------------------- Animación
function animate(t, dt) {
  const k = 1 - Math.exp(-dt * 8);
  S.explode += (S.explodeT - S.explode) * k;
  // inercia del giro y giro lento cuando nadie toca nada
  const orbiting = [...roles.values()].some((r) => r.type === "orbit");
  if (!orbiting) {
    S.yaw += S.vyaw * dt;
    S.pitch = THREE.MathUtils.clamp(S.pitch + S.vpitch * dt, -1.1, 1.1);
    S.vyaw *= Math.exp(-dt * 2.5);
    S.vpitch *= Math.exp(-dt * 2.5);
    if (t - S.lastInteract > 2.5) S.yaw += dt * 0.25;
  }
  model.rotation.set(S.pitch, S.yaw, 0);
  model.position.lerp(S.pos, k);
  model.scale.setScalar(THREE.MathUtils.lerp(model.scale.x, S.scale, k));

  const scanY = model.position.y + Math.sin(t * 1.4) * 1.15 * model.scale.x;
  const ident = new THREE.Quaternion();
  for (const p of parts) {
    const g = p.group;
    if (p.state === "model") {
      const target = p.home.clone().addScaledVector(p.dir, S.explode);
      g.position.lerp(target, 1 - Math.exp(-dt * 7));
      g.quaternion.slerp(ident, 1 - Math.exp(-dt * 6));
      g.scale.lerp(new THREE.Vector3(1, 1, 1), 1 - Math.exp(-dt * 6));
      p.alpha = Math.min(1, p.alpha + dt * 1.5);
    } else if (p.state === "float") {
      g.rotation.y += dt * 0.6;
      g.position.y += Math.sin(t * 2 + p.home.x * 9) * 0.0008;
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
    const held = p.state === "held";
    const target = held ? 1 : p === S.hovered ? 0.75 : 0;
    p.hi += (target - p.hi) * (1 - Math.exp(-dt * 12));
    p.setLook(p.hi, Math.max(0, p.alpha), t, scanY);
  }
  rings[0].rotation.z = t * 0.35;
  rings[1].rotation.z = -t * 0.22;
  bgMat.uniforms.uTime.value = t;
}

// ---------------------------------------------------------------- HUD 2D
function drawHUD(t, cursors) {
  hctx.clearRect(0, 0, W, H);
  // manos
  for (const h of tracker.hands) {
    const role = roles.get(h.id);
    hctx.strokeStyle = "rgba(120,230,255,0.55)";
    hctx.lineWidth = 1.5;
    hctx.beginPath();
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]]) {
      hctx.moveTo(h.P[a].x, h.P[a].y);
      hctx.lineTo(h.P[b].x, h.P[b].y);
    }
    hctx.stroke();
    hctx.fillStyle = "rgba(160,240,255,0.9)";
    for (const i of [4, 8, 12, 16, 20]) {
      hctx.beginPath();
      hctx.arc(h.P[i].x, h.P[i].y, 3, 0, Math.PI * 2);
      hctx.fill();
    }
    const c = cursors?.get(h.id);
    if (c) {
      const hot = role?.type === "grab";
      hctx.strokeStyle = hot ? "#ffb347" : h.pinching ? "#7cf0ff" : "rgba(124,240,255,0.6)";
      hctx.lineWidth = 2;
      hctx.beginPath();
      hctx.arc(c.x, c.y, h.pinching ? 10 : 16, 0, Math.PI * 2);
      hctx.stroke();
      hctx.beginPath();
      hctx.arc(c.x, c.y, 22, t * 3, t * 3 + Math.PI * 0.7);
      hctx.stroke();
    }
  }
  // ficha técnica de la pieza señalada o agarrada
  const showing = S.callout && (S.hovered === S.callout || [...roles.values()].some((r) => r.part === S.callout));
  S.calloutA += ((showing ? 1 : 0) - S.calloutA) * 0.2;
  if (S.callout && S.calloutA > 0.02 && S.callout.state !== "gone") {
    const p = S.callout;
    const sp = screenOf(p);
    const right = sp.x < W * 0.62;
    const bx = right ? Math.min(W - 250, sp.x + 110) : Math.max(20, sp.x - 340);
    const by = Math.max(70, Math.min(H - 170, sp.y - 90));
    const bw = 230;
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
    hctx.fillStyle = "rgba(20,14,4,0.55)";
    hctx.fillRect(bx, by, bw, bh);
    hctx.strokeRect(bx, by, bw, bh);
    hctx.fillStyle = "#ffcf85";
    hctx.font = "700 15px ui-monospace, Menlo, monospace";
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
  const cursors = updateHands(t, dt);
  if (tracker.hands.length || roles.size) S.lastInteract = Math.max(S.lastInteract, t - 2);
  animate(t, dt);
  updateBg();
  composer.render();
  drawHUD(t, cursors);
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
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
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
}

window.__holo = { S, setView, parts, roles, tracker, screenOf: (key) => screenOf(parts.find((p) => p.key === key)), reassemble };
addEventListener("resize", resize);
$("#startBtn").addEventListener("click", start);
resize();
requestAnimationFrame(loop);
