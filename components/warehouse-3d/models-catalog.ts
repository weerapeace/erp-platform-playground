/**
 * ตัววาดเฟอร์นิเจอร์/อุปกรณ์จากคลังของคลัง 3D (lib/warehouse-catalog · รอบ 3 · 2026-12-10)
 *   วาดจากกล่องของเครื่องวาดเองทั้งหมด (ไม่โหลดไฟล์รูป/โมเดล) · พิกัดในกรอบของชิ้น หน้า = ฝั่ง +y (ของติดผนัง หลังชิดผนังที่ y = 0)
 *   n = จำนวนชั้น/ลิ้นชัก/บาน (ข้อเสนอ 2 ชิ้นเดียวปรับได้) · models.ts หมุนให้ตาม rot
 */
import { darkHead, HEAD_COLOR, type SeatKind, type WhShape } from "@/lib/warehouse-catalog";

type Add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra?: { edges?: boolean; opacity?: number; /** ทรงกระบอกตามแกนนี้ (กรอบเท่าเดิม) */ round?: Round }) => void;
export type Round = "x" | "y" | "z";
/** กรอบกล่อง → ทรงกระบอก · odd = ชิ้นถูกหมุน 90/270 (กรอบสลับกว้าง/ลึกมาแล้ว แกนนอนต้องสลับตาม) */
export function roundOf(b: { x: number; y: number; z: number; w: number; d: number; h: number }, round: Round, odd: boolean) {
  const axis: Round = round === "z" ? "z" : odd ? (round === "x" ? "y" : "x") : round;
  const [r, len] = axis === "z" ? [Math.min(b.w, b.d) / 2, b.h] : axis === "x" ? [Math.min(b.d, b.h) / 2, b.w] : [Math.min(b.w, b.h) / 2, b.d];
  return { x: b.x + b.w / 2, y: b.y + b.d / 2, z: b.z + b.h / 2, r, len, axis };
}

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

