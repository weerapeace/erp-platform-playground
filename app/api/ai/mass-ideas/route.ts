/**
 * /api/ai/mass-ideas — ไอเดียรายวันของแผน Mass (ปุ่ม "ให้ AI หาไอเดีย" ทั้งช่วง / "ขอไอเดียใหม่" เฉพาะวัน) · กติกา lib/marketing/mass-ideas
 *   POST { ...ค่าที่ตั้งในป๊อป (ชุดเดียวกับ /api/ai/mass-plan), asks: IdeaAsk[], taken?: string[] (หัวข้อที่มี/เลือกไว้แล้ว) }
 *     → { ideas: [{ slot, title, idea, reason, product }], missing (ช่องที่ยังไม่ได้ไอเดีย), calls, model, warnings[] }
 *   + prompt_only: true → { prompt } ไปถาม ChatGPT/Gemini เอง (ฟรี) · + answer: "ข้อความที่วาง" → อ่านคำตอบเป็นไอเดีย (ฟรี)
 * ไม่บันทึกอะไรลงปฏิทิน — ทีมเลือกในป๊อปก่อน แล้วค่อยส่งเข้าร่างจริง
 * สิทธิ์: tasks.create · เรียก AI ในระบบต้องมี ai.caption ด้วย (มีค่าใช้จ่าย) · audit ai_mass_ideas
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { productDetailModel } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { buildMassPlanContext, trendLabel, thaiDateLabel } from "@/lib/marketing/mass-plan";
import { toScheduledIso } from "@/lib/marketing/content-plan";
import { loadMassBrief } from "@/lib/marketing/mass-brief-server";
import { IDEA_BATCH, cleanAsks, ideaPromptLines, readIdeaAnswer, type IdeaAsk, type IdeaProduct, type IdeaRaw } from "@/lib/marketing/mass-ideas";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const promptOnly = body.prompt_only === true, answer = typeof body.answer === "string" ? body.answer.slice(0, 200_000) : null;
  const paid = !promptOnly && answer == null;
  if (paid && !(await apiCan(request, "ai.caption"))) return bad("คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ใช้ปุ่มขอ prompt ไปถาม AI เองได้", 401);

  const admin = supabaseAdmin();
  // อ่านคำตอบที่วางมา ไม่ต้องโหลดยอดขาย/รีวิวซ้ำ
  const loaded = await loadMassBrief(admin, { ...body, fixed: [], photo_keys: [], ...(answer != null ? { sources: [] } : {}) });
  if ("error" in loaded) return bad(loaded.error);
  const { brandId, start, end, brief } = loaded;
  const asks = cleanAsks(body.asks, start, end);
  if (!asks.length) return bad("ยังไม่มีโพสต์ให้คิดไอเดีย — ตั้งจำนวนที่จะลงก่อน");

  const { data: exist, error: exErr } = await admin.from("erp_creative_content").select("title").eq("brand_id", brandId).eq("is_active", true).eq("is_template", false)
    .gte("scheduled_at", toScheduledIso(start, "00:00")).lte("scheduled_at", toScheduledIso(end, "23:59")).limit(80);
  const taken = [...new Set([...(Array.isArray(body.taken) ? body.taken : []).map((x) => String(x).trim().slice(0, 120)), ...((exist ?? []) as { title: string | null }[]).map((x) => (x.title ?? "").trim())])].filter(Boolean).slice(0, 200);
  const context = buildMassPlanContext(brief).join("\n");
  const ask = (list: IdeaAsk[], web: boolean) => [
    `คุณคือนักวางแผนคอนเทนต์โซเชียลมีเดียของแบรนด์ "${brief.brandName}"`, "", context, "", ...ideaPromptLines(list, { taken, web }),
  ].join("\n");
  if (promptOnly) return NextResponse.json({ prompt: ask(asks, body.search_trends !== false), error: null });

  const warnings: string[] = exErr ? ["อ่านโพสต์เดิมในช่วงนี้ไม่สำเร็จ — ไอเดียอาจซ้ำกับของเดิม"] : [];
  let raw: IdeaRaw[] = [], calls = 0, model = "";
  if (answer != null) {
    raw = readIdeaAnswer(answer, asks, taken);
    if (!raw.length) return bad("อ่านคำตอบไม่ออก — คัดลอกคำตอบทั้งก้อน (เริ่มที่ { จบที่ }) แล้ววางใหม่");
  } else {
    model = await productDetailModel();
    const groups = Array.from({ length: Math.ceil(asks.length / IDEA_BATCH) }, (_, i) => asks.slice(i * IDEA_BATCH, (i + 1) * IDEA_BATCH));
    let lastError = "";
    const got = await Promise.all(groups.map(async (list, gi) => {
      try {
        const out = await aiChat("ai.mass_plan", "คุณคือนักวางแผนคอนเทนต์โซเชียลมีเดียมืออาชีพ ตอบเป็น JSON ตามรูปแบบที่ขอเท่านั้น", [{ type: "text", text: [
          ask(list, false),
          ...(groups.length > 1 ? [`- ชุดนี้คือกลุ่มที่ ${gi + 1} จาก ${groups.length} (${thaiDateLabel(list[0].date)} – ${thaiDateLabel(list[list.length - 1].date)}) กลุ่มอื่นคิดแยกกัน ให้หยิบสินค้าและมุมเล่าที่หลากหลาย อย่ากระจุกที่รุ่นขายดีตัวแรก`] : []),
        ].join("\n") }], Math.min(12000, 800 + list.length * 750), model, { request });
        calls++;
        return { list, out: out as unknown };
      } catch (e) { lastError = (e as Error).message; return null; }
    }));
    const seen = [...taken];   // กลุ่มคิดพร้อมกัน → ตัดหัวข้อที่ซ้ำข้ามกลุ่มตรงนี้
    for (const g of got) if (g) { const r = readIdeaAnswer(g.out, g.list, seen); raw.push(...r); seen.push(...r.map((x) => x.title)); }
    if (!raw.length) return bad(lastError || "AI ตอบกลับมาไม่มีไอเดียที่ใช้ได้ — ลองกดอีกครั้ง", 502);
    if (lastError) warnings.push(`บางช่วงคิดไม่สำเร็จ (${lastError}) — กดอีกครั้ง ระบบจะทำต่อเฉพาะที่ยังไม่มี`);
  }

  // รหัสสินค้าที่ AI อ้าง → ผูกเฉพาะที่มีจริง (ไม่เชื่อรหัสที่แต่งขึ้น)
  const codes = [...new Set(raw.map((x) => x.code).filter(Boolean))];
  const byCode = new Map<string, IdeaProduct>();
  if (codes.length) {
    const { data } = await admin.from("marketing_sku_overview").select("parent_sku_id, code, name_th").in("code", codes);
    for (const r of (data ?? []) as { parent_sku_id: string; code: string | null; name_th: string | null }[]) if (r.code) byCode.set(r.code.toLowerCase(), { id: r.parent_sku_id, code: r.code, name: (r.name_th ?? "").slice(0, 120) });
  }
  const ideas = raw.map(({ code, ...x }) => ({ ...x, product: byCode.get(code.toLowerCase()) ?? null }));
  const missing = asks.filter((a) => !ideas.some((x) => x.slot === a.key)).length;
  if (paid) {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    await writeAudit(admin, {
      action: "ai_mass_ideas", entityType: "creative_content", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { brand_id: brandId, start, end, slots: asks.length, ideas: ideas.length, missing, trends: brief.trends?.map(trendLabel) ?? [], calls, model, warnings },
    });
  }
  return NextResponse.json({ ideas, missing, calls, model, warnings, error: null });
}
