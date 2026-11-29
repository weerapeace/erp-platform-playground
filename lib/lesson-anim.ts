/**
 * 🎞️ ภาพเคลื่อนไหวสอน — รายการคลังสำเร็จรูป + ตรวจค่า (ไม่มี React · ใช้ได้ทั้งหน้าเว็บและ API)
 *   ตัววาดจริงอยู่ components/lesson-anim (แต่ละ key = ฉากที่กดเล่นได้)
 *   แบบเฉพาะเรื่อง (custom) = HTML/SVG ที่ Claude เขียนตอนสรุปลิงก์ → แสดงใน iframe sandbox (ไม่มี same-origin แตะระบบไม่ได้)
 * คู่มือ docs/learning-center.md
 */

export type LessonAnimation =
  | { type: "preset"; key: string }
  | { type: "custom"; html: string; height: number };

import { tr } from "@/lib/lang";

export type AnimPresetMeta = { key: string; label: string; group: string; hint: string };

/** ข้อความแสดงผลเป็น getter → เปลี่ยนตามภาษาที่เลือกตอนอ่าน (key ไม่เปลี่ยน) */
const G = {
  light: () => tr("แสง", "Lighting"),
  camera: () => tr("กล้อง", "Camera"),
  gear: () => tr("อุปกรณ์", "Gear"),
  studio: () => tr("สตูดิโอ", "Studio"),
};
const P = (key: string, label: [string, string], group: () => string, hint: [string, string]): AnimPresetMeta => ({
  key,
  get label() { return tr(label[0], label[1]); },
  get group() { return group(); },
  get hint() { return tr(hint[0], hint[1]); },
});

/** คลังสำเร็จรูป — เพิ่มฉากใหม่: เพิ่มที่นี่ + ตัววาดใน components/lesson-anim/presets.tsx */
export const ANIM_PRESETS: AnimPresetMeta[] = [
  P("light-mood", ["แสงกำหนดอารมณ์ภาพ", "Light sets the mood"], G.light, ["สลับ สดใส / ดราม่า", "Switch bright / dramatic"]),
  P("light-sources", ["แสงมีกี่แบบ", "Types of light sources"], G.light, ["แดด · ไฟในเฟรม · ไฟที่มีอยู่แล้ว", "Sun · practical · ambient"]),
  P("light-falloff", ["แสงจางตามระยะ", "Light falloff with distance"], G.light, ["ลากไฟออกห่าง แสงเหลือกี่ %", "Move the light away, see how much is left"]),
  P("color-temp", ["สีของแสง (เคลวิน)", "Color temperature (Kelvin)"], G.light, ["ลาก 2700K → 6500K", "Drag 2700K → 6500K"]),
  P("iso-noise", ["ISO กับเม็ดหยาบ", "ISO and noise"], G.camera, ["ดัน ISO ภาพสว่างแต่หยาบ", "Higher ISO: brighter but noisier"]),
  P("key-contrast", ["High-key / Low-key", "High-key / Low-key"], G.light, ["ความต่างแสงกับเงา", "Contrast between light and shadow"]),
  P("hard-soft", ["แสงแข็ง vs แสงนุ่ม", "Hard light vs soft light"], G.light, ["ลากความนุ่ม ดูเงา", "Drag softness, watch the shadow"]),
  P("light-position", ["ตำแหน่งไฟ (Broad / Short)", "Light position (broad / short)"], G.light, ["ส่องด้านไหนของหน้า", "Which side of the face is lit"]),
  P("light-types", ["ชนิดของไฟ", "Types of lights"], G.gear, ["ทังสเตน · HMI · LED", "Tungsten · HMI · LED"]),
  P("histogram", ["อ่าน Histogram", "Reading a histogram"], G.camera, ["ค่าแสงเกิน/ขาด กราฟชนขอบ", "Over/underexposure hits the edges"]),
  P("diffusion", ["ทำแสงให้นุ่ม (ซอฟต์บ็อกซ์)", "Softening light (softbox)"], G.gear, ["ใส่/ไม่ใส่ตัวกระจายแสง", "With / without a diffuser"]),
  P("flag", ["บังแสงด้วย Flag", "Blocking light with a flag"], G.gear, ["กันแสงหกโดนฉากหลัง", "Stop light spilling onto the background"]),
  P("studio-lab", ["สตูดิโอจำลองตัวเต็ม", "Full studio simulator"], G.studio, ["จัดไฟหลายดวง · ตัวปรับแสง · สูตรไฟ 16 สูตร", "Multiple lights · modifiers · 16 lighting recipes"]),
];

export const ANIM_KEYS = new Set(ANIM_PRESETS.map((p) => p.key));
export const animPreset = (key: string) => ANIM_PRESETS.find((p) => p.key === key) ?? null;

const CUSTOM_MAX = 60_000;

/** ตรวจค่าภาพเคลื่อนไหว · ผิด/ว่าง = null (ไม่มีภาพ) */
export function cleanAnimation(v: unknown): LessonAnimation | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (o.type === "preset") {
    const key = String(o.key ?? "");
    return ANIM_KEYS.has(key) ? { type: "preset", key } : null;
  }
  if (o.type === "custom") {
    const html = String(o.html ?? "").trim();
    if (!html || html.length > CUSTOM_MAX) return null;
    const h = Math.round(Number(o.height));
    return { type: "custom", html, height: Number.isFinite(h) ? Math.min(900, Math.max(120, h)) : 300 };
  }
  return null;
}

/** ข้อความสั้นสำหรับ audit / รายการ */
export function animLabel(a: LessonAnimation | null | undefined): string | null {
  if (!a) return null;
  return a.type === "preset" ? (animPreset(a.key)?.label ?? a.key) : tr("ภาพเฉพาะเรื่อง", "Custom animation");
}
