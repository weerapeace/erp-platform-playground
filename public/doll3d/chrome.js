/* Chrome thorns (tab extras > thorns): curved vines of liquid metal round the arms, over the shoulders and floating about her. Our own shapes, made here from curves.
   Loaded by index.html the first time they are worn; K = what this file needs of the page. Lengths are doll units: x to her left, y up, z front.
   S.chr style | S.chrC colour | S.chrM how lively | S.chrS size of the thorns */
window.DOLLCH = K => {
'use strict';
const { T, S, V, BN, BO, skel, girl, soft, wao, isM, still, COL } = K, PI = Math.PI, G = new T.Group(); G.userData.tp = 'chr'; girl.add(G);
const uB = { value: new T.Color() }, uD = { value: new T.Color() }, uT = { value: 0 }, uA = { value: 1 };
// polished metal: a bright studio mirrored in it, dark horizon, thin hot lines
const BODY = `vec3 H=normalize(E+uLw),Rf=reflect(-E,N);float v=Rf.y+.22*sin(Rf.x*3.1+vP.y*1.7),
 a=smoothstep(-.78,-.40,v)*(1.-smoothstep(-.26,-.14,v)),b=smoothstep(.04,.20,v),k=smoothstep(.50,.58,v)*(1.-smoothstep(.70,.80,v)),f=pow(1.-abs(dot(N,E)),3.);
 vec3 c=mix(uD,uB,clamp(b*.97+a*.62,0.,1.));c=mix(c,uD*1.6,k*.42);c+=uB*f*.35;outgoingLight=c+(uB*.4+.6)*(.95*pow(max(dot(N,H),0.),70.)+.16*pow(max(dot(N,H),0.),9.));`;
const mat = soft({ hair: 0, free: 1 }, { uB, uD }, BODY), o0 = mat.onBeforeCompile;
// nothing metal inside the hips or the skirt: a point that would be there bends round them. uH = from the scene to her hips at rest
const uH = { value: new T.Matrix4() }, OUT = `{mat4 hm=uChH*modelMatrix;vec3 h=(hm*vec4(transformed,1.)).xyz;float w=smoothstep(2.9,3.3,h.y)*(1.-smoothstep(4.95,5.25,h.y));if(w>0.){vec2 c=vec2(0.,.02),R=mix(vec2(.86,.74),vec2(.44,.38),smoothstep(4.25,5.0,h.y)),q=(h.xz-c)/R;float r=max(length(q),.2),k=pow(pow(r,7.)+1.,1./7.)/r;transformed+=inverse(mat3(hm))*vec3((h.xz-c)*(k-1.)*w,0.).xzy;}}\n`;
mat.onBeforeCompile = (s, r) => { o0.call(mat, s, r); s.uniforms.uChT = uT; s.uniforms.uChA = uA; s.uniforms.uChH = uH; s.vertexShader = 'uniform float uChT,uChA;uniform mat4 uChH;attribute vec4 aW;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed+=aW.xyz*uChA*sin(uChT*1.7+aW.w);' + OUT) };

