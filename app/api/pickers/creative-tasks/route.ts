/**
 * ตัวเลือกใบงาน Creative (CreativeTaskPicker ใน components/pickers/master)
 * GET /api/pickers/creative-tasks?search=&limit=  → { data: [{id, code: task_no, name: title, status, brand_id}] }
 * GET /api/pickers/creative-tasks?ids=a,b          → เฉพาะใบที่ยังใช้อยู่ (ตรวจ "เคยใช้ล่าสุด")
 * สิทธิ์ tasks.view · งานที่เสร็จแล้วยังเลือกได้ (เรียงงานล่าสุดก่อน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";

export const dynamic = "force-dynamic";

type Row = { id: string; task_no: string | null; title: string | null; status: string | null; brand_id: string | null };
const cleanSearch = (v: string) => v.replace(/[%_,()*]/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 4);

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const limit = Math.min(50, Math.max(1, parseInt(sp.get("limit") ?? "10", 10) || 10));
  let q = supabaseAdmin().from("erp_creative_tasks").select("id, task_no, title, status, brand_id").eq("is_active", true);
  const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)).slice(0, 100);
  if (ids.length) q = q.in("id", ids);
  for (const t of cleanSearch(sp.get("search") ?? "")) q = q.or(`task_no.ilike.%${t}%,title.ilike.%${t}%,product_name.ilike.%${t}%`);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(ids.length || limit);
  if (error) return NextResponse.json({ data: [], error: "ค้นใบงานไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({
    data: ((data ?? []) as Row[]).map((r) => ({ id: r.id, code: r.task_no, name: r.title ?? r.task_no ?? "", status: r.status, brand_id: r.brand_id })),
    error: null,
  });
}
