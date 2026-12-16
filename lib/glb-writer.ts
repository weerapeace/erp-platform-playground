/**
 * ตัวเขียนไฟล์โมเดล .glb (glTF 2.0 แบบไบนารี) — เขียนเอง ไม่ต้องลงแพ็กเกจ (คลังโมเดล 3D กลาง รอบ 1 · 2026-12-11)
 *   ใช้ตอน "แยกไฟล์ชุดเป็นทีละโมเดล" + "ย่อรูปพื้นผิว" ในเบราว์เซอร์ (lib/model3d-split.ts) — ไม่มีส่วนที่ต้องใช้เบราว์เซอร์ เทสต์ได้
 *   รองรับ: ตำแหน่ง · ทิศผิว · พิกัดรูป · สีจุด · ดัชนี · วัสดุแบบ PBR (สี โลหะ ความหยาบ รูปสี รูปนูน สีเรืองแสง ความโปร่ง สองหน้า)
 *   ไม่รองรับ: แอนิเมชัน/กระดูก (ต้นไม้ หิน เฟอร์ฯ ไม่ใช้) — ตัดทิ้งตอนแยกชิ้น
 *   ข้อมูลกำกับ (glTF "extras" · 2026-12-16 เจ้าของเลือก "ทำขั้นเล็ก"): ของทั้งโมเดล → โหนดบนสุด · ของแต่ละชิ้น → โหนดชิ้น · ของวัสดุ → วัสดุ
 *     เก็บต่อในไฟล์เฉย ๆ (ยังไม่มีหน้าจอโชว์/ไม่ลงฐานข้อมูล) — ไฟล์ที่อัปจากนี้ไปไม่เสียข้อมูล วันหน้าค่อยทำหน้าอ่าน
 */
export type GlbImage = { bytes: Uint8Array; mime: "image/png" | "image/jpeg" };
export type GlbMaterial = {
  name?: string;
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  map?: number;         // ดัชนีใน images
  normalMap?: number;
  emissive?: [number, number, number];
  alphaMode: "OPAQUE" | "MASK" | "BLEND";
  alphaCutoff?: number;
  doubleSided: boolean;
  /** ข้อมูลกำกับของวัสดุ (glTF extras) — ผ่าน cleanExtras แล้ว */
  extras?: Record<string, unknown>;
};
export type GlbMesh = {
  name: string;
  positions: Float32Array;
  normals?: Float32Array;
  uvs?: Float32Array;
  colors?: Float32Array;
  colorSize?: 3 | 4;
  indices?: Uint32Array | Uint16Array;
  material: number;
  /** ข้อมูลกำกับของชิ้นนี้ (glTF extras บนโหนดชิ้น) — ผ่าน cleanExtras แล้ว */
  extras?: Record<string, unknown>;
};
export type GlbInput = { name: string; meshes: GlbMesh[]; materials: GlbMaterial[]; images: GlbImage[]; /** ข้อมูลกำกับของทั้งโมเดล (โหนดบนสุด) */ extras?: Record<string, unknown> };

/** คีย์ที่โปรแกรมอ่านไฟล์ใส่เองใน userData (ไม่ใช่ข้อมูลของผู้ใช้) — ไม่เก็บ */
const EXTRAS_SKIP = new Set(["gltfExtensions", "transformData", "targetNames"]);
const EXTRAS_MAX_BYTES = 32 * 1024;
/** ล้างข้อมูลกำกับให้เขียนลงไฟล์ได้ปลอดภัย: เหลือแค่ข้อความ/ตัวเลข/จริงเท็จ/รายการ/กลุ่ม (ลึกไม่เกิน 6 ชั้น · ข้อความยาวไม่เกิน 2,000 ตัว)
 *  ตัดของโปรแกรม (วัตถุ 3D · ฟังก์ชัน) · ว่าง = undefined · ใหญ่เกิน 32 KB = ไม่เก็บ (กันไฟล์บวม) */
