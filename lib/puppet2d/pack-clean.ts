/** สตูดิโอขยับรูปวาด — ชุดที่ส่งขึ้นเว็บร้าน: จัดผัง atlas + ตรวจก่อนเก็บ (pure · ใช้ทั้งหน้าจอและ API) */
import { cleanDoc } from "./clean";
import type { PuppetPack } from "./player";

export const PACK_IMAGES = ["atlas", "atlas-s", "still", "still-s"] as const;
export const ATLAS_MAX = 4096;

/** วางรูปลงแผ่นเดียวแบบชั้นวาง (สูงก่อน) · ลองหลายความกว้าง เอาที่พื้นที่น้อยสุด · ใส่ไม่ลง = null */
export function shelf(list: { key: string; w: number; h: number }[], gap = 2): { w: number; h: number; rects: PuppetPack["rects"] } | null {
  const by = [...list].sort((a, b) => b.h - a.h); let best: { w: number; h: number; rects: PuppetPack["rects"] } | null = null;
  for (let W = 512; W <= ATLAS_MAX; W += 256) {
    if (by.some((r) => r.w + gap * 2 > W)) continue;
    let x = gap, y = gap, row = 0; const rects: PuppetPack["rects"] = {};
    for (const r of by) { if (x + r.w + gap > W) { x = gap; y += row + gap; row = 0; } rects[r.key] = [x, y, r.w, r.h]; x += r.w + gap; row = Math.max(row, r.h); }
    const H = y + row + gap; if (H <= ATLAS_MAX && (!best || W * H < best.w * best.h)) best = { w: W, h: H, rects };
  }
  return best;
}

const int = (v: unknown, a: number, b: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= a && v <= b;
/** null = ใช้ไม่ได้ · ชื่อชั้น/เสียง/สถานะเผยแพร่ ไม่ออกไปหน้าร้าน */
export function cleanPuppetPack(raw: unknown): PuppetPack | null {
  const p = raw as Partial<PuppetPack> | null; if (!p || typeof p !== "object" || p.kind !== "puppet") return null;
  const doc = cleanDoc(p.doc), pad = p.pad, at = p.atlas; if (!doc || !pad || !Array.isArray(at)) return null;
  if (![p.W, p.H, pad.x, pad.top].every((v) => int(v, 10, 9999)) || !int(pad.bottom, 0, 999) || !int(at[0], 1, ATLAS_MAX) || !int(at[1], 1, ATLAS_MAX) || !p.rects || typeof p.rects !== "object") return null;
  const rects: PuppetPack["rects"] = {};
  for (const l of doc.layers) {
    const r = Object.hasOwn(p.rects, l.src) ? p.rects[l.src] : null;
    if (!Array.isArray(r) || r.length !== 4 || !int(r[0], 0, at[0]) || !int(r[1], 0, at[1]) || !int(r[2], 1, at[0] - r[0]) || !int(r[3], 1, at[1] - r[1])) return null;
    rects[l.src] = [r[0], r[1], r[2], r[3]];
  }
  const hop = typeof p.hop === "number" && p.hop >= 0 && p.hop <= pad.top ? p.hop : 0;
  return { kind: "puppet", W: p.W!, H: p.H!, pad: { x: pad.x, top: pad.top, bottom: pad.bottom }, hop, atlas: [at[0], at[1]], rects, doc: { ...doc, layers: doc.layers.map((l) => ({ ...l, name: "", groupId: null, groupName: null })), voice: null, pub: null } };
}
