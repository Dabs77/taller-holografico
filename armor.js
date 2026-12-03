// Armadura de diseño propio: traje interior con musculatura y placas curvas que envuelven el cuerpo.
// Cada pieza se puede ver como holograma o como blindaje metálico.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { TessellateModifier } from "three/addons/modifiers/TessellateModifier.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

export const HOLO = new THREE.Color("#38d6ff");
export const HOT = new THREE.Color("#ffb347");
const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- Geometría
const tess = new TessellateModifier(0.018, 8);

/** Perfil de extremidad (de abajo hacia arriba): radio r1 abajo, r0 arriba, con un músculo cerca de "at". */
function limb(len, r0, r1, bulge = 0, at = 0.65) {
  const pts = [[0, -len / 2 - r1 * 0.4], [r1 * 0.75, -len / 2 - r1 * 0.25]];
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    pts.push([r1 + (r0 - r1) * t + bulge * Math.exp(-((t - at) ** 2) / 0.05), -len / 2 + t * len]);
  }
  pts.push([r0 * 0.75, len / 2 + r0 * 0.25], [0, len / 2 + r0 * 0.4]);
  return pts;
}
function radiusAt(profile, y) {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1];
    const [r1, y1] = profile[i];
    if ((y - y0) * (y - y1) <= 0 && y1 !== y0) return r0 + ((r1 - r0) * (y - y0)) / (y1 - y0);
  }
  return profile[0][0];
}
/** Superficie de revolución; phi = 0 mira al frente (+z). */
function lathe(profile, { seg = 44, phi = [0, TAU], sz = 1, sx = 1 } = {}) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg, phi[0], phi[1] - phi[0]);
  g.scale(sx, 1, sz);
  return g;
}
/** Placa que sigue la forma de una extremidad o del torso entre y0 e y1, en un rango de ángulos. */
function panel(profile, y0, y1, phi, grow, opt = {}) {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const y = y0 + ((y1 - y0) * i) / 14;
    const taper = opt.taper ? 1 - opt.taper * Math.abs((i / 14) * 2 - 1) ** 3 : 1;
    pts.push([radiusAt(profile, y) * taper + grow, y]);
  }
  return lathe(pts, { seg: 28, phi, sz: opt.sz ?? 1 });
}
/**
 * Placa recortada con su contorno, con grosor y bisel, curvada para envolver el cuerpo:
 * wrap = [semieje x, semieje z] de la elipse que rodea; vbend = [radio, y del centro] para curvarla en vertical.
 */
