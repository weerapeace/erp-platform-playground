/**
 * 🧵 ไฟล์เครื่องปักยี่ห้ออื่น (ชุด B · B4 · 2026-12-04) — สร้างในเบราว์เซอร์จากแผนฝีเข็มตัวเดียวกับ .DST/.PES (buildPlan)
 *   .EXP = Melco / Bernina · .JEF = Janome (เลย์เอาต์ตามไลบรารีเปิด pyembroidery · หน่วย 0.1 มม.)
 *   .VP3 (Husqvarna/Pfaff) ยังไม่ทำ — โครงไฟล์ซับซ้อน ต้องมีไฟล์ตัวอย่าง/เครื่องจริงตรวจก่อน
 *   ไฟล์ทั้งสองไม่มีสีจริง (EXP ไม่มีสีเลย · JEF เก็บเลขด้ายของ Janome) → ช่างดูสีจากใบสั่งปักเหมือน .DST
 *   ฝีในแผนยาวไม่เกิน 12.1 มม. อยู่แล้ว (ตัวแบ่งของ .DST) จึงพอดีช่วง ±12.7 มม. ของสองรูปแบบนี้
 */
import type { Cmd, EmbPlan } from "@/lib/embroidery";

type Rec = { t: Cmd["t"]; dx: number; dy: number };

/** แผน → ระยะเลื่อนทีละคำสั่ง (0.1 มม. จำนวนเต็ม · ปัดสะสม ไม่ให้ภาพเคลื่อน) */
function deltas(cmds: Cmd[]): Rec[] {
  const out: Rec[] = [];
  let px = 0, py = 0;
  for (const c of cmds) {
    const x = Math.round(c.x * 10), y = Math.round(c.y * 10);
    let dx = x - px, dy = y - py;
    // กันฝียาวเกิน 1 ไบต์ (ไม่ควรเกิด) → แบ่งเป็นกระโดดย่อย
    while (Math.abs(dx) > 127 || Math.abs(dy) > 127) {
      const sx = Math.max(-120, Math.min(120, dx)), sy = Math.max(-120, Math.min(120, dy));
      out.push({ t: "jump", dx: sx, dy: sy }); dx -= sx; dy -= sy; px += sx; py += sy;
    }
    out.push({ t: c.t, dx, dy }); px += dx; py += dy;
  }
  return out;
}
const s8 = (v: number) => v & 0xff;

/** .EXP (Melco/Bernina): ฝี = 2 ไบต์ dx,−dy · คำสั่ง = 0x80 ตามด้วยรหัส */
export function buildExp(plan: EmbPlan): Uint8Array {
  const b: number[] = [];
  for (const r of deltas(plan.cmds)) {
    if (r.t === "stitch") b.push(s8(r.dx), s8(-r.dy));
    else if (r.t === "jump") b.push(0x80, 0x04, s8(r.dx), s8(-r.dy));
    else if (r.t === "trim") b.push(0x80, 0x80, 0x07, 0x00);
    else if (r.t === "color") b.push(0x80, 0x01, 0x00, 0x00);
  }
  return Uint8Array.from(b);
}

/** ขนาดสะดึงที่เล็กที่สุดที่ใส่ลายได้ (รหัสของ Janome) · w,h = 0.1 มม. */
function jefHoop(w: number, h: number): number {
  if (w < 500 && h < 500) return 1;      // 50×50
  if (w < 1260 && h < 1100) return 3;    // 126×110
  if (w < 1400 && h < 2000) return 2;    // 140×200
  return 4;                              // 200×200
}

