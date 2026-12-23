/**
 * 🧊 ประกอบชิ้น 3D ของกระเป๋า 1 ใบ (รอบ 2 · 2026-12-12) — ใช้ร่วม: model3d-editor (ลายทดสอบ) · กระดานวาง (ผ้าจริง)
 *   มีโมเดลจาก CLO (defaults.model3d) = ผิวจริงของแต่ละชิ้น · ไม่มี = ทรงกล่องอัตโนมัติจากขนาดชิ้น (boxLayout)
 *   ผ้า: texOf(ชิ้น, ชิ้นที่กี่) → รูปผ้าของชิ้นนั้น · สีพื้น/อะไหล่ = สี · ยังไม่วาง = เทาอ่อน
 *   importClo: อ่าน .glb จาก CLO3D ในเบราว์เซอร์ → แยกชิ้น จับคู่ ย่อ → อัปไฟล์รูปทรง (.json) → คืนค่า Lay3d ไปเก็บในแบบตัด
 */
import { loadGltfLoader } from "@/lib/three-loader";
import { r2ImageUrl } from "@/lib/r2-image";
import { isLining, pieceLocal, type HwFinish, type LayFill, type LayGroup, type LayPiece } from "@/lib/fabric-lay";
import {
  MAX_3D_MESHES, MESH_FABRIC, carryMatches, hwMat, look3dMat, boxGeometry, boxLayout, guessRot, matchMeshes, meshCopies, meshFill, meshPiece, meshSides, meshTwins, outwardShare, normUv, pairByPlace, closeOf, shapeFile, shrinkToTarget, triArea, unpackModel,
  type Lay3d, type Mat3d, type PackedModel, type ShapeMesh,
} from "@/lib/fabric-lay-3d";
import type { Bag3dPart } from "./bag-3d";
import type { Bag3dFold } from "./bag-fold";

const shapeCache = new Map<string, Promise<ShapeMesh[]>>();
/** โหลดไฟล์รูปทรงของแบบตัด (จำไว้ทั้งหน้า) */
export function loadShapes(key: string): Promise<ShapeMesh[]> {
  let p = shapeCache.get(key);
  if (!p) {
    const url = r2ImageUrl(key);
    p = fetch(url ?? "").then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); }).then((j) => unpackModel(j as PackedModel));
    p.catch(() => shapeCache.delete(key));
    shapeCache.set(key, p);
  }
  return p;
}

export type PieceLook = { tex?: HTMLCanvasElement | null; color?: string | null; mat?: Mat3d };
const GREY = "#e2e8f0";
/** ผ้าไม่มีชิ้นแบบตัด เมื่อหน้าไม่ได้ส่งตัวทาเอง: สีพื้น = สีนั้น · กลุ่ม = สีกลุ่ม · ผ้าลาย = เทา */
export function defaultMeshLook(f: LayFill, groups?: LayGroup[] | null): PieceLook {
  if (f.kind === "plain") return { color: f.color, ...(f.look ? { mat: look3dMat(f.look) } : {}) };
  if (f.kind === "group") { const g = groups?.find((x) => x.key === f.group); return { color: g?.color ?? GREY, ...(g?.look ? { mat: look3dMat(g.look) } : {}) }; }
  return { color: GREY };
}

/** ชิ้น 3D ของกระเป๋าใบนี้ · look(ชิ้น, ชิ้นที่กี่) · hardware = สีของชิ้นที่ "ไม่ใช่ผ้า" */
/** opts.lining = โชว์ชั้นซับ (ค่าเริ่ม โชว์) · ปิด = โมเดล CLO ซ่อนชิ้นซับ · กล่องอัตโนมัติไม่ทำผิวใน */
/** ชื่อชั้นที่ไม่ใช่ชิ้นผ้า: ด้ายเย็บของ CLO (Topstitch / BakedInstancedTrim) · ก้อนรองทรง (Avatar) */
export const NOT_CLOTH = /topstitch|bakedinstancedtrim|avatar/i;