function plate(outline, { holes = [], depth = 0.008, bevel = 0.004, wrap = null, vbend = null } = {}) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  let g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  g = tess.modify(g);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    if (vbend) {
      const [R, yc] = vbend;
      const a = (y - yc) / R;
      const rr = R + z;
      y = yc + rr * Math.sin(a);
      z = rr * Math.cos(a) - R;
    }
    if (wrap) {
      const [a, b] = wrap;
      const t = x / ((a + b) / 2);
      x = (a + z) * Math.sin(t);
      z = (b + z) * Math.cos(t);
    }
    p.setXYZ(i, x, y, z);
  }
  return toCreasedNormals(g, 0.6);
}
/** Pieza de perfil lateral (z hacia adelante, y arriba) extruida a lo ancho (x). */
function sideProfile(outline, width, bevel = 0.01) {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  let g = new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -(width - 2 * bevel) / 2);
  g.rotateY(-Math.PI / 2);
  g.deleteAttribute("uv");
  g.deleteAttribute("normal");
  return toCreasedNormals(g, 0.6);
}
const mirror = (pts) => pts.map(([x, y]) => [-x, y]).reverse();
const dome = (r, h) => [[r, 0], [r * 0.97, h * 0.35], [r * 0.85, h * 0.65], [r * 0.55, h * 0.9], [0, h]];
function T(g, { rx = 0, ry = 0, rz = 0, x = 0, y = 0, z = 0 } = {}) {
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

// ---------------------------------------------------------------- Piezas
const TORSO = [[0, -0.37], [0.15, -0.36], [0.162, -0.27], [0.19, -0.15], [0.235, -0.03], [0.262, 0.08], [0.262, 0.16], [0.225, 0.215], [0.15, 0.25], [0.085, 0.27], [0.072, 0.33]];
const TORSO_SZ = 0.62;

function core(b) {
  b.add(lathe(TORSO, { sz: TORSO_SZ }), "dark");
  // pectorales: rodean el núcleo
  const arc = [];
  for (let a = -80; a <= 80; a += 16) arc.push([0.078 * Math.cos((a * Math.PI) / 180), 0.05 + 0.078 * Math.sin((a * Math.PI) / 180)]);
  const pec = [[0.018, 0.178], [0.15, 0.192], [0.238, 0.128], [0.248, 0.02], [0.18, -0.068], [0.065, -0.09], [0.02, -0.062], ...arc, [0.014, 0.13]];
  for (const o of [pec, mirror(pec)]) b.add(plate(o, { wrap: [0.268, 0.178], vbend: [0.32, 0.05], depth: 0.012 }), "armor");
  // costillas laterales
  for (const s of [1, -1])
    for (let i = 0; i < 3; i++) {
      const y = -0.115 - i * 0.048;
      const o = [[0.12, y + 0.014], [0.215, y + 0.034], [0.222, y + 0.012], [0.128, y - 0.012]];
      b.add(plate(s > 0 ? o : mirror(o), { wrap: [0.212 - i * 0.012, 0.135 - i * 0.008], depth: 0.006 }), "trim");
    }
  // espalda
  const back = [[-0.2, 0.18], [0.2, 0.18], [0.25, 0.09], [0.225, -0.1], [0.14, -0.31], [-0.14, -0.31], [-0.225, -0.1], [-0.25, 0.09]];
  b.add(T(plate(back, { wrap: [0.266, 0.172], vbend: [0.9, 0], depth: 0.01 }), { ry: Math.PI }), "armor");
  // cuello alto y gorguera
  b.add(lathe([[0.155, 0.235], [0.16, 0.255], [0.125, 0.285], [0.092, 0.3]], { sz: 0.85 }), "trim");
  // alojamiento del núcleo
  b.add(T(new THREE.CylinderGeometry(0.074, 0.074, 0.03, 40), { rx: Math.PI / 2, y: 0.05, z: 0.152 }), "dark");
}

function helmet(b) {
  const skull = [[0, -0.135], [0.06, -0.128], [0.1, -0.102], [0.12, -0.06], [0.128, -0.01], [0.13, 0.04], [0.123, 0.09], [0.1, 0.126], [0.06, 0.146], [0, 0.152]];
  b.add(lathe(skull, { sz: 1.12 }), "armor");
  // careta con ranuras para los ojos
  const face = [[-0.088, 0.072], [0.088, 0.072], [0.104, 0.03], [0.1, -0.02], [0.086, -0.066], [0.05, -0.108], [0, -0.124], [-0.05, -0.108], [-0.086, -0.066], [-0.1, -0.02], [-0.104, 0.03]];
  const eye = [[0.022, 0.018], [0.078, 0.03], [0.074, 0.012], [0.026, 0.0]];
  b.add(plate(face, { holes: [eye, mirror(eye)], wrap: [0.134, 0.156], vbend: [0.2, 0], depth: 0.01 }), "trim");
  b.add(plate([[-0.03, -0.035], [0.03, -0.035], [0.022, -0.085], [0, -0.1], [-0.022, -0.085]], { wrap: [0.135, 0.152], vbend: [0.18, 0], depth: 0.006 }), "armor");
  for (const s of [1, -1]) b.add(T(new THREE.BoxGeometry(0.05, 0.011, 0.004), { rz: s * 0.2, ry: s * 0.35, x: s * 0.048, y: 0.015, z: 0.143 }), "glow");
  // cresta
  b.add(panel(skull, 0.03, 0.148, [-0.11, 0.11], 0.008, { sz: 1.12 }), "trim");
  // mejillas, oídos y nuca
  for (const s of [1, -1]) {
    const cheek = [[-0.045, 0.035], [0.05, 0.03], [0.055, -0.05], [0.005, -0.098], [-0.05, -0.06]];
    b.add(T(plate(cheek, { wrap: [0.135, 0.135], depth: 0.008 }), { ry: s * 1.25 }), "armor");
    b.add(T(new THREE.CylinderGeometry(0.036, 0.04, 0.018, 28), { rz: Math.PI / 2, x: s * 0.131, y: 0.0 }), "trim");
    b.add(T(new THREE.CylinderGeometry(0.018, 0.018, 0.022, 20), { rz: Math.PI / 2, x: s * 0.135, y: 0.0 }), "dark");
  }
  b.add(panel(skull, -0.12, 0.02, [Math.PI - 0.9, Math.PI + 0.9], 0.008, { sz: 1.12 }), "trim");
}

function reactor(b) {
  b.add(new THREE.TorusGeometry(0.058, 0.011, 12, 48), "trim");
  b.add(T(new THREE.CylinderGeometry(0.05, 0.05, 0.014, 40), { rx: Math.PI / 2, z: -0.006 }), "dark");
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    b.add(T(new THREE.BoxGeometry(0.008, 0.02, 0.008), { rz: a, x: Math.cos(a + Math.PI / 2) * 0.036, y: Math.sin(a + Math.PI / 2) * 0.036, z: 0.004 }), "trim");
  }
  b.add(new THREE.TorusGeometry(0.022, 0.004, 8, 32), "trim");
  b.add(T(new THREE.CircleGeometry(0.046, 40), { z: 0.002 }), "glow");
}

