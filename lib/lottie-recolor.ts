// ============================================================
// เปลี่ยนสีไฟล์ขยับ Lottie (JSON) — ของกลาง (pure · เว็บ + เซิร์ฟเวอร์) คู่กับ lib/svg-recolor
//   listLottieColors = สีทั้งหมดในไฟล์ (พื้น · เส้น · ไล่สี · เลเยอร์สีทึบ · ตัวหนังสือ) เรียงตามที่ใช้บ่อย
//   recolorLottie    = แทนสีตามแผนที่ {"#ff9ddd": "#0b68ea"} (คืนสำเนาใหม่ ไม่แก้ตัวเดิม)
//   sanitizeLottie   = ตัดโค้ดที่ฝังมา (expression — ตัวเล่น Lottie รันได้ = อันตราย) · ไม่รับไฟล์ที่ดึงรูปจากเว็บอื่น
// เทสต์: lib/__tests__/stickers.test.ts
// ============================================================
import { normColor } from "@/lib/svg-recolor";

type Obj = Record<string, unknown>;
export type LottieJson = Obj;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isNums = (v: unknown, min: number): v is number[] => Array.isArray(v) && v.length >= min && v.every((n) => typeof n === "number");
const toHex = (a: number[]) => "#" + a.slice(0, 3).map((n) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, "0")).join("");
const toRgb = (hex: string) => [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 10000) / 10000);

type Swap = (hex: string) => string | null;

function swapNums(a: number[], at: number, swap: Swap) {
  const next = swap(toHex(a.slice(at, at + 3)));
  if (next) { const [r, g, b] = toRgb(next); a[at] = r; a[at + 1] = g; a[at + 2] = b; }
}
/** ค่าสี 1 ช่อง: นิ่ง k:[r,g,b,a] หรือขยับ k:[{s:[…],e:[…]}] */
function visitColor(p: unknown, swap: Swap) {
  if (!isObj(p)) return;
  if (isNums(p.k, 3)) { swapNums(p.k, 0, swap); return; }
  if (Array.isArray(p.k)) for (const f of p.k) if (isObj(f)) for (const key of ["s", "e"]) if (isNums(f[key], 3)) swapNums(f[key] as number[], 0, swap);
}
/** ไล่สี: g.p = จำนวนจุด · ค่า = [ตำแหน่ง,r,g,b]×p (ต่อท้ายด้วยความโปร่งใส ไม่แตะ) */
function visitGradient(g: unknown, swap: Swap) {
  if (!isObj(g) || !isObj(g.k)) return;
  const n = Number(g.p) || 0;
  const one = (a: unknown) => { if (isNums(a, n * 4)) for (let i = 0; i < n; i++) swapNums(a, i * 4 + 1, swap); };
  const k = g.k.k;
  if (isNums(k, 4)) one(k);
  else if (Array.isArray(k)) for (const f of k) if (isObj(f)) { one(f.s); one(f.e); }
}

function visit(root: Obj, swap: Swap) {
  const sids = new Set<string>();
  const walk = (o: unknown) => {
    if (Array.isArray(o)) { for (const x of o) walk(x); return; }
    if (!isObj(o)) return;
    if (o.ty === "fl" || o.ty === "st") { visitColor(o.c, swap); if (isObj(o.c) && typeof o.c.sid === "string") sids.add(o.c.sid); }
    if (o.ty === "gf" || o.ty === "gs") visitGradient(o.g, swap);
    if (o.ty === 1 && typeof o.sc === "string") { const c = normColor(o.sc); const n = c && swap(c); if (n) o.sc = n; }
    if (o.ty === 5 && isObj(o.t) && isObj(o.t.d) && Array.isArray(o.t.d.k))
      for (const f of o.t.d.k) if (isObj(f) && isObj(f.s)) for (const key of ["fc", "sc"]) if (isNums(f.s[key], 3)) swapNums(f.s[key] as number[], 0, swap);
    for (const [k, v] of Object.entries(o)) if (k !== "slots") walk(v);
  };
  walk(root);
  if (isObj(root.slots)) for (const [k, s] of Object.entries(root.slots)) if (sids.has(k) && isObj(s)) visitColor(s.p, swap);
}

export function listLottieColors(json: LottieJson): { color: string; count: number }[] {
  const counts = new Map<string, number>();
  visit(json, (hex) => { counts.set(hex, (counts.get(hex) ?? 0) + 1); return null; });
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([color, count]) => ({ color, count }));
}

export function recolorLottie(json: LottieJson, map: Record<string, string>): LottieJson {
  const copy = JSON.parse(JSON.stringify(json)) as LottieJson;
  const m = new Map<string, string>();
  for (const [k, v] of Object.entries(map)) { const a = normColor(k), b = normColor(v); if (a && b && a !== b) m.set(a, b); }
  if (m.size) visit(copy, (hex) => m.get(hex) ?? null);
  return copy;
}

/** ตรวจ + ทำความสะอาดก่อนเก็บ */
export function sanitizeLottie(text: string): { ok: true; json: string } | { ok: false; error: string; error_en: string } {
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { ok: false, error: "ไฟล์ Lottie นี้อ่านไม่ได้", error_en: "Can't read this Lottie file" }; }
  if (!isObj(j) || !Array.isArray(j.layers) || typeof j.w !== "number" || typeof j.h !== "number")
    return { ok: false, error: "ไฟล์ .json นี้ไม่ใช่ Lottie", error_en: "This .json file is not a Lottie animation" };
  for (const a of Array.isArray(j.assets) ? j.assets : [])
    if (isObj(a) && typeof a.p === "string" && a.p && !/^data:image\/(png|jpe?g|webp|gif);/i.test(a.p))
      return { ok: false, error: "ไฟล์นี้ใช้รูปที่อยู่นอกไฟล์ — ตอนส่งออกให้เลือกฝังรูปในไฟล์", error_en: "This file links to outside images — export it with images embedded" };
  const strip = (o: unknown) => {
    if (Array.isArray(o)) { o.forEach(strip); return; }
    if (!isObj(o)) return;
    if (typeof o.x === "string") delete o.x;   // expression (ตำแหน่งแยกแกน x เป็น object ไม่โดน)
    for (const v of Object.values(o)) strip(v);
  };
  strip(j);
  return { ok: true, json: JSON.stringify(j) };
}

/** key ไฟล์ขยับในที่เก็บ (กันขอไฟล์อื่น) */
export const LOTTIE_KEY_RE = /^library\/[\w.\-]{1,120}-anim\.json$/;
export const lottieFileUrl = (key: string) => `/api/stickers/lottie?key=${encodeURIComponent(key)}`;
