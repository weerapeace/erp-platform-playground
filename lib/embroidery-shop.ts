/**
 * 🧵 ไฟล์ปัก — ไฟล์ที่ร้านตีบล็อกให้ (.DST / .PES): ตรวจชนิด · อ่านฝีเข็ม → แผนสำหรับภาพตัวอย่าง (StitchPreview ตัวเดิม)
 *   เก็บในแถว embroidery_designs.shop_file_b64 (base64 · ≤ 1.5 MB) · ใช้ได้ทั้งเบราว์เซอร์และ API (ตรวจไฟล์ก่อนบันทึก)
 */
import { readDst, type Cmd, type EmbPlan } from "@/lib/embroidery";
import { readPes } from "@/lib/embroidery-pes";

export type ShopKind = "dst" | "pes";
export const SHOP_ACCEPT = ".dst,.pes,.DST,.PES";
export const SHOP_MAX_BYTES = 1_500_000;
/** สีที่ใช้แทนเมื่อไฟล์ไม่มีสี (.DST ไม่เก็บสี) */
const FALLBACK = ["#1f2a44", "#c0392b", "#d4a017", "#2e7d32", "#6a1b9a", "#ef6c00", "#00838f", "#5d4037"];

export function shopKind(bytes: Uint8Array): ShopKind | null {
  if (bytes.length >= 64 && String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === "#PES") return "pes";
  if (bytes.length > 515 && String.fromCharCode(bytes[0], bytes[1], bytes[2]) === "LA:") return "dst";
  return null;
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** คำสั่งที่อ่านจากไฟล์ → แผน (ย้ายให้จุดกึ่งกลางงาน = 0,0 · นับฝี/กระโดด/เปลี่ยนสี/ตัดด้าย)
 *   ตัดด้าย: คำสั่ง trim หรือกระโดดติดกันตั้งแต่ 3 ครั้ง (ไฟล์ .DST ไม่มีคำสั่งตัด — เครื่อง Tajima ตัดเมื่อเจอกระโดดต่อกัน) */
export function planFromCmds(cmds: Cmd[], colors: string[]): EmbPlan {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cmds) if (c.t === "stitch") { x0 = Math.min(x0, c.x); y0 = Math.min(y0, c.y); x1 = Math.max(x1, c.x); y1 = Math.max(y1, c.y); }
  if (!Number.isFinite(x0)) { x0 = y0 = x1 = y1 = 0; }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const moved = cmds.map((c) => ({ ...c, x: c.x - cx, y: c.y - cy }));
  let stitches = 0, jumps = 0, changes = 0, trims = 0, run = 0;
  const per: number[] = [0];
  for (const c of moved) {
    if (c.t !== "jump") { if (run >= 3 && c.t !== "trim") trims++; run = 0; }
    if (c.t === "stitch") { stitches++; per[per.length - 1]++; }
    else if (c.t === "jump") { jumps++; run++; }
    else if (c.t === "trim") trims++;
    else if (c.t === "color") { changes++; per.push(0); }
  }
  const blocks = per.map((n, i) => ({ color: colors[i] ?? FALLBACK[i % FALLBACK.length], thread: "", stitches: n, pieces: 0 }));
  return {
    cmds: moved, colors: blocks, pieces: [], stitches, jumps, trims, colorChanges: changes,
    width: Math.round((x1 - x0) * 100) / 100, height: Math.round((y1 - y0) * 100) / 100,
    minutes: Math.round((stitches / 700 + changes * 0.5) * 10) / 10,
  };
}

/** อ่านไฟล์ร้าน → แผน · colorsHint = สีของงาน (ใช้กับ .DST ที่ไม่มีสี) */
export function readShopFile(bytes: Uint8Array, colorsHint: string[] = []): { kind: ShopKind; plan: EmbPlan; label: string } {
  const kind = shopKind(bytes);
  if (kind === "pes") { const r = readPes(bytes); return { kind, plan: planFromCmds(r.cmds, r.colors), label: r.label }; }
  if (kind === "dst") { const r = readDst(bytes); return { kind, plan: planFromCmds(r.cmds, colorsHint), label: r.label }; }
  throw new Error("ไฟล์นี้ไม่ใช่ .DST หรือ .PES");
}

