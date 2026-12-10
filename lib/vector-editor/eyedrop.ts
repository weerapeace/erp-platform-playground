/**
 * หลอดดูดสี — ตัดสินว่า "สีที่เห็น" ของจุดที่คลิกคืออะไร (แบบ Illustrator) · 2026-12-10
 *
 * ทำไม: ไฟล์ .ai ที่มีรูปถ่ายฝังในกลุ่มตัดขอบ (clip) — เดิมดูดสีจากแอตทริบิวต์ fill ของ <image>
 *   ซึ่งไม่มี = ค่าเริ่มของ SVG คือดำ → คลิกพวงกุญแจสีแดงได้ "#000000"
 *
 * กติกา:
 *   - รูป (raster) → ไม่อ่านแอตทริบิวต์ ใช้สีพิกเซลจริงตรงจุดที่คลิก (ตัวผ้าใบอ่านจากรูป/จอ)
 *   - เวกเตอร์ → สีพื้น/เส้นที่คำนวณแล้ว (สืบทอดจากกลุ่ม · currentColor · ไล่สี = สีจุดแรก)
 *   - Shift = สีพิกเซลบนจอเสมอ
 *   - พิกเซลใส (alpha ต่ำ) = ทะลุไปชิ้นข้างล่าง
 * ใช้ที่: components/vector-editor/vector-canvas.tsx (เลือกชิ้น + อ่านพิกเซล + แว่นขยายสี) · use-style-actions.ts (ใส่สี)
 */
import { normColor } from "@/lib/svg-recolor";

/** alpha ต่ำกว่านี้ (0–255) = ถือว่าใส → ทะลุไปชิ้นล่าง */
export const EYEDROP_MIN_ALPHA = 24;

export type EyedropSource =
  | { mode: "pixel" }
  | { mode: "vector"; fill: string | null; stroke: string | null };

/** สีหนึ่งค่าจาก style ที่คำนวณแล้ว · url(#id) = สีจุดแรกของไล่สี */
export function paintColor(v: string | undefined | null, color: string | undefined | null, gradStop: (id: string) => string | null): string | null {
  const s = (v ?? "").trim();
  if (!s || s === "none" || s === "transparent") return null;
  if (s === "currentColor") return normColor(color ?? "");
  const u = /^url\(\s*['"]?#([^'")]+)['"]?\s*\)\s*(.*)$/.exec(s);
  if (u) { const g = gradStop(u[1]); return (g ? normColor(g) : null) ?? (u[2] ? normColor(u[2]) : null); }
  return normColor(s);
}

/**
 * แหล่งสีของชิ้นที่คลิก
 * @param kind ชนิดชิ้นใน scene.items (path/image/text)
 * @param st style ที่คำนวณแล้วของชิ้นนั้น (scene.resolvedStyle — สืบทอดจากกลุ่มแล้ว)
 */
export function eyedropSource(kind: string, st: Record<string, string | undefined>, gradStop: (id: string) => string | null): EyedropSource {
  if (kind === "image") return { mode: "pixel" };
  return { mode: "vector", fill: paintColor(st.fill, st.color, gradStop), stroke: paintColor(st.stroke, st.color, gradStop) };
}

/** RGBA (0–255) → #rrggbb · ใสเกิน = null */
export function pixelHex(d: ArrayLike<number>, minAlpha = EYEDROP_MIN_ALPHA): string | null {
  if (d.length < 4 || d[3] < minAlpha) return null;
  return "#" + [d[0], d[1], d[2]].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("");
}

/** จุดบนเอกสาร → พิกเซลในรูป (ใช้เมทริกซ์ผกผันของชิ้น) · นอกรูป = null */
export function imagePixelAt(local: [number, number], img: { x: number; y: number; w: number; h: number }, natural: { w: number; h: number }): [number, number] | null {
  const u = (local[0] - img.x) / img.w, v = (local[1] - img.y) / img.h;
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return null;
  return [Math.min(natural.w - 1, Math.floor(u * natural.w)), Math.min(natural.h - 1, Math.floor(v * natural.h))];
}
