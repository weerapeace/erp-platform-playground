/**
 * ข้อมูลแถวงานผลิตเฉพาะใบที่ขอ — GET /api/mo/job-rows?ids=<mo id,...> (สูงสุด 300 ใบ)
 *   → { data: Record<mo_id, { remaining, dispatched, sold, created_at, assignees[], internal_due_date }> }
 *   ตัวคิดเดียวกับบอร์ดจ่ายงาน (/api/mo/work-board): จ่ายแล้ว = ผลรวมใบจ่ายงานที่ยังใช้อยู่ ไม่นับยกเลิก ·
 *     เหลือ = lib/mo-status remainingToDispatch(จำนวน, จ่ายแล้ว, ขายแล้ว) · ขายแล้ว = mo_sales_links
 *   เบา: ดึงเฉพาะใบที่เปิดอยู่บนจอ (วันในปฏิทิน / กองที่กด) — ไม่โหลดทั้งบอร์ด
 * ใช้ที่: แดชบอร์ดผลิต (components/mo-job-row) · สิทธิ์ products.view · อ่านอย่างเดียว
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { remainingToDispatch } from "@/lib/mo-status";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Row = Record<string, unknown>;
export type JobRowInfo = { remaining: number; dispatched: number; sold: number; created_at: string | null; assignees: string[]; internal_due_date: string | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const ids = [...new Set((request.nextUrl.searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 300);
  if (!ids.length) return NextResponse.json({ data: {}, error: null });
  const admin = supabaseAdmin();
  try {
    const mos: Row[] = [];
    for (let i = 0; i < ids.length; i += 150) {
      const { data, error } = await admin.from("manufacturing_orders").select("id, mo_no, qty, created_at, internal_due_date").in("id", ids.slice(i, i + 150));
      if (error) throw error;
      mos.push(...((data ?? []) as Row[]));
    }
    const moNos = mos.map((m) => String(m.mo_no));
    const wos: Row[] = []; const sold: Row[] = [];
    for (let i = 0; i < moNos.length; i += 150) {
      const part = moNos.slice(i, i + 150);
      const [w, s] = await Promise.all([
        admin.from("mo_work_orders").select("mo_no, qty, status, assignee_name, department_name, assignees").eq("is_active", true).in("mo_no", part),
        admin.from("mo_sales_links").select("mo_no, qty").in("mo_no", part),
      ]);
      if (w.error) throw w.error; if (s.error) throw s.error;
      wos.push(...((w.data ?? []) as Row[])); sold.push(...((s.data ?? []) as Row[]));
    }
    const disp = new Map<string, number>(); const who = new Map<string, Set<string>>(); const soldBy = new Map<string, number>();
    for (const w of wos) {
      if (w.status === "cancelled") continue;
      const k = String(w.mo_no);
      disp.set(k, (disp.get(k) ?? 0) + (Number(w.qty) || 0));
      // ช่างที่งานยังอยู่ด้วย (จ่ายแล้ว ยังไม่คืนครบ)
      if (w.status === "dispatched" || w.status === "in_progress" || w.status === "partial_return") {
        const names = Array.isArray(w.assignees) ? (w.assignees as { name?: string }[]).map((a) => a?.name).filter((x): x is string => !!x) : [];
        const set = who.get(k) ?? new Set<string>();
        (names.length ? names : [String(w.assignee_name ?? w.department_name ?? "")]).filter(Boolean).forEach((n) => set.add(n));
        who.set(k, set);
      }
    }
    for (const s of sold) soldBy.set(String(s.mo_no), (soldBy.get(String(s.mo_no)) ?? 0) + (Number(s.qty) || 0));
    const data: Record<string, JobRowInfo> = {};
    for (const m of mos) {
      const k = String(m.mo_no); const qty = Number(m.qty) || 0; const d = disp.get(k) ?? 0; const so = soldBy.get(k) ?? 0;
      data[String(m.id)] = {
        remaining: remainingToDispatch(qty, d, so), dispatched: d, sold: so, created_at: (m.created_at as string) ?? null,
        assignees: [...(who.get(k) ?? [])], internal_due_date: (m.internal_due_date as string)?.slice(0, 10) ?? null,
      };
    }
    return NextResponse.json({ data, error: null });
  } catch {
    return NextResponse.json({ data: {}, error: "โหลดข้อมูลแถวไม่สำเร็จ", retryable: true }, { status: 503 });
  }
}