// ---- shapes ----
const add = (g, a) => { g.push(a) }, up = (t, x) => { const n = Math.abs(t.y) < .9 ? V(0, 1, 0) : V(1, 0, 0); return x.copy(n.addScaledVector(t, -n.dot(t))).normalize() };
// a tapered, slightly flat tube through the points P (Vector3), half thickness r(u), sw(u) = how far it waves
const horn = (O, P, r, ns, fl, sw, ph) => {
  const n = P.length, base = O.p.length / 3; let e = null; const t = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    t.copy(P[Math.min(n - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize(); if (!e) e = up(t, V(0, 0, 0)); else e.addScaledVector(t, -e.dot(t)).normalize(); const b = t.clone().cross(e), u = i / (n - 1), q = r(u), a = sw(u);
    for (let j = 0; j < ns; j++) { const w = j / ns * 2 * PI, c = Math.cos(w), s = Math.sin(w) * fl, p = P[i].clone().addScaledVector(e, c * q).addScaledVector(b, s * q), m = e.clone().multiplyScalar(c * fl).addScaledVector(b, s / fl).normalize(); O.p.push(p.x, p.y, p.z); O.n.push(m.x, m.y, m.z); O.w.push(e.x * a, e.y * a + a * .4, e.z * a, ph + u * 3.2) }
    if (i) for (let j = 0; j < ns; j++) { const A = base + (i - 1) * ns + j, B = base + (i - 1) * ns + (j + 1) % ns; O.i.push(A, B, A + ns, B, B + ns, A + ns) }
  }
};
// a vine: points -> smooth line, thorns leaning back along it; o.r thickness, o.th number of thorns, o.w waving, o.root = 1 when its start is held
const vine = (O, pts, o) => {
  const c = new T.CatmullRomCurve3(pts, false, 'centripetal'), L = c.getLength(), n = Math.max(12, Math.round(L * 20)), P = c.getSpacedPoints(n), R = o.r || .034, ph = o.ph || 0, w = o.w ?? .03, sw = u => w * (o.root ? u * u : Math.abs(u - .5) * 2 * .6 + .2);
  const th = [], m = o.th ?? Math.round(L * 1.75); for (let i = 0; i < m; i++) th.push([(i + .62 + .22 * Math.sin(i * 2.4 + ph)) / (m + .25), i % 2 ? 1 : -1, .75 + .45 * Math.abs(Math.sin(i * 1.7 + ph))]);
  const rad = u => { let k = Math.pow(Math.max(0, Math.sin(PI * Math.min(1, Math.max(0, o.root ? .16 + u * .84 : u)))), 1.0); for (const [q, , z] of th) k *= 1 + .95 * z * Math.exp(-(((u - q) * L / .055) ** 2)); return R * .74 * k + .0015 };
  horn(O, P, rad, 9, .72, sw, ph);
  const T0 = V(0, 0, 0); for (const [q, s, z] of th) { if (q > .95 || q < .04) continue; const p = c.getPointAt(q); c.getTangentAt(q, T0); const e = up(T0, V(0, 0, 0)), b = T0.clone().cross(e), a = q * 9 + ph, d = e.multiplyScalar(Math.cos(a) * s).addScaledVector(b, Math.sin(a) * s), l = R * (2.3 + 1.3 * z) * (S.chrS > 0 ? 1 + S.chrS * .9 : 1 + S.chrS * .5), Q = []; for (let i = 0; i < 6; i++) { const v = i / 5; Q.push(p.clone().addScaledVector(d, l * v * (1 - .18 * v)).addScaledVector(T0, l * (.10 * v + 1.02 * v * v) - R * .8)) } const r0 = rad(q) * .80, k = O.p.length / 3; horn(O, Q, v => r0 * Math.pow(1 - v, 1.25) + .0008, 6, .8, () => 0, ph); const W = sw(q), f = ph + q * 3.2; for (let i = k; i < O.p.length / 3; i++) { const e2 = up(T0, V(0, 0, 0)); O.w[i * 4] = e2.x * W; O.w[i * 4 + 1] = e2.y * W + W * .4; O.w[i * 4 + 2] = e2.z * W; O.w[i * 4 + 3] = f } }
};
// a loose blade, both ends sharp, thorn in the middle; about its own centre
const blade = (O, l, bend, o) => { const P = []; for (let i = 0; i <= 4; i++) { const u = i / 4 - .5; P.push(V(bend * (1 - 4 * u * u) - bend * .5, u * l, .06 * l * Math.sin(u * 6))) } vine(O, P, o) };
const mesh = f => { const O = { p: [], n: [], w: [], i: [] }; f(O); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(O.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(O.n, 3)); g.setAttribute('aW', new T.Float32BufferAttribute(O.w, 4)); g.setIndex(O.i); wao(g); const m = new T.Mesh(g, mat); m.castShadow = true; m.frustumCulled = false; return m };

// ---- what is worn where ----
const J = { ua: [.48, 6.20, 0], fa: [1.14, 5.33, 0], ha: [1.70, 4.26, .01] };
// round a limb: from joint a to b (k0..k1 along it), a0 start angle, tn turns, r radius by u
const coil = (a, b, k0, k1, a0, tn, r, n = 13) => { const A = V(...J[a]), D = V(...J[b]).sub(A), d = D.clone().normalize(), e = V(-d.y, d.x, 0).normalize(), z = V(0, 0, 1), P = []; for (let i = 0; i < n; i++) { const u = i / (n - 1), w = a0 + tn * 2 * PI * u, q = r(u); P.push(A.clone().addScaledVector(D, k0 + (k1 - k0) * u).addScaledVector(e, Math.cos(w) * q * (Math.cos(w) < 0 ? .62 : 1.08)).addScaledVector(z, Math.sin(w) * q)) } return P };
const tip = u => Math.pow(Math.abs(u * 2 - 1), 3.4), p3 = L => L.map(p => V(...p)), parts = [], flip = (P, s) => s > 0 ? P : P.map(p => V(-p.x, p.y, p.z)), axis = (a, b, s) => { const d = V(...J[b]).sub(V(...J[a])).normalize(); d.x *= s; return d };
const sL = s => s > 0 ? 'L' : 'R';
const piece = (bone, f, mv) => { const m = mesh(f), g = new T.Group(); g.matrixAutoUpdate = false; g.add(m); G.add(g); parts.push({ g, m, i: BN.indexOf(bone), b: bone, ...mv, M: new T.Matrix4(), first: 1 }) };
const arms = () => { for (const s of [1, -1]) { const q = isM() ? 1.14 : 1, e = s > 0 ? 0 : .35;
  // upper arm: one vine with a free tip that stands off, a second one lower down; forearm: a wide one and a narrow one
  piece('ua' + sL(s), O => { vine(O, flip([...coil('ua', 'fa', .02, 1.14, 6.5 - e, -1.02, u => (.35 + .34 * tip(u)) * q, 17)], s), { r: .074, ph: 1 + e, w: .012 }) }, { spin: axis('ua', 'fa', s), at: V(s * .81, 5.76, 0), a: .30, sp: .55, ph: e });
  piece('fa' + sL(s), O => { vine(O, flip(coil('fa', 'ha', -.24, .74, .1 + e, .98, u => (.42 + .36 * tip(u)) * q, 17), s), { r: .078, ph: 2 + e, w: .014 }) }, { spin: axis('fa', 'ha', s), at: V(s * 1.42, 4.8, 0), a: .38, sp: .47, ph: 2 + e });
  piece('fa' + sL(s), O => { vine(O, flip(coil('fa', 'ha', .34, 1.22, .9 - e, -.95, u => (.40 + .42 * tip(u)) * q, 16), s), { r: .066, ph: 4 + e, w: .02 }) }, { spin: axis('fa', 'ha', s), at: V(s * 1.42, 4.8, 0), a: -.42, sp: .62, ph: 4 + e });
} };
const back = () => {
  for (const s of [1, -1]) piece('chest', O => vine(O, flip(p3([[.40, 6.16, .42], [.56, 6.42, .30], [.70, 6.62, .04], [.72, 6.52, -.24], [.62, 6.18, -.42], [.48, 5.86, -.46]]), s), { r: .052, ph: 3 * s, w: .014 }), { spin: V(0, 0, 1), at: V(s * .62, 6.3, 0), a: .06, sp: .9, ph: s });
  piece('chest', O => vine(O, p3([[.44, 6.18, -.40], [.86, 6.40, -.56], [1.34, 6.74, -.62], [1.76, 7.30, -.60], [1.94, 7.90, -.52], [1.90, 8.44, -.42], [1.62, 8.92, -.30]]), { r: .088, ph: .5, w: .11, root: 1, th: 8 }), { spin: V(.25, .15, 1), at: V(.44, 6.18, -.40), a: .055, sp: .7, ph: 0 });
  piece('chest', O => vine(O, p3([[.60, 6.24, -.42], [.50, 6.66, -.60], [.70, 7.06, -.70], [1.08, 7.10, -.72], [1.34, 6.80, -.66], [1.30, 6.42, -.56], [1.04, 6.18, -.44]]), { r: .058, ph: 1.4, w: .03, th: 7 }), { spin: V(0, 1, .2), at: V(.62, 6.24, -.42), a: .10, sp: .8, ph: 1.7 });
  piece('chest', O => vine(O, p3([[-.62, 6.02, -.34], [-.96, 6.10, -.40], [-1.34, 6.20, -.34], [-1.66, 6.46, -.24], [-1.62, 6.86, -.20], [-1.36, 7.16, -.16], [-1.24, 7.48, -.10]]), { r: .060, ph: 2.2, w: .07, root: 1, th: 6 }), { spin: V(.2, .2, 1), at: V(-.62, 6.02, -.34), a: .08, sp: .75, ph: 3 });
};
// [x,y,z, length, bend, turn round z, thickness]
const LOOSE = [[-1.95, 6.02, .22, .72, .16, .15, .036], [-1.34, 8.62, .05, .66, -.14, -.75, .036], [1.02, 9.12, -.30, 1.15, .46, 1.15, .046], [2.18, 5.72, .12, 1.10, .30, .10, .042], [1.98, 4.52, -.02, .52, .10, -.12, .032], [1.52, 7.92, .20, .48, .10, .22, .030], [1.74, 6.86, .26, .44, .10, -.85, .030], [-1.78, 7.92, .16, .50, .12, .35, .030], [-2.06, 4.86, .12, .60, .14, -.15, .032]];
const loose = L => L.forEach((q, i) => piece('chest', O => blade(O, q[3], q[4] * (q[0] < 0 ? -1 : 1), { r: q[6] * 1.55, ph: i * 1.3, w: .012, th: 1 + (q[3] > .9 ? 3 : q[3] > .6 ? 1 : 0) }), { fl: 1, at: V(q[0], q[1], q[2]), rz: q[5], ph: i * 1.9, sp: .55 + i % 3 * .14, a: 1 }));
const HALO = Array.from({ length: 12 }, (_, i) => { const a = i / 12 * 2 * PI; return [Math.sin(a) * 1.62, 5.55 + .34 * Math.sin(i * 2.1), Math.cos(a) * 1.62 - .05, i % 3 ? .54 : .92, .16, .25 * Math.sin(i * 1.7), i % 3 ? .031 : .040] });
const STYLE = { full: () => { arms(); back(); loose(LOOSE) }, arm: arms, back: () => { back(); loose(LOOSE.slice(1, 3)) }, halo: () => { loose(HALO); parts.forEach(p => { p.orb = 1; p.b = 'spine'; p.i = BN.indexOf('spine') }) } };

let key = '', lt = null, ck = '';
const col = new T.Color(), fit = () => {
  const k = S.chr in STYLE ? [S.chr, S.chrS, isM()].join() : ''; G.visible = !!k;
  if (k !== key) { key = k; parts.length = 0; G.traverse(m => m.geometry?.dispose()); G.clear(); if (k) STYLE[S.chr]() }
  const c = COL(S.chrC); if (c !== ck) { ck = c; col.set(c); uB.value.setRGB(Math.min(1.12, col.r * 1.18 + .05), Math.min(1.12, col.g * 1.18 + .05), Math.min(1.12, col.b * 1.18 + .05)); uD.value.setRGB(col.r * .13 + .006, col.g * .13 + .008, col.b * .145 + .012) }
};
const A = new T.Matrix4(), I = new T.Matrix4(), q = new T.Quaternion(), q2 = new T.Quaternion(), p = V(0, 0, 0), e = V(0, 0, 0), s1 = V(1, 1, 1), Z = V(0, 0, 1), Yv = V(0, 1, 0), pa = V(0, 0, 0), qa = new T.Quaternion(), sa = V(0, 0, 0), pb = V(0, 0, 0), qb = new T.Quaternion();
const tick = t0 => {
  if (!key) return; const live = still ? 0 : Math.max(0, 1 + (S.chrM || 0)), t = still ? 0 : t0, dt = lt === null ? 9 : Math.abs(t - lt); lt = t; uT.value = t; uA.value = live;
  girl.updateWorldMatrix(true, false); uH.value.multiplyMatrices(BO.hips.matrixWorld, skel.boneInverses[BN.indexOf('hips')]).invert(); I.copy(girl.matrixWorld).invert();
  for (const o of parts) {
    A.multiplyMatrices(BO[o.b].matrixWorld, skel.boneInverses[o.i]).premultiply(I);
    if (o.fl) { // loose ones come after her a moment later, bob and turn
      A.decompose(pa, qa, sa); if (o.first || dt > .3 || !live) { o.P = pa.clone(); o.Q = qa.clone(); o.first = 0 } else { const k = 1 - Math.exp(-dt * 3.2); o.P.lerp(pa, k); o.Q.slerp(qa, k) }
      const w = t * o.sp + o.ph; p.copy(o.at); if (o.orb) { const r = t * .16 * live, c = Math.cos(r), n = Math.sin(r), x = p.x; p.x = x * c + p.z * n; p.z = p.z * c - x * n }
      p.x += .045 * live * Math.sin(w * 1.3); p.y += .085 * live * Math.sin(w * 1.9); p.z += .05 * live * Math.cos(w * 1.1);
      q.setFromAxisAngle(Z, o.rz + .16 * live * Math.sin(w * 1.2)); q2.setFromAxisAngle(Yv, live ? w * .7 : 0); q.multiply(q2); o.g.matrix.compose(p, q, s1).premultiply(A.compose(o.P, o.Q, s1));
    } else { // held ones swing about the place they grow from; coils turn to and fro round the arm and slide a little along it
      const w = t * o.sp * 1.5 + o.ph; q.setFromAxisAngle(e.copy(o.spin).normalize(), o.a * live * Math.sin(w)); p.copy(o.at).applyQuaternion(q).negate().add(o.at); if (/^[uf]a/.test(o.b)) p.addScaledVector(e, .045 * live * Math.sin(w * .8 + 1)); o.g.matrix.compose(p, q, s1).premultiply(A);
    }
    o.g.matrixWorldNeedsUpdate = true;
  }
};
return { fit, tick, G, parts, tris: () => { let n = 0; G.traverse(m => n += m.geometry ? m.geometry.index.count / 3 : 0); return n } };
};
