/**
 * ตัวเลือกใบสั่งขาย (SoOrderPicker ใน components/pickers/master)
 * GET /api/pickers/so-orders?search=&limit=  → { data: [{id, code: order_no, name: ลูกค้า, status, customer_id, due_date}] }
 * GET /api/pickers/so-orders?ids=a,b          → เฉพาะใบที่ยังอยู่ (ตรวจ "เคยใช้ล่าสุด")
 * สิทธิ์: ดูใบสั่งขาย (so.view) หรือ ดูไฟล์ Vector (vector.view — ฝ่ายออกแบบผูกไฟล์กับใบสั่งขาย) · ใบยกเลิก/ถูกรวมไม่แสดง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

type Row = { id: string; order_no: string | null; customer_name: string | null; status: string | null; customer_id: string | null; due_date: string | null };
const cleanSearch = (v: string) => v.replace(/[%_,()*]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);

export async function GET(request: NextRequest) {
  if (!(await apiCan(request, "so.view")) && !(await apiCan(request, "vector.view"))) {
    return NextResponse.json({ data: [], error: "ไม่มีสิทธิ์ดูใบสั่งขาย" }, { status: 401 });
  }
  const sp = new URL(request.url).searchParams;
  const limit = Math.min(50, Math.max(1, parseInt(sp.get("limit") ?? "10", 10) || 10));
  let q = supabaseAdmin().from("so_orders").select("id, order_no, customer_name, status, customer_id, due_date").is("merged_into_id", null).neq("status", "cancelled");
  const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 100);
  if (ids.length) q = q.in("id", ids);
  for (const t of cleanSearch(sp.get("search") ?? "")) q = q.or(`order_no.ilike.%${t}%,customer_name.ilike.%${t}%,customer_po_no.ilike.%${t}%`);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(ids.length || limit);
  if (error) return NextResponse.json({ data: [], error: "ค้นใบสั่งขายไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({
    data: ((data ?? []) as Row[]).map((r) => ({ id: r.id, code: r.order_no, name: r.customer_name ?? r.order_no ?? "", status: r.status, customer_id: r.customer_id, due_date: r.due_date })),
    error: null,
  });
}
