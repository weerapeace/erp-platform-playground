/**
 * 📦 แบบกล่องทรงปลอกของรอบ 2 (เจ้าของเลือก 2026-12-20) — ตั้งค่าตระกูล tube.ts ทีละแบบ
 *   ชุด 1: 0204 ฝาปิดกลาง · 0203 ฝาทับเต็ม · ก้นล็อก (ลูกฟูก) · ปลอกสวม
 *   ขนาด/วัสดุตั้งต้นต่างกันตามแบบ (ข้อเสนอ 1-2): FEFCO = ลูกฟูก 3 มม. · ECMA = กระดาษแข็ง 0.45 มม.
 */
import type { BoxDoc } from "@/lib/box-studio";
import { makeTube } from "./tube";

const CORR = { t: 3, G: 35, slot: 5, material: "ลูกฟูก 3 ชั้น ลอน C" };
const half = (k: "W" | "D") => (d: BoxDoc) => d.parameters[k] / 2;
const RSC_STEPS = (top: boolean) => [
  "3. ด้านล่าง: พับปีกใน (ด้านข้าง) ก่อน แล้วพับปีกนอก (หน้า/หลัง) ทับ ปิดเทป",
  ...(top ? ["4. ใส่ของแล้วปิดด้านบนแบบเดียวกัน"] : []),
];

export const fefco0204 = makeTube({
  id: "fefco-0204", th: "ฝาปิดกลาง", en: "Centre special slotted carton",
  hintTh: "ปีกทุกแผ่นยาวมาชนกันกลางกล่อง ปิดสนิททั้งบนล่าง", hintEn: "All flaps meet in the middle — fully closed top and bottom",
  code: "FEFCO 0204", category: "flap", icon: "i:package", n: 4,
  top: { kind: "flaps", major: half("D"), minor: half("W") }, bottom: { kind: "flaps", major: half("D"), minor: half("W") },
  size: { W: 300, D: 200, H: 200, ...CORR },
  steps: RSC_STEPS(true),
});

export const fefco0203 = makeTube({
  id: "fefco-0203", th: "ฝาทับเต็ม", en: "Full overlap slotted carton",
  hintTh: "ปีกนอกยาวเต็มความกว้าง ทับกัน 2 ชั้น แข็งแรง", hintEn: "Outer flaps run the full depth and overlap — strong top and bottom",
  code: "FEFCO 0203", category: "flap", icon: "i:packages", n: 4,
  top: { kind: "flaps", major: (d) => d.parameters.D, minor: half("D") }, bottom: { kind: "flaps", major: (d) => d.parameters.D, minor: half("D") },
  size: { W: 300, D: 200, H: 200, ...CORR },
  steps: RSC_STEPS(true),
});

export const crashLockCorr = makeTube({
  id: "crash-lock-corr", th: "ก้นล็อก (ลูกฟูก)", en: "Crash-lock bottom carton",
  hintTh: "ก้นกาวสำเร็จ กางปุ๊บก้นล็อกเอง ฝาบนพับแบบ RSC", hintEn: "Pre-glued bottom locks itself when opened, RSC flaps on top",
  code: "≈ FEFCO 0201 + ก้นล็อก", category: "flap", icon: "i:lock", n: 4,
  top: { kind: "flaps" }, bottom: { kind: "auto" },
  size: { W: 250, D: 150, H: 120, ...CORR },
  steps: ["3. ทากาวส่วนทากาว (สีส้ม) ของก้นล็อก พับทับปีกถัดไปขณะแผ่นยังแบน (โรงงานทำมาให้)", "4. ดันกล่องกางออก ก้นจะล็อกเอง · ใส่ของแล้วปิดฝาบนแบบ RSC"],
});

export const sleeve = makeTube({
  id: "sleeve", th: "ปลอกสวม", en: "Sleeve",
  hintTh: "ปลอก 4 ด้านเปิดหัวท้าย สวมทับกล่องหรือถาด", hintEn: "Four-sided sleeve, open at both ends, slides over a box or tray",
  code: "≈ FEFCO 09xx", category: "slide", icon: "i:layers-subtract", n: 4,
  top: { kind: "none" }, bottom: { kind: "none" },
  size: { W: 200, D: 60, H: 120, t: 0.45, G: 15, slot: 2, material: "กระดาษแข็ง 0.45 มม." },
  steps: ["3. สวมปลอกทับกล่อง/ถาด (กรอกขนาดด้านในให้ใหญ่กว่าของที่สวม 1-2 มม.)"],
});

