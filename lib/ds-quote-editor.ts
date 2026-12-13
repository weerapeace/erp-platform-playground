/**
 * กติกาของ "ทำใบเสนอราคาในใบงานออกแบบ" (เจ้าของเลือก 2026-12-13 ข้อ 1 · 2 · 7 · 9) — pure ไม่แตะฐานข้อมูล
 *   roundLines      = ช่องในรอบเสนอราคา 1 ครั้ง → บรรทัดใบเสนอราคา (1 ช่อง หรือ 1 สี = 1 บรรทัด · ผูก ds_quote_id ไว้)
 *   roundWriteBack  = บรรทัดที่ผูกช่องรอบราคา ถูกแก้ราคา/จำนวน → ค่าที่ต้องเขียนกลับช่องนั้น (null = ไม่ต้องแก้)
 *   variantColor    = ตัวเลือกของบรรทัด (เช่น "M · ครีม") → สีในช่องรอบราคาที่ตรงกัน
 * ใช้ที่: components/design-sheet-detail/sheet-quote-editor.tsx · เทสต์ lib/__tests__/ds-quote-editor.test.ts
 */
import type { DesignSheetQuote } from "@/app/api/design-sheets/[id]/quotes/route";
import { cleanQuoteColors, colorUnitPrice, type QuoteColor } from "@/lib/quote-colors";

export type EditorRowSeed = {
  product_name: string; note: string; qty: number; unit_price: number;
  sku: string | null; product_id: string | null; image_key: string | null; ds_quote_id: string | null;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const segs = (note: string | null | undefined) => (note ?? "").split("·").map((s) => s.trim()).filter(Boolean);

/** สีของช่องที่ตรงกับตัวเลือกของบรรทัด (ตรงทั้งข้อความ หรือตรงสักท่อนที่คั่นด้วย ·) */
export function variantColor(colors: QuoteColor[] | null | undefined, note: string | null | undefined): QuoteColor | null {
  if (!colors?.length) return null;
  const n = (note ?? "").trim();
  if (!n) return null;
  const parts = segs(n);
  return colors.find((c) => c.name === n) ?? colors.find((c) => parts.includes(c.name)) ?? null;
}

/** ครั้งที่ของช่อง (แถวเก่าไม่มี batch ใช้ round) */
export const cellBatch = (q: Pick<DesignSheetQuote, "batch" | "round">) => q.batch ?? q.round;

/** ช่องของรอบเสนอราคาครั้งเดียว → บรรทัดใบเสนอราคา
 *  ชื่อ = ชื่องาน · ตัวเลือก = ไซส์ (ถ้าไม่ใช่ "ทั่วไป") · สี — แบบเดียวกับป๊อป "ส่งไปใบเสนอราคา" เดิม
 *  sizeOrder = ลำดับไซส์ตามแท็บตีราคา (ไม่มีในลิสต์ไว้ท้าย) · image = รูปตั้งต้นของทุกบรรทัด (เช่น รูปหลักของใบงาน) */
export function roundLines(cells: DesignSheetQuote[], opts: { sheetName: string; sizeLabel: (code: string | null) => string; sizeOrder?: string[]; image?: string | null; productCode?: string | null }): EditorRowSeed[] {
  const order = new Map((opts.sizeOrder ?? []).map((s, i) => [s, i]));
  const sorted = [...cells].sort((a, b) => {
    const sa = order.get(a.parent_code ?? "") ?? 999, sb = order.get(b.parent_code ?? "") ?? 999;
    if (sa !== sb) return sa - sb;
    return (a.qty ?? Number.MAX_SAFE_INTEGER) - (b.qty ?? Number.MAX_SAFE_INTEGER);
  });
  const out: EditorRowSeed[] = [];
  for (const q of sorted) {
    const size = q.parent_code ? opts.sizeLabel(q.parent_code) : "";
    const price = q.offered_price ?? q.price ?? 0;
    const colors = cleanQuoteColors(q.colors);
    const base = { product_name: opts.sheetName, image_key: opts.image ?? null, ds_quote_id: q.id };
    if (colors?.length) {
      for (const c of colors) {
        out.push({ ...base, note: [size, c.name].filter(Boolean).join(" · "), qty: c.qty ?? q.qty ?? 1,
          unit_price: colorUnitPrice(price, c) ?? 0, sku: c.sku ?? opts.productCode ?? null, product_id: c.sku_id ?? null });
      }
    } else {
      out.push({ ...base, note: size, qty: q.qty ?? 1, unit_price: Number(price) || 0, sku: opts.productCode ?? null, product_id: null });
    }
  }
  return out;
}

export type CellPatch = { offered_price?: number; qty?: number; colors?: QuoteColor[] };

/** บรรทัดที่ผูกช่องรอบราคา → ค่าที่ต้องเขียนกลับ (เทียบกับค่าปัจจุบันของช่อง)
 *  ช่องแยกสี: ราคาช่อง = ราคาบรรทัด − ราคาต่างของสี · จำนวน = จำนวนของสีนั้น · ตัวเลือกไม่ตรงสีไหน = ไม่แก้
 *  ช่องไม่แยกสี: ราคา + จำนวน (จำนวนใหม่ชนกับช่องอื่นไซส์เดียวกันในครั้งเดียวกัน = แก้แค่ราคา · qtyClash) */
export function roundWriteBack(line: { note: string | null; qty: number; unit_price: number }, cell: DesignSheetQuote, batchCells: DesignSheetQuote[]): { patch: CellPatch | null; qtyClash: boolean } {
  const colors = cleanQuoteColors(cell.colors);
  const cur = cell.offered_price ?? cell.price ?? null;
  if (colors?.length) {
    const c = variantColor(colors, line.note);
    if (!c) return { patch: null, qtyClash: false };
    const patch: CellPatch = {};
    const newCell = r2(line.unit_price - (Number(c.delta) || 0));
    if (cur == null || Math.abs(newCell - cur) > 0.004) patch.offered_price = newCell;
    if ((c.qty ?? null) !== line.qty) patch.colors = colors.map((x) => (x.name === c.name ? { ...x, qty: line.qty } : x));
    return { patch: Object.keys(patch).length ? patch : null, qtyClash: false };
  }
  const patch: CellPatch = {};
  if (cur == null || Math.abs(r2(line.unit_price) - cur) > 0.004) patch.offered_price = r2(line.unit_price);
  let qtyClash = false;
  if ((cell.qty ?? null) !== line.qty && line.qty > 0) {
    const b = cellBatch(cell);
    qtyClash = batchCells.some((o) => o.id !== cell.id && cellBatch(o) === b && (o.parent_code ?? "") === (cell.parent_code ?? "") && o.qty === line.qty);
    if (!qtyClash) patch.qty = line.qty;
  }
  return { patch: Object.keys(patch).length ? patch : null, qtyClash };
}

/** ยอดรวมแบบเร็วระหว่างแก้ (ยังไม่บันทึก) — ส่วนลดหัวใบ/ค่าส่ง คิดจริงตอนบันทึกในฐานข้อมูล */
export function quickTotals(lines: { qty: number; unit_price: number }[], vatRate = 7, vatIncluded = false) {
  const subtotal = r2(lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0));
  const vat = r2(vatIncluded ? (subtotal * vatRate) / (100 + vatRate) : (subtotal * vatRate) / 100);
  return { subtotal, vat, grand: vatIncluded ? subtotal : r2(subtotal + vat) };
}