function abs(b) {
  const waist = [[0.135, -0.15], [0.148, -0.08], [0.153, 0.0], [0.163, 0.08], [0.17, 0.12]];
  b.add(lathe(waist, { sz: 0.66 }), "dark");
  for (let r = 0; r < 4; r++) {
    const yc = 0.078 - r * 0.052;
    const o = [[0.007, yc + 0.022], [0.058, yc + 0.022], [0.068, yc + 0.012], [0.066 - r * 0.004, yc - 0.022], [0.007, yc - 0.022]];
    for (const pts of [o, mirror(o)]) b.add(plate(pts, { wrap: [0.172 - r * 0.004, 0.118 - r * 0.004], depth: 0.01 }), "armor");
  }
  for (const s of [1, -1]) {
    const o = [[0.082, 0.1], [0.15, 0.09], [0.158, -0.08], [0.09, -0.13]];
    b.add(plate(s > 0 ? o : mirror(o), { wrap: [0.162, 0.11], depth: 0.008 }), "trim");
  }
}

function hips(b) {
  b.add(lathe([[0.1, -0.12], [0.168, -0.075], [0.195, 0.0], [0.182, 0.06], [0.155, 0.1]], { sz: 0.68 }), "dark");
  b.add(lathe([[0.188, 0.032], [0.196, 0.048], [0.192, 0.072], [0.176, 0.09]], { sz: 0.7 }), "trim");
  b.add(plate([[-0.042, 0.082], [0.042, 0.082], [0.054, 0.062], [0.042, 0.036], [-0.042, 0.036], [-0.054, 0.062]], { wrap: [0.2, 0.142], depth: 0.008 }), "trim");
  b.add(T(new THREE.BoxGeometry(0.05, 0.008, 0.004), { y: 0.06, z: 0.15 }), "glow");
  b.add(plate([[-0.066, 0.03], [0.066, 0.03], [0.056, -0.06], [0.02, -0.112], [-0.02, -0.112], [-0.056, -0.06]], { wrap: [0.2, 0.138], vbend: [0.25, 0], depth: 0.01 }), "armor");
  for (const s of [1, -1]) {
    b.add(T(plate([[-0.065, 0.03], [0.065, 0.03], [0.058, -0.1], [-0.05, -0.115]], { wrap: [0.205, 0.205], vbend: [0.4, 0], depth: 0.01 }), { ry: s * 1.42 }), "armor");
    b.add(T(plate([[-0.06, -0.01], [0.06, -0.01], [0.054, -0.05], [-0.05, -0.055]], { wrap: [0.213, 0.213], depth: 0.006 }), { ry: s * 1.42 }), "trim");
  }
}

function jetpack(b) {
  b.add(T(new RoundedBoxGeometry(0.25, 0.29, 0.07, 3, 0.02), { z: 0.025 }), "armor");
  b.add(T(new RoundedBoxGeometry(0.032, 0.25, 0.014, 2, 0.005), { z: -0.014 }), "trim");
  for (let i = 0; i < 4; i++) b.add(T(new THREE.BoxGeometry(0.06, 0.007, 0.006), { y: 0.09 - i * 0.02, z: -0.012 }), "dark");
  const bell = [[0, -0.205], [0.06, -0.195], [0.054, -0.17], [0.043, -0.125], [0.044, 0.0], [0.05, 0.075], [0.042, 0.12], [0, 0.135]];
  for (const s of [1, -1]) {
    b.add(T(lathe(bell), { x: s * 0.088, z: -0.035 }), "armor");
    b.add(T(lathe([[0.051, -0.19], [0.04, -0.16], [0.03, -0.14]]), { x: s * 0.088, z: -0.035 }), "dark");
    b.add(T(new THREE.TorusGeometry(0.047, 0.006, 8, 36), { rx: Math.PI / 2, x: s * 0.088, y: -0.11, z: -0.035 }), "trim");
    b.add(T(new THREE.CircleGeometry(0.044, 32), { rx: Math.PI / 2, x: s * 0.088, y: -0.19, z: -0.035 }), "glow");
  }
}

