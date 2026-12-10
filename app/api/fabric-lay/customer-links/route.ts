/**
 * ✂️ ลิงก์ลูกค้า (โหมดลูกค้าวางผ้า) — พนักงาน
 * GET  /api/fabric-lay/customer-links?trash=1  → { data: links[] (+ จำนวนผ้า/แผน) }   สิทธิ์ fabric_lay.view
 * POST /api/fabric-lay/customer-links          → { data: { link, code } } (รหัสเห็นครั้งเดียว) สิทธิ์ fabric_lay.edit
 * กติกา lib/fabric-lay-customer(-server) · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { LayUserError, actorOf, createLink, staffView, type LinkRow } from "@/lib/fabric-lay-customer-server";
import { EDIT_PERM, VIEW_PERM, bad } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW_PERM); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("fabric_lay_customer_links").select("*").eq("is_active", !trash).order("updated_at", { ascending: false }).limit(500);
  if (error) return bad("โหลดลิงก์ลูกค้าไม่สำเร็จ", 500);
  const rows = (data ?? []) as LinkRow[];
  const ids = rows.map((r) => r.id);
  const count = new Map<string, { fabrics: number; plans: number }>();
  if (ids.length) {
    const [f, p] = await Promise.all([
      admin.from("fabric_lay_fabrics").select("customer_link_id").in("customer_link_id", ids).eq("is_active", true),
      admin.from("fabric_lay_plans").select("customer_link_id").in("customer_link_id", ids).eq("is_active", true),
    ]);
    for (const [k, list] of [["fabrics", f.data], ["plans", p.data]] as const) for (const x of (list ?? []) as { customer_link_id: string }[]) {
      const c = count.get(x.customer_link_id) ?? { fabrics: 0, plans: 0 }; c[k]++; count.set(x.customer_link_id, c);
    }
  }
  return NextResponse.json({ data: rows.map((r) => ({ ...staffView(r), counts: count.get(r.id) ?? { fabrics: 0, plans: 0 } })), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  try {
    const { link, code } = await createLink(supabaseAdmin(), body, await actorOf(request));
    return NextResponse.json({ data: { link: staffView(link), code }, error: null });
  } catch (e) { return bad(e instanceof LayUserError ? e.message : "สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่", e instanceof LayUserError ? 400 : 500); }
}