export function cleanExtras(v: unknown): Record<string, unknown> | undefined {
  const walk = (x: unknown, depth: number): unknown => {
    if (x == null || typeof x === "boolean") return x ?? undefined;
    if (typeof x === "number") return Number.isFinite(x) ? x : undefined;
    if (typeof x === "string") return x.slice(0, 2000);
    if (depth > 6 || typeof x !== "object") return undefined;
    if (Array.isArray(x)) { const a = x.slice(0, 200).map((y) => walk(y, depth + 1)).filter((y) => y !== undefined); return a.length ? a : undefined; }
    const proto = Object.getPrototypeOf(x);
    if (proto !== Object.prototype && proto !== null) return undefined;   // วัตถุ 3D/รูป/บัฟเฟอร์ ฯลฯ
    const o: Record<string, unknown> = {};
    for (const [k, y] of Object.entries(x as Record<string, unknown>).slice(0, 200)) {
      if (EXTRAS_SKIP.has(k)) continue;
      const w = walk(y, depth + 1);
      if (w !== undefined) o[k.slice(0, 100)] = w;
    }
    return Object.keys(o).length ? o : undefined;
  };
  const out = walk(v, 0);
  if (!out || typeof out !== "object" || Array.isArray(out)) return undefined;
  return new TextEncoder().encode(JSON.stringify(out)).byteLength > EXTRAS_MAX_BYTES ? undefined : (out as Record<string, unknown>);
}
/** รวมข้อมูลกำกับจากกลุ่มแม่ลงมาถึงชิ้น (ตัวล่างทับตัวบน) — กลุ่มย่อยในไฟล์ไม่หายตอนแยกชิ้น */
export function mergeExtras(chain: unknown[]): Record<string, unknown> | undefined {
  const o: Record<string, unknown> = {};
  for (const x of chain) { const c = cleanExtras(x); if (c) Object.assign(o, c); }
  return cleanExtras(o);
}

const FLOAT = 5126, U16 = 5123, U32 = 5125, ARRAY = 34962, ELEMENT = 34963;
const pad4 = (n: number) => (n + 3) & ~3;

