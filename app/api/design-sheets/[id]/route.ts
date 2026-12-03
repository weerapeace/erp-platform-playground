/**
 * Design Sheets API — รายใบ (เฟส 1)
 *
 * GET    /api/design-sheets/[id] → รายละเอียดใบงาน (+ parent_sku_refs, linked_skus = SKU ที่เชื่อมกับใบนี้)
 * PATCH  /api/design-sheets/[id] → แก้ไข (whitelist field) + กู้คืนจากกรุ (is_active)
 * DELETE /api/design-sheets/[id]        → เก็บเข้ากรุ (archive — ไม่ลบจริง)
 * DELETE /api/design-sheets/[id]?hard=1 → ลบถาวร + ย้ายรูปใน R2 เข้า trash/ (สำรอง 30 วัน) + ลบลูก (cascade)
 *
 * PATCH ตัวจริงอยู่ที่ ./run-patch (ใช้ร่วมกับประตู Claude · update_design_sheet)
 * ของกลาง: guardApi (products.view/products.edit) + writeAudit → audit_logs + r2MoveToTrash
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { writeAudit } from "@/lib/audit";
import { type PackRef } from "@/lib/design-cost-presets";
import { r2MoveToTrash, isR2Configured } from "@/lib/r2";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { runDesignSheetPatch, type PatchBody } from "./run-patch";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** SKU ที่ผูกกับใบงาน — from_sheet=true คือสร้างจากใบนี้ · false คือพี่น้องใต้ Parent เดียวกัน */
export type DesignSheetLinkedSku = {
  id: string; code: string; name_th: string | null; color: string | null;
  standard_price: number | null; image_key: string | null; is_active: boolean;
  parent_code: string | null; from_sheet: boolean;
  /** ราคาขาย (ใช้ตอนผูก SKU กับใบเสนอราคา) */
  list_price?: number | null;
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  const admin = supabaseAdmin();
  // ⚡ เร็วขึ้น (เจ้าของบ่น 2026-11-07 "เปิดใบงานโหลดนาน อยากให้ < 1 วิ"): เดิมถามทีละขั้น 6 รอบ (สิทธิ์ → ใบงาน → Parent → SKU ของใบ → SKU พี่น้อง → สิทธิ์ต้นทุน)
  //   ตอนนี้ 2 รอบ: [สิทธิ์ + ใบงาน + SKU ของใบ + สิทธิ์ต้นทุน] พร้อมกัน → [Parent พร้อม SKU ลูกในคำขอเดียว]
  //   ข้อมูลที่ดึงก่อนผ่านด่านสิทธิ์อยู่แค่ฝั่งเซิร์ฟเวอร์ — ไม่ผ่าน = ทิ้ง ไม่ส่งออก
  const SKU_COLS = "id, code, name_th, color, standard_price, list_price, cover_image_r2_key, is_active, parent_sku_id, design_sheet_id";
  const [denied, sheetRes, ownRes, canCost] = await Promise.all([
    guardApi(request, "products.view"),
    admin.from("design_sheets").select("*, brand:brands!brand_id(name, color, is_customer_job)").eq("id", id).single(),
    admin.from("skus_v2").select(SKU_COLS).eq("design_sheet_id", id).limit(500),
    apiCan(request, COST_PERM),
  ]);
  if (denied) return denied;
  const { data, error } = sheetRes;
  if (error) return NextResponse.json({ data: null, error: friendlyDbError(error.message) }, { status: 404 });
  // resolve รหัส Parent SKU → id → ทำ chip เป็นลิงก์เปิด Parent SKU ได้
  const row = data as Record<string, unknown>;
  const codesSet = new Set<string>();
  if (Array.isArray(row.parent_sku_codes)) for (const c of row.parent_sku_codes as unknown[]) if (c) codesSet.add(String(c));
  if (row.parent_sku_code) codesSet.add(String(row.parent_sku_code));
  const parent_sku_refs: { code: string; id: string }[] = [];
  // ขนาดสินค้า/กล่องส่งของแต่ละรุ่น → ตัวเลือก "ขนาดสินค้าตอนแพ็ก" ในค่าโสหุ้ย (lib/design-cost-presets packSuggestions)
  const pack_refs: Record<string, PackRef> = {};
  const parcelByParent = new Map<string, string>();
  const parentIdToCode = new Map<string, string>();

  // "SKU ที่เชื่อมกับใบงานนี้" = SKU ที่สร้างจากใบนี้ (design_sheet_id) + พี่น้องที่อยู่ใต้ Parent เดียวกัน
  // (ตัวที่ไม่ได้สร้างจากใบนี้ ติดธง from_sheet=false → หน้าจอโชว์จาง ๆ ให้รู้ว่าเป็นของเดิม)
  const byId = new Map<string, Record<string, unknown>>();
  for (const s of (ownRes.data ?? []) as Record<string, unknown>[]) byId.set(String(s.id), s);
  if (codesSet.size) {
    // Parent + SKU ลูกทั้งหมด ในคำขอเดียว (FK skus_v2.parent_sku_id → parent_skus_v2 มีตัวเดียว)
    const { data: prs } = await admin.from("parent_skus_v2").select(`id, code, size_length_cm, size_height_cm, size_thickness_cm, weight_g, parcel_size_id, skus:skus_v2(${SKU_COLS})`).in("code", Array.from(codesSet));
    for (const p of (prs ?? []) as { id: string; code: string; size_length_cm?: number | null; size_height_cm?: number | null; size_thickness_cm?: number | null; weight_g?: number | null; parcel_size_id?: string | null; skus?: Record<string, unknown>[] | null }[]) {
      parent_sku_refs.push({ code: String(p.code), id: String(p.id) });
      const num = (v: unknown) => (Number(v) > 0 ? Number(v) : null);
      if (num(p.size_length_cm) && num(p.size_height_cm)) pack_refs[String(p.code)] = { product: { w: num(p.size_length_cm), l: num(p.size_height_cm), t: num(p.size_thickness_cm), g: num(p.weight_g) } };
      if (p.parcel_size_id) parcelByParent.set(String(p.code), String(p.parcel_size_id));
      parentIdToCode.set(String(p.id), String(p.code));
      for (const s of (p.skus ?? []).slice(0, 500)) if (!byId.has(String(s.id))) byId.set(String(s.id), s);
    }
  }
  if (parcelByParent.size) {
    const { data: ps } = await admin.from("parcel_sizes").select("id, name, width_cm, length_cm, height_cm").in("id", [...new Set(parcelByParent.values())]);
    const byPid = new Map(((ps ?? []) as { id: string; name: string | null; width_cm: number | null; length_cm: number | null; height_cm: number | null }[]).map((x) => [String(x.id), x]));
    for (const [code, pid] of parcelByParent) {
      const x = byPid.get(pid);
      if (x && Number(x.width_cm) > 0 && Number(x.length_cm) > 0) pack_refs[code] = { ...(pack_refs[code] ?? {}), parcel: { name: String(x.name ?? ""), w: Number(x.width_cm), l: Number(x.length_cm), h: Number(x.height_cm) || 0 } };
    }
  }
  const linked_skus = Array.from(byId.values()).map((s) => ({
    id: String(s.id), code: String(s.code ?? ""), name_th: (s.name_th as string) ?? null,
    color: (s.color as string) ?? null,
    standard_price: s.standard_price == null ? null : Number(s.standard_price),
    list_price: s.list_price == null ? null : Number(s.list_price),
    image_key: (s.cover_image_r2_key as string) ?? null,
    is_active: s.is_active !== false,
    parent_code: s.parent_sku_id ? (parentIdToCode.get(String(s.parent_sku_id)) ?? null) : null,
    from_sheet: String(s.design_sheet_id ?? "") === id,
  })).sort((a, b) => (a.parent_code ?? "").localeCompare(b.parent_code ?? "") || a.code.localeCompare(b.code));

  // ค่าใช้จ่ายเพิ่ม/แบ่งกำไร = ข้อมูลต้นทุน → ไม่มีสิทธิ์ดูต้นทุน ตัดออก (เดิมซ่อนแค่หน้าจอ)
  const costHidden = !canCost;
  const safe = costHidden ? { ...data, cost_extra: null, profit_splits: null } : data;
  return NextResponse.json({ data: { ...safe, parent_sku_refs, pack_refs, linked_skus, ...(costHidden ? { cost_restricted: true } : {}) }, error: null });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: PatchBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  // ตัวแก้จริงอยู่ที่ ./run-patch (ใช้ร่วมกับประตู Claude)
  const r = await runDesignSheetPatch(id, body, user ? { id: user.id, email: user.email ?? null } : null, (perm) => apiCan(request, perm));
  return NextResponse.json(r.body, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  // ลบถาวร (กู้ไม่ได้ · ลบ comment/ตีราคา/เสนอราคาตาม) → ต้องมีสิทธิ์ลบ ไม่ใช่แค่สิทธิ์แก้ไข · เก็บเข้ากรุ (soft) ใช้สิทธิ์แก้ไขตามเดิม
  if (hard && !(await apiCan(request, "products.delete")))
    return NextResponse.json({ error: "ลบใบงานถาวรต้องมีสิทธิ์ \"ลบข้อมูล\" — ใช้ \"เก็บเข้ากรุ\" แทนได้" }, { status: 403 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();

  // ---- ลบถาวร: ย้ายรูปใน R2 เข้า trash/ + ลบใบงาน (ลูก comments/cost_lines/quotes ลบตาม cascade) ----
  if (hard) {
    const { data: sheet } = await admin.from("design_sheets").select("code").eq("id", id).single();

    // รวบรวมรูปทั้งหมดของใบงานนี้จากตารางแนบไฟล์กลาง:
    //  - design_sheet / design_sheet_detail (entity_id = ใบงาน)
    //  - design_sheet_comment (entity_id = id ของแต่ละ comment — ต้องอ่านก่อน comment ถูก cascade ลบ)
    const { data: coms } = await admin.from("design_sheet_comments").select("id").eq("sheet_id", id);
    const commentIds = (coms ?? []).map((c) => (c as { id: string }).id);

    type Att = { id: string; file_path: string | null };
    const attRows: Att[] = [];
    const { data: sheetAtts } = await admin.from("erp_playground_attachments")
      .select("id, file_path").in("entity_type", ["design_sheet", "design_sheet_detail"]).eq("entity_id", id);
    attRows.push(...((sheetAtts ?? []) as Att[]));
    if (commentIds.length > 0) {
      const { data: comAtts } = await admin.from("erp_playground_attachments")
        .select("id, file_path").eq("entity_type", "design_sheet_comment").in("entity_id", commentIds);
      attRows.push(...((comAtts ?? []) as Att[]));
    }

    if (attRows.length > 0 && await isR2Configured()) {
      for (const a of attRows) {
        if (!a.file_path) continue;
        try { await r2MoveToTrash(a.file_path); }
        catch (e) { console.error("[design-sheet] R2 trash move failed:", a.file_path, e); }
      }
    }
    if (attRows.length > 0) await admin.from("erp_playground_attachments").delete().in("id", attRows.map((a) => a.id));

    const { error } = await admin.from("design_sheets").delete().eq("id", id);
    if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });

    await writeAudit(admin, {
      action: "delete", entityType: "design_sheet", entityId: id,
      actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { code: sheet?.code, deleted_images: attRows.length, hard: true },
    });
    return NextResponse.json({ id, error: null });
  }

  // ---- ค่าเริ่มต้น: เก็บเข้ากรุ (archive — ไม่ลบจริง) ----
  const { data: row, error } = await admin.from("design_sheets").update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id).select("id, code").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });

  await writeAudit(admin, {
    action: "archive", entityType: "design_sheet", entityId: id,
    actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { code: row.code },
  });
  return NextResponse.json({ id: row.id, error: null });
}
