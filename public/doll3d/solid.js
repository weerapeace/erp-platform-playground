// solid.js : ready-made people that come as one sculpted, painted piece (head with hair + dressed body). Loaded only when one is chosen (S.so).
// They follow the page's own bones, so poses, dances, blinking and expressions work; data: b/so<id>.bin, b/so<id>-b.webp, b/so<id>-h.webp
window.DOLLSO = ({ T, S, BO, JP, scene, girl, isM, uL, redraw }) => {
const G = new T.Group(); scene.add(G); G.visible = false;
const C = {}; let cur = null, want = '', bad = '';
const V3 = a => new T.Vector3(a[0], a[1], a[2]), tl = new T.TextureLoader();
const tex = u => new Promise((r, j) => tl.load(u, t => { t.colorSpace = T.SRGBColorSpace; t.flipY = true; t.anisotropy = 8; r(t) }, undefined, j));
const LIMB = { ua: 'fa', fa: 'ha', ha: 'fi', ul: 'll', ll: 'ft' };
const U = { uBl: { value: new T.Vector2() }, uEx: { value: new T.Vector4() }, uEy: { value: new T.Vector4() }, uSoL: uL };
const HV = `uniform mat3 uPr;uniform vec3 uPt;uniform vec4 uPq;uniform vec4 uE0,uE1,uMo,uBw;uniform vec4 uEx,uEy;varying vec2 vPx;varying float vFr;
float gs(vec2 p,vec2 c,vec2 r){p=(p-c)/r;return exp(-dot(p,p));}`;
// picture place of a point on the face; then the soft pulls: smile, corners, brows, jaw
const HB = `vec3 pq=uPr*((position-uPt)/uPq.x);vPx=vec2(uPq.y*pq.x+uPq.z,uPq.w-uPq.y*pq.y);vFr=smoothstep(.0,.16,pq.z);
vec2 dv=vec2(0.);{vec2 p=vPx;float W=uMo.z,sd=p.x<uMo.x?-1.:1.,H=uE0.w;
 float cr=gs(p,vec2(uMo.x+sd*W,uMo.y),vec2(W*.55,W*.50)),ck=gs(p,vec2(uMo.x+sd*W*1.35,uMo.y-W*.75),vec2(W*.75,W*.6));
 dv+=uEx.x*(cr*vec2(sd*W*.16,-W*.20)+ck*vec2(sd*W*.03,-W*.10));
 dv.x+=-uEy.x*sd*cr*W*.42;
 float below=smoothstep(uMo.y-1.,uMo.y+uMo.w,p.y),uw=(p.x-uMo.x)/(W*.86),wd=mix(max(0.,1.-uw*uw),exp(-pow(abs(uw)*.85,4.)),smoothstep(uMo.w,uMo.w+W*.8,p.y-uMo.y)),ch=exp(-pow(max(0.,p.y-uMo.y)/(W*2.6),3.));dv.y+=uEx.w*W*below*wd*ch;
 for(int i=0;i<2;i++){vec4 b=i==0?vec4(uBw.x,uBw.y,uBw.w,-1.):vec4(uBw.z,uBw.y,uBw.w,1.);float g=exp(-pow(abs(p.x-b.x)/(b.z*1.25),4.)-pow((p.y-b.y)/(H*.55),2.));dv.y+=g*(-uEx.y*H*.22+uEx.z*H*.26*b.w*(p.x-b.x)/b.z);}
 dv*=vFr;}
transformed+=uPq.x*(transpose(uPr)*vec3(dv.x/uPq.y,-dv.y/uPq.y,0.));`;
const HF = `uniform vec4 uE0,uE1,uMo;uniform vec3 uLd,uLh;uniform vec2 uBl;uniform vec4 uEx,uEy;varying vec2 vPx;varying float vFr;
void lid(inout vec3 c,vec4 e,float b,float s){if(b<.015||vFr<.2)return;vec2 p=vPx-e.xy;float u=p.x/e.z;if(abs(u)>1.12)return;float k=sqrt(max(0.,1.-u*u)),kt=pow(k,.8),yo=-e.w*1.02*kt-e.w*.03,yb=e.w*(.90*(1.-u*u)+.04)+s*u*e.w*.0,y1=mix(-e.w*.72*kt,yb,b);
 float in_=smoothstep(1.10,.94,abs(u))*smoothstep(yo-2.,yo+e.w*.30,p.y),f=in_*smoothstep(y1+1.5,y1-1.5,p.y);vec3 l=uLd*mix(.74,1.06,smoothstep(yo,yo+(y1-yo)*.75,p.y))*(1.-.10*smoothstep(.5,1.1,abs(u)));c=mix(c,l,f);
 float cr=yo+(y1-yo)*.30;c*=1.-.16*in_*b*exp(-pow((p.y-cr)/2.6,2.));
 float w=e.w*.085*(1.-.45*abs(u));c=mix(c,uLh,in_*smoothstep(w+1.3,w-1.,abs(p.y-y1)));}
void mou(inout vec3 c){if(uEx.w<.01||vFr<.2)return;float u=(vPx.x-uMo.x)/(uMo.z*.80);float k=1.-u*u;if(k<=0.)return;float t=(vPx.y-uMo.y)/uMo.w;float a=smoothstep(0.,.10,t)*smoothstep(1.,.86,t)*smoothstep(0.,.25,k);vec3 m=mix(vec3(.20,.045,.045),vec3(.55,.17,.16),smoothstep(.55,1.,t));float th=smoothstep(.36,.22,t+.10*u*u)*smoothstep(.0,.09,t)*smoothstep(.86,.38,abs(u))*smoothstep(.04,.2,uEx.w);m=mix(m,vec3(.77,.715,.67)*(1.-.35*u*u),th);c=mix(c,m,a);}`;
// skinning of my own with dual quaternions: a twisted wrist or a raised arm keeps its thickness. A bone = turn, dual part, joint + size
const SKP = `uniform mat4 bindMatrix;uniform mat4 bindMatrixInverse;uniform highp sampler2D boneTexture;vec4 bT(float i,int c){int s=textureSize(boneTexture,0).x,j=int(i)*4+c;return texelFetch(boneTexture,ivec2(j%s,j/s),0);}
vec4 dqR,dqD;vec3 qrot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 dqS(vec3 p){vec3 r=vec3(0.);for(int i=0;i<4;i++){float w=skinWeight[i];if(w<=0.)continue;vec4 j=bT(skinIndex[i],2);r+=w*(j.xyz+(p-j.xyz)*j.w);}return qrot(dqR,r)+2.*(dqR.w*dqD.xyz-dqD.w*dqR.xyz+cross(dqR.xyz,dqD.xyz));}`;
const SKB = `dqR=dqD=vec4(0.);{vec4 q0=bT(skinIndex.x,0);for(int i=0;i<4;i++){float w=skinWeight[i];if(w<=0.)continue;vec4 q=bT(skinIndex[i],0);if(dot(q,q0)<0.)w=-w;dqR+=w*q;dqD+=w*bT(skinIndex[i],1);}float l=1./length(dqR);dqR*=l;dqD*=l;}`;
const skin = s => s.vertexShader = s.vertexShader.replace('#include <skinning_pars_vertex>', SKP).replace('#include <skinbase_vertex>', SKB).replace('#include <skinnormal_vertex>', '').replace('#include <skinning_vertex>', 'transformed=dqS(transformed);');
const dep = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); dep.onBeforeCompile = skin; dep.customProgramCacheKey = () => 'sod2';
const mat = (map, hd) => {
  const m = new T.MeshBasicMaterial({ map }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, hd || {});
    s.vertexShader = 'varying vec3 vNw;\n' + (hd ? HV + '\n' : '') + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (hd ? HB : '')).replace('#include <project_vertex>', 'vNw=qrot(dqR,normal);\n#include <project_vertex>');
    skin(s);
    s.fragmentShader = 'varying vec3 vNw;uniform vec3 uSoL;\n' + (hd ? HF + '\n' : '') + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{vec3 c=diffuseColor.rgb;' + (hd ? 'lid(c,uE0,uBl.x,-1.);lid(c,uE1,uBl.y,1.);mou(c);' : '') + 'diffuseColor.rgb=c;}').replace('#include <opaque_fragment>', 'outgoingLight*=.93+.12*clamp(dot(normalize(vNw),normalize(uSoL)),-1.,1.);\n#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'so2' + (hd ? 'h' : 'b'); return m;
};
const load = async id => {
  const [b, tb, th] = await Promise.all([fetch('b/so' + id + '.bin?v=4').then(r => { if (!r.ok) throw r.status; return r.arrayBuffer() }), tex('b/so' + id + '-b.webp?v=5'), tex('b/so' + id + '-h.webp?v=5')]);
  const n = new DataView(b).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), o = 4 + n, g = new T.Group(), J = {}; for (const k in h.joints) J[k] = V3(h.joints[k]);
  const bones = h.bones.map(() => { const x = new T.Bone(); x.matrixAutoUpdate = false; return x }), inv = h.bones.map(k => new T.Matrix4().makeTranslation(-J[k].x, -J[k].y, -J[k].z)), sk = new T.Skeleton(bones, inv), BM = h.bones.map(k => ({ q: new T.Quaternion(), p: new T.Vector3(), s: 1, j: J[k] }));
  sk.update = () => { const m = sk.boneMatrices; BM.forEach((b, i) => { const q = b.q, o = i * 16, t = v3.copy(b.j).applyQuaternion(q).negate().add(b.p); m[o] = q.x; m[o + 1] = q.y; m[o + 2] = q.z; m[o + 3] = q.w; m[o + 4] = .5 * (t.x * q.w + t.y * q.z - t.z * q.y); m[o + 5] = .5 * (t.y * q.w + t.z * q.x - t.x * q.z); m[o + 6] = .5 * (t.z * q.w + t.x * q.y - t.y * q.x); m[o + 7] = -.5 * (t.x * q.x + t.y * q.y + t.z * q.z); m[o + 8] = b.j.x; m[o + 9] = b.j.y; m[o + 10] = b.j.z; m[o + 11] = b.s }); if (sk.boneTexture) sk.boneTexture.needsUpdate = true };
  const px = h.pic, f = h.face, q = px.q;
  const hd = f.e ? { uPr: { value: new T.Matrix3().set(...px.r) }, uPt: { value: V3(px.t) }, uPq: { value: new T.Vector4(px.s, q[1], q[2], q[3]) }, uE0: { value: new T.Vector4(...f.e[0]) }, uE1: { value: new T.Vector4(...f.e[1]) }, uMo: { value: new T.Vector4(...f.m) }, uBw: { value: new T.Vector4(...f.b) }, uLd: { value: new T.Color(f.lid) }, uLh: { value: new T.Color(f.lash) } } : null;
  let GEO = {};
  for (const p of h.parts) {
    const e = new T.BufferGeometry(), pa = new Uint16Array(b.slice(o + p.at, o + p.at + p.n * 6)), P = new Float32Array(p.n * 3); for (let i = 0; i < P.length; i++) P[i] = p.lo[i % 3] + pa[i] / 65535 * (p.hi[i % 3] - p.lo[i % 3]); let a = o + p.at + p.n * 6;
    e.setAttribute('position', new T.BufferAttribute(P, 3)); e.setAttribute('uv', new T.BufferAttribute(new Uint16Array(b.slice(a, a += p.n * 4)), 2, true)); e.setIndex(new T.BufferAttribute(new Uint32Array(b.slice(a, a += p.f * 12)), 1));
    e.setAttribute('normal', new T.BufferAttribute(Float32Array.from(new Int8Array(b, a, p.n * 3), v => v / 127), 3)); a += p.n * 3; e.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(b.slice(a, a += p.n * 4)), 4)); e.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(b.slice(a, a += p.n * 4)), 4, true));
    GEO[p.name] = e; const m = new T.SkinnedMesh(e, mat(p.name === 'head' ? th : tb, p.name === 'head' ? hd : null)); m.frustumCulled = false; m.castShadow = true; m.bindMode = 'attached'; m.bind(sk, new T.Matrix4()); m.name = 'so' + p.name; m.customDepthMaterial = dep; g.add(m);
  }
  // how each of my resting limbs lies against the page's resting limb
  const R = {}; for (const k of h.bones) { const a = k.slice(0, 2), s = k.slice(2), n = LIMB[a]; R[k] = new T.Quaternion(); if (n && /^[LR]$/.test(s) && JP[n + s]) { const d = J[n + s].clone().sub(J[k]).normalize(), e = V3(JP[n + s]).sub(V3(JP[k])).normalize(); R[k].setFromUnitVectors(d, e) } }
  const par = { hips: '', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' }; for (const s of 'LR') Object.assign(par, { ['ua' + s]: 'chest', ['fa' + s]: 'ua' + s, ['ha' + s]: 'fa' + s, ['fw' + s]: 'fa' + s, ['kn' + s]: 'ha' + s, ['ul' + s]: 'hips', ['ll' + s]: 'ul' + s, ['ft' + s]: 'll' + s });
  G.add(g); g.visible = false; const A = {}; for (const k in h.att || {}) A[k] = new T.Quaternion().setFromEuler(new T.Euler(...h.att[k], 'YXZ'));
  return { id, h, g, J, BM, B: shape(h, J, GEO), bones, R, A, par, P: Object.fromEntries(h.bones.map(k => [k, new T.Vector3()])), Q: Object.fromEntries(h.bones.map(k => [k, new T.Quaternion()])) };
};
const v = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), hid = [0, 0], POK = { mpocket: [1, 1], mlean: [1, 0] }; // hands inside pockets: hid = how far in
const cl = (x, a, b) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, sm = (a, b, x) => (x = cl((x - a) / (b - a), 0, 1), x * x * (3 - 2 * x)), qa = () => new T.Quaternion(), W3 = (x, y, z) => new T.Vector3(x, y, z);
// measures of this body: trunk radius by height and direction, thigh thickness, jaw
const NA = 36, NH = 40, shape = (h, J, G) => {
  const e = G.body, p = e.attributes.position, I = e.attributes.skinIndex.array, W = e.attributes.skinWeight.array, tr = h.bones.map(k => /^(hips|spine|chest|neck)$/.test(k)), y0 = J.hips.y - .9, y1 = J.neck.y, R = new Float32Array(NA * NH), th = [];
  for (let i = 0; i < p.count; i++) {
    let w = 0; for (let q = 0; q < 4; q++) if (tr[I[i * 4 + q]]) w += W[i * 4 + q]; const x = p.getX(i), y = p.getY(i), z = p.getZ(i) - J.spine.z, b = Math.floor((y - y0) / (y1 - y0) * NH);
    if (Math.abs(y - (J.ulL.y + J.llL.y) / 2) < .15 && x > 0) th.push(Math.hypot(x - (J.ulL.x + J.llL.x) / 2, p.getZ(i) - (J.ulL.z + J.llL.z) / 2));
    if (b < 0 || b >= NH || w < (y < J.hips.y ? -1 : 140) || Math.abs(x) > J.uaL.x * 1.05) continue; const a = Math.floor((Math.atan2(x, z) / Math.PI / 2 + 1) * NA) % NA, o = b * NA + a; R[o] = Math.max(R[o], Math.hypot(x, z))
  }
  for (let t = 0; t < 3; t++) for (let b = 0; b < NH; b++) for (let a = 0; a < NA; a++) if (!R[b * NA + a]) { const u = R[b * NA + (a + 1) % NA], w = R[b * NA + (a + NA - 1) % NA]; R[b * NA + a] = u && w ? (u + w) / 2 : u || w || .5 }
  const f = h.face, px = h.pic, r = px.r, at = (x, y) => { const a = (x - px.q[2]) / px.q[1], b = (px.q[3] - y) / px.q[1]; return W3(r[0] * a + r[3] * b, r[1] * a + r[4] * b, r[2] * a + r[5] * b).multiplyScalar(px.s).add(V3(px.t)) }, my = f.m ? at(f.m[0], f.m[1]).y : J.head.y + .2, hp = G.head.attributes.position; let jw = .2, jz = 0;
  for (let i = 0; i < hp.count; i++) if (Math.abs(hp.getY(i) - my) < .05) { jz = Math.max(jz, hp.getZ(i)); if (hp.getZ(i) > J.head.z + .05) jw = Math.max(jw, Math.abs(hp.getX(i))) }
  th.sort((a, b) => a - b);
  return { th: th[Math.floor(th.length * .6)] || .3, my, jw, jz, y0, y1, r(y, a) { const b = cl((y - y0) / (y1 - y0) * NH - .5, 0, NH - 1.001), c = ((a / Math.PI / 2 + 2) * NA - .5) % NA, i = Math.floor(b), j = Math.floor(c), g = (i, j) => R[i * NA + j % NA]; return mix(mix(g(i, j), g(i, j + 1), c - j), mix(g(i + 1, j), g(i + 1, j + 1), c - j), b - i) } }
};
let t0 = 0, ledY = 3.6; const off = { L: W3(), R: W3() };
// place in the resting body <-> posed: the trunk bone at that height carries it
const trunk = (c, y) => y < c.J.spine.y ? 'hips' : y < mix(c.J.spine.y, c.J.chest.y, .6) ? 'spine' : 'chest';
const out = (c, x) => { const k = trunk(c, x.y); return x.sub(c.J[k]).applyQuaternion(c.Q[k]).add(c.P[k]) };
const into = (c, x, k) => x.clone().sub(c.P[k]).applyQuaternion(c.Q[k].clone().invert()).add(c.J[k]);
const skinPt = (c, y, a, gap) => { const r = c.B.r(y, a) + gap; return out(c, W3(Math.sin(a) * r, y, Math.cos(a) * r + c.J.spine.z)) };
const pageY = (c, y) => y > 4.7 && y < 5.15 ? c.J.spine.y + .10 + (y - 4.93) : y > JP.hips[1] ? c.J.hips.y + (y - JP.hips[1]) * (c.J.chest.y - c.J.hips.y) / (JP.chest[1] - JP.hips[1]) : c.J.hips.y + (y - JP.hips[1]) * c.J.hips.y / JP.hips[1];
// where a hand belongs on this body; null = just follow the page's arm
const goal = (c, s, p, F) => {
  const o = p?.[s], J = c.J, P = c.P, n = s === 'L' ? 1 : -1, ct = o?.ct?.[0] || 0, hl = J['fi' + s].distanceTo(J['ha' + s]); let g = F.clone(); if (!o) return g;
  const fr = (x, y, gap) => { const a = Math.asin(cl(x / (c.B.r(y, 0) * 1.15), -.95, .95)); return skinPt(c, y, a, gap) };
  if (!ct) {
    if (S.pose === 'mcross') { const w = J.uaL.x / JP.uaL[0], y = mix(J.spine.y, J.chest.y, .80); g = s === 'L' ? fr(-.30 * w, y, .17) : fr(.26 * w, y + .20, .40) }
    else if (S.pose === 'sit') g = s === 'R' ? W3(-c.B.jw * 1.02 - .06, c.B.my - hl * .80, mix(J.head.z, c.B.jz, .62)).sub(J.head).applyQuaternion(c.Q.head).add(P.head) : P.ulL.clone().lerp(P.llL, .70).add(W3(.02, c.B.th + .07, 0));
    else if (S.pose === 'msit') { g = P['ul' + s].clone().lerp(P['ll' + s], .92); g.x = mix(g.x, 0, .42); g.y += c.B.th * .55 + (s === 'R' ? .12 : 0) }
    else if (S.pose === 'mlean' && s === 'R') { ledY = (J.ulL.y + J.hips.y) / 2 - .1; g = W3(P.uaR.x - .30, ledY + .15, -.66) }
  }
  if (o.on?.[0] > 0) g.lerp(skinPt(c, pageY(c, o.on[1]), n * o.on[2], o.on[3] + (o.on[3] > 0 ? .05 : 0)), o.on[0]);
  // never inside the trunk
  const k = trunk(c, into(c, g, 'spine').y), l = into(c, g, k), z = l.z - J.spine.z, r = Math.hypot(l.x, z), a = Math.atan2(l.x, z), m = c.B.r(l.y, a) + .13;
  if (hid[n > 0 ? 0 : 1] < .5 && !(POK[S.pose]?.[n > 0 ? 0 : 1]) && l.y > c.B.y0 && l.y < c.B.y1 && r < m) { const q = m / Math.max(r, .05); g.copy(W3(l.x * q, l.y, z * q + J.spine.z).sub(J[k]).applyQuaternion(c.Q[k]).add(P[k])) }
  return g
};
const qt = qa(), arm = (c, s, D, N = ['ua', 'fa', 'ha'], pv) => { // bend the arm so the wrist comes to D; the elbow stays on the side where the page has it
  const { J, P, Q } = c, S0 = P[N[0] + s], E = P[N[1] + s], W = P[N[2] + s], la = J[N[1] + s].distanceTo(J[N[0] + s]), lb = J[N[2] + s].distanceTo(J[N[1] + s]), to = D.clone().sub(S0), d = cl(to.length(), Math.abs(la - lb) + .08, (la + lb) * .998), u = to.normalize(), f0 = W.clone().sub(S0).normalize();
  const pl = E.clone().sub(S0); pl.addScaledVector(f0, -pl.dot(f0)); if (pl.length() < .02) pl.set(s === 'L' ? .3 : -.3, 0, -1); pl.applyQuaternion(qt.setFromUnitVectors(f0, u)); if (pv) pl.copy(pv); pl.addScaledVector(u, -pl.dot(u)).normalize();
  const k = (la * la - lb * lb + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, la * la - k * k)), E1 = S0.clone().addScaledVector(u, k).addScaledVector(pl, hh), W1 = S0.clone().addScaledVector(u, d);
  Q[N[0] + s].premultiply(qt.setFromUnitVectors(E.clone().sub(S0).normalize(), E1.clone().sub(S0).normalize())); Q[N[1] + s].premultiply(qt.setFromUnitVectors(W.clone().sub(E).normalize(), W1.clone().sub(E1).normalize())); E.copy(E1); W.copy(W1)
};
const put = (c, p, dt) => { // forward from the hips with the page's turns, then the hands to their places
  const { h, J, P, Q, R, par } = c; let k0 = J.hips.y / JP.hips[1]; BO.hips.getWorldPosition(v); P.hips.set(v.x * k0, v.y * k0, v.z * k0);
  const M = h.bones.filter(k => !/^(fw|kn)/.test(k));
  for (const k of M) { BO[k].getWorldQuaternion(Q[k]).multiply(R[k]); if (c.A[k]) Q[k].multiply(c.A[k]); if (par[k]) P[k].copy(v.copy(J[k]).sub(J[par[k]]).applyQuaternion(Q[par[k]])).add(P[par[k]]) }
  // soles where the page has them
  let a = 9, b = 9; for (const s of 'LR') { a = Math.min(a, P['ft' + s].y - J['ft' + s].y); b = Math.min(b, BO['ft' + s].getWorldPosition(v).y - JP.ftL[1]) } const d = b * k0 - a; for (const k of M) P[k].y += d;
  // sitting: thighs nearly level on the seat, shins straight down, by this body's own leg
  const st = p?.seat?.[0] || 0; if (st > .001) {
    const L1 = J.llL.distanceTo(J.ulL), m0 = (P.ulL.y + P.ulR.y) / 2, dy = st * (J.llL.y + .16 * L1 - m0), zf = (P.ftL.z + P.ftR.z) / 2, F = { L: P.ftL.clone(), R: P.ftR.clone() }; for (const k of M) P[k].y += dy;
    for (const s of 'LR') { const g = F[s]; g.x = mix(g.x, P['ul' + s].x * .55 + g.x * .45, st); g.y = mix(g.y, J['ft' + s].y, st); g.z = mix(g.z, P['ul' + s].z + L1 * .99 + (g.z - zf) * .7, st); const o = P['to' + s]; arm(c, s, g, ['ul', 'll', 'ft'], W3((s === 'L' ? 1 : -1) * .12, .5, 1)); if (o) o.copy(v.copy(J['to' + s]).sub(J['ft' + s]).applyQuaternion(Q['ft' + s])).add(P['ft' + s]) }
  }
  for (const s of 'LR') {
    const F = P['ha' + s].clone(), g = goal(c, s, p, F).sub(F), i = s === 'L' ? 0 : 1; if (dt > 0 && dt < .2) off[s].lerp(g, 1 - Math.exp(-dt * 9)); else off[s].copy(g); if (off[s].length() > .004) arm(c, s, F.add(off[s]));
    // the turn of the hand runs along the forearm
    const ax = v2.copy(J['ha' + s]).sub(J['fa' + s]).normalize(), q = Q['fa' + s].clone().invert().multiply(Q['ha' + s]), w = q.x * ax.x + q.y * ax.y + q.z * ax.z; qt.set(ax.x * w, ax.y * w, ax.z * w, q.w); if (qt.lengthSq() < 1e-6) qt.set(0, 0, 0, 1); Q['fw' + s].copy(Q['fa' + s]).multiply(qt.normalize()); P['fw' + s].copy(P['fa' + s]);
    // fingers a little bent
    const cu = cl(p?.[s]?.ct?.[0] ? .1 : .16 + (p?.[s]?.cu?.[0] || 0) * .9, 0, .9) * (s === 'L' ? -1 : 1); Q['kn' + s].copy(Q['ha' + s]).multiply(qt.setFromAxisAngle(v2.set(0, 0, 1), cu)); P['kn' + s].copy(v.copy(J['kn' + s]).sub(J['ha' + s]).applyQuaternion(Q['ha' + s])).add(P['ha' + s])
  }
  h.bones.forEach((k, i) => { const B = c.BM[i], q = /^(ha|kn)L/.test(k) ? hid[0] : /^(ha|kn)R/.test(k) ? hid[1] : 0; B.q.copy(Q[k]); B.p.copy(P[k]); B.s = 1 - .9 * q; if (q > .01 && k[0] === 'k') B.p.lerp(P['ha' + k[2]], .9 * q) })
};
// the middle of the eyes, seen from the head joint: what the camera looks at up close
const eyeAt = c => { const f = c.h.face, x = c.h.pic, e = f.e, m = c.g.children.find(k => k.name === 'sohead'); if (!e || !m) return new T.Vector3(0, f.hc || .9, 0); const P = m.geometry.attributes.position, r = x.r, q = x.q, o = new T.Vector3(), tx = (e[0][0] + e[1][0]) / 2, ty = (e[0][1] + e[1][1]) / 2; let b = 1e9; for (let i = 0; i < P.count; i++) { const a = [P.getX(i) - x.t[0], P.getY(i) - x.t[1], P.getZ(i) - x.t[2]].map(n => n / x.s), d = k => r[k] * a[0] + r[k + 1] * a[1] + r[k + 2] * a[2]; if (d(6) < 0) continue; const w = Math.hypot(q[1] * d(0) + q[2] - tx, q[3] - q[1] * d(3) - ty); if (w < b) { b = w; o.set(P.getX(i), P.getY(i), P.getZ(i)) } } o.sub(c.J.head); o.z = 0; return o };
const api = {
  fit() {
    const id = isM() && S.so && S.so !== '0' ? S.so : ''; want = id; if (!id) { if (cur) cur.g.visible = false; cur = null; G.visible = false; girl.visible = true; return }
    if (C[id]?.g) { if (cur && cur !== C[id]) cur.g.visible = false; cur = C[id]; cur.g.visible = G.visible = true; girl.visible = false; return }
    if (!C[id]) C[id] = api.busy = load(id).then(c => { C[id] = c; if (want === id) api.fit(); redraw() }).catch(e => { delete C[id]; bad = id; console.warn('solid', id, e); girl.visible = true; redraw() });
  },
  // shown, or given up on
  ok(id) { return bad === id || !!cur && cur === C[id] },
  get on() { return !!cur }, get cur() { return cur },
  head(o) { return cur ? o.copy(cur.P.head).add(v.copy(cur.eye || (cur.eye = eyeAt(cur))).applyQuaternion(cur.Q.head)) : null },
  tick(t, ex, bl, br, st, p, lg) { if (!cur) return; const w = POK[S.pose] || [0, 0], dt = t - t0; t0 = t; for (const i of [0, 1]) hid[i] = dt > 0 && dt < .2 ? hid[i] + (w[i] - hid[i]) * (1 - Math.exp(-dt * 6)) : w[i]; put(cur, p, dt); if (lg && S.pose === 'mlean') lg.scale.y = ledY / 3.6; if (st) st.scale.y = Math.max(.3, (Math.min(cur.P.ulL.y, cur.P.ulR.y) - .42) / 2.05); /* the stool is 2.05 high */ U.uBl.value.set(br, bl); const op = Math.max(0, ex[5] || 0) * 6; U.uEx.value.set(ex[0] || 0, (ex[1] || 0), (ex[2] || 0), Math.min(.75, op)); U.uEy.value.set(ex[8] || 0, ex[9] || 0, 0, 0) },
  G, U, C };
return api;
};
