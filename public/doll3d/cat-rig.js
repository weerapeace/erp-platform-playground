/* The cat's bones: poses, walking and running. Used by cat.js (only once the cat does more than sit) and by the builder C:/erp-local/doll-cat/build-rig.js.
   A pose is a row of 57 numbers that can be mixed: pelvis xyz+turns, chest xyz+turns, head xyz+turns, 4 feet (xyz, pitch, yaw, knee outwards) in the order
   front +x, front -x, back +x, back -x, then 5 points of the tail. solve() turns it into 21 bones (rows of 3x4). Same units as cat.js, ground = 0, nose to +z. */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.CATRIG = m })(typeof self === 'undefined' ? this : self, () => {
'use strict';
const H = Math.hypot, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = H(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] };
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x) };
// turns: first roll (z), then pitch (x), then yaw (y); pitch > 0 = nose down
const rot = (px, yw, rl) => { const a = Math.cos(px), b = Math.sin(px), c = Math.cos(yw), d = Math.sin(yw), e = Math.cos(rl), f = Math.sin(rl); return [c * e + d * b * f, -c * f + d * b * e, d * a, a * f, a * e, -b, -d * e + c * b * f, d * f + c * b * e, c * a] };
const aff = (R, p, o) => [R[0], R[1], R[2], p[0] - R[0] * o[0] - R[1] * o[1] - R[2] * o[2], R[3], R[4], R[5], p[1] - R[3] * o[0] - R[4] * o[1] - R[5] * o[2], R[6], R[7], R[8], p[2] - R[6] * o[0] - R[7] * o[1] - R[8] * o[2]];
const ap = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3], M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7], M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]], dr = (M, p) => [M[0] * p[0] + M[1] * p[1] + M[2] * p[2], M[4] * p[0] + M[5] * p[1] + M[6] * p[2], M[8] * p[0] + M[9] * p[1] + M[10] * p[2]];
const inv = M => { const [a, b, c, x, d, e, f, y, g, h, i, z] = M, D = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g), R = [(e * i - f * h) / D, (c * h - b * i) / D, (b * f - c * e) / D, (f * g - d * i) / D, (a * i - c * g) / D, (c * d - a * f) / D, (d * h - e * g) / D, (b * g - a * h) / D, (a * e - b * d) / D]; return [R[0], R[1], R[2], -(R[0] * x + R[1] * y + R[2] * z), R[3], R[4], R[5], -(R[3] * x + R[4] * y + R[5] * z), R[6], R[7], R[8], -(R[6] * x + R[7] * y + R[8] * z)] };
// rest = standing
const PV = [0, 5.30, .15], PE = [0, 2.72, -1.9], CH = [0, 2.95, .75], HD = [0, 4.15, 1.75], s2 = [1, -1],
  FR = s => ({ a: [.62 * s, 2.62, .95], b: [.60 * s, 1.58, .62], c: [.57 * s, .60, .82], d: [.56 * s, .34, 1.05] }), HI = s => ({ a: [.70 * s, 2.62, -1.95], b: [.82 * s, 1.68, -1.42], c: [.74 * s, .88, -2.28], d: [.72 * s, .34, -1.74] }),
  LEG = [FR(1), FR(-1), HI(1), HI(-1)], TR = [[0, 3.10, -2.92], [0, 3.12, -3.75], [0, 3.55, -4.45], [0, 4.25, -4.85], [0, 5.00, -4.88], [0, 5.68, -4.60]];
