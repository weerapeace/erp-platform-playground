/**
 * คลัง 3D — ราคาประมาณต่อชิ้น + สรุปงบต่อห้อง/โซน (รอบ 5b · ข้อเสนอ 11 · 2026-12-10)
 *   ราคา = ราคาประมาณเพื่อวางงบ ไม่ใช่ราคาซื้อจริง · โชว์เฉพาะคนที่มีสิทธิ์ shop_planner.view (กติกาเดียวกับแอปจัดร้าน)
 *   ลำดับราคา: ของร้าน = ราคาในคลังแอปจัดร้าน · โมเดลอัปเอง = ราคาในคลังโมเดล · คลังเฟอร์นิเจอร์ = WH_PRICE · ชนิดเดิม = KIND_PRICE · ชั้นวาง = RACK_PRICE
 *   แก้ราคาประมาณ = แก้ตัวเลขที่นี่ที่เดียว · คู่มือ docs/warehouse-layout-3d.md
 */
import { CATALOG_BY_KEY } from "@/lib/shop-planner";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import type { WhFloorItem, WhFloorZone, WhItemKind, WhRack } from "@/lib/warehouse-layout";

/** ราคาประมาณ (บาท) ของในคลังเฟอร์นิเจอร์ (lib/warehouse-catalog) — ไม่มีในนี้ = ใช้ราคากลางของหมวด */
export const WH_PRICE: Record<string, number> = {
  "shelf-steel": 2500, "shelf-low": 1500, "shelf-half": 1800, "shelf-printer": 1200, "shelf-corner": 1500, "shelf-pallet": 9000, "shelf-roll": 6500, "shelf-drawerbox": 1200, "shelf-shoe": 900,
  "cab-filing": 4500, "cab-sliding": 5500, "cab-tool": 7500, "cab-medicine": 1500, "cab-safe": 12000, "cab-chem": 9500, "cab-key": 1200,
  "desk-pack": 4500, "desk-manager": 9000, "desk-l": 5500, "desk-meeting": 12000, "desk-meeting-round": 6500, "desk-fold": 1500, "desk-stand": 8500, "desk-cut": 9500, "desk-sewing": 4500, "desk-qc": 6500, "desk-reception": 15000,
  "mc-walk": 32000, "mc-cylinder": 28000, "mc-cloth": 14000, "mc-post": 38000, "mc-over": 16000, "mc-gluer": 25000, "mc-skive": 18000, "mc-press": 65000, "mc-eyelet": 12000, "mc-glue": 4500, "mc-pattern": 85000, "mc-gluebench": 15000, "mc-handpress": 1200,
  "chair-exec": 6500, "chair-meeting": 1800, "chair-stool": 1200, "chair-bench": 2500, "chair-sofa": 12000, "chair-lounge": 4500,
  "it-desktop": 18000, "it-laptop": 25000, "it-dual": 9000, "it-tower": 15000, "it-rack": 25000, "it-wifi": 4500, "it-ups": 3500, "it-strip": 450, "it-scanner": 2500, "it-tablet": 9000,
  "print-a4": 6500, "print-docscan": 9000, "print-laminator": 1800, "print-waybill": 4500, "print-shredder": 5500, "print-copier": 45000,
  "av-tv-wall": 15000, "av-tv-stand": 18000, "av-projector": 22000, "av-screen": 4500, "av-speaker": 3500, "av-prodboard": 25000, "av-cork": 1200,
  "cam-dome": 2500, "cam-bullet": 2800, "cam-360": 4500, "cam-nvr": 6500, "cam-monitor": 4500,
  "sec-hose": 9500, "sec-smoke": 600, "sec-siren": 1500, "sec-assembly": 800, "sec-gate": 15000, "sec-scan": 8500,
  "wh-ladder": 3500, "wh-trolley": 2500, "wh-cone": 150, "wh-handlift": 9500, "wh-cage": 6500, "wh-forklift": 450000, "wh-crate": 350, "wh-wrapper": 4500, "wh-receive": 3500, "wh-dryrack": 2500, "wh-carton": 35, "wh-rollpile": 1500, "dt-pile": 50, "pp-jean": 0, "pp-jean-sew": 0,
  "dt-phone": 1200, "dt-lamp": 650, "dt-docbox": 250, "dt-tray": 300, "dt-pot": 150, "dt-clock": 350, "dt-basket": 200, "dt-calc": 400,
  "br-micro": 3500, "br-coffee": 8500, "br-fridge": 12000, "br-water": 6500, "br-timeclock": 4500, "br-sink": 6500, "br-dining": 5500,
  "ut-toilet": 4500, "ut-basin": 3500, "ut-mirror": 800, "ut-ac-wall": 18000, "ut-ac-ceil": 38000, "ut-fan-stand": 1200, "ut-fan-ceil": 3500, "ut-fan-ind": 4500, "ut-aircooler": 4500, "ut-panel": 6500, "ut-meter": 2500, "ut-pump": 5500,
  "dc-plant": 800, "dc-bigpot": 1500, "dc-clock": 450, "dc-rug": 2500, "dc-curtain": 2500, "dc-deptsign": 1500, "dc-logo": 6500, "dc-partition": 4500, "dc-frame": 600,
};
/** ราคากลางของหมวด (ของในคลังที่ไม่ได้ใส่ราคาเฉพาะ) */
const CAT_PRICE: Record<string, number> = { shelf: 2500, cabinet: 4500, desk: 4500, machine: 18000, chair: 1800, it: 9000, print: 6000, av: 9000, safety: 2500, whgear: 3000, desktop: 300, break: 5000, utility: 4000, decor: 1000 };
/** ราคาประมาณของวัตถุชนิดเดิม (ไม่ได้มาจากคลัง) */
export const KIND_PRICE: Partial<Record<WhItemKind, number>> = {
  bookcase: 3500, mobile_shelf: 4500, wall_shelf: 900, pegboard: 1500, wall_pegboard: 1200, hanger: 1800, wall_hanger: 800, hook_rack: 1900,
  cabinet: 4500, glass_cabinet: 7500, locker: 6500, wall_cabinet: 3500, pc_desk: 3500, worktable: 4500, chair: 1500, label_printer: 4500, whiteboard: 1800,
  extinguisher: 1200, wall_extinguisher: 1200, nogo_sign: 300, cart: 2500, pallet: 450, box_stack: 0, scale: 3500, trash_bin: 600, railing: 1500, stanchion: 900, railing_glass: 4500, railing_wood: 1800,
  lamp_tube: 450, lamp_panel: 1200, lamp_highbay: 3500, lamp_strip: 800, lamp_rail: 1500, lamp_pendant: 1500, lamp_downlight: 450, lamp_spot: 650,
  lamp_wall: 900, lamp_under: 450, lamp_task: 650, lamp_emergency: 1500, lamp_exit: 1200, lamp_pole: 8500, lamp_flood: 2500, lamp_bollard: 2500,
  // กล่องอะไหล่ = ราคาต่อใบ (คูณจำนวนกล่อง) · แผงแขวน = ค่าแผงเปล่า (บวกกล่องอีกต่างหาก) — itemPrice
  parts_bin: 120, louver_panel: 2500, wall_louver: 900,
};
/** กล่องอะไหล่ 1 ใบ (บาท · ประมาณ) */
export const BIN_PRICE_EACH = 120;
const BIN_KINDS_P = new Set<WhItemKind>(["parts_bin", "louver_panel", "wall_louver"]);   // = BIN_KINDS (ไม่ import ค่าจาก warehouse-layout ให้ไฟล์นี้เบา)
/** ชั้นวางสินค้า: ราคาประมาณต่อช่อง (เหล็ก) */
export const RACK_PRICE_PER_BIN = 450;

