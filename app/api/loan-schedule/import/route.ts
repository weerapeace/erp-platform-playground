/**
 * POST /api/loan-schedule/import — บันทึกตารางผ่อนที่นำเข้า (รูป / Excel / วาง) หลังคนตรวจแล้ว
 *
 * body (นำเข้า): { contract_id, rows: [{ due_date, principal_due, interest_due }], source: "image"|"file"|"paste", reason? }
 *   → สร้าง "เวอร์ชันใหม่" ของตารางผ่อน (ของเดิมเก็บเป็นประวัติ superseded ไม่ลบ)
 *   → ใส่งวดทั้งชุด (loan_schedule_set_rows: คิดเงินต้นคงเหลือต่อเนื่อง + ตัดยอดใบจ่ายเดิมเข้างวดใหม่ให้เอง)
 *   → หน้ากระแสเงินสดนับงวดของเวอร์ชันที่ใช้อยู่ทันที (lib/cashflow-server อ่าน active version)
 * body (ย้อนกลับ): { undo_version_id }
 *   → เวอร์ชันที่นำเข้าเลิกใช้ · เวอร์ชันก่อนหน้ากลับมาใช้ (ถ้ามี) · ตัดยอดใบจ่ายใหม่
 *   ย้อนได้เฉพาะตอนเวอร์ชันนั้นยังเป็นตัวที่ใช้อยู่ และยังไม่ถูกปรับโครงสร้างทับ
 *
 * สิทธิ์: loan_schedules.create · audit: loan_schedule.import / loan_schedule.import_undo
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOURCES = new Set(["image", "file", "paste"]);
const SOURCE_LABEL: Record<string, string> = { image: "รูป", file: "ไฟล์", paste: "วางตาราง" };

type RowIn = Record<string, unknown>;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_schedules.create");
  if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  let body: { contract_id?: string; rows?: RowIn[]; source?: string; reason?: string; undo_version_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();

  // ---------- ย้อนกลับ ----------
  if (body.undo_version_id) {
    const vid = String(body.undo_version_id);
    if (!UUID_RE.test(vid)) return NextResponse.json({ error: "ไม่พบตารางผ่อน" }, { status: 400 });
    const { data: ver } = await admin.from("loan_schedule_versions").select("id, loan_contract_id, version_no, status").eq("id", vid).maybeSingle();
    if (!ver) return NextResponse.json({ error: "ไม่พบตารางผ่อน" }, { status: 404 });
    if (ver.status !== "active") return NextResponse.json({ error: "ตารางนี้ไม่ได้ใช้อยู่แล้ว — ย้อนกลับไม่ได้" }, { status: 409 });
    const { count: rsCount } = await admin.from("loan_restructurings").select("id", { count: "exact", head: true })
      .or(`old_version_id.eq.${vid},new_version_id.eq.${vid}`).eq("is_active", true);
    if ((rsCount ?? 0) > 0) return NextResponse.json({ error: "ตารางนี้ถูกปรับโครงสร้างหนี้ต่อแล้ว — ย้อนที่แผงปรับโครงสร้างแทน" }, { status: 409 });

    const { data: prev } = await admin.from("loan_schedule_versions").select("id, version_no")
      .eq("loan_contract_id", ver.loan_contract_id).eq("status", "superseded").lt("version_no", ver.version_no)
      .order("version_no", { ascending: false }).limit(1).maybeSingle();

    const e1 = (await admin.from("loan_schedule_versions").update({ status: "superseded" }).eq("id", vid)).error;
    const e2 = prev ? (await admin.from("loan_schedule_versions").update({ status: "active" }).eq("id", prev.id)).error : null;
    if (e1 || e2) return NextResponse.json({ error: "ย้อนกลับไม่สำเร็จ: " + (e1 ?? e2)!.message }, { status: 500 });
    const { error: re } = await admin.rpc("loan_contract_reallocate", { p_id: ver.loan_contract_id });
    if (re) console.error("[loan-schedule/import undo] reallocate", re.message);

    await writeAudit(admin, {
      action: "loan_schedule.import_undo", entityType: "loan_contracts", entityId: String(ver.loan_contract_id), actorId: user?.id,
      metadata: { changes: auditDiff({ active_version: vid }, { active_version: prev?.id ?? null }), undone_version_no: ver.version_no, restored_version_no: prev?.version_no ?? null },
    });
    return NextResponse.json({ restored_version_id: prev?.id ?? null, error: null });
  }

  // ---------- นำเข้า ----------
  const contract_id = String(body.contract_id ?? "");
  if (!UUID_RE.test(contract_id)) return NextResponse.json({ error: "ไม่พบสัญญาเงินกู้" }, { status: 400 });
  const source = SOURCES.has(String(body.source)) ? String(body.source) : "paste";
  const raw = Array.isArray(body.rows) ? body.rows : [];
  if (raw.length === 0) return NextResponse.json({ error: "ต้องมีอย่างน้อย 1 งวด" }, { status: 400 });
  if (raw.length > 600) return NextResponse.json({ error: "จำนวนงวดต้องไม่เกิน 600 งวด" }, { status: 400 });

  const rows: RowIn[] = [];
  for (const [i, r] of raw.entries()) {
    const d = String(r?.due_date ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return NextResponse.json({ error: `งวดที่ ${i + 1} ยังไม่มีวันครบกำหนด` }, { status: 400 });
    const p = Number(r?.principal_due ?? 0), it = Number(r?.interest_due ?? 0);
    if (!isFinite(p) || !isFinite(it) || p < 0 || it < 0) return NextResponse.json({ error: `งวดที่ ${i + 1} จำนวนเงินไม่ถูกต้อง` }, { status: 400 });
    rows.push({ due_date: d, principal_due: Math.round(p * 100) / 100, interest_due: Math.round(it * 100) / 100 });
  }

  const { data: contract } = await admin.from("loan_contracts").select("id, loan_code, is_active").eq("id", contract_id).maybeSingle();
  if (!contract || contract.is_active === false) return NextResponse.json({ error: "ไม่พบสัญญาเงินกู้" }, { status: 404 });
  const { data: oldVer } = await admin.from("loan_schedule_versions").select("id, version_no, installment_count")
    .eq("loan_contract_id", contract_id).eq("status", "active").order("version_no", { ascending: false }).limit(1).maybeSingle();

  const reason = String(body.reason ?? "").trim() || `นำเข้าตารางผ่อนจาก${SOURCE_LABEL[source]}`;
  const { data: newId, error: gErr } = await admin.rpc("loan_schedule_generate", {
    p_contract_id: contract_id, p_method: "custom", p_start_date: String(rows[0].due_date), p_num: 0, p_reason: reason,
  });
  if (gErr || !newId) return NextResponse.json({ error: "สร้างตารางผ่อนไม่สำเร็จ: " + (gErr?.message ?? "") }, { status: 500 });

  const { data: setRes, error: sErr } = await admin.rpc("loan_schedule_set_rows", { p_version_id: newId, p_rows: rows, p_reason: reason });
  if (sErr) {
    // ใส่งวดไม่ผ่าน → คืนสภาพ: ทิ้งเวอร์ชันเปล่า กลับไปใช้ของเดิม
    await admin.from("loan_schedule_versions").update({ status: "superseded", is_active: false }).eq("id", newId);
    if (oldVer) await admin.from("loan_schedule_versions").update({ status: "active" }).eq("id", oldVer.id);
    return NextResponse.json({ error: "บันทึกงวดไม่สำเร็จ: " + sErr.message }, { status: 500 });
  }

  await writeAudit(admin, {
    action: "loan_schedule.import", entityType: "loan_contracts", entityId: contract_id, actorId: user?.id,
    metadata: {
      changes: auditDiff({ active_version: oldVer?.id ?? null, installment_count: oldVer?.installment_count ?? 0 }, { active_version: String(newId), installment_count: rows.length }),
      source, loan_code: contract.loan_code, result: setRes,
    },
  });
  return NextResponse.json({ version_id: newId, previous_version_id: oldVer?.id ?? null, count: rows.length, error: null });
}