const frame = (a, b, pole) => { const Y = nrm(sub(b, a)); let X = cross(Y, pole); if (H(...X) < 1e-4) X = cross(Y, [0, 0, 1]); X = nrm(X); const Z = cross(X, Y); return [X, Y, Z] };
// bone that carries the piece a0-b0 to a-b
const seg = (a0, b0, p0, a, b, p) => { const F = frame(a0, b0, p0), G = frame(a, b, p), s = H(...sub(b, a)) / H(...sub(b0, a0)), R = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) R.push(G[0][i] * F[0][j] + s * G[1][i] * F[1][j] + G[2][i] * F[2][j]); return aff(R, a, a0) };
const FWD = [0, 0, 1], BCK = [0, 0, -1];
const solve = q => { const B = [], v3 = i => [q[i], q[i + 1], q[i + 2]], pe = aff(rot(q[3], q[4], q[5]), v3(0), PE), ch = aff(rot(q[9], q[10], q[11]), v3(6), CH), hd = aff(rot(q[15], q[16], q[17]), v3(12), PV); B[0] = pe; B[1] = ch;
  const j = { pe: v3(0), ch: v3(6) }; { const n0 = [0, 3.35, .95], n1 = [0, 5.75, .25], r1 = add(n1, sub(HD, PV)); B[2] = seg(n0, r1, FWD, ap(ch, n0), ap(hd, n1), nrm(add(dr(ch, FWD), dr(hd, FWD)))) } B[3] = hd;
  for (let i = 0; i < 4; i++) { const L = LEG[i], o = 18 + i * 6, back = i > 1, Mb = back ? pe : ch, a = ap(Mb, L.a), c = v3(o), l1 = H(...sub(L.b, L.a)), l2 = H(...sub(L.c, L.b)); let d = sub(c, a), D = H(...d) || 1e-3; const u = nrm(d), k = Math.max(1, D / (l1 + l2) / .998), L1 = l1 * k, L2 = l2 * k, D2 = Math.max(D, Math.abs(L1 - L2) + .02), x = cl((L1 * L1 - L2 * L2 + D2 * D2) / (2 * D2), -L1, L1), h = Math.sqrt(Math.max(0, L1 * L1 - x * x));
    const sd = i % 2 ? -1 : 1; let p = add(dr(Mb, back ? FWD : BCK), [sd, 0, 0], q[o + 5]); p = nrm(add(p, u, -dot(p, u))); const b = add(add(a, u, x), p, h), p0 = (() => { const u0 = nrm(sub(L.c, L.a)), e = sub(L.b, L.a); return nrm(add(e, u0, -dot(e, u0))) })();
    B[4 + i * 3] = seg(L.a, L.b, p0, a, b, p); B[5 + i * 3] = seg(L.b, L.c, p0, b, c, p); B[6 + i * 3] = aff(rot(q[o + 3], q[o + 4], 0), c, L.c) }
  const t = [ap(pe, TR[0])]; for (let i = 0; i < 5; i++) t.push(v3(42 + i * 3)); for (let i = 0; i < 5; i++) { const up0 = [1, 0, 0], g = sub(t[i + 1], t[i]); let p = [1, 0, 0]; if (Math.abs(g[0]) > .8 * H(...g)) p = [0, 0, -Math.sign(g[0]) || 1]; else p = nrm([1, 0, -g[0] / (Math.abs(g[2]) > .05 ? g[2] : .05 * (Math.sign(g[2]) || -1)) * .5]); B[16 + i] = seg(TR[i], TR[i + 1], up0, t[i], t[i + 1], p) }
  B.tail = t; B.j = j; return B };
