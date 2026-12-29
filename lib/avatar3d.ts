/**
 * ตัวละคร 3D ในบัญชี (ของกลาง ใช้ทั้งหน้าจอ/API/เทสต์) — docs/avatar-3d.md หัวข้อ "เก็บกับบัญชี"
 *   เก็บอะไร : ตัวที่แต่งอยู่ (look) · หน้าที่ปั้นเอง (face) · ตัวละครของฉัน (slot) · ลุคแต่งหน้า (makeup) · ชุดผม (hair) · ชิ้นที่นำเข้า (piece) · โลโก้กระเป๋า (logo) · ท่ามือของฉัน (hand) · เทศกาล (fest)
 *   เก็บที่ไหน: ตาราง avatar3d_items (ของใครของมัน อ่าน/เขียนผ่าน /api/avatar-3d เท่านั้น) · รูปโปรไฟล์ = user_profiles.avatar_3d
 *   กติกาสองเครื่อง (planSync): ของที่ "หาย" จากเครื่อง = ดึงกลับ · ลบจริงเฉพาะที่ผู้ใช้กดลบ · แก้ชนกัน = เก็บไว้ทั้งสองตัว ไม่ทับเงียบ ๆ (เทศกาล = รวมรายการเข้าด้วยกัน)
 */
export * from "@/lib/avatar3d-pic";

export const A3D_KINDS = ["look", "slot", "makeup", "hair", "piece", "logo", "hand", "fest", "face", "real"] as const;
export type A3dKind = (typeof A3D_KINDS)[number];
export const isA3dKind = (v: unknown): v is A3dKind => typeof v === "string" && (A3D_KINDS as readonly string[]).includes(v);
/** รหัสของ "ตัวที่แต่งอยู่" (คนละ 1 ตัว) */
export const A3D_LOOK_ID = "look";
export const A3D_ID = /^[a-z0-9][a-z0-9_-]{2,39}$/i;
/** จำนวนสูงสุดต่อคน (เผื่อมากกว่าที่หน้า 3D ให้เก็บ เพราะแก้ชนกันแล้วเก็บเพิ่มอีกตัว) */
export const A3D_MAX: Record<A3dKind, number> = { look: 1, slot: 60, makeup: 60, hair: 60, piece: 200, logo: 40, hand: 60, fest: 60, face: 60, real: 200 };
export const A3D_DATA_MAX = 450_000;               // ตัวอักษรของค่าต่อ 1 ชิ้น (รูปโลโก้ฝังในค่า)
export const A3D_PIECE_MAX = 10 * 1024 * 1024;     // ชิ้นที่นำเข้า 1 ชิ้น
export const A3D_TOTAL_MAX = 100 * 1024 * 1024;    // ไฟล์ทั้งหมดต่อคน
export const A3D_CHUNK = 3 * 1024 * 1024;          // ส่งทีละก้อน (Vercel รับ ~4.5 MB ต่อครั้ง)
export const A3D_TRASH_DAYS = 30;

export type A3dRow = {
  id: string; kind: A3dKind; name: string | null; data: Record<string, unknown>; rev: number;
  bytes: number; file: A3dFile | null; deleted: boolean; deleted_at: string | null; updated_at: string;
};
export type A3dFile = { up: string; parts: number };
/** ของที่ส่งขึ้นไปเก็บ · file: undefined = ไม่เปลี่ยนไฟล์ */
export type A3dPut = { id: string; kind: A3dKind; name?: string | null; data?: Record<string, unknown>; rev: number; deleted?: boolean; file?: A3dFile & { bytes: number } };