/** ราคาประมาณต่อชิ้น (บาท) · modelPrice = ราคาโมเดลจากคลังโมเดลของแอปจัดร้าน (ref → ราคา) */
export function itemPrice(it: Pick<WhFloorItem, "kind" | "ref"> & Partial<Pick<WhFloorItem, "levels" | "bins">>, modelPrice: Record<string, number> = {}): number {
  if (BIN_KINDS_P.has(it.kind)) return (it.kind === "parts_bin" ? 0 : KIND_PRICE[it.kind] ?? 0) + Math.max(1, it.levels ?? 1) * Math.max(1, it.bins ?? 1) * BIN_PRICE_EACH;
  if (it.kind === "shop") return it.ref ? CATALOG_BY_KEY[it.ref]?.price ?? 0 : 0;
  if (it.kind === "model") return it.ref ? modelPrice[it.ref] ?? 0 : 0;
  if (it.ref) { const c = WH_CAT_BY_KEY[it.ref]; if (c) return WH_PRICE[c.key] ?? CAT_PRICE[c.cat] ?? 0; }
  return KIND_PRICE[it.kind] ?? 0;
}
export const rackPrice = (r: Pick<WhRack, "levels" | "bins">) => Math.max(1, r.levels) * Math.max(1, r.bins) * RACK_PRICE_PER_BIN;

