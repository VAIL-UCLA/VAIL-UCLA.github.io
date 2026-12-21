// WalkHazard TLS point-cloud viewer (three.js). Loads assets/projects/walkhazard/pc/<site>.bin (format: tools/make_pc.py).
// Performance (NY 12-05): the quantised uint16 positions go to the GPU as they are (scale / offset / z-up rotation on the object, no per-point
// JS loop); renders only when the view changes and only while the viewer is on screen; one geometry on the GPU at a time (the previous one is
// disposed); the last 3 downloads are kept in memory; a superseded download is aborted; wheel zoom only after clicking into the viewer, so
// scrolling the page past it never gets captured.
import * as THREE from "./lib/three.module.min.js";
import { OrbitControls } from "./lib/OrbitControls.js";

const root = document.getElementById("wh-viewer");
const BASE = root.dataset.base;
const canvas = root.querySelector("canvas");
const status = root.querySelector(".wh-status");
const bar = root.querySelector(".wh-progress > div");
const hint = root.querySelector(".wh-hint");
const info = document.getElementById("wh-site-info");
const sizeIn = root.querySelector("input[type=range]");

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // colours are sRGB bytes: pass them through
const scene = new THREE.Scene();
scene.background = new THREE.Color().setRGB(0.957, 0.957, 0.957, THREE.LinearSRGBColorSpace);   // = the page grey #f4f4f4 (output is linear pass-through)
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.1; controls.screenSpacePanning = true;
controls.zoomToCursor = true; controls.maxPolarAngle = Math.PI * 0.6; controls.enableZoom = false;
// round points (a square sprite of a point just below the surface paints over the surface behind it -> dark dashes along the rows)
const dot = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.beginPath(); g.arc(32, 32, 30, 0, 2 * Math.PI); g.fillStyle = "#fff"; g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; })();
const material = new THREE.PointsMaterial({ size: 0.03, vertexColors: true, sizeAttenuation: true, map: dot, alphaTest: 0.5 });
let voxel = 0.03;   // the cloud's point spacing
// three.js draws a point of size s as s * (canvas height / 2) / depth pixels, i.e. as if the vertical field of view were 90 deg; divide by
// tan(fov / 2) so the point really is that big in the scene. 100 % = 1.6 x spacing.
const applySize = () => { material.size = 1.6 * voxel * (+sizeIn.value / +sizeIn.max) / Math.tan(camera.fov * Math.PI / 360); redraw(); };
let points = null, home = null, colRGB = null, colElev = null, colHaz = null, haz = null, zq = null, mode = "rgb", token = 0, abort = null;
let dirty = true, visible = true;
const cache = new Map();   // site -> ArrayBuffer (LRU, 3)
const redraw = () => { dirty = true; };
controls.addEventListener("change", redraw);

// wheel zoom only once the viewer is "active" (clicked); leaving it hands the wheel back to the page
function activate(on) { controls.enableZoom = on; root.classList.toggle("active", on); if (hint) hint.style.opacity = on ? 0 : 1; }
canvas.addEventListener("pointerdown", () => activate(true));
root.addEventListener("pointerleave", () => activate(false));

function resize() {
  const w = root.clientWidth, h = Math.round(w * (window.innerWidth < 700 ? 0.85 : 0.5));
  renderer.setSize(w, h, false); canvas.style.height = h + "px"; camera.aspect = w / h; camera.updateProjectionMatrix(); redraw();
}
window.addEventListener("resize", resize); resize();

function turbo(t) {   // polynomial approximation of the turbo colormap
  t = Math.min(1, Math.max(0, t));
  const r = 0.13572138 + t * (4.6153926 + t * (-42.66032258 + t * (132.13108234 + t * (-152.94239396 + t * 59.28637943))));
  const g = 0.09140261 + t * (2.19418839 + t * (4.84296658 + t * (-14.18503333 + t * (4.27729857 + t * 2.82956604))));
  const b = 0.1066733 + t * (12.64194608 + t * (-60.58204836 + t * (110.36276771 + t * (-89.90310912 + t * 27.34824973))));
  return [r, g, b].map(v => Math.min(1, Math.max(0, v)));
}

async function fetchBin(site, onProgress, signal) {
  if (cache.has(site)) { const b = cache.get(site); cache.delete(site); cache.set(site, b); return b; }
  const res = await fetch(`${BASE}/pc/${site}.bin`, { signal });
  if (!res.ok) throw new Error(res.status);
  const total = +res.headers.get("Content-Length") || 0, reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total) onProgress(got / total); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  cache.set(site, buf.buffer); if (cache.size > 3) cache.delete(cache.keys().next().value);
  return buf.buffer;
}

function elevationColours() {   // 2-98 % range from a histogram of the quantised heights (no sort)
  const n = zq.length, hist = new Uint32Array(65536); for (let i = 0; i < n; i++) hist[zq[i]]++;
  const pct = p => { let c = 0, k = 0; const t = n * p; for (; k < 65536; k++) { c += hist[k]; if (c >= t) break; } return k; };
  const lo = pct(0.02), hi = Math.max(pct(0.98), lo + 1), lut = new Uint8Array(65536 * 3);
  for (let k = 0; k < 65536; k++) { const c = turbo((k - lo) / (hi - lo)); lut[3 * k] = c[0] * 255; lut[3 * k + 1] = c[1] * 255; lut[3 * k + 2] = c[2] * 255; }
  const out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) { const k = 3 * zq[i]; out[3 * i] = lut[k]; out[3 * i + 1] = lut[k + 1]; out[3 * i + 2] = lut[k + 2]; }
  return out;
}

