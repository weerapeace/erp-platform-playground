/**
 * สตูดิโอวิดีโอโปรโมท — "ชุดสำหรับ CapCut" (เจ้าของเลือก 2026-12-16 ข้อเสนอ 4)
 *   ZIP เดียวมี: คลิปเต็ม · คลิปทีละฉาก · คลิปไม่มีตัวหนังสือ · รูปสินค้า PNG · ไฟล์บอกเวลา/ข้อความ (ไว้พิมพ์ซ้ำใน CapCut)
 *   ส่วนนี้ = ตัวช่วยแบบ pure (มีเทสต์ lib/__tests__/promo-video-capcut-pack.test.ts) · ตัวอัดอยู่ export-modal.tsx
 */
import type { PromoScene } from "./render";
import type { PromoTexts } from "./types";

/** ความคมชัด: มาตรฐาน = ขนาดเดิม (720 ด้านสั้น) · HD = ×1.5 (1080 ด้านสั้น — CapCut/TikTok ใช้ 1080) */
export type ExportQuality = "std" | "hd";
export const QUALITY_SCALE: Record<ExportQuality, number> = { std: 1, hd: 1.5 };
export const qualityBitrate = (q: ExportQuality) => (q === "hd" ? 12_000_000 : 6_000_000);
export const scaledSize = (w: number, h: number, q: ExportQuality): [number, number] => {
  const s = QUALITY_SCALE[q];
  return [Math.round((w * s) / 2) * 2, Math.round((h * s) / 2) * 2];   // ตัวเข้ารหัสวิดีโอชอบเลขคู่
};

/** ฉากเดียวแยกไฟล์ — ไม่มีรอยต่อจากฉากก่อน (ไฟล์ขึ้นต้นด้วยฉากนี้ทันที) */
export function sceneAlone(sc: PromoScene): PromoScene[] {
  if (!sc.fx?.transition) return [sc];
  return [{ ...sc, fx: { ...sc.fx, transition: null } }];
}

const TEXT_KEYS: (keyof PromoTexts)[] = ["title", "subtitle", "price", "old_price", "cta", "brand", "hl1", "hl2", "hl3"];
/** เอาตัวหนังสือออกทั้งหมด (ข้อความหลัก + ชิ้นอิสระแบบข้อความ) — ไว้ใส่ตัวหนังสือเองใน CapCut */
export function withoutText(scenes: PromoScene[]): PromoScene[] {
  return scenes.map((sc) => ({
    ...sc,
    texts: Object.fromEntries(TEXT_KEYS.map((k) => [k, ""])) as PromoTexts,
    elements: sc.elements?.filter((el) => el.kind !== "text" && el.kind !== "badge"),
  }));
}

const pad = (n: number) => String(n).padStart(2, "0");
/** ชื่อไฟล์ทีละฉาก: scene-01.mp4 */
export const sceneFileName = (i: number, ext: string) => `scene-${pad(i + 1)}.${ext}`;
/** ชื่อไฟล์ PNG ของสินค้า (ตัดอักษรที่ใช้ในชื่อไฟล์ไม่ได้) */
export const productFileName = (code: string, i: number) => `${pad(i + 1)}-${(code || "item").replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 40)}.png`;

const sec = (s: number) => s.toFixed(2);
/** ไฟล์อ่านก่อน: ฉากไหนเริ่มกี่วิ + ข้อความทั้งหมด (ก๊อปไปวางใน CapCut ได้) */
export function packReadme(name: string, scenes: PromoScene[], spans: { start: number; end: number }[], files: string[]): string {
  const lines = [`${name}`, `สร้างจากสตูดิโอวิดีโอโปรโมท · ${new Date().toLocaleString("th-TH")}`, "", "ฉาก (เวลาในคลิปเต็ม):"];
  scenes.forEach((sc, i) => {
    const sp = spans[i]; if (!sp) return;
    lines.push(`  ${pad(i + 1)}. ${sec(sp.start)}–${sec(sp.end)} วิ (${sec(sp.end - sp.start)} วิ) · สินค้า ${sc.items.map((it) => it.code).join(", ") || "-"}`);
  });
  const tx = scenes[0]?.texts ?? {};
  const textLines = TEXT_KEYS.filter((k) => (tx[k] ?? "").trim()).map((k) => `  ${k}: ${tx[k]}`);
  if (textLines.length) lines.push("", "ข้อความในคลิป (ไว้พิมพ์ใน CapCut):", ...textLines);
  lines.push("", "ไฟล์ในชุดนี้:", ...files.map((f) => `  ${f}`));
  return lines.join("\r\n");
}
