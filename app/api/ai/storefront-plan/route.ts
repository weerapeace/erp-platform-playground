/**
 * /api/ai/storefront-plan — AI การตลาดของตัวแต่งหน้าร้าน (แท็บ AI ในหน้า /tasks/storefront/[id])
 *   POST { brand_id, campaign_id?, goal?, current_kinds?[] }
 *     → { candidates: ScoredCandidate[] (คะแนนคิดในโค้ดจากตัวเลขจริง), plan: StorefrontAiPlan }
 *   ผลลัพธ์ = ร่าง ยังไม่บันทึก · ผู้ใช้ติ๊กแล้วใส่บล็อกเอง (ย้อนกลับได้) · ระบบไม่โพสต์ขึ้นร้าน
 * ข้อมูลที่ส่ง AI: การ์ดรู้จักแบรนด์ · ยอดขาย 30/14 วัน + ยอดบนร้าน (lib/model-sales-stock-server) · ป้ายสถานะการตลาด · แคมเปญ (ชื่อ/วัน)
 *   ไม่มีต้นทุน/ราคาทุน · ไม่ส่งรูป (ถูก ≈ 1–2 บาท/ครั้ง)
 * สิทธิ์: tasks.edit + ai.caption · ด่านเงิน: aiChat("ai.storefront_plan") · audit ai_storefront_plan
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { openAiKey } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadModelSalesStock } from "@/lib/model-sales-stock-server";
import { bangkokDateKey } from "@/lib/marketing/content-plan";
import { blockCatalogLines, parseStorefrontAiPlan, pickForAi, scoreStorefrontCandidates, type StorefrontCandidate } from "@/lib/storefront-ai";
import { blockDef } from "@/lib/storefront-blocks";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (v: unknown, n = 1000) => (typeof v === "string" ? v.trim().slice(0, n) : "");

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 401 });
  if (!openAiKey()) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ OPENAI_API_KEY" }, { status: 400 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const brandId = typeof body.brand_id === "string" && UUID_RE.test(body.brand_id) ? body.brand_id : null;
  if (!brandId) return NextResponse.json({ error: "เลือกแบรนด์ของเวอร์ชันนี้ก่อน (ด้านบน) — AI ต้องรู้ว่าแต่งร้านของแบรนด์ไหน" }, { status: 400 });
  const campaignId = typeof body.campaign_id === "string" && UUID_RE.test(body.campaign_id) ? body.campaign_id : null;
  const goal = str(body.goal, 800);
  const current = (Array.isArray(body.current_kinds) ? body.current_kinds : []).map((k) => str(k, 40)).filter((k) => blockDef(k)).slice(0, 60);

  const admin = supabaseAdmin();
  const today = bangkokDateKey(new Date());
  const [{ data: brand }, { data: camp }, profile, best, slow, { data: lb }, { data: labeled }] = await Promise.all([
    admin.from("brands").select("name").eq("id", brandId).maybeSingle(),
    campaignId ? admin.from("erp_creative_campaigns").select("name, start_date, end_date").eq("id", campaignId).maybeSingle() : Promise.resolve({ data: null }),
    brandProfileBlock(admin, brandId, { highlights: false }),
    loadModelSalesStock(admin, { brandId, sort: "best", limit: 50, planFrom: today, planTo: today }),
    loadModelSalesStock(admin, { brandId, sort: "slow", limit: 20, planFrom: today, planTo: today }),
    admin.from("marketing_sku_labels").select("id, name").eq("kind", "status"),
    admin.from("marketing_sku_overview").select("parent_sku_id, code, name_th, cover_image_r2_key, label_id").eq("brand_id", brandId).not("label_id", "is", null).limit(1000),
  ]);
  const labelName = new Map(((lb ?? []) as { id: string; name: string }[]).map((l) => [l.id, l.name]));
  type Ov = { parent_sku_id: string; code: string | null; name_th: string | null; cover_image_r2_key: string | null; label_id: string | null };
  const ovRows = (labeled ?? []) as Ov[];
  const sales = new Map([...best.rows, ...slow.rows].map((r) => [r.parent_id, r]));
  // สินค้าป้าย Hero/NEW IN ที่ยังไม่มียอดขายก็ต้องได้ลุ้น
  const heroNew = ovRows.filter((o) => /hero|new\s*in/i.test(labelName.get(o.label_id ?? "") ?? "")).map((o) => o.parent_sku_id);
  const ids = [...new Set([...sales.keys(), ...heroNew])];
  // รูปปก/ป้ายของตัวที่มียอดขายแต่ไม่มีป้าย
  const missing = ids.filter((id) => !ovRows.some((o) => o.parent_sku_id === id));
  const { data: more } = missing.length
    ? await admin.from("marketing_sku_overview").select("parent_sku_id, code, name_th, cover_image_r2_key, label_id").in("parent_sku_id", missing.slice(0, 300))
    : { data: [] };
  const ov = new Map([...ovRows, ...((more ?? []) as Ov[])].map((o) => [o.parent_sku_id, o]));

  const candidates: StorefrontCandidate[] = ids.map((id) => {
    const s = sales.get(id); const o = ov.get(id);
    return {
      parent_sku_id: id, code: o?.code ?? s?.code ?? "", name: (o?.name_th ?? s?.name ?? "").slice(0, 120), image_key: o?.cover_image_r2_key ?? null,
      label: o?.label_id ? labelName.get(o.label_id) ?? null : null,
      sold_30d: s?.sold_30d ?? 0, sold_14d: s?.sold_14d ?? 0, stock_shop: s?.stock_shop ?? null, days_cover: s?.days_cover ?? null,
    };
  });
  const scored = scoreStorefrontCandidates(candidates);
  const send = pickForAi(scored);
  if (!send.length) return NextResponse.json({ error: "แบรนด์นี้ยังไม่มีสินค้าที่มียอดขายหรือมีป้าย Hero/NEW IN — AI ยังไม่มีข้อมูลให้เลือก" }, { status: 400 });

  const c = camp as { name?: string; start_date?: string | null; end_date?: string | null } | null;
  const context = [
    `แบรนด์: ${(brand as { name?: string } | null)?.name ?? "-"}`,
    profile ? `ข้อมูลแบรนด์:\n${profile}` : "",
    c ? `แคมเปญ: ${c.name ?? ""} (${c.start_date ?? "?"} ถึง ${c.end_date ?? "?"})` : "ยังไม่ผูกแคมเปญ — จัดหน้าร้านปกติ",
    goal ? `เป้าหมายจากผู้ใช้: ${goal}` : "",
    current.length ? `บล็อกที่มีอยู่ตอนนี้ (บนลงล่าง): ${current.join(", ")}` : "หน้าร้านยังว่าง",
    "", "บล็อกที่ใช้ได้ (kind: ชื่อ (ร้านที่มี · ต้องใช้อะไร)):", ...blockCatalogLines(),
    "", "สินค้า (รหัส | ชื่อ | คะแนน 0-100 | กลุ่ม | ข้อมูล):",
    ...send.map((r) => `${r.code} | ${r.name} | ${r.score} | ${r.role} | ${r.facts_th.join(", ") || "-"}`),
  ].filter((x) => x !== "").join("\n");

  let out: Record<string, unknown>;
  try {
    out = await aiChat("ai.storefront_plan",
      "คุณคือผู้เชี่ยวชาญการตลาดร้านค้าออนไลน์บน Shopee / Lazada / TikTok Shop ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
      [{ type: "text", text: [
        context, "",
        "งาน: 1) เลือกสินค้าหลักที่ควรขึ้นหน้าร้าน 6-12 ตัว จากรายการเท่านั้น พร้อมเหตุผลสั้น (อ้างตัวเลขจริงที่ให้ ห้ามแต่งตัวเลข)",
        "2) จัดเลย์เอาต์หน้าร้านบนลงล่าง 5-10 บล็อก — ใช้ kind จากรายการเท่านั้น · บล็อกที่ใช้ได้ทุกร้านก่อน · แบนเนอร์ใหญ่บนสุด · สินค้า Hero/ขายดีขึ้นก่อน · ของควรระบายไว้ล่าง · ถ้ามีแคมเปญมีวันจบ ใส่นับถอยหลัง",
        "หัวข้อ/ข้อความเขียน 2 ภาษา (ไทย + อังกฤษ) สั้น กระชับ เหมาะกับหน้าร้าน",
        'ตอบ JSON: {"summary_th":"แนวคิด 1-2 ประโยค","summary_en":"…","picks":[{"code":"รหัส","role":"hero|new|bestseller|clearance|other","reason_th":"…","reason_en":"…"}],"layout":[{"kind":"…","title_th":"…","title_en":"…","text_th":"(เฉพาะบล็อกข้อความ)","text_en":"…","product_codes":["รหัส"],"why_th":"ทำไมวางตรงนี้","why_en":"…"}]}',
      ].join("\n") }], 3000, undefined, { request });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
  const plan = parseStorefrontAiPlan(out, send.map((r) => r.code));
  if (!plan.layout.length && !plan.picks.length) return NextResponse.json({ error: "AI ตอบไม่ตรงรูปแบบ ลองกดใหม่อีกครั้ง" }, { status: 502 });

  const actor = await requestActor(supabaseFromRequest(request));
  await writeAudit(admin, {
    action: "ai_storefront_plan", entityType: "erp_storefront_designs", entityId: str(body.design_id, 40) || null, actorId: actor.id, actorName: actor.name,
    metadata: { brand_id: brandId, campaign_id: campaignId, picks: plan.picks.length, blocks: plan.layout.length, candidates: send.length },
  });
  return NextResponse.json({ candidates: send, plan });
}
