/**
 * 🎨 ภาพพื้นหลังหมู่บ้าน (ภาพแบบ ข: ภาพวาดสวย + ของขยับวางทับ) — prompt + ค่าใช้จ่าย
 *   แบบละ 3 ช่วงเวลา: กลางวันสร้างใหม่ · แดดเย็น/กลางคืน "แก้จากภาพกลางวัน" (ส่งภาพกลางวันเป็นต้นแบบ) → องค์ประกอบตรงกัน บ้านวางทับได้ทุกช่วง
 *   ⚠️ ห้ามมีตัวละคร/ฉากจากผลงานของสตูดิโอใด และห้ามใส่ชื่อสตูดิโอ/ชื่อผลงานใน prompt (เจ้าของตกลง 2026-12-11) — เทสต์ตรวจคำต้องห้าม
 *   ใช้ที่ app/api/flow-map/village/art/route.ts ผ่าน aiImage(VILLAGE_ART_KEY) ศูนย์ AI ปิด/เปิด/งบได้
 */
import type { ArtStyle, VillageTime } from "./flow-village";

export const VILLAGE_ART_KEY = "ai.flow_village_art";
export const VILLAGE_ART_MODEL = "gpt-image-1";
export const VILLAGE_ART_SIZE = "1536x1024";
/** gpt-image-1 คุณภาพกลาง แนวนอน ≈ 2.3 บาท (+ อ่านภาพต้นแบบตอนทำแดดเย็น/กลางคืน ≈ 0.5) */
export const VILLAGE_ART_THB = 2.5;

export const ART_STYLE_META: Record<ArtStyle, { th: string; en: string; scene: string }> = {
  meadow: {
    th: "ทุ่งหญ้ากว้าง", en: "Wide meadow",
    scene: "a wide open meadow on gentle layered green hills, a single huge leafy tree on the right edge with sunlight filtering through its leaves, wildflowers at the bottom corners",
  },
  stream: {
    th: "ริมลำธาร", en: "By the stream",
    scene: "rolling green hills with a small clear stream winding along the bottom edge and a tiny old stone bridge at the far left, a big leafy tree on the left edge with dappled light",
  },
  flowers: {
    th: "เนินดอกไม้", en: "Flower hills",
    scene: "soft green hills dotted with patches of colorful flowers, terracotta flower pots and flowering climbing vines along a low stone wall at the bottom edge, a large leafy tree at the top right corner",
  },
};

const BASE = [
  "Hand-painted Japanese animation style background art, gouache and watercolor texture, visible soft brush strokes, warm and slightly fantastical countryside.",
  "Vivid clear cyan-blue sky with very large fluffy cumulus clouds.",
  "On the far hills near the horizon: a small distant village with brick-orange terracotta roofs.",
].join(" ");
const KEEP_EMPTY = "IMPORTANT: the middle ground and foreground must be open grassy land with a few soft bare-earth clearings, with NO buildings, NO houses, NO roads, NO people, NO animals, NO characters, NO text, NO logos — leave this space empty because houses will be placed on top later. Wide landscape composition.";

export const TIME_LIGHT: Record<VillageTime, string> = {
  day: "Bright late-morning sunlight, fresh and cheerful.",
  dusk: "Golden late-afternoon light, warm orange and pink sky, long soft shadows, gentle glow on the clouds.",
  night: "Calm night, deep blue sky full of stars and a soft moon, cool moonlight on the hills, distant village windows glowing warm yellow, a few faint fireflies.",
};

/** prompt สร้างภาพกลางวันของแบบนั้น */
export function villageArtPrompt(style: ArtStyle): string {
  return `${BASE} Scene: ${ART_STYLE_META[style].scene}. ${TIME_LIGHT.day} ${KEEP_EMPTY}`;
}
/** prompt แก้ภาพกลางวัน → แดดเย็น/กลางคืน (องค์ประกอบเดิม) */
export function villageRelightPrompt(time: Exclude<VillageTime, "day">): string {
  return `Keep exactly the same scene, composition, hills, tree, clouds and painting style as the input image. Only change the time of day and lighting: ${TIME_LIGHT[time]} Still no buildings in the foreground, no people, no characters, no text.`;
}

/** คำที่ห้ามโผล่ใน prompt (ชื่อสตูดิโอ/ผลงาน) — เทสต์ตรวจ */
export const ART_FORBIDDEN = ["ghibli", "miyazaki", "totoro", "kiki", "howl", "spirited", "makoto", "shinkai"];
