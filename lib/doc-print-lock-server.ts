/**
 * 🔒 พิมพ์แล้วล็อก — ฝั่งเซิร์ฟเวอร์ (กติกา = lib/doc-print-lock.ts)
 *   docLockStatesOf(admin, type, ids) → Map id → สถานะ (ตารางรายการ: ป้ายพิมพ์ + ตัวกรองยังไม่พิมพ์)
 *   docLockError(admin, type, id)     → ข้อความ ถ้าล็อกอยู่ (API บันทึกเรียกก่อนแก้) · null = แก้ได้
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lockStateOf, lockedMessage, NOT_PRINTED, type DocLockState, type LockDocType, type LockEvent, type PrintInfo } from "@/lib/doc-print-lock";

const CHUNK = 200;

export async function docLockStatesOf(admin: SupabaseClient, docType: LockDocType, ids: string[]): Promise<Map<string, DocLockState>> {
  const out = new Map<string, DocLockState>();
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return out;
  const prints = new Map<string, PrintInfo>();
  const events = new Map<string, LockEvent>();
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK);
    const [p, e] = await Promise.all([
      admin.from("print_logs").select("doc_id, printed_at, printed_by_name").eq("doc_type", docType).in("doc_id", part).order("printed_at", { ascending: false }).limit(5000),
      admin.from("doc_print_unlocks").select("doc_id, action, reason, actor_name, created_at").eq("doc_type", docType).in("doc_id", part).order("created_at", { ascending: false }).limit(5000),
    ]);
    if (p.error) throw new Error(p.error.message);
    if (e.error) throw new Error(e.error.message);
    for (const r of (p.data ?? []) as { doc_id: string; printed_at: string; printed_by_name: string | null }[]) {
      const cur = prints.get(r.doc_id);
      if (cur) cur.n += 1; else prints.set(r.doc_id, { n: 1, last: r.printed_at, lastBy: r.printed_by_name });
    }
    for (const r of (e.data ?? []) as { doc_id: string; action: "unlock" | "relock"; reason: string | null; actor_name: string | null; created_at: string }[]) {
      if (!events.has(r.doc_id)) events.set(r.doc_id, { action: r.action, at: r.created_at, by: r.actor_name, reason: r.reason });
    }
  }
  for (const id of uniq) out.set(id, lockStateOf(prints.get(id), events.get(id)));
  return out;
}

export async function docLockState(admin: SupabaseClient, docType: LockDocType, id: string): Promise<DocLockState> {
  return (await docLockStatesOf(admin, docType, [id])).get(id) ?? NOT_PRINTED;
}

/** ล็อกอยู่ = ข้อความภาษาคน (ส่งกลับ 423) · แก้ได้ = null · อ่านสถานะไม่ได้ = ไม่บล็อก (ไม่ให้ระบบล็อกพังทำงานขายหยุด) */
export async function docLockError(admin: SupabaseClient, docType: LockDocType, id: string): Promise<string | null> {
  try {
    const s = await docLockState(admin, docType, id);
    return s.locked ? lockedMessage(docType, s) : null;
  } catch (e) {
    console.error("[doc-print-lock]", docType, id, e instanceof Error ? e.message : e);
    return null;
  }
}
