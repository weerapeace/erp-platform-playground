/* The brushes and the panel of the tab "knead" (shape it yourself). Loaded by index.html on the first visit (window.DOLLK3 gets what the page lends).
   The moves themselves are kept and drawn by index.html (KNA, knAt, knGL): a figure that was shaped looks right without this file. */
"use strict";
window.DOLLK3 = (X) => {
  const { T, KN, KNA, knV, knEnc, knKey, knL, knUse, knUp, knU, S, DEF, sub, V, ss, cl, mix, R, scene, cam, cv, PV, P, trS, box } = X;
  const Q = (k) => document.getElementById(k), en = () => !!window.trDoll;
  const U = { tool: "drag", r: { f: 0.35, h: 0.45, c: 0.45, d: 0.4 }, p: 0.5, mir: true, un: false, full: false };
  try { const o = JSON.parse(localStorage.getItem("doll-knead")); if (o) { U.p = cl(+o.p || 0.5, 0.05, 1); U.mir = o.mir !== false; if (o.sport === false) KN.sport = false; for (const k in U.r) U.r[k] = cl(+o.r?.[k] || U.r[k], 0, 1); } } catch {}
  const keep = () => { try { localStorage.setItem("doll-knead", JSON.stringify({ p: U.p, mir: U.mir, r: U.r, sport: KN.sport })); } catch {} };
  const area = () => sub.knead, so = () => { const s = X.solid?.(), c = s?.cur, a = area(); return !c ? s : a === "h" ? (c.hair ? null : s) : a === "f" ? s : c.body ? null : s; } /* the page's own hair or body is shown: shape that */, scl = () => so()?.scale(vols()[0]) || 1, rad = () => { const r = U.r[area()]; if (so()) return area() === "f" ? mix(0.07, 0.62, r) : area() === "h" ? mix(0.1, 0.8, r) : mix(0.12, 0.8, r); return area() === "f" ? mix(0.085, 0.42, r) : area() === "d" ? mix(0.12, 0.8, r) : mix(0.14, 0.85, r); };
  const vols = () => so() ? [/[fh]/.test(area()) ? "s" : "u"] : area() === "c" ? ["t", "b"] : [area()], CODE = { f: 7, h: 9, t: 7, b: 8, d: 10, s: 11, u: 12 };

  // ---- the panel ----
  const I = (d) => '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
  const TOOLS = [
    ["drag", "ลาก", I('<path d="M7 36c6 0 7-14 14-14 5 0 6 4 8 8 2 4 5 6 12 6"/><path d="M21 17V7M16 11l5-5 5 5" stroke="#ff8fb3"/>'), "ลากบนตัวละครเพื่อดึงผิวตามมือ"],
    ["puff", "พองออก", I('<path d="M6 36h7c2-12 20-12 22 0h7"/><path d="M24 19V8M14 22 8 14M34 22l6-8" stroke="#ff8fb3"/>'), "กดค้างหรือลากเพื่อให้นูนออก"],
    ["press", "กดเข้า", I('<path d="M6 22h7c2 14 20 14 22 0h7"/><path d="M24 7v17M18 19l6 6 6-6" stroke="#ff8fb3"/>'), "กดค้างหรือลากเพื่อให้ยุบเข้า"],
    ["soft", "เกลี่ย", I('<path d="M5 30l5-9 5 9 5-9 4 7" opacity=".55"/><path d="M24 28c5 4 12 2 19-3" stroke="#ff8fb3"/><path d="M5 39h38" opacity=".35"/>'), "ถูตรงที่ปั้นไว้เพื่อให้รอยเรียบขึ้น"],
    ["lock", "ล็อก", I('<rect x="12" y="22" width="24" height="18" rx="4" stroke="#7db4ff"/><path d="M17 22v-6a7 7 0 0 1 14 0v6" stroke="#7db4ff"/>'), "ระบายจุดที่ไม่อยากให้ขยับ จุดที่ล็อกเป็นสีฟ้า"],
    ["back", "คืนเฉพาะจุด", I('<path d="M12 24a13 13 0 1 0 4-9"/><path d="M15 7v9h9" stroke="#ff8fb3"/>'), "ถูเพื่อคืนรูปเดิมเฉพาะตรงนั้น"],
  ];
  const row = (k, s, l, h, c = "") => '<div class="row' + c + '" data-tab="knead" data-s="' + s + '" data-key="' + k + '"' + (l ? ' role="group" aria-label="' + l + '"' : "") + ">" + (l ? "<b>" + l + "</b>" : "") + h + "</div>";
  const bt = (a, l) => '<button data-kn="' + a + '">' + l + "</button>", rg = (id, l) => '<input type="range" id="' + id + '" min="0" max="1" step=".02" aria-label="' + l + '">';
  document.head.insertAdjacentHTML("beforeend", "<style>.knt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.knt .tile svg{display:block;width:100%;height:46px;padding:6px 0 0;box-sizing:border-box}@media(max-width:899px){.knt .tile svg{height:36px;padding-top:4px}}.row output{min-width:44px;text-align:right;font-variant-numeric:tabular-nums;font-size:13px}#knv{position:absolute;pointer-events:none;z-index:2}.knr{position:fixed;pointer-events:none;z-index:5;border:1.5px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #0008,inset 0 0 0 1px #0005;transform:translate(-50%,-50%)}.knr.m{opacity:.55;border-style:dashed}</style>");
  box.outerHTML = row("knT", "*", "เครื่องมือปั้น", '<div class="knt">' + TOOLS.map(([v, l, i]) => '<button class="tile" data-kn="tool" data-v="' + v + '">' + i + "<span>" + l + "</span></button>").join("") + "</div>", " g")
    + '<p class="row note" data-tab="knead" data-s="*" data-key="knN"></p>'
    + row("knK", "*", "แปรงล็อก", "<span>" + bt("lk", "ล็อก") + bt("un", "ปลดล็อก") + bt("unall", "ปลดทั้งหมด") + "</span>")
    + row("knS", "*", "ขนาดแปรง", rg("knSz", "ขนาดแปรง")) + row("knP", "*", "แรงกด", rg("knPr", "แรงกด")) + row("knA", "*", "ผลรวม", '<input type="range" id="knAm" min="0" max="100" step="1" aria-label="ผลรวม"><output id="knAo"></output>')
    + row("knM", "*", "ตัวช่วย", "<span>" + bt("mir", "ปั้นซ้ายขวาพร้อมกัน") + bt("auto", "ล็อกรอบตาและปาก") + bt("autod", "ล็อกมือและเท้า") + bt("sport", "ใส่ชุดกีฬาตอนปั้น") + bt("bare", "ซ่อนหน้าม้าและแว่น") + "</span>")
    + row("knU", "*", "", bt("undo", "ย้อน") + bt("redo", "ทำซ้ำ"), " act") + row("knR", "*", "", bt("peek", "ดูก่อนปั้น") + bt("zero", "คืนค่าเดิม"), " act")
    + row("knF", "f", "หน้าของฉัน", '<div class="grid" id="knfs"></div>', " g")
    + '<div class="row" data-tab="knead" data-s="f" data-key="knG"><b>ชื่อ</b><input type="text" id="knNm" maxlength="24" aria-label="ชื่อหน้า" autocomplete="off" spellcheck="false" enterkeyhint="done" style="flex:1;min-width:0;height:36px;border:1px solid #ffffff2e;border-radius:9px;background:var(--p2);color:var(--i);font:600 15px/1 Anuphan,sans-serif;padding:0 10px"></div>'
    + row("knH", "f", "", bt("fup", "บันทึกทับหน้านี้") + bt("fdel", "ลบหน้านี้"), " act");
  const body = Q("body_"), q = (k) => body.querySelector("[data-key=" + k + "]"), press = (e, on) => e.setAttribute("aria-pressed", !!on), dis = (e, on) => { e.disabled = !!on; e.style.opacity = on ? 0.4 : ""; };
  const live = (a) => { const s = S[KNA[a].k]; return !!s && s.split("~")[0] === knKey(a); }, used = () => vols().filter(live);
  const amt = () => { const u = used(); return u.length ? +S[KNA[u[0]].k].split("~")[1] : 100; };

  // ---- faces of mine (kept by index.html, in this browser and with the account): the face sliders together with what was shaped by hand ----
  let gone = null, sel = -1, selId = "";
  let FK = null; const keys = () => FK ??= [...new Set([...Object.keys(DEF).filter((k) => /^f\d+$|^m_/.test(k)), "w_hd", "msc", "bf", "kF", ...[...body.querySelectorAll(".row[data-tab=face] [data-k]")].map((e) => e.dataset.k)])].filter((k) => k in DEF && !/^m?fpre$/.test(k));
  const now = () => { const o = {}; for (const k of keys()) if (S[k] !== DEF[k]) o[k] = S[k]; return o; }, sex = () => X.isM() ? "m" : "f";
  const fput = () => { if (!X.store("doll-faces", JSON.stringify(KN.faces))) return false; X.acW("face", KN.faces); return true; };
  // the list changed from another device or tab
  KN.faced = () => { sel = KN.faces.findIndex((o) => o.id === selId); fbox(); KN.ui(); };
  const same = (o) => { const n = now(), a = Object.keys(n); return a.length === Object.keys(o.m).length && a.every((k) => o.m[k] === n[k]); };
  const fbox = () => {
    const tile = (a, i, img, name, raw) => { const b = document.createElement("button"), s = document.createElement("span"); b.className = "tile"; b.dataset.kn = a; b.dataset.i = i; if (img) { const m = new Image(); if (/^data:image\//.test(img)) m.src = img; m.alt = ""; b.append(m); } else { const e = document.createElement("em"); e.textContent = a === "fnew" ? "+" : "↺"; b.append(e); } if (raw) s.dataset.raw = 1; s.textContent = name; b.append(s); return b; };
    const L = KN.faces.map((o, i) => o.g === sex() ? tile("fuse", i, o.img, o.nm || trS("หน้าที่") + " " + (i + 1), !!o.nm) : null).filter(Boolean);
    if (gone) L.push(tile("fund", 0, "", "เอาหน้าที่ลบคืน"));
    const n = tile("fnew", 0, "", KN.faces.length >= 24 ? "เก็บครบ 24 หน้าแล้ว" : "บันทึกเป็นหน้าของฉัน"); n.disabled = KN.faces.length >= 24; Q("knfs").replaceChildren(n, ...L);
  };

  let tipK = "", fSex = "", arK = "";
  KN.ui = () => {
    shotV++; selId = KN.faces[sel]?.id || ""; if (S.tab !== "knead") return;
    if (arK !== area()) { arK = area(); ring(null); } const a = area(), u = used(), T_ = TOOLS.find((t) => t[0] === U.tool);
    body.querySelectorAll("[data-kn=tool]").forEach((b) => press(b, b.dataset.v === U.tool));
    q("knK").hidden = U.tool !== "lock"; press(q("knK").querySelector("[data-kn=lk]"), !U.un); press(q("knK").querySelector("[data-kn=un]"), U.un);
    const b = (k) => body.querySelector("[data-kn=" + k + "]");
    dis(b("unall"), !u.some((v) => KNVhas(v, "L"))); press(b("mir"), U.mir); const O = so(), own = (k) => !S[k] || +S[k].split("~")[2]; b("auto").hidden = O ? !/[fh]/.test(a) : a !== "f"; b("bare").hidden = O || a !== "f"; b("autod").hidden = O ? /[fh]/.test(a) : a !== "d"; b("sport").hidden = O || a !== "d"; press(b("autod"), own(O ? "kU" : "kD")); press(b("sport"), KN.sport); press(b("auto"), own(O ? "kS" : "kF")); press(b("bare"), KN.bare); press(b("peek"), KN.peek);
    dis(b("peek"), !u.length); dis(b("zero"), !u.length); const [hp, hl] = X.hist(); dis(b("undo"), hp < 1); dis(b("redo"), hp >= hl - 1);
    for (const [k, v] of [["knSz", U.r[a]], ["knPr", U.p], ["knAm", amt()]]) { const e = Q(k); if (document.activeElement !== e) e.value = v; } Q("knAo").textContent = amt() + "%"; Q("knAm").disabled = !u.length; q("knA").style.opacity = u.length ? "" : 0.45;
    const rest = vols().some((v) => S[KNA[v].k] && !live(v)), bare = !O && a === "h" && !knL("h").length;
    const tip = U.full ? "ปั้นเต็มที่แล้ว ย้อนหรือคืนบางจุดก่อน" : O && a === "c" && !u.length ? "ตัวกับชุดของคนนี้เป็นชิ้นเดียวกัน ปั้นแล้วขยับไปด้วยกัน" : bare ? "ตอนนี้ไม่มีผมให้ปั้น เลือกทรงผมก่อน" : rest ? (a === "h" ? "รอยปั้นของทรงก่อนพักไว้ ใส่ทรงนั้นอีกครั้งจะกลับมา ถ้าปั้นทรงนี้จะใช้แทน" : "รอยปั้นของชุดก่อนพักไว้ ใส่ชุดนั้นอีกครั้งจะกลับมา ถ้าปั้นชุดนี้จะใช้แทน") : T_[3];
    if (tip !== tipK) { tipK = tip; q("knN").textContent = trS(tip); }
    if (fSex !== sex()) { fSex = sex(); sel = -1; fbox(); }
    if (sel >= 0 && !KN.faces[sel]) sel = -1; q("knF").hidden = O || a !== "f"; q("knG").hidden = q("knH").hidden = O || a !== "f" || sel < 0; const n = Q("knNm"); if (document.activeElement !== n) n.value = KN.faces[sel]?.nm || ""; n.placeholder = trS("หน้าที่") + " " + (sel + 1);
    Q("knfs").querySelectorAll("[data-kn=fuse]").forEach((e) => press(e, +e.dataset.i === sel)); if (sel >= 0) dis(b("fup"), same(KN.faces[sel]));
    if (!O && a !== "f") knUse(a === "c" ? "t" : a), a === "c" && knUse("b"); KN.view = 1; wake();
  };
  const KNVhas = (a, k) => knV(a)[k].some((v) => v > 127);

  // ---- one picture of the figure with its resting place as the colour ----
  let shotV = 0, SH = null, RT = null; const half = T.DataUtils.fromHalfFloat, F16 = new Float32Array(65536); for (let i = 0; i < 65536; i++) F16[i] = half(i);
  const sig = () => X.cam_() + "|" + shotV + area();
  const shot = () => {
    const k = sig(); if (SH?.k === k) return SH; let b, W, H; const a = area(), O = so();
    if (!O && a === "f") [W, H] = X.fPick((w, h) => { b = new Uint16Array(w * h * 4); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(X.rt(), 0, 0, w, h, b); });
    else {
      const w = cv.clientWidth, h = cv.clientHeight, z = Math.min(1, 900 / Math.max(w, h)); W = Math.round(w * z); H = Math.round(h * z);
      if (!RT || RT.width !== W || RT.height !== H) { RT?.dispose(); RT = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType }); RT.isXRRenderTarget = true; RT.texture.colorSpace = T.SRGBColorSpace; }
      const bg = scene.background, hid = X.bg().filter((o) => o).map((o) => [o, o.visible]), bl = new Map(), vs = vols();
      if (O) { O.pick(CODE.s, CODE.u); for (const m of O.mats()) { bl.set(m, m.blending); m.blending = T.NoBlending; } } else for (const v of vs) { knUse(v); knU(v).pk.value = CODE[v]; for (const m of knL(v)) if (!bl.has(m.material)) { bl.set(m.material, m.material.blending); m.material.blending = T.NoBlending; } }
      hid.forEach(([o]) => o.visible = false); scene.background = null; b = new Uint16Array(W * H * 4);
      try { R.setRenderTarget(RT); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(RT, 0, 0, W, H, b); } finally { R.setRenderTarget(null); scene.background = bg; hid.forEach(([o, v]) => o.visible = v); if (O) O.pick(0, 0); else for (const v of vs) knU(v).pk.value = 0; bl.forEach((x, m) => m.blending = x); }
    }
    return SH = { k, b, W, H };
  };
  const px = (s, x, y) => { if (x < 0 || y < 0 || x >= s.W || y >= s.H) return null; const i = (y * s.W + x) * 4, c = F16[s.b[i + 3]], a = vols().find((v) => Math.abs(CODE[v] - c) < 0.04); if (!a) return null; const p = [F16[s.b[i]], F16[s.b[i + 1]] + 7, F16[s.b[i + 2]]]; return a === "f" && (p[1] < 6.68 || p[2] < -0.48) ? null : { a, p }; };
  const at = (cx, cy) => {
    const s = shot(), r = cv.getBoundingClientRect(), x = Math.floor((cx - r.left) / r.width * s.W), y = Math.floor((1 - (cy - r.top) / r.height) * s.H); let h = null, X0 = x, Y0 = y;
    for (const [a, b] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2], [4, 4], [-4, 4], [4, -4], [-4, -4]]) if ((h = px(s, x + a, y + b))) { X0 = x + a; Y0 = y + b; break; }
    if (!h) return null;
    // which way the surface looks there, over a few dots so that small folds do not matter
    const n = [0, 0, 0]; for (const e of [3, 6, 10]) { const A = [px(s, X0 + e, Y0), px(s, X0 - e, Y0), px(s, X0, Y0 + e), px(s, X0, Y0 - e)]; const g = (u, v) => { const a = u && u.a === h.a ? u.p : h.p, b = v && v.a === h.a ? v.p : h.p; return [0, 1, 2].map((i) => a[i] - b[i]); }, a = g(A[0], A[1]), b = g(A[2], A[3]), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...c); if (l > 1e-9) for (let i = 0; i < 3; i++) n[i] += c[i] / l; }
    const l = Math.hypot(...n); h.n = l > 0.3 ? n.map((v) => v / l) : null; return h;
  };
  // screen drag -> resting space: undo the turn of the bone that carries this place
  const HAND = (x, y) => Math.abs(x) > 1.3 ? ss(-0.1, 0.1, (Math.abs(x) - 1.7) * 0.46 - (y - 4.26) * 0.885) : 0;
  const SEG = [["ha", "fi"], ["hips", "spine"], ["spine", "chest"], ["chest", "neck"], ["ua", "fa"], ["fa", "ha"], ["ul", "ll"], ["ll", "ft"]];
  const bone = (a, p) => {
    const J = X.JP, sd = p[0] < 0 ? "R" : "L"; let b = "hips", m = 9, ax = p; for (const [k, e] of SEG) { const s = k.length === 2 ? sd : ""; if (a !== "d" && k === "ha" || a === "t" && s && k[0] !== "u" && k[0] !== "f" || a === "t" && /^ul|^ll/.test(k)) continue; if (a === "b" && !/^(hips|ul|ll)$/.test(k)) continue; const A = J[k + s], B = J[e + s], d = [0, 1, 2].map((i) => B[i] - A[i]), t = cl([0, 1, 2].reduce((v, i) => v + (p[i] - A[i]) * d[i], 0) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1), l = Math.hypot(...[0, 1, 2].map((i) => p[i] - A[i] - d[i] * t)) * (s && /^[ufh]a/.test(k) ? 1 : 0.7); if (l < m) { m = l; b = k + s; ax = A.slice(0, 3).map((v, i) => v + d[i] * t); } }
    return { b, ax };
  };
  const frameOf = (a, p) => so() ? so().turn(a, p) : a === "f" || a === "h" ? X.headG.matrixWorld : X.BO[bone(a, p).b].matrixWorld;
  // how much of the way in to the bone is left: a limb cannot be pressed flat or inside out
  const depth = (W, p) => { const { ax } = bone("d", p), r = p.map((v, i) => v - ax[i]), l = Math.hypot(...r); if (l < 0.02) return 0; const q = moved(W, p); return cl((r.reduce((s, v, i) => s + v * (q[i] - ax[i]), 0) / l / l - 0.5) / 0.2, 0, 1); };
  const toRest = (a, p, dx, dy) => { const F = frameOf(a, p), M = (F.isMatrix3 ? F : new T.Matrix3().setFromMatrix4(F)).invert(), e = cam.matrixWorld.elements, k = 1 / PV.u / scl(); return V(e[0] * dx + e[4] * dy, e[1] * dx + e[5] * dy, e[2] * dx + e[6] * dy).multiplyScalar(k).applyMatrix3(M).toArray(); };

  // cloth pressed inwards stops at the skin
  let SK = null; const skin = () => { if (SK) return SK; const c = 0.12, M = new Map(), PT = [], NN = []; const add = (g) => { const p = g?.attributes?.position, n = g?.attributes?.normal; if (!p || !n) return; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)], k = v.map((e) => Math.floor(e / c)).join(), l = M.get(k); PT.push(v); NN.push([n.getX(i), n.getY(i), n.getZ(i)]); l ? l.push(PT.length - 1) : M.set(k, [PT.length - 1]); } }; add(X.bodyMesh.geometry); add(X.legsG); return SK = { c, M, PT, NN }; };
  const gap = (p) => { const { c, M, PT, NN } = skin(), g = p.map((e) => Math.floor(e / c)); let b = -1, m = 9; for (let x = -2; x < 3; x++) for (let y = -2; y < 3; y++) for (let z = -2; z < 3; z++) { const l = M.get([g[0] + x, g[1] + y, g[2] + z].join()); if (l) for (const i of l) { const v = PT[i], d = (v[0] - p[0]) ** 2 + (v[1] - p[1]) ** 2 + (v[2] - p[2]) ** 2; if (d < m) { m = d; b = i; } } } if (b < 0) return 9; const v = PT[b], n = NN[b]; return (p[0] - v[0]) * n[0] + (p[1] - v[1]) * n[1] + (p[2] - v[2]) * n[2]; };

  // ---- the brush ----
  const free = (W, i, x, y, z) => { let k = 1 - W.L[i] / 255; if (/[su]/.test(W.a)) return W.auto && so() ? k * so().free(W.a, x, y, z) : k; if (W.a === "f" && W.auto && z > -0.1) k *= ss(1, 1.45, Math.hypot((Math.abs(x) - 0.297) / 0.225, (y - 7.45) / 0.150)) * ss(1, 1.5, Math.hypot(x / 0.185, (y - 7.045) / 0.095)); if (W.a === "d" && W.auto) k *= (1 - HAND(x, y)) * ss(0.35, 0.65, y); return k; };
  // places of the lattice under the brush, with how strongly each is held (w) and on the mirrored side (u)
  const under = (W, p, r, mir) => { const { o, n, d } = W, L = [], c = [p]; if (mir) c.push([-p[0], p[1], p[2]]); const seen = new Map(), R2 = r * r; c.forEach((q_, s) => { const a = q_.map((v, i) => Math.max(1, Math.ceil((v - r - o[i]) / d))), b = q_.map((v, i) => Math.min(n[i] - 2, Math.floor((v + r - o[i]) / d))); for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) for (let x = a[0]; x <= b[0]; x++) { const X_ = o[0] + x * d, Y_ = o[1] + y * d, Z_ = o[2] + z * d, t = ((X_ - q_[0]) ** 2 + (Y_ - q_[1]) ** 2 + (Z_ - q_[2]) ** 2) / R2; if (t >= 1) continue; const i = (z * n[1] + y) * n[0] + x, w = (1 - t) ** 2; let e = seen.get(i); if (!e) { e = [i, 0, 0, free(W, i, X_, Y_, Z_)]; seen.set(i, e); L.push(e); } e[1 + s] = w; } }); for (const e of L) { const s = e[1] + e[2]; if (s > 1) { e[1] /= s; e[2] /= s; } } return L; };
  const clampN = (W, j) => { const D = W.D, l = Math.hypot(D[j], D[j + 1], D[j + 2]), m = W.x; if (l > m) { const k = m / l; D[j] *= k; D[j + 1] *= k; D[j + 2] *= k; } };
  const moved = (W, p) => { const o = [0, 0, 0]; X.knAt(W, p[0], p[1], p[2], o); return [p[0] + o[0], p[1] + o[1], p[2] + o[2]]; };
  const fresh = (a) => { const W = knV(a), k = knKey(a); if (KN.peek) { KN.peek = 0; } if (W.key !== k) { const auto = W.auto; W.D.fill(0); W.L.fill(0); W.amt = 100; W.auto = auto; W.key = k; } if (W.amt < 100) { const z = W.amt / 100; for (let i = 0; i < W.D.length; i++) W.D[i] *= z; W.amt = 100; } return W; };
  const show = (W) => { W.any = 1; W.v = ++KN.ver; if (/[fsu]/.test(W.a)) { const p = st && (st.h?.p || st.p0), c = st && (U.tool === "drag" ? st.p0 : p), m = rad() + 2.2 * W.d; KN.near = c && ((x, y, z) => { const q = (y - c[1]) ** 2 + (z - c[2]) ** 2, d = Math.min(Math.abs(x - c[0]), Math.abs(x + c[0])); return q + d * d < m * m; }); try { so() ? so().knead(W.a, KN.near) : X.scUp(); } finally { KN.near = null; } } else { knUse(W.a); } };
  let st = null;
  const dab = (dt) => {
    const { W, h } = st, D = W.D, r = rad(), t = U.tool, k = U.p; if (!h || !h.n && /puff|press/.test(t)) return; const L = under(W, h.p, r, U.mir);
    if (t === "puff" || t === "press") {
      let g = r * (0.25 + 1.1 * k) * dt * (t === "press" ? -1 : 1); if (t === "press" && (W.a === "t" || W.a === "b")) g *= cl((gap(moved(W, h.p)) - 0.014) / 0.04, 0, 1); if (t === "press" && W.a === "d") g *= depth(W, h.p); if (!g) return; const n = h.n;
      for (const [i, a, b, f] of L) { const j = i * 3; D[j] += n[0] * g * f * (a - b); D[j + 1] += n[1] * g * f * (a + b); D[j + 2] += n[2] * g * f * (a + b); clampN(W, j); }
    } else if (t === "soft") {
      const N0 = W.n[0], N1 = N0 * W.n[1], c = 1 - Math.exp(-dt * (3 + 14 * k)), O = L.map(([i]) => { const j = i * 3, o = [0, 0, 0]; for (const e of [3, -3, N0 * 3, -N0 * 3, N1 * 3, -N1 * 3]) for (let m = 0; m < 3; m++) o[m] += D[j + e + m] / 6; return o; });
      L.forEach(([i, a, b, f], s) => { const j = i * 3, w = c * f * Math.min(1, (a + b) * 1.6); for (let m = 0; m < 3; m++) D[j + m] += (O[s][m] - D[j + m]) * w; });
    } else if (t === "back") { const c = 1 - Math.exp(-dt * (2 + 12 * k)); for (const [i, a, b, f] of L) { const j = i * 3, w = 1 - c * f * Math.min(1, (a + b) * 1.6); D[j] *= w; D[j + 1] *= w; D[j + 2] *= w; } }
    else if (t === "lock") { for (const [i, a, b] of L) { const w = Math.min(1, (a + b) * 2.2) * 255; W.L[i] = U.un ? Math.min(W.L[i], 255 - w) : Math.max(W.L[i], w); } st.dirty = 1; W.any = 1; paintLocks(); return; }
    st.dirty = 1; show(W);
  };
  const grab = () => { const { W, L, D0, d } = st, D = W.D, f0 = Math.min(1, 0.4 + 0.9 * U.p); let v = toRest(W.a, st.p0, d[0], d[1]).map((e) => e * f0);
    if ((W.a === "t" || W.a === "b") && st.n) { const s = v[0] * st.n[0] + v[1] * st.n[1] + v[2] * st.n[2], room = Math.max(0, st.room - 0.014); if (s < -room) v = v.map((e, i) => e - st.n[i] * (s + room)); }
    L.forEach(([i, a, b, f], s) => { const j = i * 3; D[j] = D0[s * 3] + v[0] * f * (a - b); D[j + 1] = D0[s * 3 + 1] + v[1] * f * (a + b); D[j + 2] = D0[s * 3 + 2] + v[2] * f * (a + b); clampN(W, j); }); st.dirty = 1; show(W); };
  const tick = (ms) => { if (!st) return; const dt = Math.min(0.05, (ms - st.t) / 1000 || 0.016); st.t = ms; if (U.tool === "drag") { if (st.mv) { st.mv = 0; grab(); } } else dab(dt); st.raf = requestAnimationFrame(tick); };
  const undoStroke = () => { const o = st; if (!o) return; st = KN.st = null; cancelAnimationFrame(o.raf); o.W.D.set(o.B); o.W.L.set(o.BL); o.W.str = "\0"; X.sculpt(); X.apply(); ring(null); return o; };
  cv.addEventListener("pointerdown", (e) => {
    if (st) { const o = undoStroke(); P.set(o.id, o.xy); return; }
    if (!X.knOn() || P.size || e.button > 0) return; X.hold(); const h = at(e.clientX, e.clientY); if (!h) return;
    e.stopImmediatePropagation(); e.preventDefault(); cv.setPointerCapture(e.pointerId); U.full = false; const pk = KN.peek, W = fresh(h.a);
    st = KN.st = { id: e.pointerId, xy: [e.clientX, e.clientY], o: [e.clientX, e.clientY], W, h, p0: h.p, n: h.n, d: [0, 0], t: performance.now(), B: W.D.slice(), BL: W.L.slice() };
    if (pk) { X.sculpt(); if (!/[fsu]/.test(W.a)) show(W); }
    if (U.tool === "drag") { st.L = under(W, h.p, rad(), U.mir); st.D0 = new Float32Array(st.L.length * 3); st.L.forEach(([i], s) => { for (let m = 0; m < 3; m++) st.D0[s * 3 + m] = W.D[i * 3 + m]; }); if (W.a === "t" || W.a === "b") st.room = gap(moved(W, h.p)); }
    ring(e); st.raf = requestAnimationFrame(tick);
  }, true);
  cv.addEventListener("pointermove", (e) => {
    if (!st) { if (X.knOn() && e.pointerType === "mouse" && !e.buttons) ring(e); else if (!X.knOn() || e.buttons) ring(null); return; } if (e.pointerId !== st.id) return; e.stopImmediatePropagation(); st.xy = [e.clientX, e.clientY];
    if (U.tool === "drag") { st.d = [e.clientX - st.o[0], st.o[1] - e.clientY]; st.mv = 1; } else st.h = hitHeld(e.clientX, e.clientY); ring(e);
  }, true);
  // while the brush is down the picture from the start of the stroke is used: the hand follows the shape it saw
  const hitHeld = (x, y) => { const h = at(x, y); return h && h.a === st.W.a ? h : null; };
  for (const x of ["pointerup", "pointercancel"]) cv.addEventListener(x, (e) => {
    if (!st || e.pointerId !== st.id) return; e.stopImmediatePropagation(); if (U.tool === "drag" && st.mv) grab(); const o = st, W = o.W; cancelAnimationFrame(o.raf);
    if (!o.dirty) { undoStroke(); return; } const s = knEnc(W); if (s.length > 118000) { undoStroke(); U.full = true; X.paintUI(); return; }
    st = KN.st = null; W.str = s; W.any = W.D.some((v) => v) ? 1 : 0; S[KNA[W.a].k] = s; S.pre = ""; X.apply(); X.save(); KN.ui(); if (e.pointerType !== "mouse") ring(null);
  }, true);
  cv.addEventListener("pointerleave", () => { if (!st) ring(null); });

  // ---- rings that show the size of the brush, and the blue of locked places ----
  const RG = [0, 1].map((i) => { const d = document.createElement("div"); d.className = "knr" + (i ? " m" : ""); d.hidden = true; document.body.append(d); return d; }), OV = document.createElement("canvas"); OV.id = "knv"; OV.hidden = true; cv.after(OV);
  const ring = (e) => { if (!e || !X.knOn()) { RG[0].hidden = RG[1].hidden = true; return; } const w = Math.max(10, rad() * 2 * PV.u * 0.8 * scl()), put = (d, x, y) => { d.hidden = false; d.style.left = x + "px"; d.style.top = y + "px"; d.style.width = d.style.height = w + "px"; }; put(RG[0], e.clientX, e.clientY); RG[0].style.borderColor = U.tool === "lock" ? "#7db4ff" : "#fff"; RG[1].style.borderColor = RG[0].style.borderColor;
    RG[1].hidden = true; if (!U.mir || !SH || (SH.k !== sig() && !st)) return; const h = st ? st.h || { a: st.W.a, p: st.p0 } : at(e.clientX, e.clientY); if (!h || Math.abs(h.p[0]) < 0.03) return; const s = SH; let b = null, m = 0.004; const Z = Math.max(2, Math.round(s.W / 220)); for (let y = 0; y < s.H; y += Z) for (let x = 0; x < s.W; x += Z) { const i = (y * s.W + x) * 4; if (Math.abs(F16[s.b[i + 3]] - CODE[h.a]) > 0.04) continue; const d = (F16[s.b[i]] + h.p[0]) ** 2 + (F16[s.b[i + 1]] + 7 - h.p[1]) ** 2 + (F16[s.b[i + 2]] - h.p[2]) ** 2; if (d < m) { m = d; b = [x, y]; } }
    if (b) { const r = cv.getBoundingClientRect(); put(RG[1], r.left + b[0] / s.W * r.width, r.top + (1 - b[1] / s.H) * r.height); } };
  KN.cur = () => { if (cv.dataset.cur !== "kn") { cv.dataset.cur = "kn"; cv.style.cursor = "crosshair"; } };
  const paintLocks = () => { const vs = vols(), own = vs.some((v) => KNVhas(v, "L") && (knV(v).key === knKey(v))); if (!X.knOn() || !(U.tool === "lock" || own) || KN.peek) { OV.hidden = true; return; }
    const s = shot(), Z = 2, w = Math.floor(s.W / Z), h = Math.floor(s.H / Z); if (OV.width !== w || OV.height !== h) { OV.width = w; OV.height = h; } OV.style.left = cv.offsetLeft + "px"; OV.style.top = cv.offsetTop + "px"; OV.style.width = cv.clientWidth + "px"; OV.style.height = cv.clientHeight + "px"; const c = OV.getContext("2d"), m = c.createImageData(w, h), d = m.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const g = px(s, x * Z, y * Z); if (!g) continue; const W = knV(g.a); let l = 0; if (W.key === knKey(g.a)) { const u = g.p.map((v, i) => (v - W.o[i]) / W.d), f = u.map(Math.floor); if (f.every((v, i) => v >= 0 && v < W.n[i] - 1)) for (let e = 0; e < 8; e++) { const o = [e & 1, e >> 1 & 1, e >> 2]; l += W.L[((f[2] + o[2]) * W.n[1] + f[1] + o[1]) * W.n[0] + f[0] + o[0]] / 255 * o.reduce((a, v, i) => a * (v ? u[i] - f[i] : 1 - u[i] + f[i]), 1); } } if (/[fdsu]/.test(g.a) && W.auto && U.tool === "lock") { const n = W.L; l = Math.max(l, 1 - free({ ...W, L: [0] }, 0, ...g.p)); } if (l > 0.03) { const i = ((h - 1 - y) * w + x) * 4; d[i] = 70; d[i + 1] = 140; d[i + 2] = 255; d[i + 3] = l * 120; } }
    c.putImageData(m, 0, 0); OV.hidden = false; };
  let run = 0, lk = "", calm = 0; const wake = () => { if (run) return; run = 1; const f = () => { if (!X.knOn()) { run = 0; KN.view = 0; OV.hidden = true; ring(null); lk = ""; KN.bare = false; if (KN.peek) { KN.peek = 0; X.apply(); } return; } if (!st) { const k = sig() + U.tool; if (k !== lk) { lk = k; calm = 0; OV.hidden = true; } else if (++calm === 6) paintLocks(); } requestAnimationFrame(f); }; requestAnimationFrame(f); };

  // ---- buttons and sliders ----
  Q("knSz").addEventListener("input", (e) => { U.r[area()] = +e.target.value; keep(); const r = cv.getBoundingClientRect(); ring({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); clearTimeout(U.h); U.h = setTimeout(() => ring(null), 900); });
  Q("knPr").addEventListener("input", (e) => { U.p = Math.max(0.05, +e.target.value); keep(); });
  Q("knAm").addEventListener("input", (e) => { KN.peek = 0; for (const a of used()) { const k = KNA[a].k, s = S[k].split("~"); s[1] = Math.round(+e.target.value); S[k] = s.join("~"); } S.pre = ""; X.apply(); X.save(false); });
  const setPart = (a, i, v) => { const k = KNA[a].k, s = S[k] ? S[k].split("~") : [knKey(a), 100, 1, "0", "", ""]; s[i] = v; S[k] = !s[4] && !s[5] && +s[2] ? "" : s.join("~"); };
  const done = () => { S.pre = ""; X.apply(); X.save(); KN.ui(); };
  body.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-kn]"); if (!b) return; e.stopPropagation(); const a = b.dataset.kn, i = +b.dataset.i, re = () => { KN.ui(); lk = ""; };
    if (a === "tool") { U.tool = b.dataset.v; re(); } else if (a === "lk" || a === "un") { U.un = a === "un"; re(); } else if (a === "mir") { U.mir = !U.mir; keep(); re(); }
    else if (a === "unall") { for (const v of used()) setPart(v, 5, ""); done(); } else if (a === "auto" || a === "autod") { const v = so() ? (a === "auto" ? "s" : "u") : a === "auto" ? "f" : "d", s = S[KNA[v].k]; setPart(v, 2, s && !+s.split("~")[2] ? 1 : 0); done(); } else if (a === "sport") { KN.sport = !KN.sport; keep(); X.paintUI(); re(); } else if (a === "bare") { KN.bare = !KN.bare; X.apply(); }
    else if (a === "peek") { KN.peek = KN.peek ? 0 : 1; X.apply(); } else if (a === "zero") { KN.peek = 0; for (const v of used()) S[KNA[v].k] = ""; done(); } else if (a === "undo") X.step(-1); else if (a === "redo") X.step(1);
    else if (a === "fnew") { if (KN.faces.length >= 24) return; KN.peek = 0; KN.faces.push({ id: X.acId(), g: sex(), m: now(), img: X.snapPic(3, -0.05) }); if (!fput()) { KN.faces.pop(); return; } gone = null; sel = KN.faces.length - 1; fbox(); re(); }
    else if (a === "fuse") { const o = KN.faces[i]; if (!o) return; sel = i; KN.peek = 0; for (const k of keys()) { const v = o.m[k] ?? DEF[k]; S[k] = X.valid(k, v) ? v : DEF[k]; } S.fpre = ""; done(); }
    else if (a === "fup") { const o = KN.faces[sel]; if (o) { o.m = now(); o.img = X.snapPic(3, -0.05); fput(); fbox(); re(); } } else if (a === "fdel") { if (KN.faces[sel]) { gone = [sel, KN.faces.splice(sel, 1)[0]]; sel = -1; fput(); fbox(); re(); } } else if (a === "fund") { if (gone) { KN.faces.splice(gone[0], 0, gone[1]); sel = gone[0]; gone = null; fput(); fbox(); re(); } }
  });
  { const n = Q("knNm"); n.addEventListener("input", (e) => { e.stopPropagation(); const o = KN.faces[sel]; if (!o) return; o.nm = n.value.slice(0, 24); fput(); const s = Q("knfs").querySelector('[data-kn=fuse][data-i="' + sel + '"] span'); if (s) { s.dataset.raw = 1; s.textContent = o.nm || trS("หน้าที่") + " " + (sel + 1); } }); n.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") n.blur(); }); n.addEventListener("change", (e) => e.stopPropagation()); }
  fSex = sex(); fbox(); KN.dev = { U, at, shot, under, rad, gap, skin }; X.paintUI();
};