/** .JEF (Janome): หัวไฟล์ 0x74 ไบต์ + ตารางด้าย + ฝี (0x80 0x01 = เปลี่ยนสี · 0x80 0x02 = กระโดด · 0x80 0x10 = จบ) */
export function buildJef(plan: EmbPlan, now = new Date()): Uint8Array {
  const recs = deltas(plan.cmds);
  const colors = Math.max(1, plan.colors.length);
  let points = 1;
  for (const r of recs) points += r.t === "stitch" ? 1 : r.t === "end" ? 0 : 2;
  const b: number[] = [];
  const u32 = (v: number) => { b.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff); };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of plan.cmds) { x0 = Math.min(x0, c.x * 10); x1 = Math.max(x1, c.x * 10); y0 = Math.min(y0, c.y * 10); y1 = Math.max(y1, c.y * 10); }
  if (!Number.isFinite(x0)) { x0 = y0 = x1 = y1 = 0; }
  const hw = Math.round((x1 - x0) / 2), hh = Math.round((y1 - y0) / 2);
  u32(0x74 + colors * 8);
  u32(0x14);
  const p2 = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  for (const ch of date) b.push(ch.charCodeAt(0));
  b.push(0, 0);
  u32(colors);
  u32(points);
  u32(jefHoop(hw * 2, hh * 2));
  u32(hw); u32(hh); u32(hw); u32(hh);
  const edge = (x: number, y: number) => { if (Math.min(x, y) >= 0) { u32(x); u32(y); u32(x); u32(y); } else { u32(-1); u32(-1); u32(-1); u32(-1); } };
  edge(550 - hw, 550 - hh); edge(250 - hw, 250 - hh); edge(700 - hw, 1000 - hh); edge(700 - hw, 1000 - hh);
  // ด้าย: เลขด้าย Janome (ใช้ 1..n เรียงตามลำดับสี — สีจริงดูจากใบสั่งปัก) + ชนิดด้าย 0x0D
  for (let i = 0; i < colors; i++) u32((i % 78) + 1);
  for (let i = 0; i < colors; i++) u32(0x0d);
  for (const r of recs) {
    if (r.t === "stitch") b.push(s8(r.dx), s8(-r.dy));
    else if (r.t === "jump") b.push(0x80, 0x02, s8(r.dx), s8(-r.dy));
    else if (r.t === "trim") b.push(0x80, 0x02, 0x00, 0x00);
    else if (r.t === "color") b.push(0x80, 0x01, s8(r.dx), s8(-r.dy));
  }
  b.push(0x80, 0x10);
  return Uint8Array.from(b);
}

/** อ่านสรุปไฟล์ (ใช้ในเทสต์ + ตรวจไฟล์ที่สร้าง) · กลับทิศ y คืน */
export function readExpOrJef(bytes: Uint8Array, kind: "exp" | "jef"): { stitches: number; jumps: number; changes: number; trims: number; end: boolean; x: number; y: number } {
  let i = kind === "jef" ? bytes[0] | (bytes[1] << 8) | (bytes[2] << 16) | (bytes[3] << 24) : 0;
  const sg = (v: number) => (v > 127 ? v - 256 : v);
  let stitches = 0, jumps = 0, changes = 0, trims = 0, end = false, x = 0, y = 0;
  while (i + 1 < bytes.length) {
    const a = bytes[i], c = bytes[i + 1];
    if (a === 0x80) {
      if (kind === "jef" && c === 0x10) { end = true; break; }
      if (kind === "exp" && c === 0x80) { trims++; i += 4; continue; }
      const dx = sg(bytes[i + 2]), dy = -sg(bytes[i + 3]);
      if (c === 0x01) changes++;
      else if ((kind === "exp" && c === 0x04) || (kind === "jef" && c === 0x02)) { if (dx === 0 && dy === 0 && kind === "jef") trims++; else jumps++; }
      x += dx; y += dy; i += 4; continue;
    }
    x += sg(a); y -= sg(c); stitches++; i += 2;
  }
  return { stitches, jumps, changes, trims, end, x, y };
}

export const otherFileName = (dstName: string, ext: "exp" | "jef") => dstName.replace(/\.dst$/i, `.${ext}`);
