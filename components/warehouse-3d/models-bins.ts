/**
 * คลัง 3D — วาดกล่องอะไหล่หน้าเปิด / แผงแขวนกล่อง (2026-12-11 · เจ้าของเลือก "กล่องอะไหล่ · ข้อเสนอ 1-6")
 * สร้างจากโค้ดล้วน (ไม่โหลดไฟล์) · ตำแหน่งกล่องทุกใบมาจาก binCells (lib/warehouse-layout) ตัวเดียวกับรหัสช่อง/ขนาด
 * รูปทรง: hopper = หน้าเปิดลาด มีช่องป้าย · crate = ลังทึบ · basket = ตะกร้าโปร่ง
 * กล่องแต่ละใบกดได้แยก (pick "i:<id>:<ระดับ>:<ช่อง>") → เลือกช่อง / นับสต๊อก / ตัวเลือกช่องเก็บ ใช้ได้เหมือนช่องบนชั้นวาง
 */
import { binCells, binCfgOf, binColorOf, binFrame, shade, type BinKind, type WhFloorItem } from "@/lib/warehouse-layout";
import type { StageBox } from "./engine";

type Add = (lx: number, ly: number, lz: number, lw: number, ld: number, lh: number, color: string, extra?: Partial<StageBox>) => void;
export type BinDrawCtx = {
  add: Add;
  /** ป้ายตัวหนังสือหน้ากล่อง (พิกัดในตัววัตถุ) */
  text: (lx: number, ly: number, lz: number, s: string, size: number) => void;
  /** มีของในช่องนี้ไหม / รหัสสินค้าแรก */
  goods: (level: number, bin: number) => string | null;
  selBin: (level: number, bin: number) => boolean;
  hitBin: (level: number, bin: number) => boolean;
  tint: (level: number, bin: number) => { color: string; opacity: number } | null;
  /** โชว์ตัวหนังสือบนป้าย (ไม่โชว์ทุกกล่องตอนมีเยอะ — ภาพจะรก) */
  showText: boolean;
  pickOf: (level: number, bin: number) => string;
};
const FRAME = "#A3A3A3", LABEL = "#F8FAFC", GOODS = "#1D9E75", DARK = "#2C2C2A";