function shoulder(b, s) {
  const tilt = { rz: -s * 0.55 };
  b.add(T(lathe([[0.126, -0.04], [0.13, 0.0], [0.12, 0.045], [0.092, 0.08], [0.05, 0.102], [0, 0.11]]), tilt), "armor");
  b.add(T(lathe([[0.138, -0.078], [0.137, -0.05], [0.13, -0.034]]), tilt), "trim");
  b.add(T(lathe([[0.133, -0.115], [0.133, -0.088], [0.128, -0.08]]), tilt), "armor");
  b.add(T(new THREE.TorusGeometry(0.128, 0.006, 8, 48), { rx: Math.PI / 2, ...tilt }), "trim");
  b.add(T(panel([[0.12, 0.0], [0.11, 0.06], [0.06, 0.1], [0, 0.112]], 0.0, 0.1, [-0.16, 0.16], 0.012), tilt), "trim");
}

function upperArm(b, s) {
  const P = limb(0.3, 0.062, 0.052, 0.012, 0.6);
  b.add(lathe(P, { sz: 0.95 }), "dark");
  b.add(panel(P, -0.11, 0.1, [-1.0, 1.0], 0.012, { taper: 0.15 }), "armor");
  b.add(panel(P, -0.12, 0.08, [Math.PI - 0.95, Math.PI + 0.95], 0.012, { taper: 0.15 }), "armor");
  b.add(panel(P, -0.07, 0.07, [s * (Math.PI / 2) - 0.25, s * (Math.PI / 2) + 0.25], 0.018), "trim");
  b.add(T(new THREE.SphereGeometry(0.05, 24, 16), { y: -0.17 }), "dark");
  b.add(T(lathe(dome(0.045, 0.04)), { rx: -Math.PI / 2, y: -0.17, z: -0.03 }), "trim");
}

function forearm(b, s) {
  const P = limb(0.27, 0.052, 0.041, 0.011, 0.75);
  b.add(lathe(P, { sz: 0.95 }), "dark");
  b.add(panel(P, -0.115, 0.115, [-1.25, 1.25], 0.012, { taper: 0.12 }), "armor");
  b.add(panel(P, -0.115, 0.1, [Math.PI - 1.05, Math.PI + 1.05], 0.012, { taper: 0.12 }), "armor");
  b.add(lathe([[0.051, -0.14], [0.056, -0.122], [0.054, -0.105], [0.05, -0.1]]), "trim");
  b.add(lathe([[0.06, 0.095], [0.064, 0.11], [0.058, 0.125]]), "trim");
  b.add(T(new THREE.BoxGeometry(0.004, 0.13, 0.008), { x: s * 0.062, y: 0.0 }), "glow");
  for (const dz of [0.014, -0.014]) {
    b.add(T(new THREE.CylinderGeometry(0.006, 0.006, 0.12, 10), { x: -s * 0.05, y: 0.03, z: dz }), "trim");
    b.add(T(new THREE.CylinderGeometry(0.0035, 0.0035, 0.1, 8), { x: -s * 0.05, y: -0.06, z: dz }), "dark");
  }
}

