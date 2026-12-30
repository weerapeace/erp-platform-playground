/**
 * 🤐 ซิป 1 เส้นในภาพ 3 มิติ: ผ้าซิป 2 ข้าง · ฟันทีละซี่ · หัวซิป · ตัวดึง — ใช้ทั้งซิปหลักและซิปของช่องที่เพิ่ม
 *   ผู้เรียกส่ง "แนวซิป" (ZipPath) มา ไฟล์นี้ไม่รู้จักทรงกระเป๋า · รูดเปิด = ช่วง 0…s แยกจากกัน
 */
import type { Three } from "@/lib/three-loader";
import { metalHex, zipSize } from "@/lib/bag-reverse-look";
import type { PartId } from "@/lib/bag-reverse";
import type { Spot } from "@/lib/bag-reverse-cloth";
import type { Kit, P3, V3 } from "./rig";

export type ZipPath = {
  len: number;
  /** จุดบนผ้าซิป: u ตามแนว · sd ข้างหน้า/หลัง (หรือบน/ล่าง) · v 0 ขอบนอก … 1 แนวฟัน */ tape: (u: number, sd: 1 | -1, v: number, lift: number) => P3;
  /** แนวกลางที่หัวซิปวิ่ง + ทิศออกจากผิว */ mid: (u: number, lift: number) => P3;
  /** ช่องเจาะ: เห็นซับในตรงปากที่เปิด */ slot: boolean; of: V3; lining: string;
};
type Tooth = { along: number; up: number; across: number; gap: number; round?: boolean };
const TOOTH: Record<string, Tooth> = { metal: { along: 0.13, up: 0.17, across: 0.42, gap: 0.3 }, plastic: { along: 0.21, up: 0.21, across: 0.46, gap: 0.36, round: true }, coil: { along: 0.1, up: 0.15, across: 0.34, gap: 0.17, round: true } };
const HIDE = new Set(["zi", "water"]), NT = 700;

