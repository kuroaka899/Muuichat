/* ==========================================================
   Muui Chat — Owner intro FX
   Pusaran gagak di bawah bulan purnama yang berubah merah,
   aura emas, ledakan cahaya, lalu profil Owner terbuka.

   - Canvas 2D + sprite pra-render (ringan, tanpa library)
   - Semua gerak dihitung dari waktu (tanpa state), jadi stabil
   - Ketuk layar untuk melewati, otomatis nonaktif jika perangkat
     memakai "kurangi gerakan"
   ========================================================== */
(() => {
  "use strict";
  const TAU = Math.PI * 2;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const eo3 = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const eio3 = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const ei2 = (t) => { t = clamp(t); return t * t; };
  const rng = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const mk = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

  // Jadwal (ms)
  const T_MOON = 150, T_TITLE = 950, T_RED = 1100, T_HOLD = 1650, TB = 1780, T_END = TB + 1000;

  /* ---------------- Sprite ---------------- */
  let SP = null;

  function drawCrow(g, wv, w, h) {
    const cx = w * 0.46, cy = h * 0.52, L = 38;
    const wing = (k, dx, dy) => () => {
      const v = wv * k;
      g.beginPath();
      g.moveTo(cx + 14 + dx, cy - 4 + dy);
      g.quadraticCurveTo(cx + 8 + dx, cy - 4 - v * L * 0.75 + dy, cx - 10 + dx - Math.abs(v) * 3, cy - 3 - v * L + dy);
      g.quadraticCurveTo(cx - 10 + dx, cy - 3 - v * L * 0.5 + dy, cx - 18 + dx, cy - 1 - v * 7 + dy);
      g.lineTo(cx - 6 + dx, cy + 3 + dy);
      g.closePath();
    };
    const body = () => { g.beginPath(); g.ellipse(cx, cy + 1, 22, 8.5, -0.05, 0, TAU); };
    const tail = () => { g.beginPath(); g.moveTo(cx - 16, cy - 2); g.lineTo(cx - 42, cy - 6); g.lineTo(cx - 45, cy + 2); g.lineTo(cx - 38, cy + 8); g.lineTo(cx - 16, cy + 7); g.closePath(); };
    const head = () => { g.beginPath(); g.arc(cx + 24, cy - 2.5, 6.6, 0, TAU); };
    const beak = () => { g.beginPath(); g.moveTo(cx + 28, cy - 6.5); g.lineTo(cx + 43, cy - 1); g.lineTo(cx + 28, cy + 1.5); g.closePath(); };
    const parts = [wing(0.8, -4, 1), tail, body, head, beak, wing(1, 0, 0)];
    g.lineJoin = "round";
    g.strokeStyle = "rgba(150,172,255,.62)"; g.lineWidth = 3.4;
    parts.forEach((p) => { p(); g.stroke(); });
    g.fillStyle = "#04050a";
    parts.forEach((p) => { p(); g.fill(); });
    g.fillStyle = "#ff4d5e"; g.beginPath(); g.arc(cx + 26.5, cy - 3.6, 1.5, 0, TAU); g.fill();
  }

  function moonSprite(red) {
    const S = 512, c = S / 2, R = 240, cv = mk(S, S), g = cv.getContext("2d");
    const gr = g.createRadialGradient(c - 70, c - 80, 10, c, c, R);
    if (!red) { gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.5, "#cdd8f2"); gr.addColorStop(1, "#6f80b4"); }
    else { gr.addColorStop(0, "#ffc2b0"); gr.addColorStop(0.45, "#f0453c"); gr.addColorStop(1, "#4a0612"); }
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, R, 0, TAU); g.fill();
    g.save(); g.beginPath(); g.arc(c, c, R, 0, TAU); g.clip();
    const r = rng(7);
    for (let i = 0; i < 5; i++) { // laut bulan
      const a = r() * TAU, d = r() * R * 0.55, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, rad = lerp(60, 120, r());
      const mg = g.createRadialGradient(x, y, 0, x, y, rad);
      mg.addColorStop(0, "rgba(40,50,100,.30)"); mg.addColorStop(1, "rgba(40,50,100,0)");
      g.fillStyle = mg; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
    for (let i = 0; i < 28; i++) { // kawah
      const a = r() * TAU, d = Math.sqrt(r()) * R * 0.88, x = c + Math.cos(a) * d, y = c + Math.sin(a) * d, rad = lerp(5, 32, Math.pow(r(), 2.2));
      const cg = g.createRadialGradient(x - rad * 0.2, y - rad * 0.2, rad * 0.1, x, y, rad);
      cg.addColorStop(0, "rgba(30,40,80,.34)"); cg.addColorStop(0.75, "rgba(30,40,80,.16)"); cg.addColorStop(1, "rgba(255,255,255,.10)");
      g.fillStyle = cg; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
    }
    const sh = g.createRadialGradient(c + 90, c + 90, R * 0.3, c + 40, c + 40, R * 1.25);
    sh.addColorStop(0, "rgba(0,0,10,0)"); sh.addColorStop(1, "rgba(0,0,20,.55)");
    g.fillStyle = sh; g.fillRect(0, 0, S, S);
    g.restore();
    return cv;
  }

  function glowSprite(r, gc, b) {
    const S = 256, cv = mk(S, S), g = cv.getContext("2d");
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, `rgba(${r},${gc},${b},1)`); gr.addColorStop(0.25, `rgba(${r},${gc},${b},.55)`);
    gr.addColorStop(0.6, `rgba(${r},${gc},${b},.14)`); gr.addColorStop(1, `rgba(${r},${gc},${b},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    return cv;
  }

  function raysSprite() {
    const S = 768, c = S / 2, cv = mk(S, S), g = cv.getContext("2d"), n = 28;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (i % 2 ? 0.04 : 0), w = i % 3 === 0 ? 0.07 : 0.035;
      g.beginPath(); g.moveTo(c, c); g.arc(c, c, c, a - w, a + w); g.closePath();
      const gr = g.createRadialGradient(c, c, 20, c, c, c);
      gr.addColorStop(0, "rgba(255,235,190,.9)"); gr.addColorStop(0.5, "rgba(255,190,110,.25)"); gr.addColorStop(1, "rgba(255,150,100,0)");
      g.fillStyle = gr; g.fill();
    }
    return cv;
  }

  function featherSprite() {
    const cv = mk(40, 16), g = cv.getContext("2d");
    g.fillStyle = "#07080f"; g.strokeStyle = "rgba(150,172,255,.5)"; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(2, 8); g.quadraticCurveTo(20, -3, 38, 8); g.quadraticCurveTo(20, 17, 2, 8); g.closePath(); g.stroke(); g.fill();
    g.strokeStyle = "rgba(150,172,255,.5)"; g.beginPath(); g.moveTo(4, 8); g.lineTo(36, 8); g.stroke();
    return cv;
  }

  function buildSprites() {
    if (SP) return SP;
    const FR = 12, w = 128, h = 96, cv = mk(w * FR, h), g = cv.getContext("2d");
    for (let f = 0; f < FR; f++) {
      g.save(); g.translate(f * w, 0);
      drawCrow(g, Math.sin((f / FR) * TAU), w, h);
      g.restore();
    }
    SP = {
      crow: { cv, FR, w, h },
      moon: moonSprite(false), moonRed: moonSprite(true),
      glowB: glowSprite(120, 150, 255), glowR: glowSprite(255, 60, 70), glowG: glowSprite(255, 196, 80), glowW: glowSprite(255, 240, 210),
      rays: raysSprite(), feather: featherSprite(),
    };
    return SP;
  }

  /* ---------------- Pemutar ---------------- */
  let active = null;
  const noop = () => {};
  const idle = () => ({ ready: noop, promote: noop, skip: noop, seek: noop, destroy: noop, done: Promise.resolve(), dead: true });

  function play(opts = {}) {
    if (active) return active;
    const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof HTMLDialogElement === "undefined" || !document.createElement("canvas").getContext) return idle();

    const sp = buildSprites();
    const rnd = rng(opts.seed ?? (Date.now() & 0xffff) + 1);
    const name = String(opts.name || "Muui").replace(/[<>&"']/g, "");

    const dlg = document.createElement("dialog");
    dlg.className = "ofx";
    dlg.setAttribute("aria-hidden", "true");
    dlg.innerHTML = `<div class="ofx-bg"><i></i><i></i></div><div class="ofx-vig"></div>
      <div class="ofx-stage"><canvas class="ofx-cv"></canvas>
        <div class="ofx-title"><small>Memasuki wilayah</small><b>${name.toUpperCase()}</b><u></u><span>OWNER</span></div></div>
      <div class="ofx-skip">ketuk untuk lewati</div>`;
    document.body.appendChild(dlg);
    const bg = dlg.querySelector(".ofx-bg"), vig = dlg.querySelector(".ofx-vig"), stage = dlg.querySelector(".ofx-stage");
    const cvs = dlg.querySelector("canvas"), ctx = cvs.getContext("2d"), title = dlg.querySelector(".ofx-title"), hint = dlg.querySelector(".ofx-skip");

    let W = 0, H = 0, dpr = 1, cx = 0, cy = 0, Rm = 80, cw = 60;
    let crows = [], parts = [], lines = [];

    function layout() {
      W = dlg.clientWidth || innerWidth; H = dlg.clientHeight || innerHeight;
      dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, W < 700 ? 1.5 : 2) * dprScale);
      cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
      cx = W / 2; cy = H * 0.4;
      Rm = clamp(Math.min(W, H) * 0.22, 64, 175);
      cw = clamp(Math.min(W, H) * 0.15, 46, 112);
    }

    function build() {
      const low = (navigator.hardwareConcurrency || 8) <= 4;
      const N = Math.round((W < 700 ? 46 : 72) * (low ? 0.7 : 1));
      crows = Array.from({ length: N }, (_, i) => ({
        born: 200 + i * 15 + rnd() * 50,
        th0: rnd() * TAU, dir: i % 7 === 0 ? -1 : 1,
        Rf: lerp(1.2, 2.7, rnd()), w: lerp(2.0, 3.4, rnd()),
        s: lerp(0.5, 1.25, rnd()), ph: rnd(), fl: lerp(3.2, 5.2, rnd()),
        tilt: lerp(0.34, 0.6, rnd()), sp: lerp(1100, 2600, rnd()), grow: lerp(1.4, 3.4, rnd()),
        spawn: Math.max(W, H) * lerp(0.4, 0.9, rnd()),
      }));
      parts = [];
      const ember = (o) => parts.push(Object.assign({ k: 0, g: 0, feather: false }, o));
      for (let i = 0; i < 46; i++) ember({ t0: 250 + rnd() * 1500, life: 1400 + rnd() * 1200, x: rnd() * W, y: H * (0.78 + rnd() * 0.3), vx: (rnd() - 0.5) * 30, vy: -(60 + rnd() * 110), sz: lerp(8, 20, rnd()), c: rnd() < 0.4 ? "glowR" : "glowG" });
      for (let i = 0; i < 90; i++) {
        const a = rnd() * TAU, s = lerp(220, 1100, Math.pow(rnd(), 0.7));
        ember({ t0: TB, life: 700 + rnd() * 900, x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, k: 2.2, g: 260, sz: lerp(10, 30, rnd()), c: rnd() < 0.3 ? "glowW" : rnd() < 0.5 ? "glowG" : "glowR" });
      }
      for (let i = 0; i < 34; i++) {
        const a = rnd() * TAU, s = lerp(160, 700, rnd());
        ember({ t0: TB + rnd() * 120, life: 1500 + rnd() * 800, x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 100, k: 2.4, g: 230, sz: lerp(14, 30, rnd()), feather: true, rot0: rnd() * TAU, rotv: (rnd() - 0.5) * 9 });
      }
      lines = Array.from({ length: 46 }, () => ({ a: rnd() * TAU, off: rnd() * 0.3, len: lerp(0.5, 1.6, rnd()), sp: lerp(0.8, 1.6, rnd()) }));
    }

    /* Posisi gagak pada waktu timeline tl (ms) dan jam dinding wall (ms) */
    function pose(c, tl, wall) {
      const age = tl - c.born; if (age < 0) return null;
      const e = eo3(age / 950), ts = wall / 1000;
      let r = Math.min(Rm * c.Rf, W * 0.47) + (1 - e) * c.spawn;
      let th = c.th0 + c.dir * c.w * ts + c.dir * (1 - e) * 2.4, tilt = c.tilt, sc = 1;
      if (tl > TB - 260 && tl < TB) r *= 1 - 0.22 * eio3((tl - (TB - 260)) / 260);
      if (tl >= TB) {
        const d = (tl - TB) / 1000;
        r = Math.min(Rm * c.Rf, W * 0.47) * 0.78 + c.sp * d;
        th += c.dir * c.w * 0.4 * d;
        tilt = lerp(c.tilt, 0.9, clamp(d / 0.5));
        sc = 1 + d * c.grow;
      }
      const depth = Math.sin(th);
      let a = clamp(age / 180);
      if (tl >= TB) a *= 1 - clamp((tl - TB - 450) / 480);
      return { x: cx + Math.cos(th) * r, y: cy + Math.sin(th) * r * tilt, depth, sc: c.s * sc * (tl >= TB ? 1 : 0.72 + 0.42 * (depth * 0.5 + 0.5)), a };
    }
    function crowDraw(c, tl, wall, alphaMul = 1, lag = 0) {
      const p = pose(c, tl - lag, wall - lag); if (!p) return;
      const q = pose(c, tl - lag + 12, wall - lag + 12) || p;
      const vx = q.x - p.x, vy = q.y - p.y;
      const sx = vx < 0 ? -1 : 1;
      const ang = clamp(Math.atan2(vy, Math.abs(vx)), -1.05, 1.05);
      const f = (Math.floor((((wall / 1000) * c.fl + c.ph) % 1) * sp.crow.FR) + sp.crow.FR) % sp.crow.FR;
      const dw = cw * p.sc, dh = dw * (sp.crow.h / sp.crow.w);
      ctx.globalAlpha = p.a * alphaMul;
      ctx.save(); ctx.translate(p.x, p.y); ctx.scale(sx, 1); ctx.rotate(ang);
      ctx.drawImage(sp.crow.cv, f * sp.crow.w, 0, sp.crow.w, sp.crow.h, -dw * 0.46, -dh * 0.52, dw, dh);
      ctx.restore();
    }

    function render(tl, wall) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";

      // kilat putih-emas: setelah ledakan digambar PALING BAWAH supaya siluet gagak & cincin tetap kontras
      let fl = 0;
      if (tl >= TB - 140 && tl < TB) fl = 0.55 * ei2((tl - (TB - 140)) / 140);
      else if (tl >= TB) fl = tl < TB + 40 ? 0.94 : 0.94 * Math.pow(1 - clamp((tl - TB - 40) / 760), 1.7);
      if (tl >= TB && fl > 0.003) { ctx.globalAlpha = fl; ctx.fillStyle = "#fff1cf"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

      // --- bulan
      const mA = eo3((tl - T_MOON) / 950);
      const redK = eio3((tl - T_RED) / 700);
      const expl = tl >= TB ? (tl - TB) / 240 : 0;
      const pulse = tl > 1000 && tl < TB ? 1 + (0.012 + 0.05 * ei2((tl - 1000) / 780)) * Math.sin((wall / 1000) * (8 + redK * 8)) : 1;
      const R = Rm * lerp(0.55, 1, mA) * pulse * (1 + expl * 0.8);
      const my = cy + (1 - mA) * H * 0.22;
      const moonA = mA * (1 - clamp(expl * 1.25));
      const glowFade = 1 - clamp((tl - TB) / 520);

      ctx.globalCompositeOperation = "lighter";
      if (mA > 0) {
        const gs = R * 5.4;
        ctx.globalAlpha = 0.85 * mA * (1 - redK) * glowFade; ctx.drawImage(sp.glowB, cx - gs / 2, my - gs / 2, gs, gs);
        ctx.globalAlpha = 0.95 * mA * redK * glowFade; ctx.drawImage(sp.glowR, cx - gs / 2, my - gs / 2, gs, gs);
        const rayA = (0.12 + 0.42 * redK) * mA * (1 - clamp((tl - TB - 100) / 500));
        if (rayA > 0.01 && tl > T_TITLE - 250) {
          const rs = R * 9.2 * (1 + (tl >= TB ? (tl - TB) / 500 : 0));
          ctx.save(); ctx.globalAlpha = rayA; ctx.translate(cx, my); ctx.rotate((wall / 1000) * 0.32);
          ctx.drawImage(sp.rays, -rs / 2, -rs / 2, rs, rs); ctx.restore();
        }
      }
      ctx.globalCompositeOperation = "source-over";

      // riak energi sebelum ledakan
      if (tl > 700 && tl < TB && mA > 0.5) {
        ctx.lineWidth = 2;
        for (let k = 0; k < 3; k++) {
          const ph = (((tl - 700) / 560) + k / 3) % 1;
          ctx.strokeStyle = `rgba(${Math.round(lerp(150, 255, redK))},${Math.round(lerp(180, 90, redK))},${Math.round(lerp(255, 110, redK))},${(1 - ph) * 0.38})`;
          ctx.beginPath(); ctx.arc(cx, my, R * (1.05 + ph * 1.5), 0, TAU); ctx.stroke();
        }
      }

      // --- gagak belakang → bulan → gagak depan
      const burst = tl >= TB;
      if (!burst) for (const c of crows.slice(0, crowLimit)) { const p = pose(c, tl, wall); if (p && p.depth < 0) crowDraw(c, tl, wall); }
      if (moonA > 0.01) {
        ctx.globalAlpha = moonA; ctx.drawImage(sp.moon, cx - R, my - R, R * 2, R * 2);
        if (redK > 0) { ctx.globalAlpha = moonA * redK; ctx.drawImage(sp.moonRed, cx - R, my - R, R * 2, R * 2); }
      }
      if (burst) {
        for (const c of crows.slice(0, crowLimit)) {
          crowDraw(c, tl, wall, 0.14, 44); crowDraw(c, tl, wall, 0.26, 24); crowDraw(c, tl, wall, 1, 0);
        }
      } else for (const c of crows.slice(0, crowLimit)) { const p = pose(c, tl, wall); if (p && p.depth >= 0) crowDraw(c, tl, wall); }
      ctx.globalAlpha = 1;

      // --- partikel
      for (const p of parts) {
        const a = (tl - p.t0) / 1000; if (a < 0 || a * 1000 > p.life) continue;
        const k = p.k, f = k ? (1 - Math.exp(-k * a)) / k : a;
        const x = p.x + p.vx * f, y = p.y + p.vy * f + 0.5 * p.g * a * a;
        const life = a * 1000 / p.life, al = Math.min(1, a / 0.08) * (1 - life * life);
        if (p.feather) {
          ctx.globalAlpha = al * 0.95; ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot0 + p.rotv * a);
          ctx.drawImage(sp.feather, -p.sz / 2, -p.sz * 0.2, p.sz, p.sz * 0.4); ctx.restore();
        } else {
          ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = al * 0.95;
          ctx.drawImage(sp[p.c], x - p.sz, y - p.sz, p.sz * 2, p.sz * 2); ctx.globalCompositeOperation = "source-over";
        }
      }
      ctx.globalAlpha = 1;

      // --- ledakan: garis kecepatan + gelombang kejut
      if (tl >= TB) {
        const d = tl - TB;
        if (d < 560) {
          const p = d / 560; ctx.strokeStyle = `rgba(255,150,40,${(1 - p) * 0.95})`; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.beginPath();
          const maxR = Math.hypot(W, H) * 0.62;
          for (const l of lines) {
            const r0 = Rm * 0.9 + eo3(p) * maxR * l.sp * (0.35 + l.off), r1 = r0 + Rm * l.len * (0.5 + p);
            ctx.moveTo(cx + Math.cos(l.a) * r0, cy + Math.sin(l.a) * r0); ctx.lineTo(cx + Math.cos(l.a) * r1, cy + Math.sin(l.a) * r1);
          }
          ctx.stroke();
        }
        const ring = (a, speed, col, lw) => {
          if (a < 0) return; const p = a / 900; if (p >= 1) return;
          ctx.lineWidth = lw * (1 - p) + 1; ctx.strokeStyle = `rgba(${col},${(1 - p) * 0.9})`;
          ctx.beginPath(); ctx.arc(cx, cy, a * speed * (W > 700 ? 1.4 : 1), 0, TAU); ctx.stroke();
        };
        ring(d, 2.4, "255,168,48", 14); ring(d - 90, 2.0, "255,70,100", 8); ring(d - 180, 1.6, "90,110,255", 5);
      }

      // build-up kilat sebelum ledakan (di atas segalanya)
      if (tl >= TB - 140 && tl < TB && fl > 0.003) { ctx.globalAlpha = fl; ctx.fillStyle = "#fff4d8"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }

      // --- elemen DOM
      const out = 1 - clamp((tl - (TB + 100)) / 720);
      bg.style.opacity = out; vig.style.opacity = out;
      stage.style.opacity = 1 - clamp((tl - (TB + 720)) / 280);
      let sh = 0.8 + 2.2 * ei2((tl - 1100) / 680);
      if (tl >= TB) sh = 16 * Math.pow(1 - clamp((tl - TB) / 560), 2);
      if (tl < T_MOON) sh = 0;
      const sx = Math.sin(wall * 0.09) * sh, sy = Math.cos(wall * 0.113) * sh;
      stage.style.transform = `translate3d(${sx.toFixed(1)}px,${sy.toFixed(1)}px,0) scale(${(1 + 0.035 * ei2((tl - 1100) / 680)).toFixed(4)})`;
      if (tl >= T_TITLE && !title._s) { title._s = 1; title.classList.add("show"); }
      if (tl >= TB && !title._h) { title._h = 1; title.classList.remove("show"); title.classList.add("hit"); hint.style.opacity = 0; vibrate(); }
    }

    function vibrate() { try { navigator.vibrate && navigator.vibrate([16, 28, 64]); } catch {} }

    /* ---- loop ---- */
    let adapted = false, fcount = 0, slow = 0, dprScale = 1, crowLimit = Infinity;
    let tl = 0, wall = 0, last = performance.now(), isReady = false, skipped = false, raf = 0, finished = false, promoting = false;
    let resolveDone; const done = new Promise((r) => (resolveDone = r));

    function finish() {
      if (finished) return; finished = true;
      cancelAnimationFrame(raf);
      removeEventListener("resize", onResize);
      try { dlg.close(); } catch {}
      dlg.remove();
      if (active === ctrl) active = null;
      resolveDone();
    }
    function frame(now) {
      if (finished) return;
      const dt = Math.min(100, now - last); last = now; wall += dt;
      // kualitas adaptif: perangkat lemot -> kurangi resolusi & jumlah gagak sekali saja
      if (!adapted && ++fcount > 6 && fcount <= 26) { slow += dt > 42 ? 1 : 0; if (fcount === 26) { adapted = true; if (slow >= 12) { dprScale = 0.68; layout(); crowLimit = Math.ceil(crows.length * 0.6); } } }
      const holding = !isReady && tl >= T_HOLD && tl < TB;
      if (!holding) tl += dt * (skipped && tl < TB - 220 ? 4 : 1);
      render(tl, wall);
      if (tl >= T_END) return finish();
      raf = requestAnimationFrame(frame);
    }
    const onResize = () => { layout(); if (opts.manual) render(tl, wall); };

    const ctrl = {
      done, dead: false,
      ready() { isReady = true; },
      skip() { skipped = true; isReady = true; },
      /* promote: naikkan ke lapisan paling atas (dipakai setelah dialog profil dibuka) */
      promote() {
        if (finished || !dlg.open) return;
        promoting = true; try { dlg.close(); dlg.showModal(); } catch {} promoting = false;
      },
      /* untuk uji: gambar satu frame pada waktu t (ms) */
      seek(t, w) { cancelAnimationFrame(raf); isReady = true; tl = t; wall = w ?? t; render(tl, wall); },
      destroy: finish,
    };

    layout(); build();
    addEventListener("resize", onResize);
    dlg.addEventListener("click", () => ctrl.skip());
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); ctrl.skip(); });
    // event "close" dikirim async; saat promote() dialog sudah dibuka lagi, jadi hanya akhiri kalau memang tertutup
    dlg.addEventListener("close", () => { if (!finished && !dlg.open) finish(); });
    try { dlg.showModal(); } catch { dlg.remove(); return idle(); }
    layout(); build();
    active = ctrl;
    if (opts.manual) render(0, 0); else raf = requestAnimationFrame((t) => { last = t; frame(t); });
    return ctrl;
  }

  window.OwnerFX = { play, get active() { return active; } };
})();
