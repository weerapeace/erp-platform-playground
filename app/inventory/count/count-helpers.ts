import { binCodeLabel } from "@/lib/warehouse-layout";
import { tr } from "@/lib/lang";
/**
 * กติกาหน้านับสต๊อกหน้าเดียว (S1) — pure ใช้ได้ทั้งหน้าจอและเทสต์
 *   - ผลต่างนับ "รวมทุกช่อง" ของ SKU เทียบยอดระบบตอนเปิดรอบ (system_qty เท่ากันทุกบรรทัดของ SKU เดียวกัน)
 *   - สถานะรายการที่บันทึกแล้ว: นับแล้ว · ข้อมูลขายครบ/ขาดอะไร · พร้อมพิมพ์ฉลาก
 */
import type { CountLine, CountNewItem, CountSkuSummary } from "@/app/api/inventory/count/route";

/** รหัสกันส่งซ้ำ — สร้างใหม่ทุกครั้งที่ผู้ใช้กดบันทึก แต่ใช้ตัวเดิมตอน "ลองใหม่" */
export function newClientKey(): string {
  try { return crypto.randomUUID(); } catch { return `k-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
}

/** ทำรหัสช่องให้เป็นรูปเดียวกัน (ตัวใหญ่ · ตัดเว้นวรรค) · ว่าง = null (= ยังไม่มีบนผัง) */
export function normBin(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
  return s || null;
}

/** ชื่อช่องที่โชว์: ทั้งชั้น/ทั้งตู้ = "R-03 · ทั้งชั้น 2" (lib/warehouse-layout binCodeLabel) */
export const binLabel = (loc: string | null | undefined) => (loc ? binCodeLabel(loc) : tr("ยังไม่มีบนผัง", "Not on map"));

type Key = { product_id?: string | null; new_item_id?: string | null };
const sameItem = (l: CountLine, k: Key) =>
  k.product_id ? l.product_id === k.product_id : !!k.new_item_id && l.new_item_id === k.new_item_id && !l.product_id;

/** บรรทัดของสินค้านี้ที่ช่องนี้ (null = ยังไม่มีบนผัง) */
export function lineAt(lines: CountLine[], k: Key, loc: string | null): CountLine | undefined {
  return lines.find((l) => sameItem(l, k) && (l.location_code ?? null) === loc);
}

/** ยอดอ้างอิง + นับช่องอื่นรวม + ช่องอื่นที่นับไว้ (ข้อเสนอ 4: เตือนนับซ้ำข้ามช่อง) */
export function itemSummary(lines: CountLine[], k: Key, loc: string | null) {
  const mine = lines.filter((l) => sameItem(l, k));
  const systemQty = mine.length ? Number(mine[0].system_qty ?? 0) : 0;
  const others = mine.filter((l) => (l.location_code ?? null) !== loc && l.counted_qty != null);
  // ยอดช่องอื่น = นับ + เสีย + ตัวอย่าง (ผลต่างคิดรวม · lib/stock-count-round)
  const otherTotal = others.reduce((s, l) => { const x = l as CountLine & { damaged_qty?: number | null; sample_qty?: number | null }; return s + Number(l.counted_qty ?? 0) + Number(x.damaged_qty ?? 0) + Number(x.sample_qty ?? 0); }, 0);
  return { systemQty, otherTotal, others, hasLine: mine.length > 0 };
}

export const SALES_REQUIRED = [
  { key: "name", label: "ชื่อ" },
  { key: "price", label: "ราคา" },
  { key: "photo", label: "รูป" },
] as const;

/** ข้อมูลขายที่ยังขาด (SKU จริง) */
export function skuMissing(s: CountSkuSummary | undefined): string[] {
  if (!s) return [];
  const miss: string[] = [];
  if (!s.name_th?.trim()) miss.push("ชื่อ");
  if (s.list_price == null || Number(s.list_price) <= 0) miss.push("ราคา");
  if (!s.cover_image_r2_key) miss.push("รูป");
  return miss;
}

/** ข้อมูลขายที่ยังขาด (สินค้าใหม่ยังไม่มี SKU) */
export function newItemMissing(n: CountNewItem | undefined): string[] {
  if (!n) return [];
  const d = (n.data ?? {}) as Record<string, unknown>;
  const miss: string[] = [];
  if (!n.name?.trim()) miss.push("ชื่อ");
  if (d.price == null || d.price === "" || Number(d.price) <= 0) miss.push("ราคา");
  if (!n.images?.length) miss.push("รูป");
  return miss;
}

export type SavedRow = {
  line: CountLine;
  kind: "sku" | "new";
  code: string;
  name: string;
  missing: string[];
  /** พร้อมพิมพ์ฉลาก = SKU จริง (บาร์โค้ด Code128 ใช้รหัส SKU) · สินค้าใหม่ = รอรหัส */
  labelReady: boolean;
  imageKey: string | null;
};

/** รายการที่บันทึกแล้วในรอบนี้ (เฉพาะบรรทัดที่นับแล้ว) — ล่าสุดก่อน */
export function savedRows(lines: CountLine[], skus: CountSkuSummary[], newItems: CountNewItem[]): SavedRow[] {
  const sm = new Map(skus.map((s) => [s.id, s]));
  const nm = new Map(newItems.map((n) => [n.id, n]));
  return lines
    .filter((l) => l.counted_qty != null)
    .map((l): SavedRow => {
      if (l.product_id) {
        const s = sm.get(l.product_id);
        return { line: l, kind: "sku", code: l.product_sku ?? s?.code ?? "—", name: s?.name_th ?? l.product_name ?? "", missing: skuMissing(s), labelReady: true, imageKey: s?.cover_image_r2_key ?? null };
      }
      const n = l.new_item_id ? nm.get(l.new_item_id) : undefined;
      const primary = n?.images?.find((i) => i.primary) ?? n?.images?.[0];
      return { line: l, kind: "new", code: n?.temp_code ?? l.product_sku ?? "NEW", name: n?.name ?? l.product_name ?? "", missing: newItemMissing(n), labelReady: false, imageKey: primary?.key ?? null };
    })
    .sort((a, b) => String(b.line.counted_at ?? "").localeCompare(String(a.line.counted_at ?? "")));
}

/** ช่องที่เปลี่ยนจริง (ไว้ส่งเฉพาะช่องที่แก้ · ค่าว่าง = null) */
export function changedFields<T extends Record<string, unknown>>(before: T, after: T): Partial<T> {
  const out: Partial<T> = {};
  for (const k of Object.keys(after) as (keyof T)[]) {
    const a = after[k] === "" ? null : after[k];
    const b = before[k] === "" ? null : before[k];
    if (String(a ?? "") !== String(b ?? "")) out[k] = a as T[keyof T];
  }
  return out;
}

/** แปลงช่องตัวเลขที่พิมพ์ (ว่าง = null · ไม่ใช่ตัวเลข = NaN) */
export function numOrNull(s: string): number | null {
  const t = s.trim().replace(/,/g, "");
  if (t === "") return null;
  return Number(t);
}
