/* สร้างจาก lib/photo-harmonize.ts ด้วย tools/build.js — ห้ามแก้ด้วยมือ */
"use strict";
var SceneLight = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // lib/photo-harmonize.ts
  var photo_harmonize_exports = {};
  __export(photo_harmonize_exports, {
    SET_LIGHT: () => SET_LIGHT,
    cleanCut: () => cleanCut,
    harmonize: () => harmonize,
    matchCut: () => matchCut,
    matchScene: () => matchScene,
    sceneFromColor: () => sceneFromColor
  });
  var LIN = new Float32Array(256).map((_, i) => {
    const v = i / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  var enc = (v) => 255 * (v <= 31308e-7 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  var clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
  var ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  var lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function blur(src, w, h, sigma) {
    const r = Math.max(1, Math.round(sigma * 1.05));
    let a = src.slice(), b = new Float32Array(src.length);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) {
        const o = y * w;
        let s = 0;
        for (let i = -r; i <= r; i++) s += a[o + clamp(i, 0, w - 1)];
        for (let x = 0; x < w; x++) {
          b[o + x] = s / (2 * r + 1);
          s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)];
        }
      }
      [a, b] = [b, a];
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = -r; i <= r; i++) s += a[clamp(i, 0, h - 1) * w + x];
        for (let y = 0; y < h; y++) {
          b[y * w + x] = s / (2 * r + 1);
          s += a[Math.min(h - 1, y + r + 1) * w + x] - a[Math.max(0, y - r) * w + x];
        }
      }
      [a, b] = [b, a];
    }
    return a;
  }
  function small(p, w, h) {
    const c = [0, 1, 2, 3].map(() => new Float32Array(w * h)), n = new Float32Array(w * h), st = Math.max(1, Math.floor(Math.min(p.w / w, p.h / h) / 2));
    for (let y = 0; y < p.h; y += st) for (let x = 0; x < p.w; x += st) {
      const i = Math.min(h - 1, Math.floor(y * h / p.h)) * w + Math.min(w - 1, Math.floor(x * w / p.w)), q = (y * p.w + x) * 4, a = p.data[q + 3] / 255;
      c[0][i] += LIN[p.data[q]] * a;
      c[1][i] += LIN[p.data[q + 1]] * a;
      c[2][i] += LIN[p.data[q + 2]] * a;
      c[3][i] += a;
      n[i]++;
    }
    for (let i = 0; i < n.length; i++) {
      const a = c[3][i];
      if (a > 0) for (let k = 0; k < 3; k++) c[k][i] /= a;
      c[3][i] = n[i] ? a / n[i] : 0;
    }
    return c;
  }
  var sample = (m, w, h, u, v) => {
    const x = clamp(u * w - 0.5, 0, w - 1), y = clamp(v * h - 0.5, 0, h - 1), x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (m[y0 * w + x0] * (1 - fx) + m[y0 * w + x1] * fx) * (1 - fy) + (m[y1 * w + x0] * (1 - fx) + m[y1 * w + x1] * fx) * fy;
  };
  var unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  function cleanCut(p, depth = 0.6) {
    const { w, h } = p, N = w * h, a = new Float32Array(N), px = Math.max(1, Math.max(w, h) / 900);
    for (let i = 0; i < N; i++) a[i] = p.data[i * 4 + 3] / 255;
    const soft = blur(a, w, h, 1.5 * px), core = new Float32Array(N);
    for (let i = 0; i < N; i++) core[i] = ss(0.82, 0.99, soft[i]);
    const cw = blur(core, w, h, 2.6 * px), col = [0, 1, 2].map((c) => {
      const m = new Float32Array(N);
      for (let i = 0; i < N; i++) m[i] = LIN[p.data[i * 4 + c]] * core[i];
      return blur(m, w, h, 2.6 * px);
    });
    const hist = new Uint32Array(1024);
    let n = 0;
    for (let i = 0; i < N; i += 3) if (core[i] > 0.9) {
      hist[Math.min(1023, Math.floor(Math.sqrt(lum(LIN[p.data[i * 4]], LIN[p.data[i * 4 + 1]], LIN[p.data[i * 4 + 2]])) * 1023))]++;
      n++;
    }
    const pct = (q) => {
      let s = 0;
      for (let i = 0; i < 1024; i++) {
        s += hist[i];
        if (s >= n * q) return (i / 1023) ** 2;
      }
      return 1;
    };
    const lo = pct(0.02) * 0.7 * depth, md = Math.max(0.01, pct(0.5)), out = new Uint8ClampedArray(N * 4);
    for (let i = 0; i < N; i++) {
      const q = i * 4;
      if (!p.data[q + 3]) continue;
      const k = cw[i] > 0.02 ? 1 - core[i] : 0, v = [0, 1, 2].map((c) => LIN[p.data[q + c]] * (1 - k) + (k ? col[c][i] / cw[i] * k : 0));
      const y = Math.max(1e-4, lum(...v)), y1 = Math.max(0, y - lo) / (1 - lo), g = y1 / y * clamp((y1 / md) ** (0.45 * depth), 0.35, 1.25);
      const fog = Math.min(...v) * 0.35 * depth * (1 - ss(0.25, 0.6, y));
      for (let c = 0; c < 3; c++) out[q + c] = enc(clamp((v[c] - fog) * g));
      out[q + 3] = 255 * Math.min(a[i], ss(0.42, 0.9, soft[i]));
    }
    return out;
  }
  function harmonize(prod, scene, light, opt = {}, pad = 0.5) {
    const amount = opt.amount ?? 1, tintK = opt.tint ?? 0.5, shadeK = opt.shade ?? 0.6, shineK = opt.shine ?? 0;
    const W = prod.w, H = prod.h, k = Math.min(1, 420 / Math.max(W, H)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), N = w * h, S = Math.sqrt(w * h);
    const p = small(prod, w, h), A = p[3];
    const ew = 64, eh = Math.max(16, Math.round(64 * scene.h / scene.w)), e = small(scene, ew, eh).slice(0, 3).map((c) => blur(c, ew, eh, 6));
    const env = (c, u, v) => sample(e[c], ew, eh, (u + pad) / (1 + 2 * pad), (v + pad) / (1 + 2 * pad));
    const padN = Math.ceil(S * 0.5), pw = w + 2 * padN, ph = h + 2 * padN, pa = new Float32Array(pw * ph);
    for (let y = 0; y < h; y++) pa.set(A.subarray(y * w, y * w + w), (y + padN) * pw + padN);
    const b1 = blur(pa, pw, ph, S * 0.03), b2 = blur(pa, pw, ph, S * 0.16);
    const Y = new Float32Array(N);
    for (let i = 0; i < N; i++) Y[i] = Math.log(0.02 + lum(p[0][i], p[1][i], p[2][i]));
    const nb = (m, s) => {
      const t = blur(m.map((v, i) => v * A[i]), w, h, s), q = blur(A, w, h, s);
      return t.map((v, i) => v / Math.max(0.02, q[i]));
    };
    const det = nb(Y, 0.9), mid = nb(Y, S * 0.03);
    const L = unit(light.dir), HV = unit([L[0], L[1], L[2] + 1]), lc = light.color, ln = lum(...lc);
    const mul = [0, 1, 2].map(() => new Float32Array(N)), spec = new Float32Array(N), thin = new Float32Array(N);
    let sumA = 0, sumM = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, j = (y + padN) * pw + x + padN, u = (x + 0.5) / w, v = (y + 0.5) / h;
      const gx = (b1[j + 1] - b1[j - 1]) * S * 0.03 * 1.6 + (b2[j + 1] - b2[j - 1]) * S * 0.16 * 2.2, gy = (b1[j + pw] - b1[j - pw]) * S * 0.03 * 1.6 + (b2[j + pw] - b2[j - pw]) * S * 0.16 * 2.2;
      const xl = Math.max(0, x - 1), xr = Math.min(w - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(h - 1, y + 1);
      const inn = A[y * w + xl] > 0.9 && A[y * w + xr] > 0.9 && A[yu * w + x] > 0.9 && A[yd * w + x] > 0.9 ? 1 : 0;
      const hp = (q) => clamp(det[q] - mid[q], -0.6, 0.6), dx = inn * (hp(y * w + xr) - hp(y * w + xl)) * 0.5, dy = inn * (hp(yd * w + x) - hp(yu * w + x)) * 0.5;
      const n = unit([-gx - dx, -gy - dy, 1]);
      const ndl = Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2] + 0.18) / 1.18), away = (u - 0.5) * -L[0] + (v - 0.5) * -L[1], fall = 1 / (1 + 0.75 * (away + 0.55)) ** 2 * 1.9;
      const key = ndl * fall * 1.15;
      const ao = light.air ? 1 - 0.18 * ss(0.55, 1, v) : 1 - 0.22 * ss(0.82, 1.01, v) ** 1.5;
      const m = [0, 0, 0], eu = u + n[0] * 0.55, ev = v + n[1] * 0.55;
      for (let c = 0; c < 3; c++) {
        const side = env(c, eu, ev), floor = env(c, u, 1.25) * Math.max(0, n[1] * 0.6 + 0.25) * (light.air ? 0.4 : 1);
        m[c] = side * 0.9 + floor * 0.55;
      }
      const ml = Math.max(4e-3, lum(...m)), amb = 0.34 + 0.55 * Math.min(1.1, Math.sqrt(ml));
      for (let c = 0; c < 3; c++) {
        const col = 1 - tintK + tintK * Math.min(2.6, m[c] / ml), kc = 0.55 + 0.45 * (lc[c] / ln);
        mul[c][i] = (amb * col * 0.5 + key * kc * 1.05) * ao;
      }
      thin[i] = 0.25 + 0.75 * ss(0.2, 0.48, b1[j]);
      const nh = Math.max(0, n[0] * HV[0] + n[1] * HV[1] + n[2] * HV[2]);
      spec[i] = nh ** 26 * fall * ss(-0.05, 0.35, hp(i) + 0.12) * 0.1 * ao;
      if (A[i] > 0.5) {
        const q = lum(p[0][i], p[1][i], p[2][i]);
        sumA += q;
        sumM += q * lum(mul[0][i], mul[1][i], mul[2][i]);
      }
    }
    let el = 0;
    for (let i = 0; i < e[0].length; i++) el += lum(e[0][i], e[1][i], e[2][i]) / e[0].length;
    const expo = sumA / Math.max(1e-6, sumM) * (0.8 + 0.26 * Math.sqrt(clamp(el)));
    const out = new Uint8ClampedArray(W * H * 4), edge = blur(pa, pw, ph, S * 8e-3);
    const haze = [0, 1, 2].map((c) => env(c, 0.5, 0.5) * 0.022);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 4, a = prod.data[q + 3];
      out[q + 3] = a;
      if (!a) continue;
      const u = (x + 0.5) / W, v = (y + 0.5) / H, sp = sample(spec, w, h, u, v) * shineK;
      const tk = sample(thin, w, h, u, v);
      const wrap = tk * (1 - ss(0.5, 0.98, sample(edge, pw, ph, (u * w + padN) / pw, (v * h + padN) / ph))) * 0.16 * ss(0.55, 0.85, sample(b1, pw, ph, (u * w + padN) / pw, (v * h + padN) / ph) * 1.7);
      for (let c = 0; c < 3; c++) {
        const s0 = LIN[prod.data[q + c]], f = 1 + (sample(mul[c], w, h, u, v) * expo - 1) * shadeK * tk;
        let t = s0 * Math.max(0.05, f) * (1 - haze[c]) + haze[c] + sp * (0.5 + 0.5 * (lc[c] / ln));
        t = t * (1 - wrap) + wrap * (t * 0.45 + env(c, u + (u - 0.5) * 0.35, v) * 0.75);
        if (t > 0.8) t = 0.8 + 0.2 * (1 - Math.exp(-(t - 0.8) / 0.2));
        out[q + c] = enc(clamp(s0 + (t - s0) * amount));
      }
    }
    return out;
  }
  var hex3 = (h) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(h);
    const n = parseInt(m ? m[1] : "808080", 16);
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  };
  function sceneFromColor(color, air = false) {
    const w = 64, h = 64, c = hex3(color), data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = air ? 0.5 - 0.14 * (x / w) - 0.1 * (y / h) : 0.74 - 0.2 * (x / w) + 0.3 * ss(0.6, 0.85, y / h), q = (y * w + x) * 4;
      for (let i = 0; i < 3; i++) data[q + i] = c[i] * k + (air ? 0 : 255 * 0.06 * ss(0.6, 0.85, y / h));
      data[q + 3] = 255;
    }
    return { data, w, h };
  }
  var SET_LIGHT = { dir: [-0.53, -0.62, 0.6], color: [1, 0.9, 0.77] };
  function opaque({ data, w, h }) {
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 8) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  function matchCut(p, color, lit) {
    let clear = 0;
    for (let i = 3; i < p.data.length; i += 4) if (p.data[i] < 128) clear++;
    const o = opaque(p), n = p.w * p.h;
    if (o.w < 8 || o.h < 8 || clear < n * 0.02) return null;
    const c = new Uint8ClampedArray(o.w * o.h * 4), out = new Uint8ClampedArray(p.data);
    for (let y = 0; y < o.h; y++) c.set(p.data.subarray(((y + o.y) * p.w + o.x) * 4, ((y + o.y) * p.w + o.x + o.w) * 4), y * o.w * 4);
    const r = matchScene({ data: c, w: o.w, h: o.h }, color, lit === "air");
    for (let y = 0; y < o.h; y++) out.set(r.subarray(y * o.w * 4, (y + 1) * o.w * 4), ((y + o.y) * p.w + o.x) * 4);
    return out;
  }
  function matchScene(p, color, air = false) {
    return harmonize({ data: cleanCut(p), w: p.w, h: p.h }, sceneFromColor(color, air), { ...SET_LIGHT, air });
  }
  return __toCommonJS(photo_harmonize_exports);
})();
