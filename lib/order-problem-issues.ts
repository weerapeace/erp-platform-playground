/**
 * เรื่องปัญหาจากลูกค้า → "ปัญหาของสินค้า" ตัวเดิม (parent_sku_issues · ผูกที่ Parent SKU) — server เท่านั้น
 * เจ้าของสั่ง 2026-11-30: "เรามีปัญหาของสินค้าที่ BOM อยู่แล้ว ไปเพิ่มตรงนั้น" + ข้อเสนอ 9 (ติ๊กเอง) + 12 (ป้าย "จากลูกค้า ×n" + ลิงก์กลับ · ไม่จดซ้ำ)
 * ฝ่ายผลิตเห็นที่เดิมทุกจุด: หน้า Parent SKU แท็บผลิต (ข้าง BOM) · ป๊อปใบสั่งผลิต · ป๊อป QC · ใบสั่งงานพิมพ์ "ข้อควรระวัง"
 *
 * กติกา (syncCaseProductIssues — เรียกทุกครั้งที่บันทึก/ย้อน/ลบ/กู้คืนเรื่อง):
 *   • จดเฉพาะเรื่อง "สินค้ามีปัญหา" ที่ติ๊ก "จดเป็นปัญหาของสินค้า" + มีรหัสสินค้า + มีข้อความ (lib/order-problems wantedProductIssues)
 *   • ข้อความเดียวกัน ขอบเขตเดียวกัน (ทุกสี / เฉพาะสีนี้) มีอยู่แล้ว = ไม่เพิ่มแถว แค่ผูกเลขเรื่องเพิ่มใน case_ids (นับครั้ง)
 *   • เลิกติ๊ก / เปลี่ยนข้อความ / ลบเรื่อง = ถอนเลขเรื่องออก · แถวที่จดจากลูกค้าล้วน (source customer) ไม่เหลือเรื่อง = ปิดแถว (is_active false)
 *   • แถว QC / จดเอง ไม่ถูกปิดโดยระบบนี้ (แค่ถอนเลขเรื่อง)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { wantedProductIssues, type ProblemItem } from "@/lib/order-problems";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };

export const CUSTOMER_ISSUE_SOURCE = "customer";
const ENTITY = "parent_sku_issue";
const str = (v: unknown) => String(v ?? "").trim();
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
const likeExact = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/** จด/ถอน ปัญหาของสินค้าให้ตรงกับเรื่องนี้ · items = null (เรื่องถูกลบ) = ถอนทั้งหมด · คืนจำนวนที่ผูก/ถอน */
export async function syncCaseProductIssues(admin: Admin, caseId: string, type: string | null, items: ProblemItem[] | null, actor: Actor): Promise<{ linked: number; unlinked: number }> {
  const wanted = items ? wantedProductIssues(type, items) : [];
  const { data: cur } = await admin.from("parent_sku_issues").select("id, parent_sku_id, problem_text, sku, source, case_ids, is_active")
    .filter("case_ids", "cs", JSON.stringify([caseId]));
  const linked = (cur ?? []) as Rec[];

  const codes = [...new Set(wanted.map((w) => w.sku_code))];
  const parentOf = new Map<string, string>();
  if (codes.length) {
    const { data: sk } = await admin.from("skus_v2").select("code, parent_sku_id").in("code", codes);
    for (const r of (sk ?? []) as Rec[]) if (r.parent_sku_id) parentOf.set(str(r.code), str(r.parent_sku_id));
  }

  const keep = new Set<string>();
  let added = 0;
  for (const w of wanted) {
    const parent = parentOf.get(w.sku_code);
    if (!parent) continue;   // รหัสนี้ยังไม่ผูก Parent SKU → จดไม่ได้ (บอกในฟอร์มแล้ว)
    const scopeSku = w.scope === "sku" ? w.sku_code : null;
    const same = (r: Rec) => str(r.parent_sku_id) === parent && (str(r.sku) || null) === scopeSku && str(r.problem_text).toLowerCase() === w.text.toLowerCase();
    const mine = linked.find((r) => r.is_active === true && same(r));
    if (mine) { keep.add(str(mine.id)); continue; }

    // มีแถวเดิม (ข้อความ + ขอบเขตเดียวกัน) → ผูกเลขเรื่องเพิ่ม · ไม่มี → จดใหม่ source customer
    const q = admin.from("parent_sku_issues").select("id, case_ids").eq("parent_sku_id", parent).eq("is_active", true).ilike("problem_text", likeExact(w.text));
    const { data: dup } = await (scopeSku ? q.eq("sku", scopeSku) : q.is("sku", null)).limit(1).maybeSingle();
    if (dup) {
      const d = dup as Rec;
      const next = [...new Set([...ids(d.case_ids), caseId])];
      await admin.from("parent_sku_issues").update({ case_ids: next }).eq("id", str(d.id));
      keep.add(str(d.id)); added++;
      await writeAudit(admin, { action: "link_case", entityType: ENTITY, entityId: str(d.id), actorId: actor.id, actorName: actor.name, metadata: { problem_case_id: caseId, changes: [{ field: "case_ids", old: ids(d.case_ids).length, new: next.length, label: "เรื่องจากลูกค้า (ครั้ง)" }] } });
      continue;
    }
    const { data: ins, error } = await admin.from("parent_sku_issues").insert({
      parent_sku_id: parent, problem_text: w.text, source: CUSTOMER_ISSUE_SOURCE, sku: scopeSku, case_ids: [caseId],
      created_by: actor.id, created_by_name: actor.name,
    }).select("id").single();
    if (error) { console.error("[problem issues] insert", error.message); continue; }
    const nid = str((ins as Rec).id);
    keep.add(nid); added++;
    await writeAudit(admin, { action: "create", entityType: ENTITY, entityId: nid, actorId: actor.id, actorName: actor.name, metadata: { parent_sku_id: parent, problem_text: w.text, source: CUSTOMER_ISSUE_SOURCE, sku: scopeSku, problem_case_id: caseId, changes: [{ field: "problem_text", old: null, new: w.text, label: "ปัญหาของสินค้า (จากลูกค้า)" }] } });
  }

  let removed = 0;
  for (const r of linked) {
    const id = str(r.id);
    if (keep.has(id)) continue;
    const next = ids(r.case_ids).filter((x) => x !== caseId);
    const close = r.source === CUSTOMER_ISSUE_SOURCE && next.length === 0 && r.is_active === true;
    await admin.from("parent_sku_issues").update({ case_ids: next, ...(close ? { is_active: false } : {}) }).eq("id", id);
    removed++;
    await writeAudit(admin, { action: close ? "delete" : "unlink_case", entityType: ENTITY, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { problem_case_id: caseId, changes: [{ field: close ? "is_active" : "case_ids", old: close ? true : ids(r.case_ids).length, new: close ? false : next.length, label: close ? "ถอนปัญหาที่จดจากลูกค้า" : "เรื่องจากลูกค้า (ครั้ง)" }] } });
  }
  return { linked: added, unlinked: removed };
}