// ---- poses ----
const pose = (pe, ch, hd, f, tl) => Float32Array.from([...pe, ...ch, ...hd, ...f.flat(), ...tl.flat()]);
const ft = (x, y, z, p = 0, yw = 0, o = 0) => [[x, y, z, p, yw, o], [-x, y, z, p, -yw, o]], STF = ft(.57, .60, .82), STH = ft(.74, .88, -2.28, 0, 0, .12);
const sitT = [[1.0, .50, -2.03], [1.95, .40, -1.66], [2.75, .55, -1.07], [3.42, 1.05, -.68], [3.85, 1.55, -.55]];
const sit = [[0, 1.62, -.82, -1.0, 0, 0], [0, 3.30, .04, -.78, 0, 0], [...PV, 0, 0, 0]], sitH = ft(1.40, .40, .12, -.74, .02, .9), sitF = ft(.48, .62, 1.14);
const POSE = {
  stand: pose([...PE, 0, 0, 0], [...CH, 0, 0, 0], [...HD, 0, 0, 0], [...STF, ...STH], TR.slice(1)),
  sit: pose(...sit, [...sitF, ...sitH], sitT),
  lick: pose(...sit.slice(0, 2), [0, 5.12, .40, .42, .10, .05], [[.38, 3.95, 2.35, -1.5, -.2, .5], sitF[1], ...sitH], sitT),
  paw: pose(...sit.slice(0, 2), [0, 5.30, .15, -.05, .05, -.08], [[.95, 4.15, 2.05, -1.95, .1, .6], sitF[1], ...sitH], sitT),
  loaf: pose([0, 1.30, -1.55, -.04, 0, 0], [0, 1.48, .62, -.08, 0, 0], [0, 2.75, 1.45, 0, 0, 0], [...ft(.50, .40, 1.62, -.25, -.1, .55), ...ft(1.08, .42, -1.75, -.72, .1, .8)], [[.75, .42, -3.0], [1.75, .36, -2.75], [2.35, .34, -1.95], [2.50, .34, -1.05], [2.30, .36, -.25]]),
  curl: pose([1.15, 1.16, -.55, 0, -1.9, .18], [-1.05, 1.22, -.20, 0, -.75, -.12], [-.10, .98, .85, .10, .10, .16], [[-.75, .36, 1.75, -.3, .5, .2], [-1.75, .36, 1.35, -.3, .5, .2], [1.55, .40, .95, -.6, -1.2, .2], [1.95, .40, .35, -.6, -1.2, .2]], [[2.65, .46, -.35], [2.85, .38, .55], [2.45, .36, 1.45], [1.75, .36, 2.10], [.95, .36, 2.45]]),
  stretch: pose([0, 2.95, -1.75, .30, 0, 0], [0, 1.72, .85, .34, 0, 0], [0, 2.75, 1.85, -.12, 0, 0], [...ft(.66, .42, 2.62, -.25, 0, .4), ...ft(.78, .88, -2.35, 0, 0, .1)], [[0, 4.05, -3.45], [0, 4.85, -3.75], [0, 5.65, -3.70], [0, 6.35, -3.35], [0, 6.85, -2.85]]),
  crouch: pose([0, 1.85, -1.85, 0, 0, 0], [0, 1.80, .55, .05, 0, 0], [0, 3.05, 1.60, -.05, 0, 0], [...ft(.60, .58, .85, 0, 0, .25), ...ft(.84, .66, -1.95, -.30, 0, .35)], [[0, 1.75, -3.75], [0, 1.45, -4.55], [0, 1.55, -5.3], [0, 1.95, -5.9], [0, 2.45, -6.3]]),
  air: pose([0, 2.80, -1.9, .12, 0, 0], [0, 3.10, .75, -.18, 0, 0], [0, 4.35, 1.75, -.10, 0, 0], [...ft(.60, 1.45, 2.05, .35, 0, .1), ...ft(.78, 1.10, -3.30, .85, 0, .1)], [[0, 3.05, -3.75], [0, 3.15, -4.6], [0, 3.55, -5.35], [0, 4.15, -5.85], [0, 4.85, -6.1]]),
};
const lerp = (a, b, t, o) => { o ??= new Float32Array(57); for (let i = 0; i < 57; i++) o[i] = a[i] + (b[i] - a[i]) * t; return o };
/* One step of walking (r = 0) up to running (r = 1). ph = phase 0..1, k = how much of it shows, turn = bend into the curve.
   A foot on the ground goes backwards exactly as fast as the body goes forward: one round covers SPAN(r) units, so nothing slides. */
