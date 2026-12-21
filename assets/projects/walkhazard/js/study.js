// WalkHazard per-spot / per-frame grids (NY 12-05). Data: the JSON in <script id="wh-data">. Each .wh-study block has spot tabs,
// a raw / scaled switch (also: click anywhere on the grid to flip), view toggles (per-spot: hazard / RGB / simulation), and a 4 x 3 grid
// whose cell order is the per-spot ranking. Names and numbers are HTML; the images carry no text.
(function () {
  const D = JSON.parse(document.getElementById("wh-data").textContent);
  const NAME = D.names, ORDER = D.order;
  const f0 = x => (x == null ? "–" : Math.round(x)), f2 = x => (x == null ? "–" : x.toFixed(2));

  document.querySelectorAll(".wh-study").forEach(box => {
    const kind = box.dataset.kind, S = D[kind], base = box.dataset.base;
    const spots = Object.keys(S.spots);
    const grid = box.querySelector(".wh-grid"), tabs = box.querySelector(".wh-tabs");
    const stBtns = box.querySelectorAll("[data-state]"), vwBtns = box.querySelectorAll("[data-view]");
    let spot = box.dataset.start || spots[0], state = "raw";
    const views = { haz: true, rgb: false, sim: false };

    tabs.innerHTML = spots.map(s => `<button data-spot="${s}">${S.spots[s].label}</button>`).join("");
    tabs.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { spot = b.dataset.spot; draw(); }));
    stBtns.forEach(b => b.addEventListener("click", e => { e.stopPropagation(); state = b.dataset.state; draw(); }));
    vwBtns.forEach(b => b.addEventListener("click", e => {
      e.stopPropagation(); if (b.disabled) return;
      const v = b.dataset.view; views[v] = !views[v];   // all off = the grey shaded surface
      draw();
    }));
    grid.addEventListener("click", () => { state = state === "raw" ? "scaled" : "raw"; draw(); });

    function cap(m, sp) {   // per-spot only; the per-frame grid carries no numbers (the table has them)
      const out = [];   // metrics always shown (fixed 3-line caption), sim line on top when Simulation is on
      {
        if (m === "tls") out.push(`hazard area ${f2(sp.tls_hazard_m2)} m²`);
        else if (!(state === "raw" && D.noscale.includes(m))) {
          const q = (sp[state] || {})[m]; out.push(q ? `RMSE ${f0(q.rmse_mm)} mm · m-RMSE ${f0(q.masked_rmse_mm)} mm<br>HI ${f2(q.f1)} · FA ${f2(q.false_alarm_m2)} m²` : "–");
        }
      }
      if (views.sim && state === "scaled" && sp.sim) {
        const a = sp.sim[`openpilot/${m}`], b = sp.sim[`flowpilot/${m}`];
        if (a) out.unshift(`<span class="wh-sim">sim pass ${a[0]}/${a[1]} · ${b[0]}/${b[1]}</span>`);
      }
      return out.join("<br>");
    }

    const box_ = (ar, inner, cls = "") => `<div class="wh-pbox ${cls}" style="aspect-ratio:${ar}">${inner}</div>`;
    const im = (src, alt, cls = "") => `<img class="${cls}" src="${src}" alt="${alt}" loading="lazy" decoding="async">`;
    const EMPTY = `<span class="wh-empty-t">no metric scale</span>`;

    function draw() {
      const sp = S.spots[spot];
      tabs.querySelectorAll("button").forEach(b => b.classList.toggle("active", b.dataset.spot === spot));
      stBtns.forEach(b => b.classList.toggle("active", b.dataset.state === state));
      const simOK = state === "scaled" && !!sp.sim;
      vwBtns.forEach(b => {
        const v = b.dataset.view, dis = v === "sim" && !simOK;
        b.disabled = dis; b.classList.toggle("disabled", dis); b.classList.toggle("active", views[v] && !dis);
        b.title = dis ? (state === "raw" ? "simulation runs use the scaled surfaces only" : "simulation figure not ready for this spot") : "";
      });
      let cells = ORDER.map(m => {
        const star = state === "raw" && D.noscale.includes(m) ? "*" : "";
        if (kind === "perframe") {
          const src = (m === "tls" || m === "arkit") ? `${base}/${spot}/${m}.webp` : (state === "raw" && D.noscale.includes(m)) ? null : `${base}/${spot}/${state}_${m}.webp`;
          return `<div class="wh-cell"><div class="wh-name">${NAME[m]}${star}</div>${box_("4 / 3", src ? im(src, NAME[m]) : EMPTY, src ? "" : "wh-empty")}</div>`;
        }
        const [fw, fh] = sp.frame, P = k => `${base}/${spot}/${k}.webp`;
        // one frame, layers: RGB (light) or, with Hazard and RGB both off, the grey shaded surface; the hazard map on top (80 %, multiply over RGB);
        // the simulated robot runs on top of everything
        const kr = `${state}_rgb_${m}`, kh = `${state}_haz_${m}`, kt = `${state}_topo_${m}`, ks = `simp_${m}`, sim = views.sim && simOK && sp.size[ks];
        const rgb = views.rgb && sp.size[kr], hz = views.haz && sp.size[kh], tp = !views.rgb && !views.haz && sp.size[kh];
        let layers = "";
        if (tp) layers += im(P(kt), NAME[m] + " surface", "wh-l-topo");
        if (rgb) layers += im(P(kr), NAME[m] + " RGB", "wh-l-rgb");
        if (hz) layers += im(P(kh), NAME[m] + " hazard", "wh-l-haz" + (rgb ? " over" : ""));
        if (sim) layers += im(P(ks), NAME[m] + " simulated runs", "wh-l-sim");
        const body = box_(`${fw} / ${fh}`, layers || EMPTY, "wh-stack" + (layers ? "" : " wh-empty"));
        return `<div class="wh-cell"><div class="wh-name">${NAME[m]}${star}</div>${body}<div class="wh-num">${cap(m, sp)}</div></div>`;
      });
      if (kind === "perframe") {   // 7 x 2: iPhone frame first, the 12 panels in the per-spot order, the colour bar last
        const [lo, hi] = sp.range;
        cells.unshift(`<div class="wh-cell"><div class="wh-name">iPhone frame</div>${box_("4 / 3", im(`${base}/${spot}/photo.webp`, "iPhone frame"))}</div>`);
        cells.push(`<div class="wh-cell wh-cbar-cell"><div class="wh-name">&nbsp;</div><div class="wh-cbar"><div class="wh-cbar-g"></div>
          <div class="wh-cbar-t"><span>${lo.toFixed(1)}</span><span>m</span><span>${hi.toFixed(1)}</span></div>
          <p>depth · black lines: 5 cm steps · white: TLS hazard mask</p></div></div>`);
      }
      grid.innerHTML = cells.join("");
      document.dispatchEvent(new CustomEvent("wh-study", { detail: { kind, spot, state, base } }));   // the per-frame 3-D viewer follows
      box.querySelectorAll(".wh-simleg").forEach(e => { e.style.display = ""; e.style.visibility = views.sim && simOK ? "visible" : "hidden"; });
      box.querySelectorAll(".wh-tiers").forEach(e => { e.style.visibility = views.haz ? "visible" : "hidden"; });
    }
    draw();
  });

  // teaser: both clips start together and restart together (same length, collision at the same moment)
  const sv = [...document.querySelectorAll("video[data-sync]")];
  if (sv.length) {
    let done = 0;
    const start = () => { done = 0; sv.forEach(v => { v.currentTime = 0; v.playbackRate = 1.5; v.play().catch(() => {}); }); };   // 1.5x speed
    sv.forEach(v => v.addEventListener("ended", () => { if (++done === sv.length) start(); }));
    Promise.all(sv.map(v => v.readyState >= 3 ? 1 : new Promise(r => v.addEventListener("canplay", r, { once: true })))).then(start);
  }

  // street clips: play only while on screen
  const io = new IntersectionObserver(es => es.forEach(e => { const v = e.target; if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { threshold: 0.25 });
  document.querySelectorAll("video[data-autoplay]").forEach(v => io.observe(v));
})();
