// Manos sintéticas para probar sin cámara. Se controlan desde fuera con
//   window.__hands = [{ pose: "point" | "pinch" | "open" | "fist", x, y }, ...]
// donde (x, y) es el cursor en pantalla: la punta del índice, o el punto del pellizco.
(() => {
  const W = innerWidth;
  const H = innerHeight;
  window.__hands = [];
  window.__noise = 0; // px de temblor aleatorio en cada articulación
  function local(pose) {
    const P = [[0, 0]];
    const MCP = [[-30, -85], [-8, -90], [14, -86], [34, -78]];
    const ext = { point: [1, 0, 0, 0], pinch: [1, 0, 0, 0], open: [1, 1, 1, 1], fist: [0, 0, 0, 0] }[pose];
    MCP.forEach(([mx, my], k) => {
      const i = 5 + k * 4;
      P[i] = [mx, my];
      if (ext[k]) [[mx, my - 40], [mx, my - 65], [mx, my - 85]].forEach((p, q) => (P[i + 1 + q] = p));
      else [[mx, my - 25], [mx + 2, my - 8], [mx + 3, my + 8]].forEach((p, q) => (P[i + 1 + q] = p));
    });
    const thumb = {
      fist: [[-25, -20], [-32, -40], [-26, -52], [-18, -56]],
      pinch: [[-30, -15], [-45, -60], [-40, -120], [-34, -165]],
    }[pose] ?? [[-30, -15], [-55, -30], [-78, -45], [-98, -58]];
    thumb.forEach((p, k) => (P[1 + k] = p));
    return P;
  }
  function place({ pose, x, y }) {
    const P = local(pose);
    const c = pose === "pinch" ? [(P[4][0] + P[8][0]) / 2, (P[4][1] + P[8][1]) / 2] : P[8];
    const n = window.__noise;
    const pts = P.map(([px, py]) => [x + px - c[0] + (Math.random() * 2 - 1) * n, y + py - c[1] + (Math.random() * 2 - 1) * n]);
    const v = document.querySelector("#video");
    const vw = v.videoWidth || 1280;
    const vh = v.videoHeight || 720;
    const sc = Math.max(W / vw, H / vh);
    const dw = vw * sc;
    const dh = vh * sc;
    return {
      lm: pts.map(([a, b]) => ({ x: (W - a - (W - dw) / 2) / dw, y: (b - (H - dh) / 2) / dh, z: 0 })),
      wl: pts.map(([a, b]) => ({ x: -(a - pts[0][0]) / 900, y: (b - pts[0][1]) / 900, z: 0 })),
    };
  }
  window.__holoTestDetect = () => {
    const hs = window.__hands.map(place);
    return { landmarks: hs.map((h) => h.lm), worldLandmarks: hs.map((h) => h.wl) };
  };
})();
