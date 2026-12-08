/**
 * ของที่ทุกแท็บในหน้าคลัง (/inventory) ใช้ร่วมกัน — ค่าคงที่ · ตัวจัดรูปแบบตัวเลข · ชนิดข้อมูล
 * (แยกออกจาก page.tsx 2026-12-08 เพื่อให้แต่ละแท็บแก้คนละไฟล์ได้ · ห้าม import อะไรที่เป็นหน้าจอ)
 */
import type { StockMovement } from "@/app/api/inventory/movements/route";
import type { ReorderItem } from "@/app/api/inventory/reorder/route";

export type Tab = "overview" | "movements" | "stock" | "reorder";

// ---- Movement type config ----
export const MOVE_TYPE: Record<string, { icon: string; label: string; color: string }> = {
  in:       { icon: "📥", label: "รับเข้า",     color: "bg-emerald-50 text-emerald-700" },
  out:      { icon: "📤", label: "เบิกออก",     color: "bg-rose-50 text-rose-700" },
  transfer: { icon: "🔄", label: "โอนระหว่างคลัง", color: "bg-blue-50 text-blue-700" },
  adjust:   { icon: "⚖️", label: "ปรับ stock", color: "bg-amber-50 text-amber-700" },
};
export type MoveType = "in" | "out" | "transfer" | "adjust";

// โซนคลัง — อีโมจิ + ลำดับ ตามประเภท (kind) สำหรับแท็บกรองคลัง
export const KIND_EMOJI: Record<string, string> = { raw: "🟠", wip: "🔵", fg: "🟢", scrap: "🔴", sales: "🏬", general: "📦" };
export const KIND_ORDER: Record<string, number> = { raw: 1, wip: 2, fg: 3, scrap: 4, sales: 5, general: 6 };
export type WhTab = { id: string; code: string; name: string; kind: string };
// ชื่อโซน + สีแถบ (แถบโซนในภาพรวม)
export const KIND_LABEL: Record<string, string> = { raw: "วัตถุดิบ", wip: "ระหว่างผลิต", fg: "สินค้าสำเร็จ", scrap: "ของเสีย", sales: "คลังขาย", general: "ทั่วไป" };
export const KIND_BAR: Record<string, string> = { raw: "bg-amber-500", wip: "bg-blue-500", fg: "bg-emerald-500", scrap: "bg-red-500", sales: "bg-violet-500", general: "bg-slate-400" };

export type RefWorker = { assignee_name: string | null; stage: string | null; qty: number };
export type RefDetail = { kind: string; mo_no?: string | null; workers?: RefWorker[]; wo?: Record<string, unknown> | null; gr?: Record<string, unknown> | null };

/** เป้าหมายของป๊อป "ตั้งจุดสั่งซื้อ" — มาจากแท็บจุดสั่งซื้อ หรือจากแถวยอดคงเหลือ */
export type MinTarget = ReorderItem | { product_id: string; sku: string | null; name: string; min_stock: number; reorder_qty: number };

export const fmtQty   = (n: number) => Number(n).toLocaleString("th-TH");
export const COST_COLS = new Set(["unit_cost", "total_cost", "avg_cost", "total_value"]);   // คอลัมน์ที่ต้องมีสิทธิ์ดูราคาทุน
export const fmtMoney = (n: number) => "฿" + Number(n).toLocaleString("th-TH", { minimumFractionDigits: 2 });
export const MOVES_PAGE = 500;   // โหลดประวัติทีละ 500 (เพดาน API)
/** "3 วันก่อน" / "วันนี้" — ใช้ในป้ายเตือนการไหลอัตโนมัติ */
export const agoText = (iso: string | null) => {
  if (!iso) return "ยังไม่เคย";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? "วันนี้" : `${d} วันก่อน`;
};

/** รายการที่เป็น "รายการกลับ" ของรายการไหนบ้าง (id ของรายการเดิม) */
export const reversedIdsOf = (moves: StockMovement[]) =>
  new Set(moves.filter((m) => m.reference_type === "reversal" && m.reference_id).map((m) => m.reference_id as string));

/** กลับได้เฉพาะรายการที่ลงมือเอง (ไม่มีเอกสารอ้างอิง) · ไม่ใช่ปรับยอด · ยังไม่เคยถูกกลับ */
export const canReverseMove = (m: StockMovement, canCreate: boolean, reversedIds: Set<string>) =>
  canCreate && !m.reference_type && m.movement_type !== "adjust" && !reversedIds.has(m.id);
