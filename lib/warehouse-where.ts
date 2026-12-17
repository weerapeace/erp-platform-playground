/**
 * "ของอยู่ไหน" รวมทุกตึก/ชั้น (เจ้าของเลือก 2026-12-16 · ข้อ 1, 2, 3, 7) — กติกา pure (มีเทสต์ lib/__tests__/warehouse-where.test.ts)
 *   1 แถว = สินค้า 1 ตัว ใน 1 ที่: ช่องชั้นวาง/ตู้ (วางตรง หรือในกล่องที่วางในช่อง) หรือกล่องในกอง (ไม่มีช่อง)
 *   สรุปต่อสินค้า: อยู่ใน N ที่ · รวมในช่อง X · ในระบบ Y (lib/sku-stock) · ขาด/เกิน/ตรง
 *   ไม่มีเงิน/ต้นทุนในผลลัพธ์ · ข้อมูลมาจาก /api/inventory/where (โหลดแบบแบ่งหน้าครบเสมอ)
 */
import { tr } from "./lang";
import {
  holderBinCode, holderIdOf, holderOf, layoutBinHref, ITEM_DEF,
  type WhBinItem, type WhBox, type WhLayoutTree,
} from "@/lib/warehouse-layout";

export type WherePlace = {
  sku_id: string;
  qty: number;
  /** ตึก · ชั้นอาคาร */
  building: string; floor: string;
  /** ชั้นวาง/ตู้ (รหัส) · กล่องในกอง = ชื่อกอง */
  holder: string;
  level: number | null; bin: number | null;
  /** รหัสช่อง A-2F-R-03-2-1 · กล่องในกอง = null */
  bin_code: string | null;
  /** อยู่ในกล่อง = รหัสกล่อง */
  box_code: string | null;
  /** กล่องในกอง: ชั้นที่ของกล่อง (1 = ล่างสุด) */
  layer: number | null;
  kind: "bin" | "cabinet" | "box_in_bin" | "box_in_stack";
  /** เปิดผัง 3D ไปที่นั้น (กรอบส้ม) */
  href: string;
};

/** ผลสแกน/ค้นรหัสกล่อง (ข้อ 9) — ที่อยู่ + ของในกล่อง (ไม่มีราคา/ต้นทุน) */
export type WhereBox = {
  id: string; code: string; building: string; floor: string;
  /** รหัสชั้นวาง หรือ ชื่อกอง */
  holder: string; holderKind: "rack" | "stack"; stacked: boolean;
  level: number | null; bin: number | null; layer: number;
  contents: { sku_id: string | null; code: string; name: string; qty: number; unit?: string | null; image_url?: string | null }[];
  note: string; href: string;
};
type Tree = Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export const boxHref = (code: string) => `/inventory/layout?box=${encodeURIComponent(code)}`;