/**
 * ความแน่นพื้นถม (ชุด S): ด้ายยาวกี่ มม. ต่อพื้นที่ 1 ตร.มม. ตรงที่ปักเป็นพื้น (ตาราง 2 มม. · นับเฉพาะช่องที่ด้าย ≥ 1.5 มม./ตร.มม.) → ค่ากลาง
 *   ถมห่าง 0.4 มม. ≈ 2.5-3 · งานร้านถมแน่น ≈ 5 (ห่าง ~0.2 มม.)
 */
export function fillDensity(plan: EmbPlan): number {
  const C = 2, m = new Map<number, number>();
  let px = 0, py = 0;
  for (const c of plan.cmds) {
    if (c.t === "stitch") {
      const L = Math.hypot(c.x - px, c.y - py), n = Math.max(1, Math.ceil(L / 0.2));
      for (let k = 0; k < n; k++) { const x = px + ((c.x - px) * (k + 0.5)) / n, y = py + ((c.y - py) * (k + 0.5)) / n; const key = Math.floor(x / C) * 100000 + Math.floor(y / C); m.set(key, (m.get(key) ?? 0) + L / n); }
    }
    px = c.x; py = c.y;
  }
  const ds = [...m.values()].map((v) => v / (C * C)).filter((d) => d >= 1.5).sort((a, b) => a - b);
  return ds.length ? Math.round(ds[Math.floor(ds.length / 2)] * 10) / 10 : 0;
}

export type CompareNote = { key: string; text: string; fix?: "full_fill" | "optimize" | "width" };
/** เทียบไฟล์ร้าน vs ของเรา → ข้อความ "ต่างตรงไหน" เป็นข้อ ๆ พร้อมปุ่มแก้ที่ทำได้ (fullFill = เปิดถมแน่นแบบร้านอยู่แล้วไหม) */
export function compareNotes(shop: EmbPlan, ours: EmbPlan, opt: { fullFill: boolean }): CompareNote[] {
  const out: CompareNote[] = [];
  const a = fillDensity(shop), b = fillDensity(ours);
  if (a > 0 && b < a * 0.8) out.push({ key: "dense", text: `พื้นถมของเราโปร่งกว่าร้าน (ด้าย ${b} เทียบ ${a} มม. ต่อ ตร.มม.)${opt.fullFill ? " — เปิดถมแน่นแบบร้านแล้ว ลองลดความห่างแถวในขั้นสูงเพิ่ม" : ""}`, ...(opt.fullFill ? {} : { fix: "full_fill" as const }) });
  else if (a > 0 && b > a * 1.3) out.push({ key: "dense", text: `พื้นถมของเราแน่นกว่าร้านมาก (${b} เทียบ ${a}) — ผ้าบางอาจย่น` });
  if (ours.trims > shop.trims * 1.5 + 5) out.push({ key: "trim", text: `ตัดด้ายมากกว่าร้าน (${ours.trims} เทียบ ${shop.trims} ครั้ง) — ลองจัดลำดับปักใหม่ หรือขยับชิ้นที่อยู่ห่างให้ใกล้กัน`, fix: "optimize" });
  if (Math.abs(ours.width - shop.width) > 3) out.push({ key: "size", text: `ขนาดไม่เท่ากัน (ร้าน ${(shop.width / 10).toFixed(1)} ซม. · เรา ${(ours.width / 10).toFixed(1)} ซม.) — ตัวเลขอื่นจะเทียบได้ไม่ตรง`, fix: "width" });
  const ds = (ours.stitches - shop.stitches) / Math.max(1, shop.stitches);
  if (Math.abs(ds) > 0.25) out.push({ key: "stitch", text: `จำนวนฝีต่างกัน ${Math.round(Math.abs(ds) * 100)}% (${ds > 0 ? "เรามากกว่า = ปักนานขึ้น" : "เราน้อยกว่า = อาจโปร่งกว่า"})` });
  return out;
}
