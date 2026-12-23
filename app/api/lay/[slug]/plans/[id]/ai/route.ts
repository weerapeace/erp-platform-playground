/**
 * ✂️ โหมดลูกค้า รอบ 3 — AI สร้างรูปกระเป๋าในเว็บ (ไม่ต้องไป ChatGPT เอง)
 * GET  → { left, reason, quota, used, on } — เหลือกี่รูป (โควตาลิงก์ · เพดานรวมทุกลิงก์ต่อวัน · ศูนย์ AI เปิดอยู่ไหม)
 * POST multipart { bag_key, prompt, images[] (รูปจัดวางที่หน้าจอวาด ≤ 6) }
 *   → จองโควตา (ai_used + 1 แบบกันชนกัน) → GPT Image ผ่านด่านกลาง aiImage (บันทึกค่าใช้จ่ายที่ศูนย์ AI) → เก็บ R2
 *   → ต่อท้ายรูปในใบนั้นของแผน (bags[].results · ใบแรก = ดาว) · AI ล้ม = คืนโควตา
 * ปิดบริการ/งบหมด → 409 (หน้าจอใช้เช็กลิสต์ ChatGPT แทน) · audit ai_generate
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { aiImage, aiAvailable, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { AI_EVENT, customerActor, notifyStaff, type LinkRow } from "@/lib/fabric-lay-customer-server";
import { AI_DAILY_CAP_DEFAULT, LAY_AI_KEY as AI_KEY_LIB, LAY_AI_MAX_REFS, LAY_AI_THB, aiLeft, bangkokDayStartIso } from "@/lib/fabric-lay-customer";
import { MAX_RESULTS, newId, type LayBag } from "@/lib/fabric-lay";
import { PLANS, UUID } from "@/app/api/fabric-lay/_shared";
import { layBad, needLogin, requireLink } from "../../../_ctx";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;
type Ctx = { params: Promise<{ slug: string; id: string }> };
const LINKS = "fabric_lay_customer_links";
const CTX = { userId: null, place: null };
/** ศูนย์ AI: ai.fabric_lay_customer (ต้องตรงกับ LAY_AI_KEY) */
const LAY_AI_KEY: typeof AI_KEY_LIB = "ai.fabric_lay_customer";

async function todayAll(): Promise<number> {
  const { count } = await supabaseAdmin().from("paid_service_usage").select("id", { count: "exact", head: true }).eq("key", LAY_AI_KEY).gte("at", bangkokDayStartIso());
  return count ?? 0;
}
async function status(link: LinkRow) {
  const [all, on] = await Promise.all([todayAll(), aiAvailable(LAY_AI_KEY, CTX)]);
  const a = aiLeft({ quota: link.ai_quota, used: link.ai_used, todayAll: all, dailyCap: AI_DAILY_CAP_DEFAULT });
  return on ? a : { left: 0, reason: "off" as const };
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const s = await status(link);
  return NextResponse.json({ data: { ...s, quota: link.ai_quota, used: link.ai_used }, error: null });
}