// ── ลายนิ้วมือของค่า (รู้ว่าเปลี่ยนไหม โดยไม่ต้องเทียบทั้งก้อน) ─────────────────────────
/** JSON เรียงชื่อช่องแล้ว — ฐานข้อมูลสลับลำดับช่องได้ ลายนิ้วมือต้องเท่าเดิม */
export function stableJson(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
  if (Array.isArray(v)) return `[${v.map((x) => stableJson(x)).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(",")}}`;
}
export function hashText(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
/** ช่องที่ไม่นับว่า "แก้": แท็บที่เปิดค้าง · รูปปุ่มเล็ก (ถ่ายใหม่ได้จากค่าเดิม) */
const pure = (v: Record<string, unknown>): Record<string, unknown> => {
  const { tab: _t, ...rest } = v; void _t;
  return rest;
};
export function itemHash(kind: A3dKind, data: Record<string, unknown>): string {
  const { img: _i, th: _h, ...d } = data; void _i; void _h;
  if (kind === "look") return hashText(stableJson(pure(d)));
  if (d.s && typeof d.s === "object") return hashText(stableJson({ ...d, s: pure(d.s as Record<string, unknown>) }));
  return hashText(stableJson(kind === "logo" ? data : d));
}

/** ลายนิ้วมือของ "หน้าตา" (ชื่อเปลี่ยนไม่ต้องถ่ายรูปใหม่) */
export const lookSig = (look: Record<string, unknown>): string => { const { nm: _n, ...d } = look; void _n; return itemHash("look", d); };

/** เทศกาลเดียวกันถูกแก้จากสองเครื่อง: รวมรายการเสื้อผ้าของทั้งคู่ · ชื่อและแสงใช้ของเครื่องนี้ก่อน · ลบไว้ต้องลบทั้งคู่ถึงจะนับว่าลบ */
export function mergeFest(mine: Record<string, unknown>, theirs: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...theirs, ...mine }, a = mine.a, b = theirs.a;
  if (Array.isArray(a) && Array.isArray(b)) out.a = [...new Set([...a, ...b])].slice(0, 80);
  if (!(mine.h && theirs.h)) delete out.h;
  return out;
}

// ── เทียบเครื่องกับบัญชี ─────────────────────────────────────────────────────
export type LocalItem = { id: string; kind: A3dKind; hash: string };
/** ที่ตกลงกันไว้ครั้งล่าสุด: รุ่นในบัญชี + ลายนิ้วมือของค่า */
export type SyncBase = Record<string, { rev: number; h: string }>;
export type RemoteItem = { id: string; kind: A3dKind; hash: string; rev: number; deleted: boolean };
export type SyncStep =
  | { do: "same"; id: string; rev: number; h: string }
  | { do: "push"; id: string; kind: A3dKind; rev: number }          // เครื่อง → บัญชี (rev = รุ่นที่เห็นในบัญชี · 0 = ของใหม่)
  | { do: "pull"; id: string; kind: A3dKind }                       // บัญชี → เครื่อง
  | { do: "keepBoth"; id: string; kind: A3dKind; rev: number }      // ชนกัน: ของในบัญชีเก็บเป็นตัวใหม่ แล้วส่งของเครื่องนี้ขึ้น
  | { do: "swapLook"; id: string }                                  // เครื่องใหม่: ใช้ตัวในบัญชี · ตัวที่แต่งค้างในเครื่องเก็บเป็นตัวละครเพิ่ม
  | { do: "delete"; id: string; kind: A3dKind; rev: number }
  | { do: "drop"; id: string; kind: A3dKind }                       // ถูกลบจากเครื่องอื่น → เอาออกจากเครื่องนี้
  | { do: "forget"; id: string };

export function planSync(p: { local: LocalItem[]; gone: string[]; base: SyncBase; remote: RemoteItem[]; /** ตัวที่แต่งอยู่ในเครื่องนี้ยังเป็นค่าเริ่มต้น */ lookIsNew: boolean }): SyncStep[] {
  const L = new Map(p.local.map((x) => [x.id, x])), R = new Map(p.remote.map((x) => [x.id, x])), gone = new Set(p.gone);
  const out: SyncStep[] = [];
  for (const id of new Set([...L.keys(), ...R.keys(), ...Object.keys(p.base), ...gone])) {
    const l = L.get(id), r = R.get(id), b = p.base[id];
    if (gone.has(id) && !l) {
      out.push(r && !r.deleted ? { do: "delete", id, kind: r.kind, rev: r.rev } : { do: "forget", id });
      continue;
    }
    if (!l && !r) { out.push({ do: "forget", id }); continue; }
    if (!l) { out.push(r!.deleted ? { do: "forget", id } : { do: "pull", id, kind: r!.kind }); continue; }
    if (!r) { out.push({ do: "push", id, kind: l.kind, rev: 0 }); continue; }
    if (r.kind !== l.kind) continue;   // รหัสชนกันข้ามชนิด (ไม่ควรเกิด) → ไม่แตะ
    if (l.hash === r.hash && !r.deleted) { out.push({ do: "same", id, rev: r.rev, h: l.hash }); continue; }
    const dirty = !b || b.h !== l.hash;
    if (r.deleted) { out.push(dirty ? { do: "push", id, kind: l.kind, rev: r.rev } : { do: "drop", id, kind: l.kind }); continue; }
    if (id === A3D_LOOK_ID && !b) { out.push(p.lookIsNew ? { do: "pull", id, kind: "look" } : { do: "swapLook", id }); continue; }
    if (!dirty) { out.push(b.rev === r.rev ? { do: "same", id, rev: r.rev, h: l.hash } : { do: "pull", id, kind: l.kind }); continue; }   // รุ่นเดิม = ต่างแค่ค่าที่หน้า 3D เติมให้เอง
    out.push(b && b.rev === r.rev ? { do: "push", id, kind: l.kind, rev: r.rev } : { do: "keepBoth", id, kind: l.kind, rev: r.rev });
  }
  return out;
}

