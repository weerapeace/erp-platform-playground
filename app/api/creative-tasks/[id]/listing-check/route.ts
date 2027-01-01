/**
 * ความพร้อมชุด ② "ลงแพลตฟอร์ม" ของงาน — ข้อละ 1 ร้าน (ดูอย่างเดียว · ไม่เรียกร้านจริง)
 *
 * GET /api/creative-tasks/[id]/listing-check → { data: { mode, shops: ListingShopItem[], platformIds } | null }
 *   null = งานนี้ไม่เช็กร้าน (งานอื่น ๆ / ไม่มีสินค้า / ไม่ได้เลือกร้าน)
 * ตัวโหลด = lib/task-listing-check-server · ตรรกะ = lib/task-listing-check
 * สิทธิ์: tasks.view · อ่านอย่างเดียว → ไม่มี audit (จดผลสรุป listing_done/total ลงงานเบื้องหลัง = ค่าคำนวณ ไม่ใช่ข้อมูลที่คนแก้)
 */
import { NextRequest, NextResponse, after } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { parentShopFreshness } from "../../../platform-catalog/refresh-changed";
import { listingSummary, loadTaskListingCheck, saveTaskListing } from "@/lib/task-listing-check-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ data: null, error: "รหัสงานไม่ถูกต้อง" }, { status: 400 });
  try {
    const admin = supabaseAdmin();
    const r = await loadTaskListingCheck(admin, id);
    if (!r.ok) return NextResponse.json({ data: null, error: r.status === 404 ? "ไม่พบงาน" : "โหลดข้อมูลร้านไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: r.status });
    // จดผลลงงาน → ป้าย "รอลงสินค้า x/y" บนการ์ดบอร์ด (เจ้าของเลือก 2026-12-14)
    const sum = listingSummary(r.data);
    after(async () => { try { await saveTaskListing(admin, id, sum); } catch { /* รอบหน้าลองใหม่ */ } });
    // เวลาเช็กกับร้านล่าสุด (โชว์ในป๊อปดูกฎ) — อ่านไม่ได้ = ไม่โชว์เวลา ไม่ทำให้ผลเช็กล้ม
    if (r.data) { const f = await parentShopFreshness(admin, r.data.parentIds, r.data.shops.map((s) => s.shop)).catch(() => ({} as Record<string, string | null>)); for (const s of r.data.shops) s.freshAt = f[s.shop] ?? null; }
    return NextResponse.json({ data: r.data, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[listing-check]", e);
    return NextResponse.json({ data: null, error: "โหลดข้อมูลร้านไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
