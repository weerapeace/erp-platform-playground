/**
 * รอบส่งใบสั่งขาย — ฝั่งเซิร์ฟเวอร์ (อ่าน/จัดเลขรอบ/ซิงก์กำหนดส่ง/ย้ายรอบตามบรรทัดใหม่)
 *   กติกา = lib/so-delivery-rounds.ts · API = app/api/so-orders/[id]/rounds
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { nearestDue, type OrderLine, type Round, type PayStatus } from "@/lib/so-delivery-rounds";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

/** รอบที่ยังไม่ลบของใบ (เรียงเลขรอบ) + รายการในรอบ */
export async function loadRounds(admin: Admin, orderId: string, opts: { includeDeleted?: boolean } = {}): Promise<(Round & { is_active: boolean })[]> {
  let q = admin.from("so_delivery_rounds").select("*").eq("order_id", orderId).order("round_no");
  if (!opts.includeDeleted) q = q.eq("is_active", true);
  const { data: rs, error } = await q;
  if (error) throw new Error(error.message);
  const rounds = (rs ?? []) as Row[];
  const ids = rounds.map((r) => String(r.id));
  const linesBy = new Map<string, { so_line_id: string; qty: number }[]>();
  if (ids.length) {
    const { data: ls } = await admin.from("so_delivery_round_lines").select("round_id, so_line_id, qty").in("round_id", ids);
    for (const l of (ls ?? []) as Row[]) {
      const k = String(l.round_id);
      linesBy.set(k, [...(linesBy.get(k) ?? []), { so_line_id: String(l.so_line_id), qty: Number(l.qty) || 0 }]);
    }
  }
  return rounds.map((r) => ({
    id: String(r.id), round_no: Number(r.round_no) || 0, due_date: (r.due_date as string) ?? null, note: (r.note as string) ?? null,
    shipped: !!r.shipped, shipped_at: (r.shipped_at as string) ?? null, invoice_so_id: (r.invoice_so_id as string) ?? null,
    status_override: (r.status_override as Round["status_override"]) ?? null, payment_status: ((r.payment_status as PayStatus) ?? "unbilled"),
    is_active: r.is_active !== false, lines: linesBy.get(String(r.id)) ?? [],
  }));
}

export async function loadOrderLines(admin: Admin, orderId: string): Promise<OrderLine[]> {
  const { data } = await admin.from("so_order_lines").select("id, sku, product_name, qty, unit_price, discount_type, discount_value").eq("order_id", orderId).order("line_no");
  return ((data ?? []) as Row[]).map((l) => ({ id: String(l.id), sku: (l.sku as string) ?? null, product_name: String(l.product_name ?? ""),
    qty: Number(l.qty) || 0, unit_price: Number(l.unit_price) || 0, discount_type: (l.discount_type as string) ?? null, discount_value: Number(l.discount_value) || 0 }));
}

/** เลขรอบใหม่เรียง 1..n ตามวันนัด (รอบส่งแล้วคงลำดับไว้ก่อน) — หลังเพิ่ม/ลบ/แบ่ง */
export async function renumberRounds(admin: Admin, orderId: string) {
  const rounds = await loadRounds(admin, orderId);
  const sorted = [...rounds].sort((a, b) => Number(b.shipped) - Number(a.shipped) || (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || a.round_no - b.round_no);
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].round_no !== i + 1) await admin.from("so_delivery_rounds").update({ round_no: i + 1 }).eq("id", sorted[i].id);
  }
}

/** ข้อเสนอ 4: กำหนดส่งใบ = รอบที่ยังไม่ส่งที่ใกล้สุด (ไม่มีรอบค้าง = ไม่แตะ) → คืนค่าเดิม/ใหม่ (ไว้ลงประวัติ) */
export async function syncOrderDueFromRounds(admin: Admin, orderId: string): Promise<{ from: string | null; to: string } | null> {
  const rounds = await loadRounds(admin, orderId);
  const due = nearestDue(rounds);
  if (!due) return null;
  const { data } = await admin.from("so_orders").select("due_date").eq("id", orderId).maybeSingle();
  const cur = ((data as Row | null)?.due_date as string | null) ?? null;
  if (cur && String(cur).slice(0, 10) === due) return null;
  await admin.from("so_orders").update({ due_date: due, updated_at: new Date().toISOString() }).eq("id", orderId);
  return { from: cur ? String(cur).slice(0, 10) : null, to: due };
}

/**
 * บันทึกใบสั่งขายเขียนบรรทัดใหม่ทั้งชุด (id เปลี่ยน) → ย้ายรายการในรอบไปบรรทัดใหม่ตาม prev_id
 *   บรรทัดที่ถูกลบออกจากใบ → เอาออกจากรอบด้วย · ถ้าจำนวนสั่งลดลงจนรอบเกิน → ตัดจากรอบที่ยังไม่ส่งท้ายสุดก่อน
 */
export async function remapRoundLines(admin: Admin, orderId: string, prevToNew: Map<string, string>, newQty: Map<string, number>) {
  const rounds = await loadRounds(admin, orderId, { includeDeleted: true });
  const ids = rounds.map((r) => r.id);
  if (!ids.length) return;
  const { data } = await admin.from("so_delivery_round_lines").select("id, round_id, so_line_id, qty").in("round_id", ids);
  const rows = (data ?? []) as Row[];
  const shippedRound = new Set(rounds.filter((r) => r.shipped).map((r) => r.id));
  const order = new Map(rounds.map((r) => [r.id, r.round_no]));
  const used = new Map<string, number>();
  // รอบที่ส่งแล้วได้ก่อน แล้วตามเลขรอบ — เกินเมื่อไหร่ตัดรอบท้าย
  rows.sort((a, b) => Number(shippedRound.has(String(b.round_id))) - Number(shippedRound.has(String(a.round_id))) || (order.get(String(a.round_id)) ?? 0) - (order.get(String(b.round_id)) ?? 0));
  for (const r of rows) {
    const nid = prevToNew.get(String(r.so_line_id));
    if (!nid) { await admin.from("so_delivery_round_lines").delete().eq("id", r.id); continue; }
    const cap = newQty.get(nid) ?? 0, u = used.get(nid) ?? 0;
    const q = Math.min(Number(r.qty) || 0, Math.max(0, cap - u));
    used.set(nid, u + q);
    if (q <= 0) await admin.from("so_delivery_round_lines").delete().eq("id", r.id);
    else await admin.from("so_delivery_round_lines").update({ so_line_id: nid, qty: q }).eq("id", r.id);
  }
}
