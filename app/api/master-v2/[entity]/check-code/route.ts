/**
 * GET /api/master-v2/<entity>/check-code?code=<รหัส>[&exclude_id=<uuid>]
 * 🔤 เช็กรหัสสด ๆ ตอนพิมพ์ (ของกลาง lib/code-rules) — Parent SKU / SKU
 *   → { duplicate: { id, code, parent_id?, parent_code?, siblings? } | null, warnings: CodeWarning[] }
 *   SKU ลูก: บอกแม่ปัจจุบันของตัวที่ซ้ำ · family=<รหัสแม่ใบที่กำลังเพิ่ม> → รหัสตระกูลเดียวกันใต้แม่ตัวเดิม
 *   (ปุ่ม "ย้ายมาไว้ใบนี้" ในตาราง SKU ลูก · components/relation-multi)
 *   ซ้ำ = ไม่สนตัวเล็ก/ใหญ่ + ช่องว่างหัวท้าย · เฉพาะตัวที่ใช้งานอยู่ (ถังขยะไม่จองรหัส) · exclude_id = ตัวที่กำลังแก้
 * DB กันซ้ำจริงอยู่แล้ว (unique upper(btrim(code))) — endpoint นี้แค่บอกล่วงหน้า ไม่ต้องรอกดบันทึก
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { resolveEntity } from "@/app/api/master-v2/[entity]/route";
import { guardApi } from "@/lib/api-auth";
import { CODE_RULE_TABLES, codeWarnings, sameCode } from "@/lib/code-rules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const escLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function GET(request: NextRequest, { params }: { params: Promise<{ entity: string }> }): Promise<NextResponse> {
  const { entity } = await params;
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const cfg = await resolveEntity(entity);
  if (!cfg || !(CODE_RULE_TABLES as readonly string[]).includes(cfg.table)) return NextResponse.json({ duplicate: null, warnings: [], error: "entity ไม่รองรับ" }, { status: 400 });

  const sp = new URL(request.url).searchParams;
  const code = (sp.get("code") ?? "").slice(0, 200);
  const excludeId = (sp.get("exclude_id") ?? "").trim();
  const warnings = codeWarnings(code);
  if (!code.trim()) return NextResponse.json({ duplicate: null, warnings, error: null });

  const admin = supabaseAdmin();
  const isSku = cfg.table === "skus_v2";   // SKU ลูก → บอกด้วยว่าตอนนี้อยู่ใต้แม่ตัวไหน
  let q = admin.from(cfg.table).select(isSku ? "id, code, parent_sku_id" : "id, code").eq("is_active", true).ilike("code", escLike(code.trim())).limit(5);
  if (UUID.test(excludeId)) q = q.neq("id", excludeId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ duplicate: null, warnings, error: "เช็กรหัสไม่สำเร็จ" }, { status: 500 });
  const row = ((data ?? []) as unknown as { id: string; code: string; parent_sku_id?: string | null }[]).find((r) => sameCode(r.code, code)) ?? null;
  if (!row) return NextResponse.json({ duplicate: null, warnings, error: null });
  const hit: DupInfo = { id: row.id, code: row.code };
  if (isSku && row.parent_sku_id) {
    hit.parent_id = row.parent_sku_id;
    const { data: p } = await admin.from("parent_skus_v2").select("code").eq("id", row.parent_sku_id).maybeSingle();
    hit.parent_code = (p as { code?: string } | null)?.code ?? null;
    const family = (sp.get("family") ?? "").trim().slice(0, 100);
    if (family) hit.siblings = await familySiblings(admin, row.parent_sku_id, family, row.id);
  }
  return NextResponse.json({ duplicate: hit, warnings, error: null });
}

type DupInfo = {
  id: string; code: string;
  parent_id?: string | null; parent_code?: string | null;
  /** taken = ปิดใช้งานอยู่ และมีตัวที่ใช้งานอยู่ใช้รหัสนี้แล้ว → เปิดกลับไม่ได้ (DB ห้ามรหัสซ้ำเฉพาะตัวที่ใช้งานอยู่) */
  siblings?: { id: string; code: string; is_active: boolean; taken: boolean }[];
};

/** รหัสตระกูล <family>-xx ที่อยู่ใต้แม่ตัวเดิม (รวมตัวที่ปิดใช้งาน) — ชวนย้ายมาพร้อมกัน */
async function familySiblings(admin: ReturnType<typeof supabaseAdmin>, parentId: string, family: string, skipId: string): Promise<NonNullable<DupInfo["siblings"]>> {
  const { data } = await admin.from("skus_v2").select("id, code, is_active").eq("parent_sku_id", parentId)
    .ilike("code", `${escLike(family)}-%`).neq("id", skipId).order("code").limit(50);
  const rows = (data ?? []) as { id: string; code: string; is_active: boolean | null }[];
  const takenCodes = new Set<string>();
  if (rows.some((r) => r.is_active === false)) {
    const { data: act } = await admin.from("skus_v2").select("code").eq("is_active", true).ilike("code", `${escLike(family)}-%`).limit(1000);
    for (const a of (act ?? []) as { code: string }[]) takenCodes.add(a.code.trim().toUpperCase());
  }
  return rows.map((r) => {
    const active = r.is_active !== false;
    return { id: r.id, code: r.code, is_active: active, taken: !active && takenCodes.has(r.code.trim().toUpperCase()) };
  });
}