export function drawBinItem(it: WhFloorItem, W0: number, D0: number, H: number, ctx: BinDrawCtx) {
  const kind = it.kind as BinKind, f = binFrame(kind), cfg = binCfgOf(it), c = binColorOf(it), dark = shade(c, -0.28);
  const { add } = ctx;
  // โครงแผงแขวน: แผงหลังเป็นร่อง (louver) + เสา/ขาตั้ง
  if (kind === "louver_panel") {
    for (const x of [0, W0 - f.post]) { add(x, 0, 0, f.post, D0, 0.04, FRAME, { edges: true }); add(x, 0, 0, f.post, f.back, H, FRAME, { edges: true }); }
    add(f.post, 0, f.base - 0.06, W0 - f.post * 2, f.back, H - f.base + 0.06, shade(FRAME, 0.12), { edges: true });
    add(0, 0, H - 0.03, W0, f.back + 0.01, 0.03, FRAME);
  } else if (kind === "wall_louver") {
    add(0, 0, 0, W0, f.back, H, shade(FRAME, 0.12), { edges: true });
  }
  const cells = binCells(it);
  if (kind !== "parts_bin") {
    // ร่องแขวน: ราวขวางใต้ปากกล่องทุกระดับ
    const rows = new Set(cells.map((x) => x.z + x.h));
    for (const z of rows) add(f.post, f.back, z - 0.03, W0 - f.post * 2, 0.012, 0.022, shade(FRAME, -0.25));
  }
  for (const cl of cells) {
    const { x, y, z, w, d, h, level, bin } = cl;
    const pick = ctx.pickOf(level, bin), p = { pick, edges: false } as Partial<StageBox>, pe = { pick, edges: true } as Partial<StageBox>;
    const t = Math.min(0.012, Math.max(0.004, Math.min(w, d) * 0.04));
    add(x, y, z, w, d, t, dark, p);                                    // ก้นกล่อง
    let lz: number, lh: number;                                         // ช่องป้าย (สูงจากก้น · สูง)
    if (cfg.shape === "hopper") {
      const fh = h * 0.42;
      add(x, y, z, w, t, h, shade(c, -0.14), pe);                      // หลัง (เข้มนิดให้เห็นช่องเปิดด้านหน้า)
      add(x, y + d - t, z, w, t, fh, c, pe);                           // ขอบหน้าเตี้ย
      // ข้างลาดจากหลังสูงลงมาหน้าเตี้ย (ขั้นบันไดเล็ก ๆ 4 ช่วง)
      const segs: [number, number, number][] = [[0, 0.45, h], [0.45, 0.63, h - (h - fh) * 0.33], [0.63, 0.81, h - (h - fh) * 0.67], [0.81, 1, fh]];
      for (const [a, b, sh] of segs) { add(x, y + d * a, z, t, d * (b - a), sh, c, p); add(x + w - t, y + d * a, z, t, d * (b - a), sh, c, p); }
      lz = fh * 0.22; lh = fh * 0.56;
      if (kind !== "parts_bin") add(x + w * 0.1, y - 0.012, z + h - 0.025, w * 0.8, 0.012, 0.02, DARK, p);   // ขอเกี่ยวแผง
    } else if (cfg.shape === "crate") {
      add(x, y, z, w, t, h, c, pe); add(x, y + d - t, z, w, t, h, c, pe);
      add(x, y, z, t, d, h, c, pe); add(x + w - t, y, z, t, d, h, c, pe);
      add(x, y + d - t * 1.5, z + h - 0.012, w, t * 1.5, 0.012, dark, p);   // ขอบปาก
      lz = h * 0.55; lh = h * 0.28;
    } else {
      // ตะกร้าโปร่ง: เสามุม + ขอบบน + คาดกลาง (มองทะลุได้)
      const s = t * 1.6, band = Math.max(0.008, h * 0.08);
      for (const [px, py] of [[x, y], [x + w - s, y], [x, y + d - s], [x + w - s, y + d - s]]) add(px, py, z, s, s, h, c, p);
      for (const bz of [z + h - band, z + h * 0.45]) {
        add(x, y, bz, w, t, band, c, p); add(x, y + d - t, bz, w, t, band, c, pe);
        add(x, y, bz, t, d, band, c, p); add(x + w - t, y, bz, t, d, band, c, p);
      }
      add(x, y + d - t, z, w, t, band, c, p);
      lz = h * 0.62; lh = h * 0.24;
    }
    add(x + w * 0.18, y + d, z + lz, w * 0.64, 0.004, lh, LABEL, p);   // ช่องป้าย (ขาว)
    // ของในกล่อง = ก้อนเขียว
    const g = ctx.goods(level, bin);
    if (g != null) add(x + w * 0.16, y + d * 0.12, z + t, w * 0.68, d * 0.6, Math.max(0.02, h * 0.45), GOODS, { pick, edges: true });
    // กล่องโปร่งไว้กด/ไฮไลต์ช่อง (สีนับสต๊อก · ช่องที่เลือก)
    const sel = ctx.selBin(level, bin), hit = ctx.hitBin(level, bin), tint = sel ? null : ctx.tint(level, bin);
    add(x, y, z, w, d, h, tint?.color ?? "#378ADD", { pick, edges: false, opacity: sel ? 0.3 : tint?.opacity ?? 0, outline: sel ? "sel" : hit ? "hit" : null });
    if (ctx.showText && cfg.label !== "none") {
      const txt = cfg.label === "product" && g ? g : `${level}-${bin}`;
      ctx.text(x + w / 2, y + d + 0.01, z + lz + lh / 2, txt, 0.2);
    }
  }
}
