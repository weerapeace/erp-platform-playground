/**
 * ลบยอดนับ / กู้คืน (หน้านับสต๊อก · เจ้าของเลือกแบบ A 2026-12-24) — กติกา pure ไม่มี I/O
 *   ลบ      = เอาบรรทัดออกจากรอบ เก็บของเดิมทั้งบรรทัดไว้ใน audit_logs (action count_line_delete) · กู้ได้จนกว่าจะปิดรอบ
 *             SKU ที่ไม่เหลือยอดนับเลย → กลับเป็น "ยังไม่นับ" (บรรทัดว่าง ไม่มีช่อง) + ยอดระบบถ่ายใหม่ตอนนับครั้งหน้า
 *   กู้คืน   = ใส่บรรทัดเดิมกลับทั้งบรรทัด (ของดี/เสีย/ตัวอย่าง/โน้ต/คนนับ) · ช่องนั้นนับใหม่ไปแล้ว = ไม่ทับ
 * ใช้ที่: app/api/inventory/count/deleted/route.ts
 */
import { lineCounted } from "./stock-count-round";

export type DeletableLine = {
  id: string; count_id: string; product_id: string | null; new_item_id: string | null;
  product_sku: string | null; product_name: string | null; location_code: string | null;
  system_qty: number; system_snap_at?: string | null;
  counted_qty: number | null; damaged_qty?: number | null; sample_qty?: number | null;
  counted_by?: string | null; counted_at?: string | null; note?: string | null;
};

export type DeletedEntry = {
  audit_id: string; line: DeletableLine; deleted_by: string | null; deleted_at: string;
  /** ช่องเดิมมีคนนับใหม่ไปแล้ว → กู้ไม่ได้ (กันทับ) */
  recounted: boolean;
};

export const MAX_DELETE = 500;

export const itemOf = (l: Pick<DeletableLine, "product_id" | "new_item_id">) => l.product_id ?? l.new_item_id ?? "";
export const slotOf = (l: Pick<DeletableLine, "product_id" | "new_item_id" | "location_code">) => `${itemOf(l)}|${l.location_code ?? ""}`;
export const lineTotal = (l: Pick<DeletableLine, "counted_qty" | "damaged_qty" | "sample_qty">) =>
  Number(l.counted_qty ?? 0) + Number(l.damaged_qty ?? 0) + Number(l.sample_qty ?? 0);

/** หลังลบแล้ว SKU ไหนไม่เหลือยอดนับ: reset = มีบรรทัดว่างอยู่แล้ว (ล้างเวลาถ่ายยอด) · add = ต้องเพิ่มบรรทัดว่างให้กลับไป "ยังไม่นับ" */
export function afterDelete(removed: DeletableLine[], left: DeletableLine[]): { reset: string[]; add: DeletableLine[] } {
  const reset: string[] = [], add: DeletableLine[] = [];
  const seen = new Set<string>();
  for (const l of removed) {
    if (!l.product_id || seen.has(l.product_id)) continue;   // สินค้าใหม่ที่ยังไม่มี SKU ไม่อยู่ในรายการ "ยังไม่นับ"
    seen.add(l.product_id);
    const mine = left.filter((x) => x.product_id === l.product_id);
    if (mine.some(lineCounted)) continue;
    if (mine.length) reset.push(...mine.map((x) => x.id)); else add.push(l);
  }
  return { reset, add };
}

/** บรรทัดที่จะใส่กลับ · conflict = ช่องเดิมถูกนับใหม่แล้ว · clear = บรรทัดว่างที่ต้องเอาออกก่อน */
export function planRestore(saved: DeletableLine[], current: DeletableLine[]): { insert: DeletableLine[]; conflict: DeletableLine[]; clear: string[] } {
  const counted = new Map(current.filter(lineCounted).map((l) => [slotOf(l), l]));
  const ids = new Set(current.filter(lineCounted).map((l) => l.id));
  const insert: DeletableLine[] = [], conflict: DeletableLine[] = [];
  const taken = new Set<string>();
  for (const l of saved) {
    const slot = slotOf(l);
    if (counted.has(slot) || ids.has(l.id) || taken.has(slot)) { conflict.push(l); continue; }
    taken.add(slot);
    // ยอดระบบต่อสินค้าต้องเท่ากันทุกบรรทัด → ช่องอื่นนับใหม่ไปแล้ว ใช้ยอดที่ถ่ายล่าสุด
    const snap = current.find((x) => x.product_id && x.product_id === l.product_id && lineCounted(x) && x.system_snap_at);
    insert.push(snap ? { ...l, system_qty: snap.system_qty, system_snap_at: snap.system_snap_at } : l);
  }
  const items = new Set(insert.map(itemOf));
  const clear = current.filter((x) => !lineCounted(x) && items.has(itemOf(x))).map((x) => x.id);
  return { insert, conflict, clear };
}

/** ประวัติลบ (ใหม่ → เก่า) → รายการในแท็บ "ที่ลบไป": ตัดตัวที่กู้แล้ว · บรรทัดเดียวกันลบหลายครั้ง = ครั้งล่าสุด */
export function deletedEntries(
  logs: { id: string; created_at: string; metadata: Record<string, unknown> | null }[],
  restored: Set<string>, current: DeletableLine[],
): DeletedEntry[] {
  const now = new Set(current.filter(lineCounted).map(slotOf));
  const live = new Set(current.map((l) => l.id));
  const seen = new Set<string>();
  const out: DeletedEntry[] = [];
  for (const g of logs) {
    const line = g.metadata?.line as DeletableLine | undefined;
    if (!line || !lineCounted(line)) continue;
    const first = !seen.has(line.id);
    seen.add(line.id);
    if (!first || restored.has(g.id) || live.has(line.id)) continue;
    out.push({ audit_id: g.id, line, deleted_by: (g.metadata?.actor as string) ?? null, deleted_at: g.created_at, recounted: now.has(slotOf(line)) });
  }
  return out;
}