// ── ก้อนหนักของชิ้นที่นำเข้า (จุดภาพ/รูปทรงที่บีบแล้ว) ↔ ไฟล์เดียว ─────────────────────
const TA = { u8: Uint8Array, u16: Uint16Array, u32: Uint32Array, i8: Int8Array, i16: Int16Array, i32: Int32Array, f32: Float32Array } as const;
type TaName = keyof typeof TA;
const taName = (v: ArrayBufferView): TaName | null => (Object.keys(TA) as TaName[]).find((k) => v.constructor.name === TA[k].name) ?? null;
const MAGIC = 0x33444131;   // "1AD3"
export async function encodePiece(rec: Record<string, unknown>): Promise<Uint8Array> {
  const parts: Uint8Array[] = []; let at = 0;
  const push = (u: Uint8Array) => { const o = at; parts.push(u); at += u.byteLength; return o; };
  const walk = async (v: unknown, depth: number): Promise<unknown> => {
    if (depth > 8) throw new Error("too deep");
    if (ArrayBuffer.isView(v)) {
      const k = taName(v); if (!k) throw new Error("unknown array");
      return { $a: k, o: push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)), n: v.byteLength };
    }
    if (typeof Blob !== "undefined" && v instanceof Blob) { const u = new Uint8Array(await v.arrayBuffer()); return { $b: v.type, o: push(u), n: u.byteLength }; }
    if (Array.isArray(v)) return Promise.all(v.map((x) => walk(x, depth + 1)));
    if (v && typeof v === "object") { const o: Record<string, unknown> = {}; for (const [k, x] of Object.entries(v)) if (typeof x !== "function" && x !== undefined) o[k] = await walk(x, depth + 1); return o; }
    return v;
  };
  // เดินทีละช่องตามลำดับ (ตำแหน่งในไฟล์ต้องเรียงกัน)
  const head: Record<string, unknown> = {}; for (const [k, x] of Object.entries(rec)) if (typeof x !== "function" && x !== undefined) head[k] = await walk(x, 1);
  const h = new TextEncoder().encode(JSON.stringify(head));
  const out = new Uint8Array(8 + h.byteLength + at);
  const dv = new DataView(out.buffer); dv.setUint32(0, MAGIC, true); dv.setUint32(4, h.byteLength, true); out.set(h, 8);
  let q = 8 + h.byteLength; for (const u of parts) { out.set(u, q); q += u.byteLength; }
  return out;
}
/** อ่านกลับ — ข้อมูลเป็น "ของนอก" เสมอ: ตรวจหัว ตำแหน่ง ชนิดรูป ไม่เชื่อขนาดที่เขียนมา */
export function decodePiece(buf: Uint8Array): Record<string, unknown> {
  const bad = () => new Error("ไฟล์ชิ้นนี้อ่านไม่ได้");
  if (buf.byteLength < 10) throw bad();
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength), n = dv.getUint32(4, true);
  if (dv.getUint32(0, true) !== MAGIC || n > buf.byteLength - 8) throw bad();
  const body = 8 + n;
  const cut = (o: unknown, len: unknown) => {
    if (!Number.isInteger(o) || !Number.isInteger(len) || (o as number) < 0 || (len as number) < 0 || body + (o as number) + (len as number) > buf.byteLength) throw bad();
    return buf.slice(body + (o as number), body + (o as number) + (len as number));
  };
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > 9) throw bad();
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>;
    if (typeof o.$a === "string") {
      if (!Object.hasOwn(TA, o.$a)) throw bad();
      const u = cut(o.o, o.n), C = TA[o.$a as TaName]; if (u.byteLength % C.BYTES_PER_ELEMENT) throw bad();
      return new C(u.buffer, 0, u.byteLength / C.BYTES_PER_ELEMENT);
    }
    if (typeof o.$b === "string") return new Blob([cut(o.o, o.n)], { type: /^image\/(png|jpeg|webp)$/.test(o.$b) ? o.$b : "application/octet-stream" });
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) if (k !== "__proto__") out[k] = walk(x, depth + 1);
    return out;
  };
  let head: unknown; try { head = JSON.parse(new TextDecoder().decode(buf.subarray(8, body))); } catch { throw bad(); }
  if (!head || typeof head !== "object" || Array.isArray(head)) throw bad();
  return walk(head, 0) as Record<string, unknown>;
}
