/**
 * 📤 เตรียมลงสินค้า (บันทึกร่าง + ตรวจความครบ) หลายสินค้าพร้อมกัน — ไม่ส่งอะไรไปที่ร้าน
 * POST { platform_code, parent_sku_ids[] (≤200), price_rule?: {mode:'same'|'pct', pct}, overwrite?: boolean }
 *   → { results: [{ parent_sku_id, code, result: created|updated|skipped_listed|not_found, ready, blockers }], summary }
 *
 * - ข้ามสินค้าที่ลงบนร้านนั้นแล้ว (มีรหัสบนร้าน)
 * - มีร่างอยู่แล้ว: ค่าเริ่มต้นเติมเฉพาะช่องที่ยังว่าง · overwrite=true = ทับด้วยค่าจาก ERP
 * - เก็บผลตรวจไว้ใน platform_listing_drafts.validation · ประวัติ (audit) ต่อสินค้า (metadata.parent_sku_id)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { normalizePriceRule } from "@/lib/platform-listing-builder";
import { prepareListings } from "./run";
import { loadPlatformByCode } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const MAX = 200;

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const platform = await loadPlatformByCode(admin, body.platform_code);
  if (!platform) return NextResponse.json({ error: "ไม่พบแพลตฟอร์ม (หรือปิดใช้งานอยู่)" }, { status: 400 });
  const ids = Array.isArray(body.parent_sku_ids)
    ? [...new Set((body.parent_sku_ids as unknown[]).map((x) => String(x ?? "").trim()).filter(Boolean))] : [];
  if (!ids.length) return NextResponse.json({ error: "ยังไม่ได้เลือกสินค้า" }, { status: 400 });
  if (ids.length > MAX) return NextResponse.json({ error: `เตรียมได้ครั้งละไม่เกิน ${MAX} สินค้า` }, { status: 400 });
  const rule = normalizePriceRule(body.price_rule);
  const overwrite = body.overwrite === true;

  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await prepareListings(admin, { platform, ids, rule, overwrite, user: user ? { id: user.id, email: user.email ?? null } : null });
  return NextResponse.json({ ...r, error: null });
}