/** ทุกที่ที่มีสินค้าเหล่านี้ (เรียงตามรหัสช่อง) — ช่องที่หาตึก/ชั้นไม่เจอ (ถูกลบ) = ข้าม */
export function wherePlaces(tree: Tree, binItems: WhBinItem[], boxes: WhBox[], skuIds: Iterable<string>): WherePlace[] {
  const want = new Set(skuIds);
  const fl = new Map<string, { building: string; floor: string; prefix: string }>();
  for (const f of tree.floors) {
    const b = tree.buildings.find((x) => x.id === f.building_id);
    if (b) fl.set(f.id, { building: b.name || b.code, floor: f.name, prefix: `${b.code}-${f.name}-` });
  }
  const acc = new Map<string, WherePlace>();
  const put = (p: Omit<WherePlace, "qty">, q: number) => {
    if (!q) return;
    const k = `${p.sku_id}|${p.bin_code ?? ""}|${p.box_code ?? ""}`;
    const cur = acc.get(k);
    if (cur) cur.qty = r3(cur.qty + q);
    else acc.set(k, { ...p, qty: r3(q) });
  };
  for (const it of binItems) {
    if (!it.sku_id || !want.has(it.sku_id)) continue;
    const h = holderOf(tree, holderIdOf(it)); const where = h ? fl.get(h.floor_id) : undefined;
    if (!h || !where) continue;
    const code = holderBinCode(where.prefix, h, it.level, it.bin);
    put({ sku_id: it.sku_id, building: where.building, floor: where.floor, holder: h.stackedOn ? tr(`${h.code} (ชั้นซ้อนบน ${h.stackedOn})`, `${h.code} (stacked on ${h.stackedOn})`) : h.code, level: it.level, bin: it.bin, bin_code: code, box_code: null, layer: null,
      kind: h.kind === "item" ? "cabinet" : "bin", href: layoutBinHref(code) }, Number(it.qty) || 0);
  }
  for (const bx of boxes) {
    for (const l of bx.contents ?? []) {
      if (!l.sku_id || !want.has(l.sku_id)) continue;
      if (bx.rack_id && bx.level != null && bx.bin != null) {
        const h = holderOf(tree, bx.rack_id); const where = h ? fl.get(h.floor_id) : undefined;
        if (!h || !where) continue;
        const code = holderBinCode(where.prefix, h, bx.level, bx.bin);
        put({ sku_id: l.sku_id, building: where.building, floor: where.floor, holder: h.stackedOn ? tr(`${h.code} (ชั้นซ้อนบน ${h.stackedOn})`, `${h.code} (stacked on ${h.stackedOn})`) : h.code, level: bx.level, bin: bx.bin, bin_code: code, box_code: bx.code, layer: bx.layer,
          kind: "box_in_bin", href: boxHref(bx.code) }, Number(l.qty) || 0);
      } else if (bx.stack_id) {
        const st = tree.items.find((x) => x.id === bx.stack_id); const where = fl.get(bx.floor_id);
        if (!st || !where) continue;
        put({ sku_id: l.sku_id, building: where.building, floor: where.floor, holder: st.label || ITEM_DEF[st.kind]?.label || st.kind, level: null, bin: null, bin_code: null, box_code: bx.code, layer: bx.layer,
          kind: "box_in_stack", href: boxHref(bx.code) }, Number(l.qty) || 0);
      }
    }
  }
  // ช่องชั้นวาง/ตู้ก่อน (เรียงรหัสช่อง) แล้วค่อยกองกล่อง
  const key = (p: WherePlace) => p.bin_code ?? `${p.building}-${p.floor}-${p.holder}`;
  return [...acc.values()].sort((a, b) => Number(!a.bin_code) - Number(!b.bin_code) || key(a).localeCompare(key(b), "th", { numeric: true })
    || (a.box_code ?? "").localeCompare(b.box_code ?? "", "th", { numeric: true }));
}

export type WhereStatus = "ok" | "short" | "over" | "none";
export type WhereSummary = { places: number; placed: number; system: number | null; diff: number | null; status: WhereStatus };
/** สรุปต่อสินค้า · ขาด = ในช่องน้อยกว่าระบบ (ยังวางไม่ครบ/หาย) · เกิน = ในช่องมากกว่าระบบ · ไม่มีในช่องเลย = none */
export function whereSummary(places: WherePlace[], system: number | null | undefined): WhereSummary {
  const placed = r3(places.reduce((s, p) => s + p.qty, 0));
  const sys = system == null || !Number.isFinite(system) ? null : r3(system);
  if (!places.length) return { places: 0, placed: 0, system: sys, diff: sys == null ? null : r3(-sys), status: "none" };
  const diff = sys == null ? null : r3(placed - sys);
  return { places: places.length, placed, system: sys, diff, status: diff == null || Math.abs(diff) < 1e-9 ? "ok" : diff < 0 ? "short" : "over" };
}

/** ป้ายแถว: "ตึก A · ชั้น 2F" / "R-03 · ระดับ 2 · ช่อง 1" / "กล่อง BX-0001" */
export function wherePlaceLines(t: (th: string, en: string) => string, p: WherePlace): { where: string; spot: string; box: string | null } {
  const where = `${p.building} · ${t("ชั้น", "Floor")} ${p.floor}`;
  const spot = p.kind === "box_in_stack"
    ? `${t("กอง", "Stack")} ${p.holder}${p.layer ? ` · ${t("ชั้นที่", "layer")} ${p.layer}` : ""}`
    : `${p.kind === "cabinet" ? t("ตู้", "Cabinet") : t("ชั้นวาง", "Rack")} ${p.holder} · ${t("ระดับ", "Level")} ${p.level} · ${t("ช่อง", "Bin")} ${p.bin}`;
  return { where, spot, box: p.box_code ? `${t("กล่อง", "Box")} ${p.box_code}` : null };
}
