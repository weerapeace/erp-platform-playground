/**
 * /api/ai/plan-ideas — "ให้ AI ช่วยคิด" ในปฏิทินคอนเทนต์ (ปฏิทินรวมแผน · เจ้าของเลือก 2026-12-14 ข้อ 6)
 *   POST { brand_id?, month: "YYYY-MM", count?: 3–15, platforms: [{code,label}],
 *          use: { sales, stock, trends, ai_trends, targets }, targets_unmet?: [{label,count,goal}], pasted?: string }
 *   → AI เสนอไอเดียโพสต์ + เหตุผลสั้น ๆ → บันทึกเป็น "ข้อเสนอ" (แถวคอนเทนต์ plan_state='proposal' + plan_reason)
 *     การ์ดชมพูในปฏิทิน · รับ/ไม่รับทีละใบหรือทั้งหมด · ยังไม่ตอบก็ค้างไว้ (เปิดใหม่ยังอยู่)
 *   ข้อมูลที่ให้ AI (ติ๊กเลือก): ยอดขายขายดี/ขายช้า + สต็อกค้าง (lib/model-sales-stock-server) · บอร์ดเทรนด์ 🔥 · เป้าเดือนที่ยังไม่ถึง (หน้าเว็บคำนวณส่งมา)
 *     · ให้ AI นึกเทรนด์ใหม่เอง (จากความรู้ของ AI — ไม่ได้ค้นเว็บ) · เทรนด์ที่ผู้ใช้วางเอง · การ์ดรู้จักแบรนด์ (brandProfileBlock)
 * ใช้บริการ AI เดียวกับวางแผนแบบ Mass (ai.mass_plan) · สิทธิ์ tasks.create + ai.caption · audit ai_plan_ideas + ต่อแถว (runContentCreate)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { aiChat } from "@/lib/paid-services-server";
import { productDetailModel } from "@/lib/ai-caption";
import { isUuid } from "@/lib/marketing/sku-list";
import { bangkokDateKey } from "@/lib/marketing/content-plan";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadModelSalesStock, sortModels, type ModelSalesStock } from "@/lib/model-sales-stock-server";
import { POST_TYPES } from "@/lib/creative-tasks";
import { runContentCreate } from "@/app/api/creative-content/run-create";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const str = (v: unknown, n = 2000) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate();

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const month = str(body.month, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "เดือนไม่ถูกต้อง" }, { status: 400 });
  const brandId = isUuid(body.brand_id) ? (body.brand_id as string) : null;
  const count = Math.min(15, Math.max(3, Math.round(Number(body.count) || 8)));
  const use = (body.use ?? {}) as Record<string, unknown>;
  const platforms = (Array.isArray(body.platforms) ? body.platforms : []).map((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    return { code: str(o.code, 60), label: str(o.label, 60) };
  }).filter((p) => /^[a-z0-9_-]+$/i.test(p.code)).slice(0, 20);
  const from = `${month}-01`, to = `${month}-${String(lastDay(month)).padStart(2, "0")}`;
  const today = bangkokDateKey(new Date());
  if (to < today) return NextResponse.json({ error: "เดือนนี้ผ่านไปแล้ว — เลือกเดือนปัจจุบันหรือเดือนหน้า" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };

  // ── รวมข้อมูลตามที่ติ๊ก ──
  const ctx: string[] = [];
  const [brandBlock, salesRes, trendsRes, existRes] = await Promise.all([
    brandProfileBlock(admin, brandId, { highlights: true }).catch(() => ""),
    use.sales || use.stock ? loadModelSalesStock(admin, { brandId, sort: "best", limit: 50, planFrom: from, planTo: to }).catch(() => null) : Promise.resolve(null),
    use.trends ? (() => {
      let q = admin.from("erp_creative_trends").select("title, summary, heat, brand_id, end_date").eq("is_active", true).order("updated_at", { ascending: false }).limit(25);
      if (brandId) q = q.or(`brand_id.is.null,brand_id.eq.${brandId}`);
      return q;
    })() : Promise.resolve({ data: [] }),
    (() => {
      let q = admin.from("erp_creative_content").select("title").eq("is_active", true).gte("scheduled_at", `${from}T00:00`).lte("scheduled_at", `${to}T23:59`).limit(80);
      if (brandId) q = q.eq("brand_id", brandId);
      return q;
    })(),
  ]);
  if (brandBlock) ctx.push("ข้อมูลแบรนด์:", brandBlock, "");
  const models: ModelSalesStock[] = salesRes?.rows ?? [];
  if (use.sales && models.length) {
    const best = sortModels(models, "best").filter((r) => r.sold_30d > 0).slice(0, 8);
    if (best.length) ctx.push("สินค้าขายดี 30 วันล่าสุด (รหัส · ชื่อ · ขาย/30วัน):", ...best.map((r) => `- ${r.code} · ${r.name ?? ""} · ${r.sold_30d}`), "");
  }
  if ((use.sales || use.stock) && models.length) {
    const slow = sortModels(models, "slow").filter((r) => r.hint === "slow_high_stock" || (r.stock_shop ?? 0) >= 30).slice(0, 8);
    if (slow.length) ctx.push("สินค้าขายช้า/สต็อกค้าง ควรช่วยดัน (รหัส · ชื่อ · สต็อก · ขาย/30วัน):", ...slow.map((r) => `- ${r.code} · ${r.name ?? ""} · ${r.stock_shop ?? 0} · ${r.sold_30d}`), "");
  }
  const trends = ((trendsRes.data ?? []) as { title: string; summary: string | null; heat: string | null; end_date: string | null }[]).filter((x) => !x.end_date || x.end_date >= from).slice(0, 12);
  if (trends.length) ctx.push("เทรนด์ที่บันทึกไว้ในบอร์ด:", ...trends.map((x) => `- ${x.title}${x.heat ? ` (${x.heat})` : ""}${x.summary ? `: ${x.summary.slice(0, 160)}` : ""}`), "");
  const pasted = str(body.pasted, 4000);
  if (pasted) ctx.push("เทรนด์/ไอเดียที่ผู้ใช้วางมา:", pasted, "");
  const unmet = (Array.isArray(body.targets_unmet) ? body.targets_unmet : []).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { label: str(o.label, 80), count: Number(o.count) || 0, goal: Number(o.goal) || 0 };
  }).filter((x) => x.label && x.goal > x.count).slice(0, 12);
  if (use.targets && unmet.length) ctx.push("เป้าเดือนนี้ที่ยังขาด (ประเภท: มีแล้ว/เป้า) — ช่วยเติมให้ใกล้เป้า:", ...unmet.map((x) => `- ${x.label}: ${x.count}/${x.goal}`), "");
  if (use.ai_trends) ctx.push("ให้คุณนึกเทรนด์/กระแส/เทศกาลที่น่าจะมาในเดือนนี้เองด้วย (จากความรู้ของคุณ) และบอกในเหตุผลว่าเป็นเทรนด์ที่ AI คาดเอง", "");
  const existing = ((existRes.data ?? []) as { title: string | null }[]).map((r) => r.title).filter(Boolean).slice(0, 60);
  if (existing.length) ctx.push("โพสต์ที่มีในเดือนนี้แล้ว (ห้ามเสนอซ้ำเรื่องเดิม):", ...existing.map((x) => `- ${x}`), "");
  if (!ctx.length) return NextResponse.json({ error: "ติ๊กข้อมูลให้ AI อย่างน้อย 1 อย่าง หรือวางเทรนด์ในช่อง" }, { status: 400 });

  const typeCodes = POST_TYPES.map((p) => `${p.value} = ${p.label}`).join(", ");
  const platCodes = platforms.map((p) => `${p.code} = ${p.label}`).join(", ");
  type Idea = { title: string; date: string | null; post_type: string | null; platforms: string[]; reason: string; product: string; brief: string };
  let ideas: Idea[] = [];
  try {
    const out = await aiChat("ai.mass_plan", "คุณคือนักวางแผนคอนเทนต์โซเชียลมีเดียมืออาชีพของร้านค้าออนไลน์ไทย ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น",
      [{ type: "text", text: [
        ...ctx,
        `วันนี้ ${today} — เสนอไอเดียโพสต์ ${count} ชิ้น สำหรับช่วง ${from} ถึง ${to} (วันที่ต้องไม่ก่อนวันนี้)`,
        `ตอบ JSON: {"ideas":[{"title":"หัวข้อสั้น","date":"YYYY-MM-DD หรือ \\"\\" ถ้าไม่ผูกวัน","post_type":"code","platforms":["code"],"product":"รหัสสินค้าจากรายการ หรือ \\"\\"","brief":"ไอเดียรูป/คลิป 1 บรรทัด","reason":"เหตุผลสั้น ๆ 1 ประโยค อ้างข้อมูลที่ใช้ เช่น ขายดี/สต็อกค้าง/เทรนด์/เป้าขาด"}]}`,
        `- post_type ใช้ได้: ${typeCodes}`,
        platCodes ? `- platforms ใช้ได้: ${platCodes}` : "- platforms = []",
        "- กระจายวันทั้งเดือน ไม่กองวันเดียว · ภาษาไทย",
      ].join("\n") }],
      Math.min(6000, 600 + count * 220), await productDetailModel(), { request });
    const validType = new Set(POST_TYPES.map((p) => p.value));
    const validPlat = new Set(platforms.map((p) => p.code));
    ideas = (Array.isArray(out.ideas) ? out.ideas : []).map((x): Idea | null => {
      const o = (x ?? {}) as Record<string, unknown>;
      const title = str(o.title, 120); if (!title) return null;
      const d = str(o.date, 10);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= from && d <= to && d >= today ? d : null;
      const pt = str(o.post_type, 30);
      return {
        title, date, post_type: validType.has(pt) ? pt : null,
        platforms: [...new Set((Array.isArray(o.platforms) ? o.platforms : []).map(String).filter((c) => validPlat.has(c)))],
        reason: str(o.reason, 300), product: str(o.product, 60), brief: str(o.brief, 400),
      };
    }).filter((i): i is Idea => !!i).slice(0, count);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
  if (!ideas.length) return NextResponse.json({ error: "AI ตอบกลับมาไม่มีไอเดียที่ใช้ได้ — ลองกดอีกครั้ง" }, { status: 502 });

  // ── บันทึกเป็นข้อเสนอ (การ์ดชมพู) ──
  const byCode = new Map(models.map((m) => [m.code.toLowerCase(), m.parent_id]));
  const ids: string[] = [];
  for (const i of ideas) {
    const r = await runContentCreate(admin, {
      title: i.title, brand_id: brandId, scheduled_at: i.date ? `${i.date}T10:00` : null, post_type: i.post_type, platforms: i.platforms,
      parent_sku_id: i.product ? byCode.get(i.product.toLowerCase()) ?? null : null, brief: i.brief || null, status: "draft",
      plan_state: "proposal", plan_reason: i.reason || null,
    }, actor, { via: "ai_plan_ideas" });
    if (r.ok) ids.push(r.id);
  }
  await writeAudit(admin, { action: "ai_plan_ideas", entityType: "creative_content", entityId: null, actorId: actor.id, actorName: actor.name,
    metadata: { brand_id: brandId, month, asked: count, created: ids.length, use } });
  return NextResponse.json({ data: { created: ids.length, ids }, error: null });
}
