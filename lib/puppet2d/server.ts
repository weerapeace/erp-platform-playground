/** สตูดิโอขยับรูปวาด — ตัวช่วยฝั่ง API: ตาราง + ตรวจข้อมูลก่อนบันทึก (pure) */
import { cleanDoc } from "./clean";
import type { PuppetDoc } from "./types";

export const PUPPETS = "erp_puppet_projects";
export const PUPPET_LIST = "id, name, thumb, rev, created_by_name, updated_by_name, updated_at, deleted_at, deleted_by_name";
export const PUPPET_FULL = `${PUPPET_LIST}, doc, images`;
export const PUPPET_FOLDER = "puppet";
const KEY_RE = /^puppet\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/;
const THUMB_RE = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;
export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type PuppetBody = { name: string; doc: PuppetDoc; images: Record<string, string>; thumb: string | null };
/** ทุกชั้นต้องมีรูปที่อัปแล้ว · เก็บเฉพาะรูปที่ชั้นใช้อยู่ */
export function cleanPuppet(b: Record<string, unknown>): { row?: PuppetBody; error?: string } {
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) : "";
  if (!name) return { error: "กรุณาตั้งชื่อตัวละคร" };
  const doc = cleanDoc(b.doc); if (!doc) return { error: "ข้อมูลตัวละครไม่ถูกต้อง" };
  const from = b.images && typeof b.images === "object" ? (b.images as Record<string, unknown>) : {}, images: Record<string, string> = {};
  for (const l of doc.layers) { const k = Object.hasOwn(from, l.src) ? from[l.src] : null; if (typeof k !== "string" || !KEY_RE.test(k)) return { error: "รูปบางชั้นยังอัปไม่ครบ กรุณาบันทึกอีกครั้ง" }; images[l.src] = k; }
  const thumb = typeof b.thumb === "string" && b.thumb.length < 120_000 && THUMB_RE.test(b.thumb) ? b.thumb : null;
  return { row: { name, doc: { ...doc, pub: null }, images, thumb } };   // pub = เซิร์ฟเวอร์เขียนเอง (ไม่เชื่อค่าจากหน้าจอ)
}
/** สรุปสั้น ๆ สำหรับประวัติ (ไม่เก็บทั้งก้อน) */
export const puppetAudit = (r: { name: string; doc: PuppetDoc }) => ({
  name: r.name, layers: r.doc.layers.length, bones: r.doc.bones.map((b) => b.name).join(", "), dur: r.doc.dur, speed: r.doc.speed,
  keys: Object.values(r.doc.tracks).reduce((a, k) => a + k.length, 0), faces: r.doc.faces.map((f) => `${f.t}:${f.face}`).join(", "),
  poses: (r.doc.seq ?? []).map((s) => s.pose).join(" > "), says: (r.doc.says ?? []).map((s) => s.th || s.en).join(" / "), voice: r.doc.voice?.name ?? null,
});
