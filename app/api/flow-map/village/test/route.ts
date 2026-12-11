/**
 * 🧪 POST /api/flow-map/village/test { rule } — ปุ่ม "ลองกฎ" ในป๊อปบ้าน (แท็บอัตโนมัติ)
 *   บอกว่าถ้าเหตุการณ์เกิดตอนนี้ กฎจะส่งข้อความอะไร ถึงใคร ทางไหน และทางไหนยังไม่พร้อม — **ไม่ส่งจริง** (ไม่กินโควตา LINE)
 *   สิทธิ์ admin.users (คนแก้กฎ) · ไม่ลงประวัติ (ไม่ได้เปลี่ยนอะไร)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { autoTrigger } from "@/lib/flow-automation";
import { FLOW_NODES } from "@/lib/flow-map";
import { cleanVillage } from "@/lib/flow-village";
import { dryRunRule } from "@/lib/flow-village-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { rule?: unknown; plans?: unknown } | null;
  // ใช้ตัวทำความสะอาดเดียวกับตอนเซฟ (บ้านในแผนส่งมาด้วย เพื่อให้กฎของบ้านในแผนผ่าน)
  const scene = cleanVillage({ rules: [body?.rule], plans: Array.isArray(body?.plans) ? body?.plans : [] });
  const rule = scene.rules[0];
  if (!rule) return NextResponse.json({ error: "กฎไม่ครบ — เลือกบ้านและตั้งชื่อกฎก่อน" }, { status: 400 });
  const trig = autoTrigger(rule.auto.when?.key);
  const house = FLOW_NODES[rule.house]?.label ?? scene.plans.find((p) => p.id === rule.house)?.name ?? rule.house;
  const ev = { title: `[ตัวอย่าง] ${trig?.th ?? "เหตุการณ์"}`, body: `เอกสารตัวอย่างที่บ้าน “${house}”`, link: "/master/flow-map" };
  try {
    const r = await dryRunRule(supabaseAdmin(), rule, ev);
    return NextResponse.json({ data: r, error: null });
  } catch (e) {
    console.error("[flow-map/village/test]", e);
    return NextResponse.json({ error: "ลองกฎไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
