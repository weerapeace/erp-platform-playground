"use client";

// แถวสินค้าในฟอร์มสร้างออเดอร์ — ใช้ร่วม 2 แท็บ (ออเดอร์เดียว / หลายออเดอร์จาก Excel) · จอแคบ = 2 บรรทัดต่อสินค้า
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { ERPInput } from "@/components/form";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { SkuLookupHit } from "@/app/api/skus/lookup/route";
import { lineProblem, type OrderLine, type SheetLine } from "@/lib/order-sheet";

export type FormLine = OrderLine<SkuPickerValue>;
export const newLine = (): FormLine => ({ sku: null, name: "", qty: "1", price: "" });
export const isBlankLine = (l: FormLine) => !l.sku && !l.name.trim() && !l.missing;

/** หารหัสสินค้าทั้งชุดทีเดียว — ระบบล่ม = โยน error (ไม่ใช่บอกว่า "ไม่พบรหัส") */
export async function lookupSkus(codes: string[]): Promise<Record<string, SkuLookupHit | null>> {
  const list = [...new Set(codes.filter(Boolean))];
  if (!list.length) return {};
  const r = await apiFetch("/api/skus/lookup", { method: "POST", body: JSON.stringify({ codes: list }) });
  const j = (await r.json().catch(() => ({}))) as { data?: Record<string, SkuLookupHit | null>; error?: string | null };
  if (!r.ok || j.error || !j.data) throw new Error(j.error || tr("ค้นรหัสสินค้าไม่สำเร็จ กรุณาลองใหม่", "Could not look up product codes. Please try again"));
  return j.data;
}

export const skuOfHit = (h: SkuLookupHit): SkuPickerValue => ({ id: h.id, code: h.code, name: h.name, uom_name: h.uom, list_price: h.price, image_key: h.image_key });

/** แถวจากชีต → แถวในฟอร์ม · ราคาว่าง = ราคาขายในระบบ */
export function toFormLine(l: SheetLine, hits: Record<string, SkuLookupHit | null>): FormLine {
  const hit = l.sku ? hits[l.sku] ?? null : null;
  const price = l.price === null ? (hit?.price != null ? String(hit.price) : "") : Number.isFinite(l.price) ? String(l.price) : "?";
  return { sku: hit ? skuOfHit(hit) : null, name: l.name || hit?.name || "", qty: String(l.qty), price, ...(l.sku && !hit ? { missing: l.sku } : {}) };
}

export const itemsOf = (lines: FormLine[]) => lines.filter((l) => !isBlankLine(l)).map((l) => ({
  sku_id: l.sku?.id ?? null, sku_code: l.sku?.code ?? null, name: (l.name || l.sku?.name || "").trim(), qty: Number(l.qty) || 0, price: Number(l.price) || 0,
}));

export function lineProblemText(l: FormLine): string | null {
  const label = l.name || l.sku?.code || l.missing || "?";
  switch (lineProblem(l)) {
    case "missing": return tr(`ไม่พบรหัส ${l.missing}`, `Code ${l.missing} not found`);
    case "name": return tr("มีสินค้าที่ยังไม่มีชื่อ", "A product has no name");
    case "qty": return tr(`จำนวนของ ${label} ต้องเป็นเลขเต็มมากกว่า 0`, `Quantity of ${label} must be a whole number above 0`);
    case "price": return tr(`ราคาของ ${label} ไม่ถูกต้อง`, `Price of ${label} is not valid`);
    default: return null;
  }
}

export function OrderLinesEditor({ lines, onChange }: { lines: FormLine[]; onChange: (lines: FormLine[]) => void }) {
  const t = useT();
  const set = (i: number, p: Partial<FormLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <div className="space-y-3 sm:space-y-2">
      {lines.map((l, i) => (
        <div key={i}>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_36px] items-center gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1.4fr)_70px_90px_32px]">
            <div className="col-span-2 min-w-0 sm:col-span-1">
              <SkuPicker value={l.sku} salesOnly error={!!l.missing && !l.sku} onChange={(v) => set(i, { sku: v, missing: v ? undefined : l.missing, name: v?.name ?? l.name, price: l.price || (v?.list_price != null ? String(v.list_price) : "") })} />
            </div>
            <div className="order-1 col-span-3 min-w-0 sm:order-none sm:col-span-1"><ERPInput value={l.name} onChange={(e) => set(i, { name: e.target.value })} placeholder={t("ชื่อสินค้า", "Product name")} /></div>
            <div className="order-1 min-w-0 sm:order-none"><ERPInput value={l.qty} onChange={(e) => set(i, { qty: e.target.value })} inputMode="numeric" placeholder={t("จำนวน", "Qty")} aria-label={t("จำนวน", "Quantity")} /></div>
            <div className="order-1 col-span-2 min-w-0 sm:order-none sm:col-span-1"><ERPInput value={l.price} onChange={(e) => set(i, { price: e.target.value })} inputMode="decimal" placeholder={t("ราคา/ชิ้น", "Price each")} aria-label={t("ราคาต่อชิ้น", "Price each")} /></div>
            <button type="button" onClick={() => onChange(lines.length > 1 ? lines.filter((_, j) => j !== i) : [newLine()])} className="h-9 w-8 rounded-lg text-slate-400 hover:bg-slate-50 hover:text-rose-600" aria-label={t("ลบรายการ", "Remove row")}><Icon value="i:trash" /></button>
          </div>
          {l.missing && !l.sku && <p className="mt-1 text-xs text-amber-700">{t(`ไม่พบรหัส "${l.missing}" ในระบบ เลือกสินค้าเอง หรือลบแถวนี้`, `Code "${l.missing}" was not found. Pick the product or remove this row`)}</p>}
        </div>
      ))}
    </div>
  );
}