const DU = r => mix(.64, .40, r), ST = r => mix(1.55, 2.5, r), SPAN = r => ST(r) / DU(r), PH = [[.25, .55], [.75, .67], [0, 0], [.5, .12]];
const gait = (ph, r, k, turn, o) => { o.set(POSE.stand); const W = 2 * Math.PI, du = DU(r), st = ST(r) * k, p2 = ph * W, by = -mix(.10, .42, r) * k + mix(.05, .24, r) * k * Math.cos(mix(2, 1, ss(.3, .7, r)) * p2 + mix(.4, 2.2, r)), fl = r * k * Math.sin(p2 + .3);
  o[1] += by + .18 * fl; o[7] += by * .9 - .18 * fl; o[3] += -.16 * fl; o[9] += .14 * fl; o[2] += .18 * fl; o[8] -= .06 * fl; o[5] = .05 * k * (1 - r) * Math.sin(p2); o[11] = -.05 * k * (1 - r) * Math.sin(p2); o[4] = -turn * .30 + .05 * k * (1 - r) * Math.sin(p2); o[10] = turn * .25 - .04 * k * (1 - r) * Math.sin(p2);
  o[6] += turn * .20; o[0] += turn * .18; o[12] += turn * .55; o[13] += by * .75 - .10 * fl - r * k * .30; o[14] += .22 * r * k; o[15] = .05 * k * Math.sin(p2 * 2 + 1) * (1 - r) + .05 * r * k; o[16] = turn * .40;
  for (let i = 0; i < 4; i++) { const b = 18 + i * 6, bk = i > 1, u = ((ph + mix(PH[i][0], PH[i][1], ss(.25, .75, r))) % 1 + 1) % 1; let z, y = 0, p = 0; if (u < du) { const a = u / du; z = .5 - a; p = bk ? .55 * ss(.62, 1, a) : .45 * ss(.72, 1, a); y = bk ? .12 * ss(.62, 1, a) : .08 * ss(.72, 1, a) } else { const a = (u - du) / (1 - du), e = a * a * (3 - 2 * a); z = -.5 + e; y = Math.sin(Math.PI * Math.pow(a, .8)) * mix(.26, .62, r) ; p = (bk ? .75 : 1.05) * Math.sin(Math.PI * Math.pow(a, .7)) + (bk ? .55 : .45) * (1 - ss(0, .5, a)) - .22 * ss(.6, .95, a) * (1 - ss(.95, 1, a)) }
    // the heel lifts round the tip of the toes, the tip stays where it is
    // s = how much of the lift is used: less where the leg would fold into the body
    const b0 = o.slice(b, b + 4), put = s => { const Y = bk ? .88 : .60, Zt = bk ? 1.04 : .73, q = p * k * s, up = Math.max(0, Y * Math.cos(q) + Zt * Math.sin(q) - Y), fw = Zt - Zt * Math.cos(q) + Y * Math.sin(q), gr = u < du ? 1 : 1 - ss(0, .45, (u - du) / (1 - du));
    if (u < du) y = 0; o[b + 2] = b0[2] + z * st + (bk ? .12 : .05) * k + fw * gr; o[b + 1] = b0[1] + y * k * s + up; o[b + 3] = b0[3] + q; o[b] = b0[0] * mix(1, .80, k); const B = solve(o); return H(...sub(ap(B[4 + i * 3], LEG[i].a), ap(B[6 + i * 3], LEG[i].c))) };
    const min = bk ? 1.15 : .9; if (put(1) < min) { let lo = .25, hi = 1; for (let n = 0; n < 6; n++) { const m = (lo + hi) / 2; if (put(m) < min) hi = m; else lo = m } put(lo) } }
  const sw = Math.sin(p2) * .22 * k; for (let i = 0; i < 5; i++) { const a = (i + 1) / 5, b = 42 + i * 3; o[b] += (sw * a * 1.5 * (1 - .6 * r) - turn * .9 * a * a); o[b + 1] += by + r * k * (-.25 - 1.5 * a * a) + .25 * r * Math.sin(p2 - a * 3) * a; o[b + 2] += -r * k * 1.3 * a * a } return o };
return { PV, PE, CH, HD, LEG, TR, solve, POSE, lerp, gait, SPAN, ap, dr, inv, aff, rot, seg, sub, add, dot, cross, nrm, mix, cl, ss, H };
});