/** opts.meshLook = หน้าตาของชิ้นที่เป็น "ผ้าไม่มีชิ้นแบบตัด" (piece = "fabric") · aspect = กว้าง/สูงของชิ้น · area ซม.² · ไม่ส่ง = สีพื้น/กลุ่ม (opts.groups) · ผ้าลาย = เทา */
export type MeshLook = (f: LayFill, info: { key: string; area: number; aspect: number }) => PieceLook | Promise<PieceLook>;
/** opts.hwFinish = ผิวอะไหล่ (เงา/ด้าน/รมดำ) · opts.th = ป้ายภาษา (ชื่อชิ้นตอนชี้เมาส์) */
export async function bagParts(model: Lay3d | null | undefined, pieces: LayPiece[], look: (p: LayPiece, copy: number) => PieceLook | Promise<PieceLook>, hardware: string | null, hot?: string | null, opts: { lining?: boolean; meshLook?: MeshLook; groups?: LayGroup[] | null; hwFinish?: HwFinish | null; th?: (a: string, b: string) => string } = {}): Promise<{ parts: Bag3dPart[]; real: boolean; /** ท่าปิดปาก (ถ้าตั้งไว้) → ส่งต่อให้ Bag3DView */ fold?: Bag3dFold }> {
  const tt = opts.th ?? ((a: string) => a);
  const hwm = hwMat(opts.hwFinish);
  const showLining = opts.lining !== false;
  if (model?.file) {
    // ทรงทิ้งตัว (ถ้าเปิดใช้) · โหลดไม่ได้/ชิ้นไม่ครบ = ทรงเดิม
    const want = shapeFile(model);
    let shapes = await loadShapes(want).catch((e) => { if (want === model.file) throw e; return [] as ShapeMesh[]; });
    const lost = want !== model.file && shapes.length !== model.meshes.length;
    if (lost) shapes = await loadShapes(model.file);
    const cl = lost ? null : closeOf(model), fold: Bag3dFold | undefined = cl ? { file: cl.file, secs: cl.params.secs, first: !!cl.first } : undefined;
    const copies = meshCopies(model.meshes);
    const pair = pairByPlace(shapes);
    const twins = meshTwins(model.meshes, pair);
    const sides = meshSides(model.meshes, pair);
    // ผิวคู่ที่จับทั้งสองตัว: เก็บผิวที่หันออกจากจุดกลางมากกว่า
    let cx = 0, cy = 0, cz = 0, cn = 0;
    for (const s of shapes) for (let k = 0; k < s.pos.length; k += 3) { cx += s.pos[k]; cy += s.pos[k + 1]; cz += s.pos[k + 2]; cn++; }
    const C: [number, number, number] = cn ? [cx / cn, cy / cn, cz / cn] : [0, 0, 0];
    const drop = new Set<number>();
    for (let i = 0; i + 1 < shapes.length; i++) {
      if (sides[i] !== "front" || sides[i + 1] !== "front" || drop.has(i)) continue;
      drop.add(outwardShare(shapes[i].pos, shapes[i].idx, C) >= outwardShare(shapes[i + 1].pos, shapes[i + 1].idx, C) ? i + 1 : i);
      i++;
    }
    const parts: Bag3dPart[] = [];
    for (let i = 0; i < shapes.length; i++) {
      const s = shapes[i], m = model.meshes[i];
      if (!s.idx.length || sides[i] === "hide" || drop.has(i)) continue;   // ผิวอีกด้านของผ้าผืนที่จับแล้ว = ผิวที่จับโชว์ 2 ด้านแทน
      const key = `m${i}`;
      const base = { key, pos: s.pos, uv: s.uv, idx: s.idx, rot: m?.rot ?? 0, flip: !!m?.flip, hot: hot === key };
      if (m?.piece === "none") { parts.push({ ...base, color: hardware ?? "#a1a1aa", mat: hwm, hw: true, label: tt("อะไหล่", "Hardware") }); continue; }
      // ชั้นคู่ (ผิวใน/ขอบ) ที่ยังไม่จับ = ใช้ชิ้นของชั้นหลัก
      const tw = !m?.piece ? twins[i] : null;
      const src = tw != null ? model.meshes[tw] : m;
      const ci = tw != null ? tw : i;
      // ผ้าที่ไม่มีชิ้นแบบตัด (ตัวเอง หรือชั้นหลักที่ตาม)
      if (src?.piece === MESH_FABRIC) {
        const ss = shapes[ci] ?? s, f = meshFill(src);
        const info = { key: `m${src.same ?? ci}`, area: src.area || 0, aspect: ss.uvBox[1] > 0 ? ss.uvBox[0] / ss.uvBox[1] : 1 };
        const l = opts.meshLook ? await opts.meshLook(f, info) : defaultMeshLook(f, opts.groups);
        const own = tw != null ? { rot: src.rot ?? 0, flip: !!src.flip, under: true, hot: base.hot || hot === `m${tw}` } : {};
        parts.push({ ...base, ...own, tex: l.tex ?? null, color: l.color ?? (l.tex ? null : GREY), ...(l.mat ? { mat: l.mat } : {}), label: tt("ผ้า (ไม่มีชิ้นแบบตัด)", "Fabric (no pattern piece)") });
        continue;
      }
      const p = src ? meshPiece(src, pieces) : null;
      if (!p) { parts.push({ ...base, color: GREY }); continue; }
      if (!showLining && isLining(p)) continue;
      const l = await look(p, copies[ci] ?? 0);
      const own = tw != null ? { rot: src?.rot ?? 0, flip: !!src?.flip, under: true, hot: base.hot || hot === `m${tw}` } : {};
      parts.push({ ...base, ...own, tex: l.tex ?? null, color: l.color ?? (l.tex ? null : GREY), ...(l.mat ? { mat: l.mat } : {}), hot: (own.hot ?? base.hot) || (!!hot && hot === p.id), piece: p.id, copy: copies[ci] ?? 0, label: `${p.name}${p.count > 1 ? ` ${(copies[ci] ?? 0) + 1}` : ""}` });
    }
    return { parts, real: true, ...(fold ? { fold } : {}) };
  }
  const L = boxLayout(pieces);
  if (!L) return { parts: [], real: false };
  const parts: Bag3dPart[] = [];
  for (const g of boxGeometry(L)) {
    const l = g.piece ? await look(g.piece, g.copy) : {};
    let rot = 0;
    if (g.piece && /^(front|back|left|right|bottom)$/.test(g.key)) {
      const lc = pieceLocal(g.piece, false), P = lc.sew.length ? lc.sew : lc.cut;
      const xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      const fw = g.key === "left" || g.key === "right" ? L.d : L.w, fh = g.key === "bottom" ? L.d : L.h;
      rot = guessRot(fw, fh, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    }
    // ด้านในกล่อง = ผ้าซับที่ประกบชิ้นนี้ (หรือชิ้นซับส่วนเดียวกัน)
    const lp = showLining && g.piece ? pieces.find((q) => isLining(q) && q.attach?.to === g.piece!.id && q.attach.how === "backs") ?? pieces.find((q) => isLining(q) && q.part === g.piece!.part) ?? null : null;
    const li = lp ? await look(lp, Math.min(g.copy, lp.count - 1)) : null;
    const inner = li && (li.tex || li.color) ? { tex: li.tex ?? null, color: li.color ?? null, ...(li.mat ? { mat: li.mat } : {}) } : undefined;
    parts.push({ key: g.key, pos: g.pos, uv: g.uv, idx: g.idx, rot, inner, tex: l.tex ?? null, color: l.color ?? (l.tex ? null : g.key.startsWith("handle") ? hardware ?? "#6b4a2e" : GREY), ...(l.mat ? { mat: l.mat } : {}), hot: hot === g.key || (!!hot && g.piece?.id === hot), ...(g.piece ? { piece: g.piece.id, copy: g.copy, label: g.piece.name } : {}) });
  }
  return { parts, real: false };
}

/** ตัดรูปผ้า/วัสดุออกจาก .glb ก่อนอ่าน (ใช้แค่รูปทรง) — ไม่ต้องแกะรูปหลายสิบ MB · รูปแบบไม่ตรง = คืนตัวเดิม */
function glbShapeOnly(buf: ArrayBuffer): ArrayBuffer {
  try {
    const v = new DataView(buf);
    if (v.getUint32(0, true) !== 0x46546c67 || v.getUint32(16, true) !== 0x4e4f534a) return buf;
    const len = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))) as { images?: unknown; textures?: unknown; materials?: unknown; samplers?: unknown; meshes?: { primitives?: { material?: number }[] }[] };
    delete j.images; delete j.textures; delete j.materials; delete j.samplers;
    for (const m of j.meshes ?? []) for (const p of m.primitives ?? []) delete p.material;
    let s = JSON.stringify(j); let u = new TextEncoder().encode(s);
    if (u.length % 4) { s += " ".repeat(4 - (u.length % 4)); u = new TextEncoder().encode(s); }
    const rest = new Uint8Array(buf, 20 + len), out = new Uint8Array(20 + u.length + rest.length), o = new DataView(out.buffer);
    out.set(new Uint8Array(buf, 0, 20)); out.set(u, 20); out.set(rest, 20 + u.length);
    o.setUint32(8, out.length, true); o.setUint32(12, u.length, true);
    return out.buffer;
  } catch { return buf; }
}