/** เขียน .glb จากชิ้นส่วน → ไบต์ของไฟล์ */
export function writeGlb(inp: GlbInput): Uint8Array {
  const chunks: Uint8Array[] = [];
  let byteLen = 0;
  const bufferViews: Record<string, unknown>[] = [];
  const accessors: Record<string, unknown>[] = [];
  const addView = (data: Uint8Array, target?: number) => {
    const offset = byteLen;
    chunks.push(data);
    const padded = pad4(data.byteLength);
    if (padded > data.byteLength) chunks.push(new Uint8Array(padded - data.byteLength));
    byteLen += padded;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.byteLength, ...(target ? { target } : {}) });
    return bufferViews.length - 1;
  };
  const bytesOf = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const addAccessor = (a: Float32Array | Uint16Array | Uint32Array, size: number, target: number, minmax = false) => {
    const view = addView(bytesOf(a), target);
    const count = a.length / size;
    const acc: Record<string, unknown> = {
      bufferView: view, componentType: a instanceof Float32Array ? FLOAT : a instanceof Uint16Array ? U16 : U32, count,
      type: size === 1 ? "SCALAR" : `VEC${size}`,
    };
    if (minmax) {
      const mn = new Array(size).fill(Infinity), mx = new Array(size).fill(-Infinity);
      for (let i = 0; i < a.length; i++) { const k = i % size; const v = a[i]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
      acc.min = count ? mn : new Array(size).fill(0); acc.max = count ? mx : new Array(size).fill(0);
    }
    accessors.push(acc);
    return accessors.length - 1;
  };

  const meshes: Record<string, unknown>[] = [], nodes: Record<string, unknown>[] = [{ name: inp.name || "model", children: [] as number[] }];
  for (const m of inp.meshes) {
    if (!m.positions.length) continue;
    const attributes: Record<string, number> = { POSITION: addAccessor(m.positions, 3, ARRAY, true) };
    if (m.normals?.length === m.positions.length) attributes.NORMAL = addAccessor(m.normals, 3, ARRAY);
    if (m.uvs && m.uvs.length === (m.positions.length / 3) * 2) attributes.TEXCOORD_0 = addAccessor(m.uvs, 2, ARRAY);
    const cs = m.colorSize ?? 3;
    if (m.colors && m.colors.length === (m.positions.length / 3) * cs) attributes.COLOR_0 = addAccessor(m.colors, cs, ARRAY);
    const prim: Record<string, unknown> = { attributes, mode: 4 };
    if (m.indices?.length) prim.indices = addAccessor(m.indices, 1, ELEMENT);
    if (m.material >= 0 && m.material < inp.materials.length) prim.material = m.material;
    meshes.push({ name: m.name, primitives: [prim] });
    const ex = cleanExtras(m.extras);
    nodes.push({ name: m.name, mesh: meshes.length - 1, ...(ex ? { extras: ex } : {}) });
    (nodes[0].children as number[]).push(nodes.length - 1);
  }

  const images: Record<string, unknown>[] = inp.images.map((im) => ({ bufferView: addView(im.bytes), mimeType: im.mime }));
  const textures = inp.images.map((_, i) => ({ sampler: 0, source: i }));
  const materials = inp.materials.map((mt) => {
    const pbr: Record<string, unknown> = { baseColorFactor: mt.color.map((v) => clamp01(v)), metallicFactor: clamp01(mt.metallic), roughnessFactor: clamp01(mt.roughness) };
    if (mt.map != null && mt.map < images.length) pbr.baseColorTexture = { index: mt.map };
    const o: Record<string, unknown> = { name: mt.name || "material", pbrMetallicRoughness: pbr, doubleSided: mt.doubleSided };
    if (mt.normalMap != null && mt.normalMap < images.length) o.normalTexture = { index: mt.normalMap };
    if (mt.emissive && mt.emissive.some((v) => v > 0)) o.emissiveFactor = mt.emissive.map((v) => clamp01(v));
    if (mt.alphaMode !== "OPAQUE") o.alphaMode = mt.alphaMode;
    if (mt.alphaMode === "MASK") o.alphaCutoff = mt.alphaCutoff ?? 0.5;
    const ex = cleanExtras(mt.extras);
    if (ex) o.extras = ex;
    return o;
  });
  if ((nodes[0].children as number[]).length === 0) delete nodes[0].children;
  const rootEx = cleanExtras(inp.extras);
  if (rootEx) nodes[0].extras = rootEx;

  const json: Record<string, unknown> = {
    asset: { version: "2.0", generator: "ERP model library" },
    scene: 0, scenes: [{ nodes: [0] }], nodes, buffers: [{ byteLength: byteLen }], bufferViews, accessors,
    ...(meshes.length ? { meshes } : {}), ...(materials.length ? { materials } : {}),
    ...(images.length ? { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] } : {}),
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(jsonBytes.byteLength);
  const total = 12 + 8 + jsonLen + 8 + byteLen;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true); dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20); for (let i = 20 + jsonBytes.byteLength; i < 20 + jsonLen; i++) out[i] = 0x20;
  let p = 20 + jsonLen;
  dv.setUint32(p, byteLen, true); dv.setUint32(p + 4, 0x004e4942, true); p += 8;
  for (const c of chunks) { out.set(c, p); p += c.byteLength; }
  return out;
}
const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);

/** อ่านส่วน JSON ของ .glb (ใช้ในเทสต์ + เช็กไฟล์) */
export function readGlbJson(bytes: Uint8Array): Record<string, unknown> | null {
  if (bytes.byteLength < 20) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(16, true) !== 0x4e4f534a) return null;
  const len = dv.getUint32(12, true);
  try { return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len))); } catch { return null; }
}
