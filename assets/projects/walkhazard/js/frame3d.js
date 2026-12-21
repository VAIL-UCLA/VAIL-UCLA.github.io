// WalkHazard per-frame 3-D viewer (NY 12-05): one iPhone frame's depth from every method as a point cloud in the TLS frame (tools/frame3d.py).
// Starts as a still (the iPhone frame) + "click to explore"; loads the spot's clouds on demand. Follows the per-frame tabs and the Raw / Scaled
// switch of the per-frame study (event "wh-study"): scaling to the iPhone LiDAR is one factor per depth map = a uniform scale about the camera,
// animated per layer, so the scattered raw clouds collapse onto the TLS surface. Method chips toggle layers (a few on at the start).
import * as THREE from "./lib/three.module.min.js";
import { OrbitControls } from "./lib/OrbitControls.js";

const root = document.getElementById("wh-f3d");
if (root) {
  const BASE = root.dataset.base, NAMES = JSON.parse(document.getElementById("wh-data").textContent).names;
  const DEFAULT_ON = new Set(["tls", "promptda", "da3_metric", "moge_3", "da3_nested", "mapanything", "pi4", "vipe"]);   // NY 12-05 default set
  const canvas = root.querySelector("canvas"), still = root.querySelector(".wh-still"), status = root.querySelector(".wh-status");
  const chips = document.getElementById("wh-f3d-chips"), sizeIn = root.querySelector("input[type=range]");
  let renderer, scene, camera, controls, group, layers = [], on = new Set(DEFAULT_ON), spot = null, state = "raw", started = false;
  let dirty = true, visible = true, anim = null, home = null, token = 0;
  const pf = document.querySelector('.wh-study[data-kind="perframe"]'); spot = pf ? pf.dataset.start : null;

  // round points, size tied to the spacing: TLS 1.2 cm voxels, model / LiDAR clouds ~1-2 cm per pixel at 2 m; 100 % = 2 cm
  const dot = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.beginPath(); g.arc(32, 32, 30, 0, 2 * Math.PI); g.fillStyle = "#fff"; g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; })();
  // three.js point size assumes a 90 deg vertical field of view: divide by tan(fov / 2) for true size. 100 %: TLS 2 cm (1.2 cm voxels), models 1.6 cm
  const ptSize = key => (key === "tls" ? 0.02 : 0.016) * (+sizeIn.value / +sizeIn.max) / Math.tan((camera ? camera.fov : 50) * Math.PI / 360);
  function init() {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    scene = new THREE.Scene(); scene.background = new THREE.Color().setRGB(0.957, 0.957, 0.957, THREE.LinearSRGBColorSpace);
    camera = new THREE.PerspectiveCamera(50, 1, 0.02, 200);
    controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.1; controls.screenSpacePanning = true;
    controls.zoomToCursor = true; controls.enableZoom = false; controls.addEventListener("change", () => { dirty = true; });
    canvas.addEventListener("pointerdown", () => { controls.enableZoom = true; root.classList.add("active"); });
    root.addEventListener("pointerleave", () => { controls.enableZoom = false; root.classList.remove("active"); });
    group = new THREE.Group(); group.rotation.x = -Math.PI / 2; scene.add(group);   // TLS z-up -> y-up
    window.addEventListener("resize", resize); resize();
    new IntersectionObserver(es => { visible = es[0].isIntersecting; dirty = true; }).observe(root);
    (function loop(t) {
      requestAnimationFrame(loop); if (!visible) return;
      if (anim) { const f = Math.min(1, (t - anim.t0) / 900), e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2; layers.forEach(l => place(l, anim.from[l.key] + (anim.to[l.key] - anim.from[l.key]) * e)); dirty = true; if (f >= 1) anim = null; }
      if (controls.update() || dirty) { renderer.render(scene, camera); dirty = false; }
    })(performance.now());
  }
  function resize() { if (!renderer) return; const w = root.clientWidth, h = Math.round(w / 2.2); /* wide and short; vertical field of view = the photo's */ renderer.setSize(w, h, false); canvas.style.height = h + "px"; camera.aspect = w / h; camera.updateProjectionMatrix(); dirty = true; }

  function place(l, k) {   // uniform scale k about the camera centre (quantised units)
    l.k = k; const c = l.cq, m = l.obj.matrix;
    m.set(k, 0, 0, c[0] * (1 - k), 0, k, 0, c[1] * (1 - k), 0, 0, k, c[2] * (1 - k), 0, 0, 0, 1); l.obj.matrixWorldNeedsUpdate = true;
  }
  const target = l => (state === "scaled" ? l.s : 1);
  function applyVis() {
    layers.forEach(l => { l.obj.visible = on.has(l.key) && (state === "scaled" || l.raw !== false); });
    chips.querySelectorAll("button").forEach(b => {
      const l = layers.find(x => x.key === b.dataset.key), dis = l && state === "raw" && l.raw === false;
      b.classList.toggle("active", on.has(b.dataset.key) && !dis); b.disabled = dis; b.title = dis ? "no metric scale in the raw output" : "";
    });
    dirty = true;
  }
  function setState(s, animate) {
    if (s === state && !animate) return; const from = {}, to = {}; state = s;
    layers.forEach(l => { from[l.key] = l.k; to[l.key] = target(l); });
    if (animate && layers.length) anim = { t0: performance.now(), from, to }; else layers.forEach(l => place(l, to[l.key]));
    applyVis();
  }
  function resetView() {
    if (!home) return; camera.fov = home.fov; camera.updateProjectionMatrix(); layers.forEach(l => { l.obj.material.size = ptSize(l.key); }); camera.position.copy(home.pos); controls.target.copy(home.tgt); controls.update(); dirty = true;
  }
  const toW = p => new THREE.Vector3(p[0], p[2], -p[1]);   // lo-relative TLS metres -> world

  async function load(tag) {
    const my = ++token; status.style.display = "block"; status.textContent = "Loading " + tag.replace("site_", "spot ").replace("_", "-") + " …";
    const [meta, buf] = await Promise.all([fetch(`${BASE}/${tag}.json`).then(r => r.json()), fetch(`${BASE}/${tag}.bin`).then(r => r.arrayBuffer())]);
    if (my !== token) return;
    layers.forEach(l => { group.remove(l.obj); l.obj.geometry.dispose(); l.obj.material.dispose(); }); layers = [];
    group.scale.setScalar(meta.step); const cq = meta.camera.map(v => v / meta.step);
    for (const e of meta.layers) {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Uint16Array(buf, e.pos, e.n * 3), 3));
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
      let mat;
      if (e.rgb) { g.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(buf, e.rgb_off, e.n * 3), 3, true)); mat = new THREE.PointsMaterial({ size: ptSize(e.key), vertexColors: true, map: dot, alphaTest: 0.5 }); }
      else mat = new THREE.PointsMaterial({ size: ptSize(e.key), color: new THREE.Color().setStyle(e.color, THREE.LinearSRGBColorSpace), map: dot, alphaTest: 0.5 });
      const obj = new THREE.Points(g, mat); obj.matrixAutoUpdate = false; obj.frustumCulled = false; group.add(obj);
      const l = { key: e.key, s: e.s, raw: e.raw, obj, cq, k: 1 }; place(l, target(l)); layers.push(l);
    }
    if (!chips.childElementCount) chips.innerHTML = meta.layers.map(e => `<button data-key="${e.key}"><i style="background:${e.rgb ? (e.key === "tls" ? "#8a8a8a" : "linear-gradient(90deg,#c9a27a,#6d8f5c)") : e.color}"></i>${NAMES[e.key]}</button>`).join("");
    chips.querySelectorAll("button").forEach(b => { b.onclick = () => { if (b.disabled) return; on.has(b.dataset.key) ? on.delete(b.dataset.key) : on.add(b.dataset.key); applyVis(); }; });
    group.updateMatrixWorld(true);
    home = { pos: toW(meta.view.pos), tgt: toW(meta.view.target), fov: meta.view.fov_deg };   // the photo's camera (pose + vertical field of view)
    resetView(); applyVis(); status.style.display = "none";
  }

  function start() {
    if (started) return; started = true; still.style.display = "none"; canvas.style.display = "block"; root.querySelector(".wh-vbar").style.display = ""; chips.style.display = "";
    init(); const a = pf && pf.querySelector("[data-state].active"); state = a ? a.dataset.state : "raw"; load(spot);
  }
  still.addEventListener("click", start);
  root.querySelector("[data-act=reset]").addEventListener("click", resetView);
  sizeIn.addEventListener("input", () => { layers.forEach(l => { l.obj.material.size = ptSize(l.key); }); dirty = true; });

  document.addEventListener("wh-study", ev => {   // the per-frame tabs and Raw / Scaled switch
    const d = ev.detail; if (d.kind !== "perframe") return;
    const img = still.querySelector("img"); if (img) img.src = `${d.base}/${d.spot}/photo.webp`;
    if (d.spot !== spot) { spot = d.spot; state = d.state; if (started) load(spot); return; }
    if (d.state !== state) setState(d.state, true);
  });
}
