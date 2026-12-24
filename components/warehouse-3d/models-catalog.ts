/**
 * ตัววาดเฟอร์นิเจอร์/อุปกรณ์จากคลังของคลัง 3D (lib/warehouse-catalog · รอบ 3 · 2026-12-10)
 *   วาดจากกล่องของเครื่องวาดเองทั้งหมด (ไม่โหลดไฟล์รูป/โมเดล) · พิกัดในกรอบของชิ้น หน้า = ฝั่ง +y (ของติดผนัง หลังชิดผนังที่ y = 0)
 *   n = จำนวนชั้น/ลิ้นชัก/บาน (ข้อเสนอ 2 ชิ้นเดียวปรับได้) · models.ts หมุนให้ตาม rot
 */
import type { WhShape } from "@/lib/warehouse-catalog";

type Add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra?: { edges?: boolean; opacity?: number }) => void;

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("")}`;
};
const METAL = "#8A8984", DARK = "#1F2937", SCREEN = "#0B1220", GREEN = "#15803D";
const E = { edges: true };

/** ชั้นเปิด: เสา 4 มุม + แผ่นชั้น n แผ่น */
function openShelf(W: number, D: number, H: number, c: string, n: number, add: Add, post = 0.035, wheels = false) {
  const z0 = wheels ? 0.12 : 0;
  for (const [x, y] of [[0, 0], [W - post, 0], [0, D - post], [W - post, D - post]]) add(x, y, z0, post, post, H - z0, shade(c, -0.25));
  for (let i = 0; i < n; i++) add(0, 0, z0 + 0.04 + ((H - z0 - 0.06) / Math.max(1, n - 1)) * i, W, D, 0.025, c, E);
  if (wheels) for (const [x, y] of [[0.02, 0.02], [W - 0.1, 0.02], [0.02, D - 0.1], [W - 0.1, D - 0.1]]) add(x, y, 0, 0.08, 0.08, 0.1, DARK);
}
/** โต๊ะ 4 ขา */
function table(W: number, D: number, H: number, c: string, add: Add, legC?: string) {
  const top = Math.max(0.025, Math.min(0.05, H * 0.06)), s = 0.05;
  add(0, 0, H - top, W, D, top, c, E);
  for (const [x, y] of [[0.03, 0.03], [W - 0.03 - s, 0.03], [0.03, D - 0.03 - s], [W - 0.03 - s, D - 0.03 - s]]) add(x, y, 0, s, s, H - top, legC ?? shade(c, -0.35));
}
/** จอ (บนขาตั้ง) */
function screen(x: number, W: number, D: number, H: number, c: string, add: Add) {
  add(x + W * 0.35, D * 0.35, 0, W * 0.3, D * 0.4, 0.015, c);
  add(x + W / 2 - 0.015, D * 0.45, 0.015, 0.03, 0.03, H * 0.3, c);
  add(x, D * 0.45, H * 0.3, W, 0.03, H * 0.7, c, E);
  add(x + 0.015, D * 0.45 + 0.031, H * 0.3 + 0.015, W - 0.03, 0.002, H * 0.7 - 0.03, SCREEN);
}
/** เก้าอี้: เบาะ + พนัก + ขา */
function chair(W: number, D: number, H: number, c: string, add: Add, seat = 0.45, star = false) {
  if (star) { add(W / 2 - 0.03, D / 2 - 0.03, 0.05, 0.06, 0.06, seat - 0.05, METAL); add(W * 0.1, D / 2 - 0.02, 0, W * 0.8, 0.04, 0.05, DARK); add(W / 2 - 0.02, D * 0.1, 0, 0.04, D * 0.8, 0.05, DARK); }
  else for (const [x, y] of [[0.03, 0.03], [W - 0.06, 0.03], [0.03, D - 0.06], [W - 0.06, D - 0.06]]) add(x, y, 0, 0.03, 0.03, seat, METAL);
  add(0, 0, seat, W, D, 0.07, c, E);
  add(0, 0, seat + 0.07, W, 0.07, H - seat - 0.07, shade(c, -0.1), E);   // พนัก (หลัง = y 0)
}

/** วาด 1 ชิ้นตามรูปทรง (W/D/H = ขนาดก่อนหมุน) */
export function drawCatShape(shape: WhShape, W: number, D: number, H: number, c: string, n: number, add: Add) {
  const t = Math.min(0.025, W / 10, D / 4);
  switch (shape) {
    case "openshelf": return openShelf(W, D, H, c, Math.max(1, n) + 1, add);
    case "palletrack": {
      // ชั้นพาเลท: เสาสีน้ำเงิน + คานส้ม n ระดับ + พาเลทชั้นล่าง
      const p = 0.08;
      for (const [x, y] of [[0, 0], [W - p, 0], [0, D - p], [W - p, D - p]]) add(x, y, 0, p, p, H, c, E);
      for (let i = 1; i <= n; i++) { const z = (H / (n + 0.4)) * i; add(0, 0, z, W, p, 0.1, "#F97316"); add(0, D - p, z, W, p, 0.1, "#F97316"); add(p, p, z + 0.1, W - 2 * p, D - 2 * p, 0.12, "#BA7517"); }
      return;
    }
    case "rollrack": {
      // ชั้นวางม้วนผ้า: โครง + ท่อม้วนผ้าวางขวาง n ระดับ
      for (const x of [0, W - 0.05]) { add(x, 0, 0, 0.05, 0.05, H, METAL); add(x, D - 0.05, 0, 0.05, 0.05, H, METAL); }
      for (let i = 0; i < n; i++) { const z = 0.25 + ((H - 0.4) / Math.max(1, n - 1)) * i; add(0.05, D * 0.15, z, W - 0.1, D * 0.7, 0.18, ["#B45309", "#6D28D9", "#0E7490", "#BE123C"][i % 4], E); }
      return;
    }
    case "cornershelf": {
      add(0, 0, 0, t, D, H, shade(c, -0.1)); add(0, 0, 0, W, t, H, shade(c, -0.1));
      for (let i = 0; i <= n; i++) add(0, 0, 0.04 + ((H - 0.06) / Math.max(1, n)) * i, W * 0.95, D * 0.95, 0.02, c, E);
      return;
    }
    case "drawerbox": {
      // กล่องลิ้นชักพลาสติก / ถาดเอกสาร: ลิ้นชัก n ชั้นซ้อน
      const h = H / Math.max(1, n);
      for (let i = 0; i < n; i++) { add(0, 0, h * i, W, D, h - 0.008, c, E); add(W * 0.35, D - 0.005, h * i + h * 0.4, W * 0.3, 0.01, h * 0.15, shade(c, -0.3)); }
      return;
    }
    case "cabinet": {
      add(0, 0, 0, W, D, H, c, E);
      add(W / 2 - 0.004, D, 0.04, 0.008, 0.004, H - 0.08, shade(c, -0.35));
      add(W / 2 - 0.05, D, H * 0.5, 0.02, 0.02, 0.12, METAL); add(W / 2 + 0.03, D, H * 0.5, 0.02, 0.02, 0.12, METAL);
      return;
    }
    case "drawers": {
      // ตู้ลิ้นชัก n ชั้น (ตู้เอกสาร / ตู้เครื่องมือ)
      add(0, 0, 0, W, D, H, c, E);
      const h = (H - 0.06) / Math.max(1, n);
      for (let i = 0; i < n; i++) { add(0.02, D, 0.05 + h * i, W - 0.04, 0.005, h - 0.015, shade(c, 0.08), E); add(W * 0.4, D + 0.005, 0.05 + h * i + h * 0.6, W * 0.2, 0.02, 0.02, METAL); }
      return;
    }
    case "slidecab": {
      add(0, 0, 0, W, D, H, c, E);
      add(0.02, D, 0.03, W / 2, 0.005, H - 0.06, shade(c, 0.1), E); add(W / 2 - 0.02, D + 0.006, 0.03, W / 2, 0.005, H - 0.06, shade(c, -0.05), E);
      return;
    }
    case "safe": {
      add(0, 0, 0, W, D, H, c, E);
      add(W * 0.1, D, H * 0.1, W * 0.8, 0.01, H * 0.8, shade(c, 0.12), E);
      add(W * 0.4, D + 0.01, H * 0.45, W * 0.2, 0.03, W * 0.2, "#D4D4D4");
      return;
    }
    case "wallbox": {
      add(0, 0, 0, W, D, H, c, E);
      add(W * 0.08, D, H * 0.08, W * 0.84, 0.004, H * 0.84, shade(c, 0.12), E);
      return;
    }
    case "table": return table(W, D, H, c, add);
    case "ldesk": {
      const top = 0.03, a = Math.min(0.7, D * 0.5);
      add(0, 0, H - top, W, a, top, c, E);                       // แขนยาว (หลัง)
      add(0, a, H - top, Math.min(0.7, W * 0.45), D - a, top, c, E); // แขนตัว L
      for (const [x, y] of [[0.03, 0.03], [W - 0.08, 0.03], [W - 0.08, a - 0.08], [0.03, D - 0.08], [Math.min(0.7, W * 0.45) - 0.08, D - 0.08]]) add(x, y, 0, 0.05, 0.05, H - top, shade(c, -0.35));
      return;
    }
    case "roundtable": {
      add(W * 0.02, D * 0.02, H - 0.04, W * 0.96, D * 0.96, 0.04, c, E);
      add(W * 0.12, D * 0.12, H - 0.04, W * 0.76, D * 0.76, 0.041, shade(c, 0.05));
      add(W / 2 - 0.05, D / 2 - 0.05, 0.03, 0.1, 0.1, H - 0.07, shade(c, -0.35));
      add(W * 0.3, D * 0.3, 0, W * 0.4, D * 0.4, 0.03, shade(c, -0.35));
      return;
    }
    case "standdesk": {
      add(0, 0, H - 0.03, W, D, 0.03, c, E);
      for (const x of [0.12, W - 0.18]) { add(x, D * 0.4, 0.04, 0.06, 0.08, H - 0.07, DARK); add(x - 0.05, 0.05, 0, 0.16, D - 0.1, 0.04, DARK); }
      return;
    }
    case "sewing": {
      table(W, D, H, c, add, METAL);
      add(W * 0.3, D * 0.3, H, W * 0.4, D * 0.25, 0.08, "#F5F5F4", E);   // ฐานจักร
      add(W * 0.6, D * 0.32, H + 0.08, 0.08, D * 0.2, 0.2, "#F5F5F4", E);
      add(W * 0.3, D * 0.32, H + 0.22, W * 0.38, D * 0.2, 0.08, "#F5F5F4", E);
      return;
    }
    case "cylinder": {
      // จักรกระบอก: หน้าโต๊ะเว้า + แขนกระบอกยื่นออกหน้า + หัวจักร
      const b = "#F5F5F4";
      table(W, D * 0.62, H, c, add, METAL);
      add(W * 0.42, D * 0.3, H + 0.02, W * 0.13, D * 0.66, 0.1, b, E);         // แขนกระบอกยื่นมาทางคน
      add(W * 0.4, D * 0.08, H, W * 0.18, D * 0.26, 0.42, b, E);               // เสาจักร
      add(W * 0.42, D * 0.26, H + 0.3, W * 0.14, D * 0.56, 0.13, b, E);        // แขนบน
      add(W * 0.46, D * 0.74, H + 0.12, 0.03, 0.03, 0.18, METAL);              // เข็ม
      add(W * 0.58, D * 0.12, H + 0.22, 0.05, D * 0.18, 0.18, DARK);           // ล้อหมุน
      add(W * 0.35, D * 0.55, 0.06, W * 0.3, D * 0.3, 0.04, DARK);             // แป้นเหยียบ
      return;
    }
    case "skiver": {
      // เครื่องปาดหนัง: โต๊ะ + หัวเตี้ยสีเขียว + ถาดรับเศษ + โคมส่อง
      table(W, D, H, c, add, METAL);
      add(W * 0.34, D * 0.22, H, W * 0.36, D * 0.42, 0.2, "#6B9080", E);
      add(W * 0.4, D * 0.6, H + 0.04, W * 0.2, D * 0.16, 0.06, METAL);
      add(W * 0.7, D * 0.3, H + 0.04, 0.06, D * 0.26, 0.2, DARK);
      add(W * 0.12, D * 0.15, H, 0.03, 0.03, 0.42, METAL); add(W * 0.12, D * 0.15, H + 0.4, W * 0.32, 0.05, 0.04, "#F1EFE8");
      add(W * 0.3, D * 0.2, H * 0.45, W * 0.4, D * 0.5, 0.12, shade(c, -0.2), E);
      return;
    }
    case "clicker": {
      // ปั๊มตัด: ฐานทึบ + เขียง + เสา + หัวกดเหวี่ยง + แผ่นหนัง
      add(0, D * 0.08, 0, W, D * 0.84, H * 0.5, c, E);
      add(W * 0.04, D * 0.14, H * 0.5, W * 0.92, D * 0.74, 0.05, "#F1EFE8", E);
      add(W * 0.42, D * 0.02, H * 0.5, W * 0.16, D * 0.2, H * 0.4, shade(c, -0.2), E);
      add(W * 0.28, D * 0.02, H * 0.78, W * 0.44, D * 0.78, H * 0.13, shade(c, 0.12), E);
      add(W * 0.1, D * 0.4, H * 0.5 + 0.05, W * 0.5, D * 0.4, 0.012, "#A0673C");
      for (const x of [0.36, 0.6]) add(W * x, D * 0.8, H * 0.8, 0.05, 0.05, 0.06, "#DC2626");   // ปุ่มกดสองมือ
      add(W * 0.48, D * 0.06, H * 0.9, 0.08, 0.08, H * 0.1, DARK);
      return;
    }
    case "eyelet": {
      // ตอกตาไก่: เสาตั้งพื้น + คอยื่น + หัวตอก + ถ้วยใส่ตาไก่ + แป้นเหยียบ
      add(W * 0.1, D * 0.05, 0, W * 0.8, D * 0.85, 0.05, DARK, E);
      add(W * 0.34, D * 0.12, 0.05, W * 0.32, D * 0.34, H * 0.62, c, E);
      add(W * 0.36, D * 0.12, H * 0.6, W * 0.28, D * 0.66, 0.07, shade(c, -0.15), E);
      add(W * 0.36, D * 0.12, H * 0.66, W * 0.28, D * 0.22, H * 0.3, c, E);
      add(W * 0.36, D * 0.12, H * 0.84, W * 0.28, D * 0.66, H * 0.12, c, E);
      add(W * 0.45, D * 0.64, H * 0.7, 0.05, 0.05, H * 0.15, METAL);
      add(W * 0.62, D * 0.3, H * 0.96, W * 0.26, D * 0.26, H * 0.04, "#D4A72C", E);
      add(W * 0.36, D * 0.82, 0.05, W * 0.28, D * 0.16, 0.05, METAL);
      return;
    }
    case "gluetable": {
      // โต๊ะทากาว: โต๊ะ + แผ่นรอง + กระป๋องกาว + แปรง + ชิ้นหนัง
      table(W, D, H, c, add, METAL);
      add(W * 0.06, D * 0.1, H, W * 0.88, D * 0.8, 0.008, "#8B9A8E");
      for (const [x, k] of [[0.1, "#D4A72C"], [0.2, "#C2410C"]] as const) { add(W * x, D * 0.14, H + 0.008, 0.11, 0.11, 0.13, k, E); add(W * x + 0.045, D * 0.14 + 0.045, H + 0.13, 0.02, 0.02, 0.12, "#78350F"); }
      add(W * 0.4, D * 0.35, H + 0.01, W * 0.24, D * 0.42, 0.012, "#A0673C", E); add(W * 0.7, D * 0.4, H + 0.01, W * 0.16, D * 0.3, 0.012, "#57534E", E);
      return;
    }
    case "qctable": {
      table(W, D, H, c, add, METAL);
      add(W * 0.1, 0.02, H, 0.04, 0.04, 0.7, METAL);              // แขนโคม
      add(W * 0.1, 0.02, H + 0.66, W * 0.8, 0.12, 0.04, "#F1EFE8", E);   // โคมยาว
      return;
    }
    case "counter": {
      // เคาน์เตอร์/โต๊ะผู้จัดการ: ตัวทึบ + หน้าโต๊ะยื่น
      add(0, 0, 0, W, D * 0.85, H - 0.04, shade(c, -0.08), E);
      add(0, 0, H - 0.04, W, D, 0.04, c, E);
      return;
    }
    case "chair": return chair(W, D, H, c, add, 0.46);
    case "execchair": return chair(W, D, H, c, add, 0.5, true);
    case "stool": {
      add(W / 2 - 0.02, D / 2 - 0.02, 0, 0.04, 0.04, H - 0.05, METAL); add(W * 0.15, D * 0.15, 0, W * 0.7, D * 0.7, 0.03, METAL);
      add(0, 0, H - 0.05, W, D, 0.05, c, E);
      return;
    }
    case "bench": {
      add(0, 0, H - 0.05, W, D, 0.05, c, E);
      for (const x of [0.05, W - 0.1]) add(x, 0.05, 0, 0.05, D - 0.1, H - 0.05, shade(c, -0.3));
      return;
    }
    case "sofa": {
      add(0, 0, 0.1, W, D, 0.32, c, E);
      add(0, 0, 0.42, W, D * 0.25, H - 0.42, shade(c, -0.1), E);
      add(0, 0, 0.42, W * 0.1, D, 0.2, shade(c, -0.05), E); add(W * 0.9, 0, 0.42, W * 0.1, D, 0.2, shade(c, -0.05), E);
      add(0.05, 0.05, 0, 0.06, 0.06, 0.1, DARK); add(W - 0.11, 0.05, 0, 0.06, 0.06, 0.1, DARK); add(0.05, D - 0.11, 0, 0.06, 0.06, 0.1, DARK); add(W - 0.11, D - 0.11, 0, 0.06, 0.06, 0.1, DARK);
      return;
    }
    case "screen": return screen(0, W, D, H, c, add);
    case "dualscreen": { const w = W / 2 - 0.01; screen(0, w, D, H, c, add); screen(W / 2 + 0.01, w, D, H, c, add); return; }
    case "laptop": {
      add(0, 0, 0, W, D, 0.02, c, E);
      add(0, 0, 0.02, W, 0.015, H - 0.02, c, E); add(0.01, 0.016, 0.03, W - 0.02, 0.002, H - 0.04, SCREEN);
      return;
    }
    case "tower": add(0, 0, 0, W, D, H, c, E); add(W * 0.3, D, H * 0.75, W * 0.4, 0.004, 0.02, "#60A5FA"); return;
    case "serverrack": {
      add(0, 0, 0, W, D, H, c, E);
      for (let i = 0; i < 8; i++) add(0.05, D, 0.2 + i * 0.2, W - 0.1, 0.004, 0.08, i % 3 === 0 ? "#374151" : "#4B5563");
      return;
    }
    case "disc": add(W * 0.1, D * 0.1, 0, W * 0.8, D * 0.8, H, c, E); add(W * 0.3, D * 0.3, -0.005, W * 0.4, D * 0.4, 0.006, shade(c, -0.25)); return;
    case "flatbox": add(0, 0, 0, W, D, H, c, E); return;
    case "tablet": {
      add(W * 0.25, D * 0.25, 0, W * 0.5, D * 0.5, 0.03, METAL); add(W / 2 - 0.02, D / 2 - 0.02, 0.03, 0.04, 0.04, H - 0.3, METAL);
      add(W * 0.15, D / 2, H - 0.3, W * 0.7, 0.03, 0.25, c, E); add(W * 0.17, D / 2 + 0.031, H - 0.28, W * 0.66, 0.002, 0.21, SCREEN);
      return;
    }
    case "printer": {
      add(0, 0, 0, W, D, H * 0.8, c, E);
      add(W * 0.1, D * 0.6, H * 0.8, W * 0.8, D * 0.35, H * 0.2, shade(c, -0.15));   // ช่องกระดาษ/แผงบน
      add(W * 0.15, D, H * 0.15, W * 0.7, 0.06, 0.02, shade(c, -0.25));             // ถาดรับ
      return;
    }
    case "copier": {
      add(0, 0, 0, W, D, H * 0.75, c, E);
      for (let i = 0; i < 3; i++) add(0.02, D, 0.08 + i * 0.18, W - 0.04, 0.004, 0.14, shade(c, -0.08), E);
      add(0, 0, H * 0.75, W, D * 0.85, H * 0.2, shade(c, 0.05), E);
      add(W * 0.6, D * 0.7, H * 0.95, W * 0.3, D * 0.2, H * 0.05, DARK);
      return;
    }
    case "tv": add(0, 0, 0, W, D, H, c, E); add(0.02, D, 0.02, W - 0.04, 0.002, H - 0.04, SCREEN); return;
    case "tvstand": {
      add(W * 0.15, D * 0.1, 0, W * 0.7, D * 0.8, 0.05, DARK);
      add(W / 2 - 0.04, D / 2 - 0.03, 0.05, 0.08, 0.06, H - 0.7, METAL);
      add(0, D / 2, H - 0.72, W, 0.06, 0.72, c, E); add(0.02, D / 2 + 0.061, H - 0.7, W - 0.04, 0.002, 0.68, SCREEN);
      return;
    }
    case "board": add(0, 0, 0, W, D, H, shade(c, -0.25), E); add(0.03, D, 0.03, W - 0.06, 0.003, H - 0.06, c); return;
    case "projector": add(0, 0, 0, W, D, H * 0.8, c, E); add(W / 2 - 0.02, D / 2 - 0.02, H * 0.8, 0.04, 0.04, H * 0.2, METAL); add(W * 0.35, D, H * 0.25, W * 0.25, 0.01, H * 0.3, DARK); return;
    case "pullscreen": add(0, 0, H - 0.08, W, D, 0.08, "#E5E7EB", E); add(0.05, D * 0.5, 0, W - 0.1, 0.005, H - 0.08, c, E); return;
    case "bulletcam": add(W * 0.3, 0, H * 0.3, W * 0.4, D * 0.3, H * 0.4, c); add(0, D * 0.25, 0, W, D * 0.75, H, c, E); add(W * 0.25, D, H * 0.25, W * 0.5, 0.004, H * 0.5, SCREEN); return;
    case "post": {
      // กรวย / ประตูหมุน: ฐาน + เสา + ปลาย
      add(0, 0, 0, W, Math.min(D, W), 0.04, shade(c, -0.2));
      add(W * 0.25, Math.min(D, W) * 0.25, 0.04, W * 0.5, Math.min(D, W) * 0.5, H - 0.04, c, E);
      if (D > W * 1.5) add(W * 0.4, W, H * 0.75, W * 0.2, D - W, 0.04, METAL);   // แขนกั้น (ประตูคีย์การ์ด)
      return;
    }
    case "signpole": add(W / 2 - 0.025, D / 2 - 0.025, 0, 0.05, 0.05, H, METAL); add(0, D / 2 - 0.01, H - W * 0.8, W, 0.02, W * 0.8, c, E); return;
    case "sign": add(0, 0, 0, W, D, H, c, E); add(W * 0.15, D, H * 0.35, W * 0.7, 0.002, H * 0.3, "#FFFFFF"); return;
    case "trolley": return openShelf(W, D, H, c, Math.max(2, n), add, 0.03, true);
    case "handlift": {
      add(0.02, 0.4, 0, 0.16, D - 0.4, 0.08, c, E); add(W - 0.18, 0.4, 0, 0.16, D - 0.4, 0.08, c, E);   // งา 2 ข้าง
      add(0, 0, 0, W, 0.4, 0.25, c, E);
      add(W / 2 - 0.02, 0.12, 0.25, 0.04, 0.04, H - 0.3, DARK); add(W / 2 - 0.15, 0.1, H - 0.05, 0.3, 0.06, 0.05, DARK);
      return;
    }
    case "forklift": {
      add(0, D * 0.25, 0.15, W, D * 0.6, 0.9, c, E);                       // ตัวรถ
      add(0.05, D * 0.3, 1.05, W - 0.1, D * 0.45, H - 1.05, METAL, { opacity: 0.35 });   // หลังคา
      add(W * 0.15, D * 0.85, 0.1, W * 0.7, D * 0.15, 0.5, DARK);          // ถ่วงน้ำหนัก (หลัง)
      add(W * 0.2, D * 0.18, 0, 0.08, 0.08, H, METAL); add(W * 0.72, D * 0.18, 0, 0.08, 0.08, H, METAL);   // เสายก
      add(W * 0.2, 0, 0.05, 0.1, D * 0.2, 0.04, METAL); add(W * 0.7, 0, 0.05, 0.1, D * 0.2, 0.04, METAL); // งา
      for (const [x, y] of [[0, D * 0.3], [W - 0.15, D * 0.3], [0, D * 0.75], [W - 0.15, D * 0.75]]) add(x, y, 0, 0.15, 0.3, 0.3, DARK);
      return;
    }
    case "ladder": {
      add(0, D * 0.4, 0, 0.04, 0.06, H, c); add(W - 0.04, D * 0.4, 0, 0.04, 0.06, H, c);
      for (let i = 1; i <= 5; i++) add(0, D * 0.4 - (D * 0.4 * (1 - i / 6)), (H / 6) * i, W, 0.12, 0.03, shade(c, -0.15), E);
      add(0, 0, 0, 0.04, 0.04, 0.3, c); add(W - 0.04, 0, 0, 0.04, 0.04, 0.3, c);
      return;
    }
    case "cage": {
      add(0, 0, 0, W, D, 0.15, DARK);
      add(0, 0, 0.15, W, D, H - 0.15, c, { edges: true, opacity: 0.25 });
      for (let i = 1; i < 4; i++) add(0, 0, 0.15 + ((H - 0.15) / 4) * i, W, D, 0.01, c);
      return;
    }
    case "wrapper": {
      add(W * 0.1, D * 0.3, 0, W * 0.8, W * 0.8, 0.08, shade(c, -0.2), E);   // แท่นหมุน
      add(0, 0, 0, 0.15, 0.25, H, c, E);                                    // เสา
      add(0.15, 0.05, H * 0.4, 0.15, 0.15, 0.4, "#F5F5F4");                 // หัวฟิล์ม
      return;
    }
    case "phone": add(0, 0, 0, W, D, H * 0.4, c, E); add(W * 0.1, 0, H * 0.4, W * 0.8, D * 0.3, H * 0.6, shade(c, 0.1)); return;
    case "desklamp": {
      add(W * 0.2, D * 0.2, 0, W * 0.6, D * 0.6, 0.02, c); add(W / 2 - 0.01, D / 2 - 0.01, 0.02, 0.02, 0.02, H * 0.85, METAL);
      add(W * 0.1, D * 0.35, H * 0.85, W * 0.8, D * 0.5, H * 0.15, c, E);
      return;
    }
    case "pot": add(W * 0.2, D * 0.2, 0, W * 0.6, D * 0.6, H * 0.4, "#A8A29E", E); add(0, 0, H * 0.4, W, D, H * 0.6, c); return;
    case "fridge": {
      add(0, 0, 0, W, D, H, c, E);
      add(0, D, H * 0.62, W, 0.003, 0.01, shade(c, -0.3));
      add(W - 0.08, D, H * 0.68, 0.025, 0.03, H * 0.2, METAL); add(W - 0.08, D, H * 0.3, 0.025, 0.03, H * 0.2, METAL);
      return;
    }
    case "sink": add(0, 0, 0, W, D, H, shade(c, -0.1), E); add(W * 0.25, D * 0.15, H - 0.005, W * 0.5, D * 0.65, 0.01, "#94A3B8"); add(W / 2 - 0.02, 0.03, H, 0.04, 0.04, 0.25, METAL); return;
    case "toilet": {
      add(0, 0, 0, W, D * 0.3, H, c, E);                          // ถังน้ำ (หลัง)
      add(W * 0.1, D * 0.3, 0, W * 0.8, D * 0.7, H * 0.5, c, E);  // โถ
      return;
    }
    case "basin": add(W * 0.35, 0, 0, W * 0.3, D * 0.4, H - 0.15, c); add(0, 0, H - 0.15, W, D, 0.15, c, E); add(W / 2 - 0.02, 0.02, H, 0.04, 0.04, 0.2, METAL); return;
    case "mirror": add(0, 0, 0, W, D, H, shade(c, -0.3)); add(0.02, D, 0.02, W - 0.04, 0.002, H - 0.04, c, { opacity: 0.9 }); return;
    case "acwall": add(0, 0, 0, W, D, H, c, E); add(W * 0.05, D, H * 0.1, W * 0.9, 0.004, H * 0.15, shade(c, -0.25)); return;
    case "cassette": add(0, 0, H * 0.75, W, D, H * 0.25, c, E); add(W * 0.1, D * 0.1, 0, W * 0.8, D * 0.8, H * 0.75, shade(c, -0.05), E); add(W * 0.3, D * 0.3, -0.004, W * 0.4, D * 0.4, 0.005, shade(c, -0.2)); return;
    case "fanstand": {
      add(W * 0.2, D * 0.2, 0, W * 0.6, D * 0.6, 0.04, c); add(W / 2 - 0.015, D / 2 - 0.015, 0.04, 0.03, 0.03, H - 0.45, METAL);
      add(0, D / 2 - 0.06, H - 0.45, W, 0.12, 0.45, c, { edges: true, opacity: 0.6 });
      return;
    }
    case "fanceil": {
      add(W / 2 - 0.02, D / 2 - 0.02, H * 0.4, 0.04, 0.04, H * 0.6, METAL);
      add(W / 2 - 0.1, D / 2 - 0.1, H * 0.2, 0.2, 0.2, H * 0.2, c, E);
      add(0, D / 2 - 0.06, H * 0.25, W, 0.12, 0.015, c, E); add(W / 2 - 0.06, 0, H * 0.25, 0.12, D, 0.015, c, E);
      return;
    }
    case "fanind": add(W * 0.1, D * 0.2, 0, W * 0.8, D * 0.6, 0.06, c); add(0, D / 2 - 0.1, 0.3, W, 0.2, H - 0.3, c, { edges: true, opacity: 0.55 }); add(W / 2 - 0.03, D / 2 - 0.03, 0.06, 0.06, 0.06, 0.25, METAL); return;
    case "plant": {
      add(W * 0.3, D * 0.3, 0, W * 0.4, D * 0.4, H * 0.25, "#A8A29E", E);
      add(W / 2 - 0.02, D / 2 - 0.02, H * 0.25, 0.04, 0.04, H * 0.3, "#78350F");
      add(W * 0.05, D * 0.05, H * 0.45, W * 0.9, D * 0.9, H * 0.4, c); add(W * 0.2, D * 0.2, H * 0.8, W * 0.6, D * 0.6, H * 0.2, shade(c, 0.15));
      return;
    }
    case "bigpot": add(0, 0, 0, W, D, H * 0.6, c, E); add(W * 0.1, D * 0.1, H * 0.6, W * 0.8, D * 0.8, H * 0.4, GREEN); return;
    case "rug": add(0, 0, 0, W, D, Math.max(0.01, H), c); add(W * 0.08, D * 0.08, Math.max(0.01, H), W * 0.84, D * 0.84, 0.002, shade(c, 0.2)); return;
    case "curtain": {
      add(0, 0, H - 0.04, W, D, 0.04, METAL);
      const k = Math.max(4, Math.round(W / 0.15));
      for (let i = 0; i < k; i++) add((W / k) * i, D * (i % 2 ? 0.2 : 0.6), 0, W / k, D * 0.3, H - 0.05, i % 2 ? c : shade(c, -0.08));
      return;
    }
    case "partition": add(0, 0, 0.05, W, D, H - 0.05, c, E); add(0.1, -0.15, 0, 0.05, D + 0.3, 0.05, METAL); add(W - 0.15, -0.15, 0, 0.05, D + 0.3, 0.05, METAL); return;
    case "clock": add(0, 0, 0, W, D, H, shade(c, -0.4), E); add(W * 0.08, D, H * 0.08, W * 0.84, 0.003, H * 0.84, c); add(W / 2 - 0.005, D + 0.004, H / 2, 0.01, 0.002, H * 0.3, DARK); return;
    case "frame": add(0, 0, 0, W, D, H, c, E); add(W * 0.08, D, H * 0.1, W * 0.84, 0.002, H * 0.8, "#7DD3FC"); return;
    default: add(0, 0, 0, W, D, H, c, E); return;   // "box" + ที่ยังไม่รู้จัก
  }
}