function hand(b, s) {
  b.add(new RoundedBoxGeometry(0.032, 0.082, 0.07, 2, 0.008), "armor");
  const back = plate([[-0.03, 0.036], [0.031, 0.036], [0.034, -0.028], [-0.028, -0.038]], { wrap: [0.12, 0.12], depth: 0.006 });
  back.translate(0, 0, -0.1);
  b.add(T(back, { ry: s * (Math.PI / 2) }), "trim");
  // repulsor en la palma (mira hacia el cuerpo)
  b.add(T(new THREE.CircleGeometry(0.017, 28), { ry: -s * (Math.PI / 2), x: -s * 0.0175 }), "glow");
  b.add(T(new THREE.TorusGeometry(0.021, 0.003, 8, 32), { ry: -s * (Math.PI / 2), x: -s * 0.017 }), "trim");
  const seg = (from, dir, len, r, type) => {
    const g = new THREE.CapsuleGeometry(r, len, 3, 10);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().negate());
    b.add(g, type, { pos: from.clone().addScaledVector(dir, len / 2 + r * 0.5), quat: q });
    return from.clone().addScaledVector(dir, len + r * 0.9);
  };
  [-0.026, -0.009, 0.008, 0.025].forEach((z, f) => {
    let p = new THREE.Vector3(0, -0.044, z);
    const lens = [0.03, 0.022, 0.018].map((l) => l * (f === 0 ? 0.85 : f === 3 ? 0.95 : 1));
    lens.forEach((len, k) => {
      const a = 0.22 + k * 0.28;
      const dir = new THREE.Vector3(-s * Math.sin(a), -Math.cos(a), 0).normalize();
      p = seg(p, dir, len, 0.0082, k % 2 ? "trim" : "armor");
    });
  });
  let p = new THREE.Vector3(-s * 0.012, -0.012, 0.036);
  [new THREE.Vector3(-s * 0.45, -0.55, 0.7), new THREE.Vector3(-s * 0.6, -0.65, 0.45)].forEach((d, k) => (p = seg(p, d.normalize(), k ? 0.02 : 0.026, 0.009, k ? "trim" : "armor")));
}

function thigh(b, s) {
  const P = limb(0.44, 0.1, 0.068, 0.016, 0.7);
  b.add(lathe(P, { sz: 0.95 }), "dark");
  b.add(panel(P, -0.18, 0.17, [-1.15, 1.15], 0.013, { taper: 0.1 }), "armor");
  b.add(panel(P, -0.15, 0.12, [Math.PI - 1.0, Math.PI + 1.0], 0.012, { taper: 0.1 }), "armor");
  b.add(panel(P, -0.12, 0.14, [s * (Math.PI / 2) - 0.42, s * (Math.PI / 2) + 0.42], 0.02, { taper: 0.1 }), "trim");
  b.add(panel(P, -0.06, 0.12, [-0.12, 0.12], 0.02), "trim");
  b.add(lathe([[0.1, 0.205], [0.106, 0.222], [0.096, 0.238]]), "trim");
}

function shin(b) {
  b.add(T(new THREE.SphereGeometry(0.064, 24, 16), { y: 0.235 }), "dark");
  b.add(T(lathe(dome(0.06, 0.046)), { rx: Math.PI / 2, y: 0.24, z: 0.045 }), "armor");
  b.add(T(new THREE.TorusGeometry(0.06, 0.006, 8, 40), { y: 0.24, z: 0.046 }), "trim");
  for (const s of [1, -1]) b.add(T(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 20), { rz: Math.PI / 2, x: s * 0.068, y: 0.235 }), "trim");
  const P = limb(0.42, 0.07, 0.047, 0.017, 0.72);
  b.add(lathe(P, { sz: 0.95 }), "dark");
  b.add(panel(P, -0.19, 0.18, [-1.25, 1.25], 0.012, { taper: 0.1 }), "armor");
  b.add(panel(P, -0.17, 0.16, [-0.13, 0.13], 0.02), "trim");
  b.add(panel(P, -0.06, 0.17, [Math.PI - 1.0, Math.PI + 1.0], 0.012, { taper: 0.15 }), "trim");
  b.add(lathe([[0.05, -0.215], [0.056, -0.2], [0.052, -0.185]]), "trim");
}

function boot(b) {
  b.add(T(new THREE.SphereGeometry(0.047, 20, 14), { y: 0.085 }), "dark");
  b.add(sideProfile([[-0.06, 0.1], [-0.08, 0.04], [-0.085, -0.04], [-0.07, -0.058], [0.15, -0.058], [0.17, -0.04], [0.165, -0.01], [0.12, 0.022], [0.06, 0.042], [0.045, 0.1]], 0.104), "armor");
  b.add(sideProfile([[0.08, -0.046], [0.152, -0.046], [0.168, -0.022], [0.122, 0.016], [0.08, 0.026]], 0.114, 0.006), "trim");
  b.add(T(new RoundedBoxGeometry(0.114, 0.022, 0.262, 2, 0.008), { y: -0.068, z: 0.04 }), "dark");
  b.add(lathe([[0.058, 0.055], [0.064, 0.08], [0.059, 0.11]], { sz: 1.1 }), "trim");
  b.add(T(new THREE.CircleGeometry(0.03, 28), { rx: Math.PI / 2, y: -0.08, z: -0.02 }), "glow");
}