// ─── ชุด 2: กล่องกระดาษแข็ง ECMA (0.45 มม.) · หน้าต่าง/หูแขวนเป็นสวิตช์ (ข้อเสนอ 3) ───
const CARTON = { t: 0.45, G: 15, slot: 2, material: "กระดาษแข็ง 0.45 มม." };
const TUCK_ADDONS = { window: true, hang: true } as const;

export const rteTuck = makeTube({
  id: "rte-tuck", th: "ฝาเสียบสลับ (RTE)", en: "Reverse tuck end",
  hintTh: "ฝาบนติดหลัง ฝาล่างติดหน้า — กล่องครีม/ยา/ของชิ้นเล็ก", hintEn: "Top lid hinged at the back, bottom at the front — cosmetics, small goods",
  code: "ECMA A20.20", category: "tuck", icon: "i:gift-card", popular: 2, n: 4,
  top: { kind: "tuck" }, bottom: { kind: "tuck" },
  size: { W: 60, D: 40, H: 150, ...CARTON },
  addons: TUCK_ADDONS,
  steps: ["3. พับลิ้นกันฝุ่นล่างเข้า แล้วพับฝาล่างเสียบลิ้น", "4. ใส่ของ พับลิ้นกันฝุ่นบน ปิดฝาบนเสียบลิ้น"],
});

export const lock123 = makeTube({
  id: "lock-123", th: "ก้นล็อก 1-2-3", en: "1-2-3 snap lock bottom",
  hintTh: "ก้นพับเกี่ยวกัน 3 จังหวะ ไม่ใช้กาว รับน้ำหนักดีกว่าฝาเสียบ", hintEn: "Bottom hooks together in three folds, no glue — stronger than a tuck",
  code: "ECMA B10.20", category: "tuck", icon: "i:lock-open", n: 4,
  top: { kind: "tuck" }, bottom: { kind: "lock123" },
  size: { W: 80, D: 60, H: 120, ...CARTON },
  addons: TUCK_ADDONS,
  steps: ["3. ก้น: พับปีกข้างเข้า (1) · พับปีกหน้า (2) · พับปีกหลังสอดลิ้นเกี่ยว (3)", "4. ใส่ของ ปิดฝาบนเสียบลิ้น"],
});

export const autoLock = makeTube({
  id: "auto-lock", th: "ก้นล็อกอัตโนมัติ", en: "Auto-lock bottom",
  hintTh: "ก้นกาวสำเร็จจากโรงงาน กางกล่องปุ๊บก้นล็อกเอง แพ็กเร็ว", hintEn: "Pre-glued bottom pops into place when the box is opened — fast packing",
  code: "ECMA C20.20", category: "tuck", icon: "i:lock", popular: 3, n: 4,
  top: { kind: "tuck" }, bottom: { kind: "auto" },
  size: { W: 100, D: 70, H: 150, ...CARTON },
  addons: TUCK_ADDONS,
  steps: ["3. โรงงานทากาวส่วนทากาว (สีส้ม) ของก้น พับทับขณะแผ่นยังแบน", "4. ดันกล่องกาง ก้นล็อกเอง · ใส่ของ ปิดฝาบนเสียบลิ้น"],
});

export const sealEnd = makeTube({
  id: "seal-end", th: "ฝากาวปิดผนึก", en: "Seal end carton",
  hintTh: "ฝาบน-ล่างทากาวปิดสนิท แกะแล้วเห็นร่องรอย — อาหาร/ซีเรียล", hintEn: "Both ends glued shut, tamper-evident — food, cereal",
  code: "ECMA A60.20", category: "tuck", icon: "i:mail", n: 4,
  top: { kind: "flaps", major: (d) => d.parameters.D, minor: (d) => Math.min(d.parameters.W * 0.45, d.parameters.D * 0.9), minorDust: true, glueMajor: true },
  bottom: { kind: "flaps", major: (d) => d.parameters.D, minor: (d) => Math.min(d.parameters.W * 0.45, d.parameters.D * 0.9), minorDust: true, glueMajor: true },
  size: { W: 150, D: 40, H: 200, ...CARTON },
  steps: ["3. พับลิ้นกันฝุ่นเข้า พับฝาแผ่นทากาว (สีส้ม) ลง แล้วทากาวพับฝาอีกแผ่นทับ", "4. ใส่ของแล้วปิดอีกด้านแบบเดียวกัน"],
});