/** จอง 1 รูป (กันกดพร้อมกันหลายแท็บ) · คืน false = หมด */
async function reserve(linkId: string): Promise<boolean> {
  const admin = supabaseAdmin();
  for (let i = 0; i < 4; i++) {
    const { data: l } = await admin.from(LINKS).select("ai_used, ai_quota").eq("id", linkId).maybeSingle();
    if (!l || l.ai_used >= l.ai_quota) return false;
    const { data } = await admin.from(LINKS).update({ ai_used: l.ai_used + 1 }).eq("id", linkId).eq("ai_used", l.ai_used).select("id");
    if (data?.length) return true;
  }
  return false;
}
async function refund(linkId: string) {
  const admin = supabaseAdmin();
  for (let i = 0; i < 4; i++) {
    const { data: l } = await admin.from(LINKS).select("ai_used").eq("id", linkId).maybeSingle();
    if (!l || l.ai_used <= 0) return;
    const { data } = await admin.from(LINKS).update({ ai_used: l.ai_used - 1 }).eq("id", linkId).eq("ai_used", l.ai_used).select("id");
    if (data?.length) return;
  }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  if (!UUID.test(id)) return layBad("ไม่พบแผนนี้", 404);
  let form: FormData;
  try { form = await request.formData(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const bagKey = String(form.get("bag_key") ?? "");
  const prompt = String(form.get("prompt") ?? "").trim().slice(0, 4000);
  const files = form.getAll("images").filter((f): f is File => typeof f === "object" && f !== null && "arrayBuffer" in f).slice(0, LAY_AI_MAX_REFS);
  if (!prompt) return layBad("ไม่มีคำสั่งให้ AI");
  if (!files.length) return layBad("ไม่มีรูปจัดวางให้ AI");
  for (const f of files) {
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type)) return layBad("รูปต้องเป็น PNG / JPG / WEBP");
    if (f.size > 10 * 1024 * 1024) return layBad("รูปใหญ่เกิน 10MB");
  }

  const admin = supabaseAdmin();
  const { data: plan } = await admin.from(PLANS.table).select("id, name, bags, is_active, cut_done_at").eq("id", id).eq("customer_link_id", link.id).maybeSingle();
  if (!plan || !plan.is_active) return layBad("ไม่พบแผนนี้", 404);
  if (plan.cut_done_at) return layBad("แผนนี้ตัดผ้าแล้ว แก้ไม่ได้ — ติดต่อพนักงาน");
  const bag = ((plan.bags ?? []) as LayBag[]).find((b) => b.key === bagKey);
  if (!bag) return layBad("ไม่พบกระเป๋าใบนี้ในแผน — กดบันทึกแผนก่อน");
  if ((bag.results?.length ?? 0) >= MAX_RESULTS) return layBad(`รูปของใบนี้ครบ ${MAX_RESULTS} รูปแล้ว — ลบรูปที่ไม่ใช้ก่อน`);

  const s = await status(link);
  if (s.left <= 0) {
    const msg = s.reason === "daily" ? "วันนี้ใช้ AI ครบเพดานของร้านแล้ว — ลองพรุ่งนี้ หรือใช้ ChatGPT ตามเช็กลิสต์" : s.reason === "link" ? "ใช้รูป AI ครบโควตาของลิงก์นี้แล้ว — ทักพนักงานเพื่อขอเพิ่ม หรือใช้ ChatGPT ตามเช็กลิสต์" : "ตอนนี้ปิดการสร้างรูปในเว็บอยู่ — ใช้ ChatGPT ตามเช็กลิสต์แทน";
    return NextResponse.json({ data: null, error: msg, reason: s.reason }, { status: 409 });
  }
  if (!(await reserve(link.id))) return NextResponse.json({ data: null, error: "ใช้รูป AI ครบโควตาของลิงก์นี้แล้ว", reason: "link" }, { status: 409 });

  let gen: { model: string; images: string[]; costThb: number };
  try {
    const refs = await Promise.all(files.map(async (f, i) => ({ bytes: await f.arrayBuffer(), type: f.type, name: `layout-${i + 1}.${f.type.split("/")[1] === "jpeg" ? "jpg" : f.type.split("/")[1]}` })));
    gen = await aiImage(LAY_AI_KEY, prompt, { model: "gpt-image-1", n: 1, size: "1024x1024", quality: "medium", thbPerImage: LAY_AI_THB, refs }, CTX);
  } catch (e) {
    await refund(link.id);
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return NextResponse.json({ data: null, error: "ตอนนี้สร้างรูปในเว็บไม่ได้ — ใช้ ChatGPT ตามเช็กลิสต์แทน", reason: "off" }, { status: 409 });
    console.error("[lay ai]", e);
    return layBad("AI สร้างรูปไม่สำเร็จ (ไม่เสียโควตา) — ลองใหม่อีกครั้ง หรือใช้ ChatGPT ตามเช็กลิสต์", 502);
  }

  const key = `fabric-lay/customer/${link.id}/ai/${crypto.randomUUID()}.png`;
  try { await r2PutObject(key, Buffer.from(gen.images[0], "base64"), "image/png"); }
  catch { await refund(link.id); return layBad("เก็บรูปที่ได้ไม่สำเร็จ กรุณาลองใหม่", 502); }

  // ต่อท้ายรูปในใบนั้น (อ่านแผนล่าสุดอีกรอบ กันทับสิ่งที่บันทึกระหว่างรอ AI)
  const { data: fresh } = await admin.from(PLANS.table).select("bags").eq("id", id).maybeSingle();
  const bags = ((fresh?.bags ?? plan.bags ?? []) as LayBag[]);
  const target = bags.find((b) => b.key === bagKey);
  const result = { key: newId("r"), image: key, at: new Date().toISOString(), ...((target?.results?.length ?? 0) ? {} : { star: true }) };
  if (target) {
    target.results = [...(target.results ?? []), result].slice(0, MAX_RESULTS);
    await admin.from(PLANS.table).update({ bags, updated_at: new Date().toISOString() }).eq("id", id);
  }
  const actor = customerActor(link);
  await writeAudit(admin, {
    action: "ai_generate", entityType: PLANS.table, entityId: id, actorId: actor.actorId, actorName: actor.actorName,
    metadata: { customer_link_id: link.id, bag_key: bagKey, image_key: key, refs: files.length, model: gen.model, est_thb: gen.costThb },
  });
  await notifyStaff(admin, link, AI_EVENT, "ลูกค้าได้รูป AI", `แผน ${plan.name} · ใช้ไป ${link.ai_used + 1}/${link.ai_quota} รูป`);
  const after = await status({ ...link, ai_used: link.ai_used + 1 });
  return NextResponse.json({ data: { result, left: after.left, reason: after.reason }, error: null });
}
