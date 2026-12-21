/**
 * 📦 Box Studio — คลังแบบกล่อง (template registry) · ที่เดียวที่รู้ว่ามีแบบอะไรบ้าง
 *   เพิ่มแบบใหม่: สร้างไฟล์ในโฟลเดอร์นี้ (ดูตัวอย่าง rsc-0201.ts) แล้วใส่ชื่อในรายการ list() ข้างล่าง
 *   คู่มือ: docs/box-studio.md หัวข้อ "เพิ่มแบบกล่องใหม่"
 *   ⚠️ ทุกอย่างในไฟล์นี้ต้องอ่านตอนเรียกฟังก์ชัน (lazy) — ห้ามสร้างรายการตอนโหลดไฟล์ (box-studio กับไฟล์แบบอ้างถึงกันไปมา)
 */
import type { BoxTemplate, LibraryEntry, TemplateCategory } from "./types";
import { slopedBin } from "./sloped-bin";
import { drawerBox, gridTray, lidBox } from "./abd";
import { rsc0200, rsc0201 } from "./rsc";
import { telescopeFull, telescopeHalf } from "./telescope";
import { mailer0427 } from "./mailer";
import { steTuck } from "./tuck";
import { autoLock, crashLockCorr, fefco0203, fefco0204, gableBox, hexBox, lock123, rteTuck, sealEnd, sleeve, tearDisplay } from "./tube-styles";
import { pillowBox } from "./pillow";
import { cakeTray, fefco0422, fefco0426, trayLid } from "./tray";
import { crossDivider } from "./divider";

export type { BoxTemplate, LibraryEntry, TemplateCategory } from "./types";

/** หมวดในคลัง (แถบหมวด) — รหัสหมวดใหม่เพิ่มที่นี่ */
export function categories(): TemplateCategory[] {
  return [
    { id: "flap", th: "ฝาพับ (02xx)", en: "Slotted (02xx)", order: 10 },
    { id: "telescope", th: "ฝาครอบ (03xx)", en: "Telescope (03xx)", order: 20 },
    { id: "folder", th: "ไปรษณีย์/พับขึ้นรูป (04xx)", en: "Folder (04xx)", order: 30 },
    { id: "slide", th: "ลิ้นชัก/ปลอก (05xx)", en: "Slide (05xx)", order: 40 },
    { id: "tuck", th: "ฝาเสียบ (ECMA)", en: "Tuck end (ECMA)", order: 50 },
    { id: "tray", th: "ถาด/ช่อง (09xx)", en: "Trays & inserts (09xx)", order: 60 },
    { id: "special", th: "รูปทรงพิเศษ", en: "Special shapes", order: 70 },
  ];
}

/** รายการแบบทั้งหมด (ลำดับ = ลำดับในคลัง) */
function list(): BoxTemplate[] {
  return [rsc0201, rsc0200, telescopeFull, telescopeHalf, mailer0427, steTuck, slopedBin, lidBox, drawerBox, gridTray,
    // รอบ 2 ชุด 1
    fefco0204, fefco0203, crashLockCorr, sleeve, fefco0426, fefco0422, trayLid,
    // รอบ 2 ชุด 2
    cakeTray, crossDivider, rteTuck, lock123, autoLock, sealEnd,
    // รอบ 2 ชุด 3 (หน้าต่าง/หูแขวน = การ์ดของ rteTuck)
    pillowBox, gableBox, tearDisplay, hexBox,
  ];
}

let cache: Map<string, BoxTemplate> | null = null;
export function allTemplates(): BoxTemplate[] {
  return list();
}
export function getTemplate(id: string): BoxTemplate | undefined {
  if (!cache) cache = new Map(list().map((t) => [t.id, t]));
  return cache.get(id);
}

/** การ์ดในคลัง: ทุกแบบ + ขนาดตั้งต้นของแบบ (presets) */
export function libraryEntries(): LibraryEntry[] {
  return list().flatMap((t) => [
    { key: t.id, templateId: t.id, th: t.th, en: t.en, hintTh: t.hintTh, hintEn: t.hintEn, code: t.code, category: t.category, popular: t.popular, icon: t.icon, doc: () => t.defaults() },
    ...(t.presets ?? []).map((pr) => ({
      key: `${t.id}/${pr.id}`, templateId: t.id, th: pr.th, en: pr.en, hintTh: pr.hintTh, hintEn: pr.hintEn, code: t.code, category: t.category,
      popular: pr.popular, icon: pr.icon ?? t.icon, doc: pr.doc,
    })),
  ]);
}
