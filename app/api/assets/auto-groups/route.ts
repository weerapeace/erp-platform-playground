/**
 * GET  /api/assets/auto-groups?source=upload
 *        → อัลบั้มอัตโนมัติ { folder: กลุ่มที่มาตอนอัป, usage: กลุ่มหน้าที่ใช้ (+ ยังไม่ถูกใช้), unknownFolders }
 * GET  /api/assets/auto-groups?sub=1&source=upload&folders=a,b&modules=x,y
 *        → กลุ่มย่อย (ร้าน/สินค้า/งาน จาก asset_usages.record_label) { subs: [{ label, n }] }
 * POST /api/assets/auto-groups { before, after }
 *        → ลงประวัติ (audit) ตอนผู้ใช้ตั้งค่า ซ่อน/ปักหมุด/เรียง/พับ กลุ่ม (ค่าตัวจริงเก็บผ่าน /api/user-prefs)
 *
 * นับที่ฐานข้อมูล (erp_asset_auto_groups / erp_asset_auto_subgroups) ไม่ดึงไฟล์มานับ · ชื่อกลุ่มจากทะเบียน lib/asset-auto-groups
 * ใช้ของกลาง: guardApi · apiCan · supabaseAdmin · writeAuditFor + auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { buildAutoGroups, parseGroupPref, type RawAutoCount } from "@/lib/asset-auto-groups";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SOURCES = new Set(["upload", "artwork", "print", "odoo_product", "sample", "content", "all"]);
const list = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-zA-Z0-9_:-]{1,80}$/.test(s)).slice(0, 60);

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const source = SOURCES.has(sp.get("source") ?? "") ? (sp.get("source") as string) : "upload";
  const hideCustomer = !(await apiCan(request, "customer_files.view"));
  const admin = supabaseAdmin();

  if (sp.get("sub") === "1") {
    const folders = list(sp.get("folders"));
    const modules = list(sp.get("modules"));
    const { data, error } = await admin.rpc("erp_asset_auto_subgroups", {
      p_source: source, p_hide_customer: hideCustomer,
      p_folders: folders.length ? folders : null, p_modules: modules.length ? modules : null, p_limit: 60,
    });
    if (error) return NextResponse.json({ subs: [], error: error.message }, { status: 500 });
    return NextResponse.json({ subs: ((data ?? []) as { label: string; n: number }[]).map((r) => ({ label: r.label, n: Number(r.n) || 0 })), error: null });
  }

  const { data, error } = await admin.rpc("erp_asset_auto_groups", { p_source: source, p_hide_customer: hideCustomer });
  if (error) return NextResponse.json({ folder: [], usage: [], unknownFolders: [], error: error.message }, { status: 500 });
  const groups = buildAutoGroups((data ?? []) as RawAutoCount[]);
  return NextResponse.json({ ...groups, error: null }, { headers: { "Cache-Control": "private, max-age=30" } });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  let body: { before?: unknown; after?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const before = parseGroupPref(body.before) ?? {};
  const after = parseGroupPref(body.after);
  if (!after) return NextResponse.json({ error: "ค่าตั้งไม่ถูกต้อง" }, { status: 400 });
  const changes = auditDiff(before as Record<string, unknown>, after as unknown as Record<string, unknown>);
  if (changes.length) {
    await writeAuditFor(request, supabaseAdmin(), {
      action: "setting_change", entityType: "asset_auto_groups_pref", entityId: null,
      metadata: { changes, label: "ตั้งค่าอัลบั้มอัตโนมัติ (คลังไฟล์กลาง)" },
    });
  }
  return NextResponse.json({ ok: true, error: null });
}