// ─── ชุด 3 ───
/** การ์ดในคลัง "มีหน้าต่าง" / "มีหูแขวน" = กล่องฝาเสียบสลับที่เปิดสวิตช์ไว้ก่อน (ปิด/เปิดต่อได้ในแผงซ้าย) */
rteTuck.presets = [
  {
    id: "window", th: "กล่องมีหน้าต่าง", en: "Window box", icon: "i:eye",
    hintTh: "ฝาเสียบสลับ เจาะหน้าต่างผนังหน้า + แผ่นใสติดด้านใน", hintEn: "Reverse tuck with a front window and a clear film inside",
    doc: () => { const d = rteTuck.defaults(); d.options.flags.win = true; return d; },
  },
  {
    id: "hang", th: "กล่องมีหูแขวน", en: "Hang tab box", icon: "i:hanger",
    hintTh: "ฝาเสียบ มีหูแขวนเจาะรูยูโร แขวนราวโชว์ได้", hintEn: "Tuck box with a euro-slot hang tab for peg displays",
    doc: () => { const d = rteTuck.defaults(); Object.assign(d.parameters, { W: 60, D: 20, H: 150, tongue: 12 }); d.options.flags.hang = true; return d; },
  },
];

export const gableBox = makeTube({
  id: "gable-box", th: "กล่องหิ้ว (หลังคาจั่ว)", en: "Gable carry box",
  hintTh: "หลังคาจั่วประกบเป็นหูหิ้ว ก้นล็อกอัตโนมัติ — กล่องขนม/ของขวัญ", hintEn: "Roof panels close into a carry handle, auto-lock bottom — gifts, bakery",
  code: "≈ ECMA C60", category: "special", icon: "i:shopping-bag", n: 4,
  top: { kind: "gable" }, bottom: { kind: "auto" },
  size: { W: 150, D: 90, H: 120, ...CARTON },
  steps: ["3. ดันกล่องกาง ก้นล็อกเอง · ใส่ของ", "4. พับจั่วข้างเข้าด้านใน แล้วประกบหลังคา 2 แผ่น สอดมือจับให้ตรงกัน"],
});

export const tearDisplay = makeTube({
  id: "tear-display", th: "กล่องตั้งโชว์ฉีกหน้า", en: "Tear-off display box",
  hintTh: "ขนส่งเป็นกล่องปิด ถึงร้านฉีกตามเส้นปรุ กลายเป็นถาดโชว์", hintEn: "Ships closed, tear along the perforation to make a counter display",
  code: "≈ ECMA A20 + เส้นปรุ", category: "special", icon: "i:presentation", n: 4,
  top: { kind: "tuck" }, bottom: { kind: "auto" },
  size: { W: 200, D: 100, H: 80, t: 0.6, G: 18, slot: 2, material: "กระดาษแข็ง 0.6 มม." },
  addons: { tear: true },
  steps: ["3. ดันกล่องกาง ก้นล็อกเอง · ใส่สินค้า ปิดฝาบน", "4. ที่ร้าน: ฉีกตามเส้นปรุ ฝาบนและส่วนหน้าหลุดออก เหลือถาดโชว์"],
});

export const hexBox = makeTube({
  id: "hex-box", th: "กล่องหกเหลี่ยม", en: "Hexagon box",
  hintTh: "ผนัง 6 ด้าน ฝาเสียบหกเหลี่ยมบน-ล่าง — กล่องของขวัญ/ชา", hintEn: "Six walls with hexagonal tuck lids — gifts, tea",
  code: "≈ ECMA หลายเหลี่ยม", category: "special", icon: "i:hexagon", n: 6,
  top: { kind: "tuck" }, bottom: { kind: "tuck" },
  size: { W: 50, D: 50, H: 100, t: 0.45, G: 12, slot: 2, material: "กระดาษแข็ง 0.45 มม." },
  steps: ["3. พับลิ้นกันฝุ่นล่างเข้า ปิดฝาหกเหลี่ยมล่างเสียบลิ้น", "4. ใส่ของ ปิดฝาบนแบบเดียวกัน"],
});