const DEFS = [
  { key: "casco", name: "Casco", pos: [0, 0.985, 0], dir: [0, 1, 0.25], build: helmet, info: ["Visor HUD de 360°", "Aleación de titanio", "Masa: 2,1 kg", "Sensores: 14"] },
  { key: "pecho", name: "Coraza pectoral", pos: [0, 0.55, 0], dir: [0, 0.15, 0.9], build: core, info: ["Blindaje de capas", "Placas: 11", "Masa: 8,4 kg", "Resistencia: clase IV"] },
  { key: "nucleo", name: "Núcleo de energía", pos: [0, 0.6, 0.168], dir: [0, 0, 1.7], build: reactor, info: ["Celda de fusión compacta", "Salida: 3 GW", "Temperatura: 412 °C", "Estado: estable"] },
  { key: "abdomen", name: "Placas abdominales", pos: [0, 0.2, 0], dir: [0, -0.1, 1], build: abs, info: ["8 segmentos articulados", "Flexión: 35°", "Masa: 3,2 kg"] },
  { key: "cadera", name: "Cinturón y cadera", pos: [0, -0.02, 0], dir: [0, -0.5, 0.8], build: hips, info: ["Unidad de control de vuelo", "Baterías auxiliares: 4", "Masa: 4,0 kg"] },
  { key: "propulsores", name: "Propulsores dorsales", pos: [0, 0.5, -0.2], dir: [0, 0.15, -1.3], build: jetpack, info: ["Empuje: 2 × 4,5 kN", "Combustible: iónico", "Masa: 6,8 kg"] },
  ...[-1, 1].flatMap((s) => {
    const lado = s < 0 ? "der." : "izq."; // en espejo: a la izquierda de la pantalla queda el lado derecho de la armadura
    return [
      { key: `hombro${s}`, name: `Hombrera ${lado}`, pos: [s * 0.33, 0.73, 0], dir: [s, 0.6, 0], build: (b) => shoulder(b, s), info: ["Placas deflectoras: 3", "Rotación: 210°", "Masa: 1,6 kg"] },
      { key: `brazo${s}`, name: `Brazo ${lado}`, pos: [s * 0.355, 0.5, 0], dir: [s * 1.2, 0.15, 0], build: (b) => upperArm(b, s), info: ["Servomotores: 6", "Fuerza: 1,8 t", "Masa: 2,4 kg"] },
      { key: `antebrazo${s}`, name: `Antebrazo ${lado}`, pos: [s * 0.37, 0.2, 0], dir: [s * 1.3, -0.05, 0.25], build: (b) => forearm(b, s), info: ["Pistones hidráulicos: 2", "Microactuadores: 12", "Masa: 1,7 kg"] },
      { key: `guante${s}`, name: `Guantelete ${lado}`, pos: [s * 0.385, 0.022, 0.005], dir: [s * 1.3, -0.35, 0.45], build: (b) => hand(b, s), info: ["Repulsor de palma: 900 kW", "Dedos articulados: 14 ejes", "Masa: 0,9 kg"] },
      { key: `muslo${s}`, name: `Muslo ${lado}`, pos: [s * 0.12, -0.3, 0], dir: [s * 0.85, -0.35, 0.2], build: (b) => thigh(b, s), info: ["Actuador hidráulico", "Carga: 2,5 t", "Masa: 3,1 kg"] },
      { key: `pierna${s}`, name: `Espinillera ${lado}`, pos: [s * 0.12, -0.76, 0.0], dir: [s * 0.8, -0.85, 0.35], build: shin, info: ["Amortiguación activa", "Impacto máx.: 40 kN", "Masa: 2,2 kg"] },
      { key: `bota${s}`, name: `Bota ${lado}`, pos: [s * 0.12, -1.07, 0.0], dir: [s * 0.5, -1.2, 0.5], build: boot, info: ["Propulsor de estabilización", "Empuje: 3 kN", "Masa: 2,6 kg"] },
    ];
  }),
];