const R = (axis: Round) => ({ round: axis });
/** โคมคอยาว + หลอดด้าย 2 หลอด หลังเครื่อง */
function lampAndThread(x: number, y: number, H: number, side: 1 | -1, add: Add) {
  add(x, y, H, 0.024, 0.024, 0.46, METAL, R("z")); add(side > 0 ? x : x - 0.2, y, H + 0.44, 0.22, 0.024, 0.024, METAL, R("x"));
  add(side > 0 ? x + 0.17 : x - 0.25, y - 0.05, H + 0.38, 0.12, 0.12, 0.05, "#FCD34D", R("z"));
}
function spools(x: number, y: number, H: number, add: Add) {
  add(x + 0.07, y + 0.02, H, 0.018, 0.018, 0.72, METAL, R("z")); add(x - 0.1, y + 0.02, H + 0.7, 0.28, 0.016, 0.016, METAL, R("x")); add(x - 0.02, y, H, 0.2, 0.09, 0.02, DARK);
  for (const [dx, k] of [[-0.01, "#E11D48"], [0.1, "#2563EB"]] as const) { add(x + dx, y + 0.01, H + 0.02, 0.07, 0.07, 0.11, k, R("z")); add(x + dx + 0.015, y + 0.025, H + 0.13, 0.04, 0.04, 0.02, "#E7E5E4", R("z")); }
}
/** ใต้โต๊ะจักร: มอเตอร์ + ลิ้นชัก + แป้นเหยียบ */
function underTable(W: number, D: number, H: number, c: string, add: Add) {
  add(W * 0.56, D * 0.32, H - 0.24, 0.24, 0.15, 0.15, DARK, R("x"));
  add(W * 0.08, D * 0.45, H - 0.17, W * 0.26, D * 0.48, 0.12, shade(c, -0.12), E); add(W * 0.21 - 0.03, D * 0.93, H - 0.12, 0.06, 0.02, 0.02, METAL);
  add(W * 0.32, D * 0.5, 0.07, W * 0.36, D * 0.34, 0.025, DARK, E); add(0.05, D * 0.5, 0.1, W - 0.1, 0.03, 0.03, METAL);
}
/** โต๊ะจักรแบบโรงงาน: หน้าโต๊ะขาวขอบไม้ + ขาเหล็กดำ + มอเตอร์ใต้โต๊ะ */
function sewTable(W: number, D: number, H: number, c: string, add: Add) {
  add(0, 0, H - 0.05, W, D, 0.038, "#9A5B33", E); add(0.01, 0.01, H - 0.012, W - 0.02, D - 0.02, 0.012, c);
  for (const x of [0.06, W - 0.12]) { for (const y of [0.05, D - 0.11]) add(x, y, 0, 0.06, 0.06, H - 0.05, DARK); add(x, 0.05, 0.05, 0.06, D - 0.1, 0.05, DARK); }
  underTable(W, D, H, c, add);
}
/** เก้าอี้ทำงาน: เบาะกลม + พนัก + แกน + ขา 4 แฉก — cx,cy = กลางเบาะ · back = พนักอยู่ฝั่ง +y (1) หรือ −y (-1) */
export function drawSeat(cx: number, cy: number, back: 1 | -1, c: string, add: Add, kind: SeatKind = "back") {
  if (kind === "plastic") {   // เก้าอี้พลาสติกเตี้ย: ขา 4 ผายออก + คาน + เบาะเหลี่ยม
    for (const x of [-1, 1]) for (const q of [-1, 1]) { add(cx + x * 0.15 - 0.025, cy + q * 0.15 - 0.025, 0, 0.05, 0.05, 0.22, c); add(cx + x * 0.135 - 0.025, cy + q * 0.135 - 0.025, 0.22, 0.05, 0.05, 0.2, c); }
    for (const q of [-1, 1]) { add(cx - 0.14, cy + q * 0.14 - 0.012, 0.2, 0.28, 0.024, 0.04, shade(c, -0.15)); add(cx + q * 0.14 - 0.012, cy - 0.14, 0.2, 0.024, 0.28, 0.04, shade(c, -0.15)); }
    add(cx - 0.17, cy - 0.17, 0.41, 0.34, 0.34, 0.04, c, E); add(cx - 0.06, cy - 0.015, 0.451, 0.12, 0.03, 0.002, shade(c, -0.45));
    return;
  }
  add(cx - 0.24, cy - 0.02, 0.03, 0.48, 0.04, 0.035, DARK); add(cx - 0.02, cy - 0.24, 0.03, 0.04, 0.48, 0.035, DARK);
  for (const [x, y] of [[-0.24, 0], [0.24, 0], [0, -0.24], [0, 0.24]]) add(cx + x - 0.025, cy + y - 0.025, 0, 0.05, 0.05, 0.04, DARK, R("z"));
  add(cx - 0.025, cy - 0.025, 0.06, 0.05, 0.05, 0.36, METAL, R("z"));
  add(cx - 0.2, cy - 0.2, 0.42, 0.4, 0.4, 0.07, c, R("z")); add(cx - 0.19, cy - 0.19, 0.4, 0.38, 0.38, 0.02, shade(c, -0.35), R("z"));
  if (kind === "round") return;   // เก้าอี้กลม = ไม่มีพนัก
  const y = cy + back * 0.21; add(cx - 0.015, y - 0.015, 0.44, 0.03, 0.03, 0.22, METAL);
  add(cx - 0.17, y - 0.025, 0.62, 0.34, 0.05, 0.24, c, E);
}
/** ที่ตั้งเก้าอี้ตามความกว้างเครื่อง (โต๊ะทากาวใช้ร่วมกัน = 1 ตัวต่อ 0.7 ม.) */
export const seatSpots = (shape: WhShape | undefined, W: number): number[] => { const n = shape === "gluetable" ? Math.max(1, Math.floor(W / 0.7)) : 1; return Array.from({ length: n }, (_, i) => (W * (i + 0.5)) / n); };
/** ของที่กำลังทำบนโต๊ะในโหมด Workflow (ผ้า ไม้บรรทัด กล่อง เทป) */
export function drawWork(key: string, W: number, D: number, H: number, add: Add) {
  if (key === "desk-cut") {
    add(W * 0.08, D * 0.14, H, W * 0.6, D * 0.72, 0.01, "#7FA7C9", E); add(W * 0.12, D * 0.2, H + 0.01, W * 0.5, D * 0.58, 0.012, "#C98B8B", E);
    add(W * 0.74, D * 0.12, H, 0.13, D * 0.76, 0.13, "#8E6BB0", R("y")); add(W * 0.2, D * 0.7, H + 0.022, Math.min(0.6, W * 0.3), 0.05, 0.01, "#FCD34D");
  } else if (key === "desk-pack") {
    add(W * 0.32, D * 0.22, H, W * 0.24, D * 0.5, 0.18, "#D9A05B", E); add(W * 0.43, D * 0.22, H + 0.181, W * 0.03, D * 0.5, 0.004, "#F1EFE8");
    add(W * 0.7, D * 0.4, H, 0.11, 0.11, 0.05, "#C2A05A", R("z")); add(W * 0.08, D * 0.25, H, W * 0.16, D * 0.4, 0.06, "#EDE9E0", E);
  } else if (key === "desk-qc") {
    add(W * 0.36, D * 0.36, H, W * 0.26, D * 0.3, 0.16, "#A0673C", E); add(W * 0.44, D * 0.48, H + 0.2, W * 0.1, 0.03, 0.03, shade("#A0673C", -0.3), R("x")); add(W * 0.72, D * 0.45, H, W * 0.16, D * 0.36, 0.01, "#FFFFFF", E);
  }
}

