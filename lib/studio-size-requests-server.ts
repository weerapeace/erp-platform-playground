/** 📐 คำขอขนาดเพิ่มของเทมเพลต — ฝั่งเซิร์ฟเวอร์ (อ่านรายการ · ปิดคำขอ + แจ้งคนขอเมื่อเปิดใช้) */
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAuditFor } from "@/lib/audit";
import { notify } from "@/lib/creative-tasks-server";
import { isMissingTable } from "@/lib/sticker-server";
import { userNames } from "@/lib/studio-psd-templates-server";
import { SIZE_READY_EVENT, SIZE_REQ_TABLE, askLabel, type SizeRequest } from "@/lib/studio-size-requests";

type Row = { id: string; template_code: string; size_key: string; requested_by: string | null; created_at: string };

/** ready=false = ตารางยังไม่ถูกสร้าง → หน้าเว็บเก็บคำขอไว้ในเครื่องแทน */
export async function loadSizeRequests(admin: SupabaseClient, uid: string | null): Promise<{ ready: boolean; rows: SizeRequest[] }> {
  const { data, error } = await admin.from(SIZE_REQ_TABLE).select("id, template_code, size_key, requested_by, created_at").eq("status", "open").order("created_at").limit(500);
  if (isMissingTable(error)) return { ready: false, rows: [] };
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[], names = await userNames(admin, [...new Set(rows.map((r) => r.requested_by).filter((x): x is string => !!x))]);
  return { ready: true, rows: rows.map((r) => ({ id: r.id, template_code: r.template_code, size_key: r.size_key, mine: !!uid && r.requested_by === uid, by_name: names.get(r.requested_by ?? "") || null, created_at: r.created_at })) };
}

/** เปิดใช้เทมเพลตแล้ว → ปิดคำขอขนาดที่มีในรุ่นนี้ + กระดิ่งหาคนขอ · ไม่ throw (ห้ามทำให้การเปิดใช้ล้ม) */
export async function finishSizeRequests(request: NextRequest, admin: SupabaseClient, tpl: { id: string; code: string; name: string; sizes: readonly { key: string }[] }, actorId: string | null): Promise<void> {
  try {
    const { data, error } = await admin.from(SIZE_REQ_TABLE).update({ status: "done", done_at: new Date().toISOString(), done_template_id: tpl.id })
      .eq("template_code", tpl.code).eq("status", "open").in("size_key", tpl.sizes.map((s) => s.key)).select("id, template_code, size_key, requested_by, created_at");
    if (error || !data?.length) return;
    const by = new Map<string, string[]>();
    for (const r of data as Row[]) if (r.requested_by && r.requested_by !== actorId) by.set(r.requested_by, [...(by.get(r.requested_by) ?? []), askLabel(r.size_key)]);
    await writeAuditFor(request, admin, { action: "update", entityType: SIZE_REQ_TABLE, entityId: tpl.id, metadata: { code: tpl.code, done: (data as Row[]).map((r) => ({ id: r.id, size_key: r.size_key })) } });
    await Promise.all([...by].map(([userId, sizes]) => notify(admin, {
      userId, eventType: SIZE_READY_EVENT, title: `ขนาดที่ขอไว้พร้อมใช้แล้ว: ${tpl.name}`, body: `ขนาด ${sizes.join(" · ")}`, linkUrl: `/tasks/studio?t=${tpl.id}`, entityId: tpl.id,
    })));
  } catch { /* คำขอไม่กระทบการเปิดใช้ */ }
}

/** เอากลับเป็นร่าง (รวมปุ่มย้อนกลับ) → คำขอที่ปิดไปเพราะรุ่นนี้กลับมารอใหม่ */
export async function reopenSizeRequests(admin: SupabaseClient, templateId: string): Promise<void> {
  try {
    const { data } = await admin.from(SIZE_REQ_TABLE).select("id").eq("done_template_id", templateId).eq("status", "done");
    // ทีละแถว: คนที่กดขอใหม่ไปแล้วจะชนตัวกันซ้ำ แถวอื่นต้องไม่ล้มตาม
    for (const r of (data ?? []) as { id: string }[]) await admin.from(SIZE_REQ_TABLE).update({ status: "open", done_at: null, done_template_id: null }).eq("id", r.id);
  } catch { /* เหมือนข้างบน */ }
}
