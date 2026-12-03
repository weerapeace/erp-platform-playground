/**
 * พอร์ทัลลูกค้า ส่วน "สถานะงาน" — ใบสั่งผลิตไหน "รอวัตถุดิบ" (server เท่านั้น)
 *
 * ไม่คิดกติกาเอง — ถามของกลางชุดเดียวกับหน้าขอซื้อ/บอร์ดจ่ายงาน:
 *   lib/mo-material-status (computeMatStatus + loadMoPurchaseLinks) → lib/mo-material-stage (matStage)
 *   ขั้นของวัตถุดิบ 1 บรรทัด: ต้องซื้อ · ขอซื้อแล้ว · สั่งซื้อแล้ว · รับของแล้ว (บางส่วน) = "ยังรอของ"
 *                           มีของแล้ว · ปิดงาน = "ของพร้อม"
 * รอวัตถุดิบ = ใบยังไม่จ่ายงาน + แอดมินไม่ได้ข้ามขั้นซื้อของ + มีวัตถุดิบอย่างน้อย 1 บรรทัดที่ยังรอของ
 *   (จ่ายงานแล้ว = ของไปอยู่กับช่างแล้ว → ไม่ใช่รอวัตถุดิบ · ตรงกับ matStage ที่ปิดงานให้เมื่อจ่ายงาน)
 * eta = วันที่ของจะเข้าครบ (วันช้าสุดของใบสั่งซื้อที่ยังค้างรับ) — ส่งเฉพาะเมื่อทุกบรรทัดที่รอ "สั่งซื้อแล้ว" และทุกใบใส่วันไว้
 * ส่งออกแค่ waiting/eta — ไม่มีชื่อร้านที่ซื้อ/เลขใบสั่งซื้อ/ราคา (ลูกค้าไม่ควรเห็น)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { computeMatStatus, linkKey, loadMoPurchaseLinks } from "@/lib/mo-material-status";
import { matStage, type MatStage } from "@/lib/mo-material-stage";
import { parseSkipped } from "@/lib/mo-skip";

export type MoMaterialWait = { waiting: boolean; eta: string | null };
type Row = Record<string, unknown>;

/** ขั้นวัตถุดิบที่นับว่า "ยังรอของ" */
export const WAITING_MAT_STAGES: MatStage[] = ["buy", "requested", "ordered", "receiving"];

/** สรุปของ 1 ใบจากขั้นวัตถุดิบทุกบรรทัด (pure — เทสต์ได้) */
export function summarizeMoWait(lines: { stage: MatStage; etas: (string | null)[] }[]): MoMaterialWait {
  const open = lines.filter((l) => WAITING_MAT_STAGES.includes(l.stage));
  if (open.length === 0) return { waiting: false, eta: null };
  const allOrdered = open.every((l) => l.stage === "ordered" || l.stage === "receiving");
  const etas = open.flatMap((l) => l.etas);
  const known = allOrdered && etas.length > 0 && etas.every(Boolean);
  return { waiting: true, eta: known ? (etas as string[]).map((d) => d.slice(0, 10)).sort().pop() ?? null : null };
}

/**
 * mos = ใบสั่งผลิตของร้าน (mo_no, qty, skipped_stages) · dispatched = mo_no ที่จ่ายงานแล้ว (lib/mo-dispatch)
 * → mo_no → { waiting, eta } (เฉพาะใบที่มีรายการวัตถุดิบ)
 */
export async function loadMoMaterialWait(admin: SupabaseClient, mos: Row[], dispatched: Set<string>): Promise<Map<string, MoMaterialWait>> {
  const out = new Map<string, MoMaterialWait>();
  // ใบที่ต้องถาม = ยังไม่จ่ายงาน + ไม่ข้ามขั้นซื้อของ + ยังไม่ปิด/ยกเลิก
  const ask = mos.filter((m) => {
    const st = String(m.status ?? "");
    return !dispatched.has(String(m.mo_no)) && !parseSkipped(m.skipped_stages).buy && st !== "done" && st !== "closed" && st !== "cancelled";
  });
  const moNos = [...new Set(ask.map((m) => String(m.mo_no ?? "")).filter(Boolean))];
  if (moNos.length === 0) return out;
  const qtyByMo = new Map(ask.map((m) => [String(m.mo_no), Number(m.qty) || 0]));

  const sums: Row[] = [];
  for (let i = 0; i < moNos.length; i += 200) {
    const part = moNos.slice(i, i + 200);
    sums.push(...await fetchAllPages<Row>((from, to) => admin.from("mo_material_summary")
      .select("id, mo_no, component_sku, qty_per, on_hand_qty, to_purchase_qty, is_ready")
      .in("mo_no", part).eq("is_active", true)
      .order("mo_no", { ascending: true }).order("id", { ascending: true }).range(from, to)));
  }
  const links = await loadMoPurchaseLinks(admin, moNos);

  const perMo = new Map<string, { stage: MatStage; etas: (string | null)[] }[]>();
  for (const s of sums) {
    const moNo = String(s.mo_no);
    const code = (s.component_sku as string) ?? null;
    const ls = code ? links.get(linkKey(moNo, code)) ?? [] : [];
    const { status } = computeMatStatus(s, qtyByMo.get(moNo) ?? 0, ls);
    const stage = matStage({ status, links: ls });
    const etas = ls.filter((l) => l.po_id && !l.line_closed).map((l) => l.expected_date ?? null);
    (perMo.get(moNo) ?? perMo.set(moNo, []).get(moNo)!).push({ stage, etas });
  }
  for (const [moNo, lines] of perMo) out.set(moNo, summarizeMoWait(lines));
  return out;
}