/** อ่าน .glb จาก CLO3D → อัปไฟล์รูปทรง → ค่า Lay3d (pieces = ชิ้นของไซส์แรก) */
/** base = โมเดลตอนปิด (ตอนอัปโมเดลตอนเปิด) → ชิ้นที่ตรงกันใช้คู่เดิม */
export async function importClo(file: File, pieces: LayPiece[], upload: (blob: Blob, name: string) => Promise<string>, th: (a: string, b: string) => string, base?: Lay3d | null): Promise<Lay3d> {
  if (file.size > 300 * 1024 * 1024) throw new Error(th("ไฟล์ใหญ่เกิน 300MB — ตอนส่งออกจาก CLO ลดความละเอียด (Particle distance) ก่อน", "File over 300MB — lower the detail when exporting from CLO"));
  const T = await loadGltfLoader();
  const buf = glbShapeOnly(await file.arrayBuffer());
  const gltf: { scene: { updateMatrixWorld: (b: boolean) => void; traverse: (f: (o: unknown) => void) => void } } = await new Promise((res, rej) => new T.GLTFLoader().parse(buf, "", res, (e: unknown) => rej(e)));
  gltf.scene.updateMatrixWorld(true);
  type M = { name: string; pos: Float32Array; uv: Float32Array | null; idx: Uint32Array; area: number };
  const raw: M[] = [];
  gltf.scene.traverse((o0) => {
    const o = o0 as { isMesh?: boolean; isSkinnedMesh?: boolean; name?: string; parent?: { name?: string }; geometry: { clone: () => { applyMatrix4: (m: unknown) => void; attributes: Record<string, { count: number; getX: (i: number) => number; getY: (i: number) => number; getZ: (i: number) => number } | undefined>; index: { count: number; getX: (i: number) => number } | null } }; matrixWorld: unknown };
    if (!o.isMesh || o.isSkinnedMesh) return;
    if (NOT_CLOTH.test(`${o.name ?? ""} ${o.parent?.name ?? ""}`)) return;   // ด้ายเย็บ CLO (หลายร้อยเส้น) · ก้อนรองทรง avatar = ไม่ใช่ชิ้นผ้า
    const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    const pa = g.attributes.position; if (!pa || pa.count < 3) return;
    const pos = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) { pos[i * 3] = pa.getX(i); pos[i * 3 + 1] = pa.getY(i); pos[i * 3 + 2] = pa.getZ(i); }
    const ua = g.attributes.uv;
    let uv: Float32Array | null = null;
    if (ua && ua.count === pa.count) { uv = new Float32Array(ua.count * 2); for (let i = 0; i < ua.count; i++) { uv[i * 2] = ua.getX(i); uv[i * 2 + 1] = ua.getY(i); } }
    const idx = g.index ? Uint32Array.from({ length: g.index.count }, (_, i) => g.index!.getX(i)) : Uint32Array.from({ length: pa.count - (pa.count % 3) }, (_, i) => i);
    if (idx.length < 3) return;
    raw.push({ name: (o.name || o.parent?.name || `mesh ${raw.length + 1}`).slice(0, 80), pos, uv, idx, area: triArea(pos, idx) });
  });
  if (!raw.length) throw new Error(th("ไม่พบชิ้นในไฟล์ — ตอนส่งออกจาก CLO เลือก GLB และเอาตัวคน (avatar) ออก", "No pieces found — export GLB from CLO without the avatar"));
  // เกินจำนวน = เก็บชิ้นใหญ่สุด แต่คงลำดับเดิมในไฟล์ (ผิวนอก · ผิวใน · ขอบ ของ CLO ต้องติดกัน — เรียงตามขนาด = ผิวในไปจับคนละชิ้น ลายด่าง · เจ้าของเจอ 2026-12-17)
  const keep = raw.length > MAX_3D_MESHES ? new Set([...raw].sort((a, b) => b.area - a.area).slice(0, MAX_3D_MESHES)) : null;
  const list = keep ? raw.filter((x) => keep.has(x)) : raw;
  let span = 0;
  { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const x of list) for (let i = 0; i < x.pos.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], x.pos[i]); hi[k] = Math.max(hi[k], x.pos[i]); } span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); }
  const m = matchMeshes(list.map((x) => ({ name: x.name, area: x.area })), pieces, span);
  if (base?.meshes.length) m.meshes = carryMatches(base.meshes, m.meshes).meshes;
  const shapes: ShapeMesh[] = list.map((x, i) => {
    const n = normUv(x.pos, x.uv);
    const mm = m.meshes[i], p = mm.piece ? pieces.find((q) => q.id === mm.piece) : null;
    if (p) {
      const lc = pieceLocal(p, false), P = lc.sew.length ? lc.sew : lc.cut, xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      const r = guessRot(n.w, n.h, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      if (r) mm.rot = 1;
    }
    return { name: x.name, pos: x.pos, uv: n.uv, idx: x.idx, uvBox: [n.w, n.h] };
  });
  const s = shrinkToTarget(shapes, m.scale);
  if (s.json.length > 3_900_000) throw new Error(th("โมเดลละเอียดเกินไป ย่อแล้วยังเกิน 4MB — ตอนส่งออกจาก CLO ลดความละเอียดก่อน", "Model too detailed even after shrinking — lower the detail in CLO"));
  const key = await upload(new Blob([s.json], { type: "application/json" }), "model3d.json");
  shapeCache.set(key, Promise.resolve(unpackModel(s.packed)));
  return { file: key, src: file.name.slice(0, 120), bytes: s.json.length, srcBytes: file.size, scale: m.scale, diff: m.diff, tris: s.tris, meshes: m.meshes, at: new Date().toISOString() };
}
