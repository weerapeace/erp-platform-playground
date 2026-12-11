/**
 * อ่านไฟล์ .obj / .mtl (คลังโมเดล 3D กลาง · รอบ 3) — ตัวอ่านเล็ก ๆ ของเราเอง (ไม่ต้องโหลดไลบรารีเพิ่ม)
 *   - แยกชิ้นตาม o / g · ภายในชิ้นแบ่งตามวัสดุ (usemtl) · หน้าหลายเหลี่ยม → สามเหลี่ยมแบบพัด
 *   - ได้ข้อมูลเปล่า ๆ (ตัวเลข) — ฝั่ง lib/model3d-split ประกอบเป็นโมเดล three.js ต่อ
 *   - ไม่รองรับ: เส้นโค้ง/พื้นผิว NURBS · หน้า (f) ที่อ้างจุดไม่มีจริงจะข้ามไป
 * คู่มือ docs/models3d-library.md
 */

export type ObjGroup = { material: string; positions: Float32Array; normals: Float32Array | null; uvs: Float32Array | null };
export type ObjObject = { name: string; groups: ObjGroup[] };
export type ObjMaterial = { color: [number, number, number]; opacity: number; map: string | null; normalMap: string | null };

/** อ่าน .obj → รายการชิ้น (แต่ละชิ้นแบ่งกลุ่มตามวัสดุ) */
export function parseObj(text: string): { objects: ObjObject[]; mtllibs: string[] } {
  const P: number[] = [], N: number[] = [], U: number[] = [];
  const mtllibs: string[] = [];
  type Acc = { p: number[]; n: number[]; u: number[]; hasN: boolean; hasU: boolean };
  const objects: { name: string; groups: Map<string, Acc> }[] = [];
  let cur: { name: string; groups: Map<string, Acc> } | null = null;
  let mat = "";
  const obj = () => { if (!cur) { cur = { name: "", groups: new Map() }; objects.push(cur); } return cur; };
  const acc = () => {
    const o = obj(); let a = o.groups.get(mat);
    if (!a) { a = { p: [], n: [], u: [], hasN: true, hasU: true }; o.groups.set(mat, a); }
    return a;
  };
  const idx = (s: string | undefined, len: number) => {
    if (!s) return -1;
    const i = parseInt(s, 10);
    if (!Number.isFinite(i) || i === 0) return -1;
    return i > 0 ? i - 1 : len + i;
  };
  const lines = text.split(/\r?\n/);
  for (let li = 0; li < lines.length; li++) {
    let line = lines[li];
    while (line.endsWith("\\") && li + 1 < lines.length) line = line.slice(0, -1) + " " + lines[++li];
    const s = line.trim();
    if (!s || s[0] === "#") continue;
    const parts = s.split(/\s+/), k = parts[0];
    if (k === "v") P.push(+parts[1] || 0, +parts[2] || 0, +parts[3] || 0);
    else if (k === "vn") N.push(+parts[1] || 0, +parts[2] || 0, +parts[3] || 0);
    else if (k === "vt") U.push(+parts[1] || 0, +parts[2] || 0);
    else if (k === "o" || k === "g") {
      const name = parts.slice(1).join(" ");
      // g ซ้อนใน o เดียวกัน (ไฟล์บางโปรแกรมใส่ g ทุกวัสดุ) — ถ้าชิ้นปัจจุบันยังว่างให้แค่เปลี่ยนชื่อ
      const c = cur as { name: string; groups: Map<string, Acc> } | null;
      if (c && ![...c.groups.values()].some((a) => a.p.length)) { c.name = c.name || name; continue; }
      if (k === "g" && c && objects.length && c.name && name === c.name) continue;
      cur = { name, groups: new Map() }; objects.push(cur);
    } else if (k === "usemtl") mat = parts.slice(1).join(" ");
    else if (k === "mtllib") mtllibs.push(...parts.slice(1));
    else if (k === "f" && parts.length >= 4) {
      const vs = parts.slice(1).map((t) => t.split("/"));
      const pc = P.length / 3, uc = U.length / 2, nc = N.length / 3;
      const ref = vs.map((v) => [idx(v[0], pc), idx(v[1], uc), idx(v[2], nc)]);
      if (ref.some((r) => r[0] < 0 || r[0] >= pc)) continue;
      const a = acc();
      for (let i = 1; i < ref.length - 1; i++) for (const r of [ref[0], ref[i], ref[i + 1]]) {
        a.p.push(P[r[0] * 3], P[r[0] * 3 + 1], P[r[0] * 3 + 2]);
        if (r[2] >= 0 && r[2] < nc) a.n.push(N[r[2] * 3], N[r[2] * 3 + 1], N[r[2] * 3 + 2]); else a.hasN = false;
        if (r[1] >= 0 && r[1] < uc) a.u.push(U[r[1] * 2], U[r[1] * 2 + 1]); else a.hasU = false;
      }
    }
  }
  const out: ObjObject[] = [];
  objects.forEach((o, i) => {
    const groups: ObjGroup[] = [];
    o.groups.forEach((a, m) => {
      if (!a.p.length) return;
      groups.push({ material: m, positions: new Float32Array(a.p), normals: a.hasN ? new Float32Array(a.n) : null, uvs: a.hasU ? new Float32Array(a.u) : null });
    });
    if (groups.length) out.push({ name: o.name || `piece ${i + 1}`, groups });
  });
  return { objects: out, mtllibs };
}

/** อ่าน .mtl → วัสดุตามชื่อ (สี Kd · ความทึบ d/Tr · รูปพื้นผิว map_Kd · ลายนูน map_Bump/norm) */
export function parseMtl(text: string): Record<string, ObjMaterial> {
  const out: Record<string, ObjMaterial> = {};
  let cur: ObjMaterial | null = null;
  const file = (parts: string[]) => {
    // ตัดตัวเลือกแบบ -bm 1 / -s 1 1 1 ออก เหลือชื่อไฟล์ท้ายบรรทัด
    const rest = parts.slice(1); let i = 0;
    while (i < rest.length && rest[i].startsWith("-")) { i++; while (i < rest.length && /^-?[\d.]+$/.test(rest[i])) i++; }
    const f = rest.slice(i).join(" ");
    return f ? f.replace(/\\/g, "/") : null;
  };
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim(); if (!s || s[0] === "#") continue;
    const parts = s.split(/\s+/), k = parts[0].toLowerCase();
    if (k === "newmtl") { cur = { color: [0.8, 0.8, 0.8], opacity: 1, map: null, normalMap: null }; out[parts.slice(1).join(" ")] = cur; continue; }
    if (!cur) continue;
    if (k === "kd") cur.color = [+parts[1] || 0, +(parts[2] ?? parts[1]) || 0, +(parts[3] ?? parts[1]) || 0];
    else if (k === "d") cur.opacity = Math.min(1, Math.max(0, +parts[1]));
    else if (k === "tr") cur.opacity = Math.min(1, Math.max(0, 1 - +parts[1]));
    else if (k === "map_kd") cur.map = file(parts);
    else if (k === "map_bump" || k === "bump" || k === "norm") cur.normalMap = file(parts);
  }
  return out;
}

/** ชื่อไฟล์ท้ายพาธ (ตัวพิมพ์เล็ก) — ใช้จับคู่ไฟล์ที่ลากมาพร้อมกัน */
export const baseName = (p: string) => decodeURIComponent(p.split(/[\\/]/).pop() || "").toLowerCase();