/** วาด 1 ชิ้นตามรูปทรง (W/D/H = ขนาดก่อนหมุน) */
export function drawCatShape(shape: WhShape, W: number, D: number, H: number, c: string, n: number, add: Add, body = "#F2F0EA") {
  if (body === "#F2F0EA" && darkHead(shape)) body = HEAD_COLOR;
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
      // จักรเย็บ: โต๊ะ + ฐาน + เสา + แขนโค้ง + หัวเข็ม + ล้อหมุน + ด้าย + โคม
      const x = W / 2, y = D * 0.45, k = Math.min(1, W / 1.1, D / 0.55);
      sewTable(W, D, H, c, add);
      add(x - 0.27 * k, y - 0.1 * k, H, 0.54 * k, 0.2 * k, 0.03, body, E);
      add(x + 0.12 * k, y - 0.075 * k, H + 0.03, 0.14 * k, 0.15 * k, 0.24 * k, body, E);
      add(x - 0.22 * k, y - 0.065 * k, H + 0.2 * k, 0.48 * k, 0.13 * k, 0.13 * k, body, R("x"));
      add(x - 0.25 * k, y - 0.06 * k, H + 0.11 * k, 0.1 * k, 0.12 * k, 0.19 * k, body, E); add(x - 0.05 * k, y + 0.064 * k, H + 0.24 * k, 0.13 * k, 0.004, 0.035 * k, "#B91C1C");
      add(x - 0.207 * k, y - 0.007, H + 0.03, 0.014, 0.014, 0.1 * k, METAL, R("z")); add(x - 0.22 * k, y - 0.02, H + 0.03, 0.04, 0.05, 0.008, METAL);
      add(x + 0.26 * k, y - 0.07 * k, H + 0.17 * k, 0.035, 0.14 * k, 0.14 * k, DARK, R("x"));
      add(x - 0.4 * k, y - 0.02, H + 0.031, 0.3 * k, D * 0.36, 0.006, "#B9855A", E);
      spools(W * 0.78, D * 0.06, H, add); lampAndThread(W * 0.12, D * 0.1, H, 1, add);
      return;
    }
    case "walkfoot": {
      // จักรตะกุย: หัวใหญ่ ล้อใหญ่ ตีนตะกุยคู่ ลูกกลิ้งเดินบนหัว ด้ายหนา ชิ้นหนังซ้อนชั้น
      const x = W / 2, y = D * 0.47, k = Math.min(1.15, (W / 1.2) * 1.15, (D / 0.6) * 1.15), hc = body;
      sewTable(W, D, H, c, add);
      add(x - 0.3 * k, y - 0.11 * k, H, 0.6 * k, 0.22 * k, 0.04, hc, E); add(x + 0.13 * k, y - 0.09 * k, H + 0.04, 0.17 * k, 0.18 * k, 0.26 * k, hc, E);
      add(x - 0.25 * k, y - 0.08 * k, H + 0.22 * k, 0.55 * k, 0.16 * k, 0.16 * k, hc, R("x")); add(x - 0.29 * k, y - 0.075 * k, H + 0.13 * k, 0.13 * k, 0.15 * k, 0.24 * k, hc, E);
      add(x - 0.27 * k, y - 0.06 * k, H + 0.38 * k, 0.09 * k, 0.12 * k, 0.05 * k, METAL, E);
      for (const o of [0.26, 0.205]) add(x - o * k, y - 0.012, H + 0.055, 0.022, 0.024, 0.12 * k, DARK);
      add(x - 0.235 * k, y - 0.006, H + 0.05, 0.012, 0.012, 0.12 * k, METAL, R("z"));
      add(x + 0.3 * k, y - 0.12 * k, H + 0.16 * k, 0.05, 0.24 * k, 0.24 * k, DARK, R("x"));
      add(x - 0.44 * k, y - 0.02, H + 0.041, 0.36 * k, D * 0.34, 0.02, "#B9855A", E); add(x - 0.42 * k, y - 0.01, H + 0.061, 0.32 * k, D * 0.28, 0.018, "#8A5A34", E);
      spools(W * 0.82, D * 0.05, H, add); lampAndThread(W * 0.07, D * 0.1, H, 1, add);
      return;
    }
    case "clothsew": {
      // จักรเย็บผ้า: หัวเพรียวขาว จอตั้งค่า ผ้าซับในห้อยหน้าโต๊ะ
      const x = W * 0.52, y = D * 0.45, k = Math.min(0.92, W / 1.25, D / 0.6), hc = body === "#F2F0EA" ? "#FFFFFF" : body;
      sewTable(W, D, H, c, add);
      add(x - 0.28 * k, y - 0.09 * k, H, 0.56 * k, 0.18 * k, 0.025, hc, E); add(x + 0.14 * k, y - 0.07 * k, H + 0.025, 0.13 * k, 0.14 * k, 0.24 * k, hc, E);
      add(x - 0.24 * k, y - 0.055 * k, H + 0.21 * k, 0.51 * k, 0.11 * k, 0.11 * k, hc, E); add(x - 0.26 * k, y - 0.05 * k, H + 0.12 * k, 0.085 * k, 0.1 * k, 0.17 * k, hc, E);
      add(x - 0.225 * k, y - 0.006, H + 0.03, 0.012, 0.012, 0.1 * k, METAL, R("z")); add(x + 0.27 * k, y - 0.055 * k, H + 0.2 * k, 0.03, 0.11 * k, 0.11 * k, DARK, R("x"));
      add(x + 0.02 * k, y + 0.056 * k, H + 0.225 * k, 0.15 * k, 0.012, 0.08 * k, "#1F4E79"); add(x - 0.16 * k, y - 0.056 * k, H + 0.32 * k, 0.26 * k, 0.112 * k, 0.012, "#5B9BD5");
      add(W * 0.06, y - 0.03, H + 0.003, W * 0.36, D - y + 0.03, 0.01, "#8FB7DC", E); add(W * 0.09, D, H - 0.22, W * 0.3, 0.012, 0.225, "#8FB7DC", E);
      spools(W * 0.82, D * 0.05, H, add);
      return;
    }
    case "postbed": {
      // จักรเสา: เสาตั้งจากโต๊ะรับงานทรงลึก แขนบนยื่นมาหาเสา
      const x = W * 0.5, y = D * 0.45, k = Math.min(1, W / 1.1);
      sewTable(W, D, H, c, add);
      add(x - 0.27 * k, y - 0.1 * k, H, 0.54 * k, 0.2 * k, 0.03, body, E); add(x - 0.22 * k, y - 0.05 * k, H + 0.03, 0.09 * k, 0.1 * k, 0.21 * k, body, E);
      add(x + 0.1 * k, y - 0.08 * k, H + 0.03, 0.16 * k, 0.16 * k, 0.48 * k, body, E); add(x - 0.25 * k, y - 0.065 * k, H + 0.42 * k, 0.51 * k, 0.13 * k, 0.13 * k, body, R("x"));
      add(x - 0.24 * k, y - 0.06 * k, H + 0.34 * k, 0.11 * k, 0.12 * k, 0.19 * k, body, E); add(x - 0.182 * k, y - 0.006, H + 0.25 * k, 0.012, 0.012, 0.1 * k, METAL, R("z"));
      add(x + 0.26 * k, y - 0.09 * k, H + 0.39 * k, 0.04, 0.18 * k, 0.18 * k, DARK, R("x"));
      add(x - 0.3 * k, y - 0.1 * k, H + 0.24 * k, 0.25 * k, 0.22 * k, 0.015, "#B9855A", E); add(x - 0.3 * k, y + 0.11 * k, H + 0.07 * k, 0.25 * k, 0.012, 0.185 * k, "#A0673C", E);
      spools(W * 0.8, D * 0.05, H, add); lampAndThread(W * 0.08, D * 0.1, H, 1, add);
      return;
    }
    case "overlock": {
      // จักรโพ้ง: ตัวเครื่องทรงก้อน + ราวด้าย 4 หลอด + ผ้า
      const x = W * 0.38, y = D * 0.28, k = Math.min(1, W / 1.1);
      sewTable(W, D, H, c, add);
      add(x, y, H, 0.34 * k, D * 0.42, 0.2 * k, body, E); add(x + 0.03 * k, y + 0.03, H + 0.2 * k, 0.26 * k, D * 0.32, 0.08 * k, body, E); add(x - 0.05 * k, y + D * 0.22, H + 0.01, 0.12 * k, D * 0.26, 0.055, METAL, E);
      add(x - 0.02 * k, y + D * 0.12, H + 0.24 * k, 0.13 * k, 0.07, 0.05 * k, body, E); add(x + 0.02 * k, y + D * 0.3, H + 0.07, 0.012, 0.012, 0.17 * k, METAL, R("z"));
      add(x + 0.34 * k, y + 0.05, H + 0.05, 0.035, 0.15 * k, 0.15 * k, DARK, R("x")); add(W * 0.07, y + D * 0.28, H + 0.003, W * 0.32, D * 0.36, 0.012, "#E3A6A1", E);
      add(x, D * 0.06, H, 0.36 * k, 0.08, 0.02, DARK); add(x + 0.175 * k, D * 0.09, H, 0.016, 0.016, 0.44, METAL, R("z")); add(x, D * 0.095, H + 0.43, 0.36 * k, 0.014, 0.014, METAL);
      ["#E11D48", "#2563EB", "#F5F5F4", "#15803D"].forEach((s, i) => add(x + 0.01 + i * 0.088 * k, D * 0.07, H + 0.02, 0.066, 0.066, 0.12, s, R("z")));
      return;
    }
    case "gluer": {
      // เครื่องทากาว: ตู้ฐาน + แก้มข้าง + ลูกกลิ้งกาว/ลูกกลิ้งกด + ถาดป้อนชิ้นงาน + ปุ่ม
      const b = H * 0.72;
      for (const x of [0.03, W - 0.1]) for (const y of [0.05, D - 0.2]) add(x, y, 0, 0.07, 0.07, 0.07, DARK, R("z"));
      add(0, 0.03, 0.06, W, D * 0.72, b - 0.06, c, E); for (const x of [0, W - 0.1]) add(x, 0.03, b, 0.1, D * 0.72, H - b, shade(c, -0.2), E);
      add(0.1, D * 0.28, b + 0.03, W - 0.2, 0.11, 0.11, "#D4A72C", R("x")); add(0.1, D * 0.28, b + 0.15, W - 0.2, 0.1, 0.1, METAL, R("x"));
      add(0.1, D * 0.08, b + 0.02, W - 0.2, 0.09, 0.1, "#E8C75A", E); add(0.1, D * 0.48, b + 0.04, W - 0.2, D * 0.52, 0.02, METAL, E); add(W * 0.28, D * 0.5, b + 0.06, W * 0.42, D * 0.42, 0.012, "#B9855A", E);
      add(W * 0.68, 0.03 + D * 0.72, b - 0.2, 0.05, 0.02, 0.05, "#DC2626"); add(W * 0.78, 0.03 + D * 0.72, b - 0.2, 0.05, 0.02, 0.05, "#16A34A");
      return;
    }
    case "patternsew": {
      // จักรคอมเย็บลาย: ตู้หัวใหญ่ด้านหลัง + แขนยาว + หัวเข็ม + ลูกบิด + แผ่นจับงาน + จอ
      const b = body === "#F2F0EA" ? "#E6E5DA" : body, y = D * 0.34;
      sewTable(W, D, H, c, add);
      add(W * 0.02, y - 0.05, H, 0.4, 0.42, 0.62, b, E); add(W * 0.32, y + 0.03, H + 0.34, W * 0.55, 0.26, 0.26, b, E); add(W * 0.78, y + 0.01, H + 0.12, 0.2, 0.3, 0.44, shade(b, -0.05), E);
      add(W * 0.58, y + 0.29, H + 0.38, 0.16, 0.05, 0.16, shade(b, -0.15), R("y")); add(W * 0.85, y + 0.14, H + 0.03, 0.02, 0.02, 0.12, METAL, R("z"));
      for (let i = 0; i < 5; i++) add(W * 0.02 + 0.06, y + 0.371, H + 0.12 + i * 0.035, 0.2, 0.004, 0.014, shade(b, -0.4));
      add(W * 0.55, y - 0.02, H, 0.5, 0.42, 0.02, METAL, E); add(W * 0.64, y + 0.06, H + 0.02, 0.3, 0.25, 0.01, "#2B3350", E);
      add(W * 0.42, D * 0.84, H, 0.03, 0.03, 0.14, METAL); add(W * 0.36, D * 0.82, H + 0.13, 0.2, 0.03, 0.14, "#1F4E79", E);
      spools(W * 0.08, 0.03, H, add);
      return;
    }
    case "gluebench": {
      // เครื่องทากาวตั้งโต๊ะ: ฐาน + ตัวเครื่อง + มอเตอร์ + จานใหญ่ + แขน + ลูกกลิ้งเปื้อนกาว + หน้าปัด
      const b = body === "#F2F0EA" ? "#E9E7E0" : body;
      table(W, D, H, c, add, DARK);
      add(W * 0.12, D * 0.14, H, 0.5, 0.45, 0.2, b, E); add(W * 0.18, D * 0.2, H + 0.2, 0.36, 0.38, 0.32, b, E); add(W * 0.02, D * 0.36, H + 0.24, 0.2, 0.17, 0.17, DARK, R("x"));
      add(W * 0.48, D * 0.18, H + 0.08, 0.08, 0.42, 0.42, shade(b, -0.12), R("x")); add(W * 0.54, D * 0.34, H + 0.27, 0.42, 0.1, 0.12, METAL, E); add(W * 0.62, D * 0.42, H + 0.04, 0.2, 0.3, 0.26, "#8A6237", R("y"));
      add(W * 0.17, D * 0.14 + 0.451, H + 0.05, 0.12, 0.006, 0.11, "#FFFFFF", E); add(W * 0.32, D * 0.14 + 0.45, H + 0.08, 0.05, 0.02, 0.05, "#DC2626"); add(W * 0.4, D * 0.14 + 0.45, H + 0.08, 0.05, 0.02, 0.05, "#15803D");
      return;
    }
    case "handpress": {
      // แท่นตอกมือ: ฐาน + เสา + แขน + แกนตอก + คันโยก
      add(0, 0, 0, W, D, H * 0.08, c, E); add(W * 0.08, D * 0.32, H * 0.08, W * 0.26, D * 0.36, H * 0.68, c, E); add(W * 0.08, D * 0.3, H * 0.62, W * 0.84, D * 0.4, H * 0.14, c, E);
      add(W * 0.68, D * 0.4, H * 0.3, W * 0.14, D * 0.2, H * 0.4, METAL, R("z")); add(W * 0.62, D * 0.32, H * 0.08, W * 0.26, D * 0.36, H * 0.08, METAL, R("z"));
      add(W * 0.7, D * 0.45, H * 0.76, 0.02, 0.02, H * 0.2, METAL); add(W * 0.7, D * 0.45, H * 0.93, 0.02, D * 0.55, 0.02, "#C9302A");
      return;
    }
    case "carton": {
      // ลังกระดาษเปิดฝา: ตัวลัง + ฝาผายออก + ของข้างใน (สีตามที่ตั้ง)
      const k = "#B98D5E", b = H * 0.86;
      add(0, 0, 0, W, D, b, k, E); add(0.03, 0.03, b, W - 0.06, D - 0.06, H - b, c, E);
      add(0, 0, b, W, 0.015, H * 0.2, shade(k, 0.12)); add(0, D - 0.015, b, W, 0.015, H * 0.2, shade(k, 0.12)); add(0, 0, b, 0.015, D, H * 0.2, shade(k, -0.1)); add(W - 0.015, 0, b, 0.015, D, H * 0.2, shade(k, -0.1));
      add(W * 0.3, D, b * 0.4, W * 0.4, 0.003, b * 0.3, "#F5F5F4");
      return;
    }
    case "pile": {
      add(0, 0, 0, W, D, H * 0.4, c, E); add(W * 0.06, D * 0.08, H * 0.4, W * 0.84, D * 0.8, H * 0.35, shade(c, 0.18), E); add(W * 0.16, D * 0.14, H * 0.75, W * 0.6, D * 0.66, H * 0.25, shade(c, -0.12), E);
      return;
    }
    case "rollpile": {
      // โต๊ะเตี้ยวางหนัง/ผ้าม้วนซ้อนกัน
      const base = H * 0.62, q = 6, d = D / q;
      table(W, D, base, "#A59F90", add, DARK);
      [c, "#E6DCC6", "#5A4A3A", "#C9762F", "#EFEEE8", shade(c, -0.25)].forEach((k, i) => add(W * 0.02 + (i % 3) * 0.03, i * d, base, W * 0.92, d * 0.95, d * 0.95, k, R("x")));
      ["#C9762F", c, "#5A4A3A"].forEach((k, i) => add(W * 0.05, d * (0.7 + i * 1.4), base + d * 0.8, W * 0.86, d * 0.85, Math.min(d * 0.85, H - base - d * 0.8), k, R("x")));
      return;
    }
    case "aircooler": {
      for (const x of [0.04, W - 0.1]) for (const y of [0.04, D - 0.1]) add(x, y, 0, 0.06, 0.06, 0.06, DARK, R("z"));
      add(0, 0, 0.06, W, D, H - 0.06, c, E); add(W * 0.1, D, H * 0.42, W * 0.8, 0.006, H * 0.42, DARK);
      for (let i = 0; i < 6; i++) add(W * 0.1, D + 0.005, H * (0.44 + i * 0.066), W * 0.8, 0.008, 0.015, shade(c, -0.2));
      add(W * 0.2, D * 0.3, H, W * 0.6, D * 0.35, 0.012, "#1F2937"); add(W * 0.1, D, H * 0.12, W * 0.8, 0.004, H * 0.2, shade(c, -0.12));
      return;
    }
    case "cylinder": {
      // จักรกระบอก: หน้าโต๊ะเว้า + แขนกระบอกยื่นออกหน้า + แขนบน + ล้อหมุน
      const x = W * 0.48, k = Math.min(1, W / 1.1);
      sewTable(W, D * 0.6, H, c, add);
      add(x - 0.06 * k, D * 0.3, H + 0.02, 0.12 * k, D * 0.68, 0.12 * k, body, R("y"));
      add(x - 0.09 * k, D * 0.08, H, 0.18 * k, D * 0.28, 0.4 * k, body, E);
      add(x - 0.07 * k, D * 0.2, H + 0.29 * k, 0.14 * k, D * 0.62, 0.14 * k, body, R("y")); add(x - 0.06 * k, D * 0.72, H + 0.2 * k, 0.12 * k, D * 0.16, 0.22 * k, body, E);
      add(x - 0.007, D * 0.8, H + 0.12, 0.014, 0.014, 0.1, METAL, R("z"));
      add(x + 0.09 * k, D * 0.1, H + 0.2 * k, 0.035, 0.16 * k, 0.16 * k, DARK, R("x"));
      add(x - 0.09 * k, D * 0.6, H + 0.1 * k, 0.18 * k, D * 0.3, 0.05, "#B9855A", E);
      spools(W * 0.76, D * 0.05, H, add); lampAndThread(W * 0.14, D * 0.08, H, 1, add);
      return;
    }
    case "skiver": {
      // เครื่องปาดหนัง: โต๊ะ + ตัวเครื่องเตี้ย + ลูกกลิ้ง + หินเจียร + ถาดรับเศษ + โคม
      sewTable(W, D, H, c, add);
      add(W * 0.3, D * 0.2, H, W * 0.38, D * 0.42, 0.17, body, E); add(W * 0.33, D * 0.24, H + 0.12, W * 0.32, D * 0.2, D * 0.2, body, R("x"));
      add(W * 0.4, D * 0.6, H + 0.02, W * 0.2, 0.06, 0.06, METAL, R("x")); add(W * 0.36, D * 0.62, H, W * 0.28, D * 0.2, 0.015, METAL, E);
      add(W * 0.68, D * 0.24, H + 0.03, 0.045, 0.2, 0.2, DARK, R("x")); add(W * 0.42, D * 0.7, H + 0.016, W * 0.3, D * 0.2, 0.01, "#B9855A", E);
      add(W * 0.38, D * 0.2, H * 0.42, W * 0.26, D * 0.4, 0.1, shade(c, -0.2), E); lampAndThread(W * 0.14, D * 0.12, H, 1, add);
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
      add(W * 0.44, D * 0.04, H * 0.9, 0.14, 0.14, H * 0.1, DARK, R("z"));
      return;
    }
    case "eyelet": {
      // ตอกตาไก่: เสาตั้งพื้น + คอยื่น + หัวตอก + ถ้วยใส่ตาไก่ + แป้นเหยียบ
      add(W * 0.1, D * 0.05, 0, W * 0.8, D * 0.85, 0.05, DARK, E);
      add(W * 0.34, D * 0.12, 0.05, W * 0.32, D * 0.34, H * 0.62, c, E);
      add(W * 0.36, D * 0.12, H * 0.6, W * 0.28, D * 0.66, 0.07, shade(c, -0.15), E);
      add(W * 0.36, D * 0.12, H * 0.66, W * 0.28, D * 0.22, H * 0.3, c, E);
      add(W * 0.36, D * 0.12, H * 0.84, W * 0.28, D * 0.66, H * 0.12, c, E);
      add(W * 0.44, D * 0.62, H * 0.7, 0.06, 0.06, H * 0.15, METAL, R("z"));
      add(W * 0.6, D * 0.28, H * 0.96, W * 0.3, W * 0.3, H * 0.05, "#D4A72C", R("z"));
      add(W * 0.36, D * 0.82, 0.05, W * 0.28, D * 0.16, 0.05, METAL);
      return;
    }
    case "gluetable": {
      // โต๊ะทากาว: โต๊ะ + แผ่นรอง + กระป๋องกาว + แปรง + ชิ้นหนัง
      table(W, D, H, c, add, METAL);
      add(W * 0.06, D * 0.1, H, W * 0.88, D * 0.8, 0.008, "#8B9A8E");
      for (const [x, k] of [[0.1, "#D4A72C"], [0.2, "#C2410C"]] as const) { add(W * x, D * 0.14, H + 0.008, 0.11, 0.11, 0.13, k, R("z")); add(W * x + 0.045, D * 0.14 + 0.045, H + 0.13, 0.02, 0.02, 0.12, "#78350F"); }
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
