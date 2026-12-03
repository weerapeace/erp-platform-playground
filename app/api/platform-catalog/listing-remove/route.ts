/**
 * ปิดขาย / ลบถาวร / กู้คืน สินค้าบนร้านจากระบบ — เฉพาะผู้มีสิทธิ์ products.platforms.delete (admin ได้เสมอ) · เจ้าของเลือก 2026-12-03
 *  POST { action: "check" | "unlist" | "relist", listing_ids[] ≤ 10 }    (relist = ปุ่มย้อนกลับของการปิดขาย)                      → { ok, results, done, skipped, failed }
 *  POST { action: "delete", listing_ids[] ≤ 10, confirm, total? }              → ลบถาวร — confirm ต้องตรง (1 รายการ = รหัสรุ่น/เลขบนร้าน · หลายรายการ = จำนวนทั้งรอบ `total`)
 *  POST { action: "recover", listing_ids[] }                                   → กู้คืน (TikTok)
 *  GET  ?platform_id=&brand_id=[&trash_id=]                                    → ถังขยะ (ข้อ 3) · trash_id = สำเนาเต็มของรายการนั้น
 *  ลบ: ต้องปิดขายก่อน (ข้อ 1) · ออเดอร์ค้าง/โปรโมชัน = ข้าม (ข้อ 2) · สำเนาก่อนลบ (ข้อ 3) — lib/platform-listing-remove-server
 *  หน้าเว็บส่งทีละไม่เกิน 10 (คำสั่งลบของร้านช้า) แล้ววนเองพร้อมแถบความคืบหน้า
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { REMOVE_PERMISSION, type RemoveAction, type RemoveResponse } from "@/lib/platform-listing-remove";
import { expectedConfirm, runListingRemove } from "@/lib/platform-listing-remove-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const MAX = 10;
const UUID = /^[0-9a-f-]{36}$/i;
const ACTIONS: RemoveAction[] = ["check", "unlist", "relist", "delete", "recover"];

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, REMOVE_PERMISSION); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: { action?: unknown; listing_ids?: unknown; confirm?: unknown; total?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "invalid JSON" }, { status: 400 }); }
  const action = ACTIONS.find((a) => a === body.action) ?? null;
  const ids = [...new Set((Array.isArray(body.listing_ids) ? body.listing_ids : []).map((x) => String(x ?? "").trim()).filter((x) => UUID.test(x)))];
  if (!action || !ids.length) return NextResponse.json({ ok: false, error: "ต้องระบุคำสั่ง + รายการ" }, { status: 400 });
  if (ids.length > MAX) return NextResponse.json({ ok: false, error: `ทำได้ครั้งละไม่เกิน ${MAX} รายการ (หน้าเว็บแบ่งส่งให้เอง)` }, { status: 400 });

  const admin = supabaseAdmin();
  if (action === "delete") {
    // พิมพ์ยืนยัน (หน้าเว็บตรวจแล้ว — ตรวจซ้ำที่นี่) · หลายรายการ = จำนวนทั้งรอบที่คนเห็นตอนกด
    const total = Number(body.total);
    const typed = String(body.confirm ?? "").trim().toUpperCase();
    const want = Number.isInteger(total) && total > 1 ? String(total) : (await expectedConfirm(admin, ids)).toUpperCase();
    if (!want || typed !== want) return NextResponse.json({ ok: false, error: "คำยืนยันไม่ตรง — ยังไม่ได้ลบอะไร" }, { status: 400 });
  }
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const results = await runListingRemove(admin, action, ids, actor, { requireUnlisted: true, checkSafety: true });
  const done = results.filter((r) => r.ok && !r.skipped).length;
  const skipped = results.filter((r) => r.skipped).length;
  const failed = results.length - done - skipped;
  const res: RemoveResponse = { ok: failed === 0, results, done, skipped, failed, error: failed ? `ไม่สำเร็จ ${failed} รายการ` : null };
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, REMOVE_PERMISSION); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  const trashId = String(sp.get("trash_id") ?? "");
  if (trashId) {
    if (!UUID.test(trashId)) return NextResponse.json({ error: "trash_id ไม่ถูกต้อง" }, { status: 400 });
    const { data, error } = await admin.from("platform_listing_trash").select("*").eq("id", trashId).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ item: data ?? null }, { headers: { "Cache-Control": "no-store" } });
  }
  const platformId = String(sp.get("platform_id") ?? ""), brandId = String(sp.get("brand_id") ?? "");
  let q = admin.from("platform_listing_trash")
    .select("id, listing_id, platform_code, external_product_id, title, matched_parent_sku_id, deleted_by_name, deleted_at, recoverable, restored_at, price:listing_snapshot->price")
    .order("deleted_at", { ascending: false }).limit(300);
  if (UUID.test(platformId)) q = q.eq("platform_id", platformId);
  if (UUID.test(brandId)) q = q.eq("brand_id", brandId);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const items = (data ?? []) as { matched_parent_sku_id: string | null }[];
  const parents = [...new Set(items.map((x) => x.matched_parent_sku_id).filter((x): x is string => !!x))];
  const { data: ps } = parents.length ? await admin.from("parent_skus_v2").select("id, code").in("id", parents) : { data: [] };
  const codeOf = new Map(((ps ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));
  return NextResponse.json({ items: items.map((x) => ({ ...x, parent_code: x.matched_parent_sku_id ? codeOf.get(x.matched_parent_sku_id) ?? null : null })) }, { headers: { "Cache-Control": "no-store" } });
}