export function createZipper(kit: Kit, key: string, id: PartId) {
  const { T, S, colour } = kit, root = new T.Group(), keep = kit.keep, V = () => new T.Vector3(); kit.scene.add(root); root.visible = false;
  const std = (o: object) => keep(new T.MeshPhysicalMaterial({ side: T.DoubleSide, transparent: true, envMapIntensity: 0.9, ...o })) as Three;
  const M = { tape: std({ roughness: 0.75 }), steel: std({ metalness: 0.72, roughness: 0.34, envMapIntensity: 2 }), tooth: std({ roughness: 0.4 }), cord: std({ roughness: 0.65 }), soft: std({ roughness: 0.55 }), mouth: std({ roughness: 0.95, map: kit.tex.stripes }) };
  const tag = (o: Three) => { o.userData = { id, zip: key }; o.castShadow = true; o.frustumCulled = false; return o; };
  function sheet(nu: number, nv: number, m: Three) {
    const g = keep(new T.BufferGeometry()) as Three, uv: number[] = [], ix: number[] = [], P = new Float32Array(nu * nv * 3);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { uv.push((i / (nu - 1)) * 4, j / (nv - 1)); if (i < nu - 1 && j < nv - 1) { const a = j * nu + i; ix.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu); } }
    g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const o = tag(new T.Mesh(g, m)); o.receiveShadow = true; root.add(o);
    return { o, set: (f: (a: number, b: number) => P3) => { for (let j = 0, n = 0; j < nv; j++) for (let i = 0; i < nu; i++, n += 3) { const q = f(i / (nu - 1), j / (nv - 1)); P[n] = q[0]; P[n + 1] = q[1]; P[n + 2] = q[2]; } g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere(); } };
  }
  const NU = key === "main" ? 100 : 44, sides = ([1, -1] as const).map((sd) => ({ sd, ...sheet(NU, 4, M.tape) })), mouth = sheet(NU, 5, M.mouth); mouth.o.castShadow = false;

  /* หัวซิป: แผ่นบน-ล่าง ด้านกว้างหันไปทางที่เปิดอยู่ */
  const head = new T.Group(), pull = new T.Group(); root.add(head, pull); head.matrixAutoUpdate = pull.matrixAutoUpdate = false;
  const add = (to: Three, g: Three, m: Three, x = 0, y = 0, z = 0) => { const o = tag(new T.Mesh(keep(g), m)); o.position.set(x, y, z); to.add(o); return o; };
  { const s = new T.Shape(); s.moveTo(0.75, -0.28); s.quadraticCurveTo(0.8, 0, 0.75, 0.28); s.quadraticCurveTo(0.2, 0.34, -0.35, 0.62); s.quadraticCurveTo(-0.75, 0.68, -0.8, 0.3); s.lineTo(-0.8, -0.3); s.quadraticCurveTo(-0.75, -0.68, -0.35, -0.62); s.quadraticCurveTo(0.2, -0.34, 0.75, -0.28);
    const plate = keep(new T.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 })); for (const y of [0.3, -0.16]) { const o = add(head, plate, M.steel, 0, y); o.rotation.x = -Math.PI / 2; }
    add(head, new T.TorusGeometry(0.34, 0.08, 10, 20, Math.PI), M.steel, 0, 0.42); }

  /* ตัวดึง: แกน −y คือปลาย */
  let pullKey = "", toothKey = "", teeth: Three = null;
  function buildPull(kind: string, stop: number) {
    for (const o of [...pull.children]) pull.remove(o);
    const cyl = (a: number, b: number, h: number, n = 14) => new T.CylinderGeometry(a, b, h, n), flat = (w: number, h: number, t: number, m: Three, y: number) => { const s = new T.Shape(), r = Math.min(w, h) * 0.35; s.moveTo(-w / 2 + r, 0); s.lineTo(w / 2 - r, 0); s.quadraticCurveTo(w / 2, 0, w / 2, -r); s.lineTo(w / 2, -h + r); s.quadraticCurveTo(w / 2, -h, w / 2 - r, -h); s.lineTo(-w / 2 + r, -h); s.quadraticCurveTo(-w / 2, -h, -w / 2, -h + r); s.lineTo(-w / 2, -r); s.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0); return add(pull, new T.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }), m, 0, y, -t / 2); };
    const link = add(pull, new T.TorusGeometry(0.2, 0.06, 8, 18), M.steel, 0, -0.15); link.rotation.y = Math.PI / 2;
    if (kind === "tab") { flat(0.95, 3.8, 0.12, M.soft, -0.3); for (const x of [-0.34, 0.34]) add(pull, new T.BoxGeometry(0.03, 3.3, 0.21), M.cord, x, -2.2); }
    else if (kind === "ring") add(pull, new T.TorusGeometry(0.7, 0.1, 12, 36), M.steel, 0, -1.02);
    else if (kind === "bar") { flat(0.62, 2.5, 0.12, M.steel, -0.28); }
    else if (kind === "tassel") { add(pull, cyl(0.24, 0.28, 0.7), M.soft, 0, -0.65); for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2, q = add(pull, new T.BoxGeometry(0.13, 2.6, 0.05), M.soft, Math.cos(a) * 0.23, -2.2, Math.sin(a) * 0.23); q.rotation.set(Math.sin(a) * -0.07, -a + Math.PI / 2, Math.cos(a) * 0.07); } }
    else { for (const x of [-0.12, 0.12]) add(pull, cyl(0.1, 0.1, 3.4, 10), M.cord, x, -1.9); if (kind === "ball") add(pull, new T.SphereGeometry(0.42, 22, 16), M.steel, 0, -2.6); else { const r = stop / 20; const b = add(pull, cyl(r * 0.8, r * 0.8, r * 2.2, 20), M.soft, 0, -2.1); b.scale.z = 0.75; } add(pull, cyl(0.13, 0.22, 0.8, 10), M.cord, 0, -3.7); }
  }
  function buildTeeth(kind: string, k: number) {
    if (teeth) { root.remove(teeth); teeth.dispose?.(); }
    const d = TOOTH[HIDE.has(kind) ? "coil" : kind] ?? TOOTH.coil, g = keep(d.round ? new T.SphereGeometry(0.5, 7, 5) : new T.BoxGeometry(1, 1, 1)); g.scale(d.along * k, d.up * k, d.across * k);
    teeth = tag(new T.InstancedMesh(g, M.tooth, NT)); teeth.raycast = () => {}; root.add(teeth);
  }
  const mx = new T.Matrix4(), aX = V(), aY = V(), aZ = V(), dir = new T.Vector3(0, -1, 0), want = V(), A = V(), B = V(), C = V(), vS = V(), ZERO = new T.Matrix4().makeScale(0, 0, 0); let lead = 1, was = 0;
  return {
    root, at: null as null | ((u: number) => Three), s: 0, /** จุดแขวนโมเดลตัวดึงจริงจากคลัง */ hang: [0, 0, 0, 0, 0, 1] as Spot,
    paint(fade: number, hidePull: boolean) {
      const st = S(), z = st.hw.zip, n = zipSize(z, st.hz.zipS), k = 0.4 + n * 0.12, pk = `${st.hw.pull}${st.hz.stop}`, tk = `${z}${n}`; if (pk !== pullKey) { pullKey = pk; buildPull(st.hw.pull, st.hz.stop); } if (tk !== toothKey) { toothKey = tk; buildTeeth(z, k); }
      const zc = colour(st.col.zip), metal = colour(metalHex(st)), dim = zc.clone().multiplyScalar(0.8);
      M.tape.color = zc; M.tape.roughness = z === "water" ? 0.3 : 0.78; M.tape.clearcoat = z === "water" ? 0.6 : 0; M.steel.color = metal; M.cord.color = zc; M.soft.color = st.hw.pull === "tassel" ? colour(st.col.strap) : dim;
      M.tooth.color = z === "metal" ? metal : zc.clone().lerp(new T.Color(1, 1, 1), 0.12); M.tooth.metalness = z === "metal" ? 0.72 : 0; M.tooth.roughness = z === "metal" ? 0.34 : z === "plastic" ? 0.28 : 0.42; M.tooth.envMapIntensity = z === "metal" ? 2 : 0.9; M.mouth.color = new T.Color(0.32, 0.32, 0.32);
      for (const m of Object.values(M)) { m.opacity = fade; m.depthWrite = fade === 1; m.needsUpdate = true; } pull.visible = !hidePull;
    },
    draw(p: ZipPath | null, s: number) {
      root.visible = !!p; if (!p) { this.at = null; return; }
      root.position.set(...p.of); const st = S(), z = st.hw.zip, n = zipSize(z, st.hz.zipS), k = 0.4 + n * 0.12, L = p.len, hid = HIDE.has(z), size = 0.35 + 0.13 * n;
      for (const q of sides) q.set((a, b) => p.tape(a, q.sd, b, 0.06));
      // แนวฟัน: เก็บจุดตามแนวไว้ก่อน แล้วเฉลี่ยให้ทุกซี่ (เร็วกว่าถามผ้าทีละซี่)
      const hidden = HIDE.has(z) ? -0.02 : 0.1, N = 2 * NU, line = ([1, -1] as const).map((sd) => [1, 0.6].map((v) => Array.from({ length: N + 1 }, (_, i) => p.tape(i / N, sd, v, hidden)))), on = (a: P3[], u: number): P3 => { const x = Math.min(N - 0.001, Math.max(0, u * N)), i = Math.floor(x), f = x - i, q = a[i], r = a[i + 1]; return [q[0] + (r[0] - q[0]) * f, q[1] + (r[1] - q[1]) * f, q[2] + (r[2] - q[2]) * f]; };
      mouth.o.visible = p.slot && s > 0.02; if (mouth.o.visible) mouth.set((a, b) => { const x = p.tape(a, 1, 1, 0.03), y = p.tape(a, -1, 1, 0.03); return [x[0] + (y[0] - x[0]) * b, x[1] + (y[1] - x[1]) * b, x[2] + (y[2] - x[2]) * b]; });
      // ฟัน: สองข้างเหลื่อมกันครึ่งซี่ · ซิปซ่อน/กันน้ำ เห็นฟันเฉพาะช่วงที่เปิด
      const d = TOOTH[hid ? "coil" : z] ?? TOOTH.coil, num = Math.min(NT / 2, Math.max(4, Math.round(L / (d.gap * k)))); let w = 0;
      for (const sd of [1, -1] as const) for (let i = 0; i < num; i++) {
        const u = (i + (sd > 0 ? 0.25 : 0.75)) / num; if (hid && u > s) continue;
        const [top, low] = line[sd > 0 ? 0 : 1], e = on(top, u), o = on(low, u), f = on(top, u + 0.006), h = on(top, u - 0.006);
        aZ.set(e[0] - o[0], e[1] - o[1], e[2] - o[2]).normalize(); aX.set(f[0] - h[0], f[1] - h[1], f[2] - h[2]).normalize(); aY.crossVectors(aZ, aX).normalize(); aZ.crossVectors(aX, aY); mx.makeBasis(aX, aY, aZ).setPosition(e[0], e[1], e[2]); teeth.setMatrixAt(w++, mx);
      }
      for (let i = w; i < NT && i < (teeth.userData.n ?? NT); i++) teeth.setMatrixAt(i, ZERO); teeth.userData.n = w; teeth.count = Math.max(1, w); teeth.visible = w > 0; teeth.instanceMatrix.needsUpdate = true;
      // หัวซิป
      const lim = Math.min(0.45, (0.9 * size) / L), u = Math.min(1 - lim, Math.max(lim, s)), q = p.mid(u, 0.12), f = p.mid(Math.min(1, u + 0.01), 0.12), h = p.mid(Math.max(0, u - 0.01), 0.12);
      aY.set(q[3], q[4], q[5]).normalize(); aX.set(f[0] - h[0], f[1] - h[1], f[2] - h[2]); aX.addScaledVector(aY, -aX.dot(aY)).normalize(); aZ.crossVectors(aX, aY); mx.makeBasis(aX, aY, aZ).setPosition(q[0], q[1], q[2]); head.matrix.copy(mx).scale(vS.setScalar(size)); head.matrixWorldNeedsUpdate = true;
      if (Math.abs(s - was) > 0.0005) lead = Math.sign(s - was); was = s;
      // ตัวดึงห้อยลงตามแรงโน้มถ่วง แนบผิว · ซิปที่หันขึ้นฟ้า ตัวดึงนอนตามแนวซิป
      want.set(0, -1, 0).addScaledVector(aY, aY.y); const down = want.length(); want.multiplyScalar(1.3).addScaledVector(aX, lead * 0.8 * (1 - Math.min(1, down)) + 0.06).addScaledVector(aY, 0.1); want.z += 0.55 * Math.max(0, aY.y); const out = lead > 0 ? u : 1 - u; if (out > 0.85) want.y -= 1.6 * ((out - 0.85) / 0.15) * (1 - Math.min(1, down)); want.normalize();   // สุดปลายซิปแล้ว ตัวดึงพ้นขอบ = ห้อยลง
      dir.lerp(want, 0.22).normalize(); A.copy(dir).negate(); C.copy(aY).addScaledVector(A, -aY.dot(A)).normalize(); B.crossVectors(A, C); mx.makeBasis(B, A, C); const up = 0.62 * size; mx.setPosition(q[0] + q[3] * up, q[1] + q[4] * up, q[2] + q[5] * up); pull.matrix.copy(mx).scale(vS.setScalar(0.45 + 0.1 * n)); pull.matrixWorldNeedsUpdate = true;
      { const d = up + 1.1; this.hang = [q[0] + q[3] * up + dir.x * d, q[1] + q[4] * up + dir.y * d, q[2] + q[5] * up + dir.z * d, C.x, C.y, C.z]; }
      this.s = s; this.at = (x) => { const e = p.mid(Math.min(1, Math.max(0, x)), 0.15); return new T.Vector3(e[0] + p.of[0], e[1] + p.of[1], e[2] + p.of[2]); };
    },
  };
}
export type Zipper = ReturnType<typeof createZipper>;
/** แนวซิปของช่องเจาะบนชิ้น (ช่องหน้าของซองฝาปิด และช่องซิปที่เพิ่ม) */
export function slotPath(kit: Kit, host: Parameters<Kit["map3"]>[0], cx: number, cy: number, w: number, s: () => number, of: V3): ZipPath {
  const out = kit.m.isLin(host) && host !== "IN" ? -1 : 1, ss = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); }, most = Math.min(1.9, w * 0.2);
  const gap = (u: number) => { const e = s() * w, d = u * w; return e < 0.05 || d >= e ? 0 : most * ss(d / Math.min(2.5, w * 0.35)) * ss((e - d) / Math.min(3, w * 0.4)) * Math.min(1, e / 3); };
  return { len: w, slot: true, of, lining: kit.S().col.lining, tape: (u, sd, v, lift) => { const g = gap(u) / 2; return kit.map3(host, cx + (u - 0.5) * w, cy + sd * (g + (1 - v) * 0.55), out * (lift + 0.03)); }, mid: (u, lift) => { const q = kit.map3(host, cx + (u - 0.5) * w, cy, out * lift); return [q[0], q[1], q[2], q[3] * out, q[4] * out, q[5] * out]; } };
}
