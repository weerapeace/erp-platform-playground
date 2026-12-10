/**
 * ตัววาดชิ้นจากคลังกลางร่วมกับแอปจัดร้าน (2026-12-10) — วาดด้วยกล่องของเครื่องวาดคลัง 3D เอง (ไม่ใช้ตัววาดของแอปจัดร้าน)
 *   ของร้าน (kind "shop") = วาดตามรูปทรงในคลัง (shape) · โมเดล (kind "model") = กล่องตัวแทน + ไฟล์ .glb (engine โหลดเอง)
 * พิกัดในกรอบของชิ้น (หน้า = ฝั่ง +y) — models.ts หมุนให้ตาม rot
 */
import { CATALOG_BY_KEY, type ItemShape } from "@/lib/shop-planner";

type Add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra?: { edges?: boolean; opacity?: number }) => void;

const shade = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, "0")).join("")}`;
};
const METAL = "#8A8984";

/** รูปทรงของของร้าน (ไม่รู้จัก = กล่อง) */
export const shopShape = (ref: string | null | undefined): ItemShape => (ref && CATALOG_BY_KEY[ref]?.shape) || "box";

/** วาดของร้าน 1 ชิ้นตามรูปทรง */
export function drawShopShape(shape: ItemShape, W: number, D: number, H: number, c: string, add: Add) {
  const t = Math.min(0.03, W / 10, D / 4);
  switch (shape) {
    case "shelf": {
      // ชั้นวางเปิดหน้า: หลัง · ข้าง · แผ่นชั้น 4 แผ่น
      const n = Math.max(2, Math.min(6, Math.round(H / 0.45)));
      add(0, 0, 0, W, t, H, shade(c, -0.08));
      add(0, 0, 0, t, D, H, c, { edges: true }); add(W - t, 0, 0, t, D, H, c, { edges: true });
      for (let i = 0; i <= n; i++) add(t, t, Math.min(H - 0.02, (H / n) * i + (i === 0 ? 0.05 : 0)), W - t * 2, D - t, 0.02, shade(c, 0.1), { edges: true });
      return;
    }
    case "rack": {
      // ราวแขวน: เสา 2 ข้าง · ราวบน · ขาตั้ง
      const s = 0.035;
      add(0, D / 2 - s / 2, 0, s, s, H, METAL); add(W - s, D / 2 - s / 2, 0, s, s, H, METAL);
      add(0, D / 2 - 0.015, H - 0.04, W, 0.03, 0.03, METAL);
      add(0, 0, 0, s, D, 0.04, METAL); add(W - s, 0, 0, s, D, 0.04, METAL);
      return;
    }
    case "table": {
      const top = Math.max(0.03, Math.min(0.06, H * 0.08)), s = 0.05;
      add(0, 0, H - top, W, D, top, c, { edges: true });
      for (const [x, y] of [[0.03, 0.03], [W - 0.03 - s, 0.03], [0.03, D - 0.03 - s], [W - 0.03 - s, D - 0.03 - s]]) add(x, y, 0, s, s, H - top, shade(c, -0.3));
      return;
    }
    case "round":
      add(W * 0.08, D * 0.08, 0, W * 0.84, D * 0.84, H, c, { edges: true });
      add(W * 0.2, D * 0.2, H - 0.01, W * 0.6, D * 0.6, 0.01, shade(c, 0.12));
      return;
    case "mannequin": {
      add(W * 0.25, D * 0.25, 0, W * 0.5, D * 0.5, 0.03, METAL);
      add(W / 2 - 0.015, D / 2 - 0.015, 0.03, 0.03, 0.03, H * 0.35, METAL);
      add(W * 0.2, D * 0.25, H * 0.38, W * 0.6, D * 0.5, H * 0.47, c, { edges: true });
      add(W / 2 - 0.06, D / 2 - 0.06, H * 0.87, 0.12, 0.12, H * 0.13, c);
      return;
    }
    case "booth": {
      // ห้องลอง: ผนัง 3 ด้าน + ม่านด้านหน้า
      add(0, 0, 0, W, t, H, c, { edges: true }); add(0, 0, 0, t, D, H, c, { edges: true }); add(W - t, 0, 0, t, D, H, c, { edges: true });
      add(t, D - 0.02, 0.15, W - t * 2, 0.02, H - 0.25, shade(c, 0.25), { opacity: 0.85 });
      return;
    }
    case "plant": {
      const pot = Math.min(0.4, H * 0.3);
      add(W * 0.25, D * 0.25, 0, W * 0.5, D * 0.5, pot, "#8C6A4F", { edges: true });
      add(W * 0.05, D * 0.05, pot, W * 0.9, D * 0.9, H - pot, c);
      return;
    }
    case "light":
      add(0, 0, 0, W, D, H, c, { edges: true });
      add(W * 0.1, D * 0.1, -0.005, W * 0.8, D * 0.8, 0.005, "#FFF7D6");
      return;
    case "panel":
    case "column":
    case "box":
    default:
      add(0, 0, 0, W, D, H, c, { edges: true });
  }
}
