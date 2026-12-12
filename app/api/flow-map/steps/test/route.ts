/**
 * 🧪 POST /api/flow-map/steps/test { rule } — ปุ่ม "ลองกฎ" ในป๊อปขั้นงาน (แท็บอัตโนมัติ · แดชบอร์ดผลิต)
 *   ใช้ค่าตัวอย่าง (3 รายการ · ยอด 12,500 · ร้านตัวอย่าง) เช็ก "ถ้า" ด้วย · บอกว่าถ้าเหตุการณ์เกิดตอนนี้ กฎจะส่งข้อความอะไร ถึงใคร ทางไหน และทางไหนยังไม่พร้อม — **ไม่ส่งจริง** (ไม่กินโควตา LINE)
 *   กฎตามเวลา (รอบ 3): ใช้รายการจริงของวันนี้ (ไม่สนว่าแจ้งไปแล้ว/วันในสัปดาห์) — ยังไม่ส่ง
 *   สิทธิ์ admin.users (คนแก้กฎ) · ไม่ลงประวัติ (ไม่ได้เปลี่ยนอะไร)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { autoTrigger } from "@/lib/flow-automation";
import { FLOW_NODES } from "@/lib/flow-map";
import { cleanFlowSteps, isTimeTrigger } from "@/lib/flow-steps";
import { dryRunRule, timeRuleEvent, todayTH } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { rule?: unknown } | null;
  const rule = cleanFlowSteps({ rules: [body?.rule] }).rules[0];
  if (!rule) return NextResponse.json({ error: "กฎไม่ครบ — ตั้งชื่อกฎก่อน" }, { status: 400 });
  const trig = autoTrigger(rule.auto.when?.key);
  const ev = { title: `[ตัวอย่าง] ${trig?.th ?? "เหตุการณ์"}`, body: `เอกสารตัวอย่างที่ขั้น “${FLOW_NODES[rule.step]?.label ?? rule.step}”`, link: "/master/production-home", data: { count: 3, amount: 12500, supplier: "ร้านตัวอย่าง", doc_no: "ตัวอย่าง-0001" } };
  try {
    const admin = supabaseAdmin();
    if (isTimeTrigger(rule.auto.when?.key)) {
      const r = rule.time ? await timeRuleEvent(admin, rule, todayTH()) : null;
      const tev = r ? (r.rows.length ? r.ev : { ...r.ev, body: "วันนี้ไม่มีเอกสารเข้าเงื่อนไข — กฎจะไม่ส่งอะไร" }) : ev;
      return NextResponse.json({ data: await dryRunRule(admin, rule, tev), error: null });
    }
    return NextResponse.json({ data: await dryRunRule(admin, rule, ev), error: null });
  } catch (e) {
    console.error("[flow-map/steps/test]", e);
    return NextResponse.json({ error: "ลองกฎไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
