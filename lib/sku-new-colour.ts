/**
 * สร้างสีใหม่ใต้รุ่น (เจ้าของเลือก 2026-12-03 ข้อ 1-6) — กติกาล้วน · เทสต์ lib/__tests__/sku-new-colour.test.ts
 *   รหัสบนร้านที่ระบบเดาไม่ได้ เพราะ "สีนั้นยังไม่มีในระบบ" แต่ "รุ่นมีแล้ว" (เช่น MGN377-03L: รุ่น MGN377 มีแค่สี 01/04)
 *   → แยกรหัสเป็น สี + ไซซ์ → รวมกลุ่มต่อสี → ให้คนตรวจชื่อสีแล้วติ๊กสร้าง (ไม่สร้างทั้งก้อนอัตโนมัติ)
 */
import { normalizeShopCode } from "@/lib/online-stock-match";
import { sizeFromLabel, colorFromLabel } from "@/lib/sku-auto-match";

const SIZE_TAIL = /^(.*?\d)(XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL)$/;

/** แยกรหัสบนร้าน → รหัสสี + ไซซ์ (ไม่มีไซซ์ = null) · รหัสที่มี "/เลข" (ลงขายซ้ำ/โปร) = ไม่แยก */
export function splitColourCode(code: string, label: string | null): { colour: string; size: string | null } | null {
  const c = normalizeShopCode(code).toUpperCase().replace(/\s+/g, "");
  if (!c || /\/\d+/.test(c)) return null;
  const ls = sizeFromLabel(label);
  if (ls && c.length > ls.length && c.endsWith(ls)) {
    const colour = c.slice(0, -ls.length).replace(/[-_]+$/, "");
    if (/[-_]/.test(colour)) return { colour, size: ls };
  }
  const m = c.match(SIZE_TAIL);
  if (m && /[-_]/.test(m[1])) return { colour: m[1].replace(/[-_]+$/, ""), size: m[2] };
  return /[-_]/.test(c) ? { colour: c, size: null } : null;
}

/** รุ่นของรหัสสี = ตัดท่อนสุดท้าย (MGN377-03 → MGN377) */
export function modelOfColour(colour: string): string | null {
  const m = colour.replace(/[-_][^-_]+$/, "");
  return m && m !== colour ? m : null;
}

export type NewColourItem = { key: string; shop: string; code: string; brand_id: string | null; label: string; listing_id: string };
export type NewColourGroup = {
  colour_code: string; model_code: string; model_id: string;
  /** ชื่อสีที่อ่านจากร้าน (ที่พบบ่อยสุด) · ว่าง = อ่านไม่ได้ ต้องกรอก */
  name: string; sizes: string[];
  items: (NewColourItem & { size: string | null; sku_code: string })[];
  shops: string[];
};

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "2XL", "3XL", "4XL", "5XL", "6XL"];
const sizeRank = (s: string) => { const i = SIZE_ORDER.indexOf(s); return i < 0 ? 100 + (Number(s) || 0) : i; };

/**
 * รวมกลุ่มสีที่ขาด
 * @param parents  รหัสรุ่น (ตัวพิมพ์ใหญ่) → id
 * @param existing รหัส SKU ที่มีในระบบแล้ว (ตัวพิมพ์ใหญ่) — สี/ไซซ์ที่มีแล้วไม่สร้างซ้ำ
 */
export function groupNewColours(items: NewColourItem[], parents: Map<string, { id: string; code: string }>, existing: Set<string>): NewColourGroup[] {
  const groups = new Map<string, NewColourGroup & { _names: Map<string, number> }>();
  for (const it of items) {
    const sp = splitColourCode(it.code, it.label);
    if (!sp) continue;
    const model = modelOfColour(sp.colour);
    const p = model ? parents.get(model) : undefined;
    if (!p || existing.has(sp.colour)) continue;   // ไม่มีรุ่น / สีมีแล้ว (ควรเดาได้อยู่แล้ว)
    const skuCode = sp.size ? sp.colour + sp.size : sp.colour;
    const g = groups.get(sp.colour) ?? groups.set(sp.colour, { colour_code: sp.colour, model_code: p.code, model_id: p.id, name: "", sizes: [], items: [], shops: [], _names: new Map() }).get(sp.colour)!;
    g.items.push({ ...it, size: sp.size, sku_code: skuCode });
    if (sp.size && !g.sizes.includes(sp.size)) g.sizes.push(sp.size);
    if (!g.shops.includes(it.shop)) g.shops.push(it.shop);
    const nm = colorFromLabel(it.label);
    // ร้านใส่รหัสแทนชื่อสี (สี: MCT13-15) = ไม่ใช่ชื่อสี
    if (nm && nm.toUpperCase().replace(/s+/g, "") !== sp.colour && !/^[A-Z0-9]+[-_][A-Z0-9]+$/i.test(nm)) g._names.set(nm, (g._names.get(nm) ?? 0) + 1);
  }
  return [...groups.values()].map(({ _names, ...g }) => ({
    ...g,
    name: [..._names].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "",
    sizes: g.sizes.sort((a, b) => sizeRank(a) - sizeRank(b)),
  })).sort((a, b) => b.items.length - a.items.length || a.colour_code.localeCompare(b.colour_code));
}
