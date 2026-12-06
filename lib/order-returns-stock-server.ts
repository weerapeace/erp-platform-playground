/**
 * รับเข้าสต๊อกจริง จากใบงานคืน (สเปก 6 ธ.ค. ข้อ E1 · เจ้าของเลือก "ปุ่มแยก ทดลอง 1 ชิ้นก่อน")
 *
 * - เอาชิ้น "ครบ สภาพดี" (ok) ที่ติ๊กไว้ในใบงานคืน → คืนเข้าคลังออนไลน์ WH-ONLINE ผ่านของกลาง postOnlineReturnIn
 *   (reference เดียวกับตัวตั้งเวลา = ไม่คืนซ้ำ ถ้าวันหลังเปิดคืนอัตโนมัติ)
 * - ย้อนกลับ = ลงรายการ "ออก" เท่าจำนวนที่เคยเข้า (reference เดิม) — ประวัติสต๊อกยังเห็นทั้งสองรายการ
 * - เคยรับเข้าแล้วย้อนไป = กดซ้ำไม่ได้ (กันนับซ้ำ) → ปรับยอดที่หน้าคลังแทน
 * ไม่แตะ platform_orders · จด stock_received_at ในใบงานคืนให้เห็นในรายการ
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { postOnlineReturnIn } from "@/lib/online-stock-ledger-server";
import { REF_RETURN } from "@/lib/online-stock-ledger";
import { ONLINE_WAREHOUSE_CODE, loadStockMappings } from "@/lib/online-stock-server";
import type { ReturnLine } from "@/lib/order-returns";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Mv = { movement_type: string; product_id: string; qty: number | string };

async function movesOf(admin: Admin, caseId: string): Promise<Mv[]> {
  const { data } = await admin.from("erp_playground_stock_movements").select("movement_type, product_id, qty").eq("reference_type", REF_RETURN).eq("reference_id", caseId);
  return (data ?? []) as Mv[];
}
/** สถานะสต๊อกของใบงานคืน: none = ยังไม่เคยเข้า · in = อยู่ในสต๊อกแล้ว · undone = เคยเข้าแล้วย้อน */
export async function returnStockState(admin: Admin, caseId: string): Promise<"none" | "in" | "undone"> {
  const mv = await movesOf(admin, caseId);
  if (!mv.length) return "none";
  const net = mv.reduce((a, m) => a + (m.movement_type === "in" ? 1 : m.movement_type === "out" ? -1 : 0) * (Number(m.qty) || 0), 0);
  return net > 0 ? "in" : "undone";
}

/** ชิ้นดีในใบงานคืน → [{sku_id, qty}] (หา SKU จากรหัสถ้ารายการไม่มี sku_id) */
export async function goodLinesOf(admin: Admin, lines: ReturnLine[]): Promise<{ lines: { sku_id: string; qty: number }[]; unknown: string[] }> {
  const good = lines.filter((l) => l.ok > 0);
  const codes = [...new Set(good.filter((l) => !l.sku_id && l.sku_code).map((l) => l.sku_code!))];
  const map = new Map<string, string>();
  if (codes.length) {
    for (const m of (await loadStockMappings(admin)).values()) if (m.sku_id && m.is_active !== false && codes.includes(m.marketplace_sku) && !map.has(m.marketplace_sku)) map.set(m.marketplace_sku, m.sku_id);
    const { data } = await admin.from("skus_v2").select("id, code").in("code", codes);
    for (const s of (data ?? []) as { id: string; code: string }[]) if (!map.has(s.code)) map.set(s.code, s.id);
  }
  const out: { sku_id: string; qty: number }[] = []; const unknown: string[] = [];
  for (const l of good) {
    const id = l.sku_id ?? (l.sku_code ? map.get(l.sku_code) : undefined);
    if (id) out.push({ sku_id: id, qty: l.ok }); else unknown.push(l.sku_code ?? l.name ?? "ไม่มีรหัส");
  }
  return { lines: out, unknown };
}

export async function stockInReturn(admin: Admin, caseId: string, lines: ReturnLine[], actor: string, orderNo: string | null): Promise<{ posted: number; error: string | null }> {
  const state = await returnStockState(admin, caseId);
  if (state === "in") return { posted: 0, error: "ใบนี้รับเข้าสต๊อกแล้ว" };
  if (state === "undone") return { posted: 0, error: "ใบนี้เคยรับเข้าแล้วถูกย้อน — ถ้าจะเพิ่มอีก ให้ปรับยอดที่หน้าคลัง (กันนับซ้ำ)" };
  const g = await goodLinesOf(admin, lines);
  if (g.unknown.length) return { posted: 0, error: `หา SKU ไม่เจอ: ${g.unknown.join(", ")} — ผูกรหัสสินค้าก่อน` };
  if (!g.lines.length) return { posted: 0, error: "ไม่มีชิ้นสภาพดีให้รับเข้า" };
  return postOnlineReturnIn(admin, caseId, g.lines, actor, orderNo);
}

/** ย้อนรับเข้า: ลงรายการออกเท่าที่เคยเข้า (reference เดิม) */
export async function stockOutReturn(admin: Admin, caseId: string, actor: string, orderNo: string | null): Promise<{ posted: number; error: string | null }> {
  if ((await returnStockState(admin, caseId)) !== "in") return { posted: 0, error: "ใบนี้ไม่ได้อยู่ในสต๊อก" };
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const whId = (wh as { id?: string } | null)?.id;
  if (!whId) return { posted: 0, error: "ไม่พบคลัง WH-ONLINE" };
  let posted = 0;
  for (const m of (await movesOf(admin, caseId)).filter((x) => x.movement_type === "in")) {
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "out", p_product_id: m.product_id, p_to_warehouse_id: null, p_from_warehouse_id: whId, p_qty: Number(m.qty) || 0, p_unit_cost: 0, p_reference_type: REF_RETURN, p_reference_id: caseId, p_reference_label: `ย้อนรับคืนออนไลน์ ${orderNo ?? ""}`.trim(), p_actor: actor });
    if (error) return { posted, error: error.message };
    posted++;
  }
  return { posted, error: null };
}