function hazardColours() {   // TLS colour, hazard-mask points red at 80 %
  const out = new Uint8Array(colRGB), n = out.length / 3;
  if (haz) for (let i = 0; i < n; i++) if (haz[i >> 3] >> (i & 7) & 1) { out[3 * i] = 0.8 * 224 + 0.2 * out[3 * i]; out[3 * i + 1] = 0.8 * 40 + 0.2 * out[3 * i + 1]; out[3 * i + 2] = 0.8 * 40 + 0.2 * out[3 * i + 2]; }
  return out;
}

function setMode(m) {
  mode = m;
  root.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("active", b.dataset.mode === m));
  if (!points) return;
  if (m === "elev" && !colElev) colElev = elevationColours();
  if (m === "haz" && !colHaz) colHaz = hazardColours();
  points.geometry.setAttribute("color", new THREE.BufferAttribute(m === "elev" ? colElev : m === "haz" ? colHaz : colRGB, 3, true)); redraw();
}

const toY = p => new THREE.Vector3(p[0], p[2], -p[1]);   // TLS z-up -> three.js y-up
function frame(view) {   // start = the thumbnail's camera (iPhone frame pose in the TLS frame, tools/viewer_meta.py); fallback: oblique overview
  if (view) home = { target: toY(view.target), pos: toY(view.pos), fov: view.fov_deg };
  else {
    const b = new THREE.Box3().setFromObject(points), c = new THREE.Vector3(), s = new THREE.Vector3();
    b.getCenter(c); b.getSize(s); const r = Math.max(s.x, s.z);
    home = { target: c.clone(), pos: c.clone().add(new THREE.Vector3(0.35 * r, 0.45 * r, 0.55 * r)), fov: 45 };
  }
  resetView();
}
function resetView() {
  if (!home) return; camera.fov = home.fov; camera.updateProjectionMatrix(); applySize();
  camera.position.copy(home.pos); controls.target.copy(home.target); controls.update(); redraw();
}

export async function loadSite(site, meta) {
  const my = ++token; if (abort) abort.abort(); abort = new AbortController();
  status.textContent = "Loading " + meta.label + " …"; status.style.display = "block"; bar.parentElement.style.display = "block"; bar.style.width = "0%";
  try {
    const [buf, meta2, hz] = await Promise.all([
      fetchBin(site, f => { if (my === token) bar.style.width = (100 * f).toFixed(0) + "%"; }, abort.signal),
      fetch(`${BASE}/pc/${site}.json`, { signal: abort.signal }).then(r => r.ok ? r.json() : {}).catch(() => ({})),
      fetch(`${BASE}/pc/${site}_haz.bin`, { signal: abort.signal }).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)]);
    if (my !== token) return;
    haz = hz ? new Uint8Array(hz) : null; colHaz = null;
    const dv = new DataView(buf), n = dv.getUint32(4, true), step = dv.getFloat32(20, true);
    const lo = [dv.getFloat32(8, true), dv.getFloat32(12, true), dv.getFloat32(16, true)];
    const q = new Uint16Array(buf, 24, n * 3); colRGB = new Uint8Array(buf, 24 + n * 6, n * 3);
    zq = new Uint16Array(n); for (let i = 0; i < n; i++) zq[i] = q[3 * i + 2]; colElev = null;
    if (points) { scene.remove(points); points.geometry.dispose(); points = null; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(q, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(32768, 32768, 32768), 1e9);   // skip the bounds pass; never culled
    points = new THREE.Points(g, material); points.frustumCulled = false;
    points.scale.setScalar(step); points.position.set(lo[0], lo[2], -lo[1]); points.rotation.x = -Math.PI / 2;   // TLS z-up -> three.js y-up
    points.updateMatrixWorld(true); scene.add(points);
    voxel = meta2.voxel || 0.03; applySize(); setMode(mode); frame(meta2.view);
    status.style.display = "none"; bar.parentElement.style.display = "none";
    if (info) info.innerHTML = meta.html + ` · ${(n / 1e6).toFixed(2)} M points shown`;
  } catch (e) { if (e.name !== "AbortError" && my === token) status.textContent = "Could not load " + site + " (" + e.message + ")"; }
}

root.querySelectorAll("[data-mode]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));
root.querySelector("[data-act=reset]").addEventListener("click", resetView);

sizeIn.addEventListener("input", applySize);

new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) redraw(); }).observe(root);
(function loop() {
  requestAnimationFrame(loop);
  if (!visible) return;
  if (controls.update() || dirty) { renderer.render(scene, camera); dirty = false; }
})();

// thumbnail grid
const strip = document.getElementById("wh-gallery");
function pick(img) {
  strip.querySelectorAll("img").forEach(i => i.classList.toggle("selected", i === img));
  loadSite(img.dataset.site, { label: img.alt, html: img.dataset.info });
}
strip.querySelectorAll("img").forEach(img => img.addEventListener("click", () => pick(img)));
// load the first cloud only when the viewer comes near the screen (it sits low on the page)
new IntersectionObserver((es, ob) => { if (es[0].isIntersecting) { ob.disconnect(); pick(strip.querySelector("img.selected") || strip.querySelector("img")); } },
  { rootMargin: "600px" }).observe(root);
