/**
 * /api/order-ops/problems/line-inbox — กล่อง "เรื่องจากไลน์" ของแท็บปัญหา (หน้า /order-ops/returns?tab=problems)
 *
 * GET  ?tab=pending|rejected|converted → { items, counts }   ร่างที่บอทรับจากกลุ่มไลน์ "แจ้งปัญหาออเดอร์" (slot problem_intake)
 * GET  ?count=1                        → { pending, group_ready }
 * GET  ?setup=1                        → (แอดมิน) กลุ่มไลน์ที่บอทอยู่ ให้กด "ใช้กลุ่มนี้" (บันทึกผ่าน /api/admin/line-console)
 * PATCH { id, action: reject|restore, reason? }
 * PATCH { id, action: merge, target_inbox_id | target_case_id }   "รวมกับเรื่อง…" (ร่างอื่นที่รอ / เรื่องที่เปิดแล้ว)
 * PATCH { id, action: undo_attach, case_id, before }              ย้อนการรวมเข้าเรื่องที่เปิดแล้ว
 * GET  ?id=<ร่าง>                     → ร่างเดียว (ปุ่ม "เปิดเรื่องเลย" บนการ์ดบอท)
 * GET  ?bot=1                          → (แอดมิน) ค่าตั้งบอท + ประวัติ 10 รุ่น · POST { action: "bot", settings } บันทึก (ค่าเดิมเข้าประวัติ)
 *
 * เปิดเรื่องจากร่าง = POST /api/order-ops/problems {action:"save", line_inbox_id} (สร้างเรื่อง + ผูกร่าง ในคำขอเดียว)
 * สิทธิ์: ดู = order_ops.view · จัดการ = order_ops.edit · ตั้งกลุ่ม = admin.users
 * ของกลาง: lib/order-problem-line · lib/line-intake (loadLineGroupSetup) · writeAudit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { whoAmI } from "@/lib/order-ops-server";
import { loadLineGroupSetup } from "@/lib/line-intake";
import {
  PROBLEM_INTAKE_SLOT, attachProblemInboxToCase, countProblemInbox, getProblemInboxItem, listProblemInbox, loadProblemBot, mergeProblemInboxInto, rejectProblemInbox,
  restoreProblemInbox, saveProblemBot, undoAttachProblemInbox, type ProblemInboxTab,
} from "@/lib/order-problem-line";

export const dynamic = "force-dynamic";

const str = (v: unknown) => String(v ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS: ProblemInboxTab[] = ["pending", "rejected", "converted"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  if (sp.has("setup")) {
    const deniedAdmin = await guardApi(request, "admin.users"); if (deniedAdmin) return deniedAdmin;
    return NextResponse.json({ ...(await loadLineGroupSetup(admin, PROBLEM_INTAKE_SLOT, "any")), error: null });
  }
  if (sp.has("bot")) {
    const deniedAdmin = await guardApi(request, "admin.users"); if (deniedAdmin) return deniedAdmin;
    return NextResponse.json({ ...(await loadProblemBot(admin)), error: null });
  }
  const denied = await guardApi(request, "order_ops.view"); if (denied) return denied;
  try {
    if (sp.has("id")) {
      const id = str(sp.get("id"));
      const item = UUID.test(id) ? await getProblemInboxItem(admin, id) : null;
      return item ? NextResponse.json({ item, error: null }) : NextResponse.json({ error: "ไม่พบเรื่องนี้ในกล่องจากไลน์" }, { status: 404 });
    }
    if (sp.has("count")) {
      const [pending, cfg] = await Promise.all([
        countProblemInbox(admin),
        admin.from("china_app_settings").select("sval").eq("skey", "line_config").maybeSingle(),
      ]);
      const groups = ((cfg.data as { sval?: { groups?: Record<string, string> } } | null)?.sval?.groups) ?? {};
      return NextResponse.json({ pending, group_ready: !!str(groups[PROBLEM_INTAKE_SLOT]), error: null });
    }
    const tab = (TABS as string[]).includes(str(sp.get("tab"))) ? (str(sp.get("tab")) as ProblemInboxTab) : "pending";
    return NextResponse.json({ ...(await listProblemInbox(admin, tab)), error: null });
  } catch (e) {
    console.error("[problems/line-inbox GET]", e);
    return NextResponse.json({ items: [], error: "โหลดกล่องเรื่องจากไลน์ไม่สำเร็จ" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "order_ops.edit"); if (denied) return denied;
  let body: { id?: string; action?: string; reason?: string; target_inbox_id?: string; target_case_id?: string; case_id?: string; before?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const id = str(body.id);
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const who = await whoAmI(request, admin);

  if (body.action === "reject") {
    const ok = await rejectProblemInbox(admin, id, who, str(body.reason) || null);
    return ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: "เรื่องนี้ไม่ได้รอเปิดเรื่องแล้ว" }, { status: 409 });
  }
  if (body.action === "restore") {
    const ok = await restoreProblemInbox(admin, id, who);
    return ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: "กู้คืนไม่ได้ — เรื่องนี้ไม่ได้อยู่ในแท็บไม่ใช่เรื่อง" }, { status: 409 });
  }
  if (body.action === "merge") {
    const toInbox = str(body.target_inbox_id), toCase = str(body.target_case_id);
    if (!!toInbox === !!toCase || !UUID.test(toInbox || toCase)) return NextResponse.json({ error: "เลือกเรื่องที่จะรวมก่อน" }, { status: 400 });
    const r = toInbox ? await mergeProblemInboxInto(admin, id, toInbox, who) : await attachProblemInboxToCase(admin, id, toCase, who);
    return r.ok ? NextResponse.json({ ...r, error: null }) : NextResponse.json({ error: r.error }, { status: 409 });
  }
  if (body.action === "undo_attach") {
    const caseId = str(body.case_id);
    if (!UUID.test(caseId) || !body.before || typeof body.before !== "object") return NextResponse.json({ error: "ไม่มีข้อมูลเดิมให้ย้อน" }, { status: 400 });
    const ok = await undoAttachProblemInbox(admin, id, caseId, body.before, who);
    return ok ? NextResponse.json({ ok: true, error: null }) : NextResponse.json({ error: "ย้อนไม่ได้ — มีคนจัดการเรื่องนี้ต่อไปแล้ว" }, { status: 409 });
  }
  return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
}

/** ตั้งค่าบอทตอบในกลุ่ม (แอดมิน) — ค่าเดิมเก็บเข้าประวัติ · ย้อนกลับ = ส่งค่าเดิม (before) มาบันทึกอีกครั้ง */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  let body: { action?: string; settings?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (body.action !== "bot" || !body.settings || typeof body.settings !== "object") return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  try {
    const r = await saveProblemBot(admin, body.settings, await whoAmI(request, admin));
    return NextResponse.json({ ok: true, ...r, error: null });
  } catch (e) {
    console.error("[problems/line-inbox bot]", e);
    return NextResponse.json({ error: "บันทึกค่าตั้งบอทไม่สำเร็จ ลองใหม่" }, { status: 500 });
  }
}