export type BudgetRow = { key: string; label: string; count: number; total: number };
export type FloorBudget = { total: number; count: number; zones: BudgetRow[]; groups: BudgetRow[]; outside: BudgetRow };

/** สรุปงบของชั้น: รวมทั้งชั้น · ต่อโซน/ห้อง (จุดกลางชิ้นอยู่ในกรอบโซน · ทับหลายโซน = นับโซนเล็กสุด) · ต่อกลุ่ม · นอกโซน
 *  zoneName = ชื่อที่โชว์ของโซน (ตามภาษา) · ไม่นับของที่พักไว้ (parked) */
export function floorBudget(items: Pick<WhFloorItem, "kind" | "ref" | "pos_x" | "pos_y" | "width" | "depth" | "parked" | "grp" | "grp_label">[],
  racks: Pick<WhRack, "pos_x" | "pos_y" | "width" | "depth" | "levels" | "bins" | "parked">[],
  zones: Pick<WhFloorZone, "id" | "pos_x" | "pos_y" | "width" | "depth">[], zoneName: (id: string) => string, modelPrice: Record<string, number> = {}): FloorBudget {
  const byZone = new Map<string, BudgetRow>(), byGrp = new Map<string, BudgetRow>();
  const outside: BudgetRow = { key: "-", label: "", count: 0, total: 0 };
  const zs = [...zones].sort((a, b) => a.width * a.depth - b.width * b.depth);
  let total = 0, count = 0;
  const add = (x: { pos_x: number; pos_y: number; width: number; depth: number }, price: number, grp?: { id: string; label: string } | null) => {
    total += price; count++;
    const cx = x.pos_x + x.width / 2, cy = x.pos_y + x.depth / 2;
    const z = zs.find((v) => cx >= v.pos_x && cx <= v.pos_x + v.width && cy >= v.pos_y && cy <= v.pos_y + v.depth);
    const row = z ? byZone.get(z.id) ?? { key: z.id, label: zoneName(z.id), count: 0, total: 0 } : outside;
    row.count++; row.total += price; if (z) byZone.set(z.id, row);
    if (grp) { const g = byGrp.get(grp.id) ?? { key: grp.id, label: grp.label, count: 0, total: 0 }; g.count++; g.total += price; byGrp.set(grp.id, g); }
  };
  for (const it of items) if (!it.parked) add(it, itemPrice(it, modelPrice), it.grp ? { id: it.grp, label: it.grp_label || "" } : null);
  for (const r of racks) if (!r.parked) add(r, rackPrice(r));
  const desc = (a: BudgetRow, b: BudgetRow) => b.total - a.total;
  return { total, count, zones: [...byZone.values()].sort(desc), groups: [...byGrp.values()].sort(desc), outside };
}

/** ฿12,345 */
export const baht = (n: number) => `฿${Math.round(n).toLocaleString("en-US")}`;