// ---------------------------------------------------------------- Materiales
const holoShader = {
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
    uniform float uHi, uTime, uScan, uAlpha, uDim;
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
      float a = (0.012 + f * 0.3 + lines * 0.45 + scan * 0.35 + uHi * 0.08) * uAlpha * uDim;
      gl_FragColor = vec4(c * (0.35 + f * 0.9 + scan * 1.4), a);
    }`,
};
function holoMat(dim) {
  return new THREE.ShaderMaterial({
    ...holoShader,
    uniforms: {
      uColor: { value: HOLO.clone() },
      uHiColor: { value: HOT.clone() },
      uHi: { value: 0 },
      uTime: { value: 0 },
      uScan: { value: 0 },
      uAlpha: { value: 1 },
      uDim: { value: dim },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
}
const METAL = {
  armor: { color: "#5a6676", metalness: 0.8, roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.25 },
  trim: { color: "#c4cad3", metalness: 1, roughness: 0.2, clearcoat: 0.3 },
  dark: { color: "#0d0f12", metalness: 0.4, roughness: 0.7 },
};
const GLOW_HOLO = new THREE.Color("#c8f6ff");
const GLOW_METAL = new THREE.Color("#5fe6ff").multiplyScalar(4);

/** Crea las piezas: cada una es un grupo que se puede ver como holograma o como blindaje metálico. */
export function buildArmor() {
  return DEFS.map((def) => {
    const holo = { armor: holoMat(1), trim: holoMat(1.2), dark: holoMat(0.45) };
    const metal = Object.fromEntries(Object.entries(METAL).map(([k, v]) => [k, new THREE.MeshPhysicalMaterial({ ...v, side: THREE.DoubleSide })]));
    const line = new THREE.LineBasicMaterial({ color: HOLO.clone(), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.MeshBasicMaterial({ color: GLOW_HOLO.clone(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const group = new THREE.Group();
    group.position.fromArray(def.pos);
    const hit = [];
    const meshes = [];
    const lines = [];
    const b = {
      add(geo, type, opt = {}) {
        const m = new THREE.Mesh(geo, type === "glow" ? glow : holo[type]);
        if (opt.pos) m.position.copy(opt.pos);
        if (opt.quat) m.quaternion.copy(opt.quat);
        group.add(m);
        if (type === "glow") return;
        const l = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), line);
        m.add(l);
        lines.push(l);
        meshes.push({ m, type });
        hit.push(m);
      },
    };
    def.build(b);
    const len = new THREE.Vector3(...def.dir).length();
    let mode = "holo";
    const part = {
      key: def.key,
      name: def.name,
      info: def.info,
      group,
      hit,
      home: group.position.clone(),
      dir: new THREE.Vector3(...def.dir).normalize().multiplyScalar(len > 1.2 ? 0.75 : 0.55),
      state: "model",
      alpha: 1,
      hi: 0,
      vel: new THREE.Vector3(),
      spin: new THREE.Vector3(),
      setMode(m) {
        mode = m;
        for (const { m: mesh, type } of meshes) mesh.material = m === "holo" ? holo[type] : metal[type];
        for (const l of lines) l.visible = m === "holo";
        glow.blending = m === "holo" ? THREE.AdditiveBlending : THREE.NormalBlending;
        glow.needsUpdate = true;
      },
      setLook(hi, alpha, time, scan) {
        if (mode === "holo") {
          for (const mat of Object.values(holo)) {
            mat.uniforms.uHi.value = hi;
            mat.uniforms.uAlpha.value = alpha;
            mat.uniforms.uTime.value = time;
            mat.uniforms.uScan.value = scan;
          }
          line.color.copy(HOLO).lerp(HOT, hi);
          line.opacity = 0.35 * alpha + hi * 0.3;
          glow.color.copy(hi > 0.5 ? HOT : GLOW_HOLO);
        } else {
          const tr = alpha < 0.999;
          for (const mat of Object.values(metal)) {
            mat.emissive.copy(HOT).multiplyScalar(hi * 0.28);
            if (mat.transparent !== tr) {
              mat.transparent = tr;
              mat.needsUpdate = true;
            }
            mat.opacity = alpha;
          }
          glow.color.copy(GLOW_METAL);
        }
        glow.opacity = alpha;
      },
    };
    for (const m of hit) m.userData.part = part;
    return part;
  });
}
