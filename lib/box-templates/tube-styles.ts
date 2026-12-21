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
