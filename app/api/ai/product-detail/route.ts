/**
 * /api/ai/product-detail — ให้ AI "คิดรายละเอียดสินค้า" จากรูป + ข้อมูลที่มีอยู่ (ป๊อป 3 ขั้น · เจ้าของเลือก 2026-12-13 รอบ 6)
 *
 *   POST { parent_id, … } = ร่างเต็ม 1 ครั้ง (ดูรูป + เขียนไทย/อังกฤษ + อ่านวัสดุ/ขนาด/สายจากรูป + แปลสี SKU) ≈ ฿2
 *     → { data: { name_th, name_en, introduction, introduction_en, lines:[{th,en}], description, english_description,
 *                 desc_short_reason, photo, sku_colors, questions, questions_en, suggestions, image_count, … } }
 *   POST { parent_id, part:{ target, how, doc, idx?, count? } } = คิดใหม่เฉพาะส่วน (ชื่อ / Intro / บรรทัด Description) ไม่ส่งรูป ≈ ฿0.3
 *        target "all" = เขียนใหม่ทุกช่องที่สั่ง (fields) จากคำตอบที่ผู้ใช้ตอบ AI — ไม่ส่งรูป ≈ ฿0.5 · idx = บรรทัดที่ให้เขียนใหม่ (ที่เหลือเก็บไว้)
 *   POST { parent_id, sizes_only:true } = อ่านขนาดอย่างเดียว (ของเดิม — เก็บไว้ให้ผู้เรียกเก่า)
 *   GET  ?parent_id= = รูปที่ AI จะดู (แถบรูปในป๊อป)
 *
 * ประหยัดเครดิต: ย่อรูปเหลือด้านยาว 1024 ก่อนส่ง · จำรูปไว้ 5 นาที (CACHE_POINT — "คิดใหม่ทั้งหมด" ภายใน 5 นาทีจ่ายค่ารูป ~10%)
 * ขนาด/น้ำหนัก: ตัวเลขที่เขียนในรูปใช้ได้เลย · ไม่มี = AI ประมาณ (ติดป้าย "AI เดา" ให้ตรวจ) · ตัวเลขที่ประมาณห้ามลงข้อความ
 * ความจำ ชอบ/ไม่ชอบ/กฎ = ชุดเดียวกับป๊อปจุดเด่น (lib/desc-ai-memory · ui_config desc_ai_memory)
 * สิทธิ์: ai.caption · prompt = ทะเบียน 4 ระดับเดิม (platform product_detail · ตั้งรายแบรนด์ได้)
 */
import { NextRequest, NextResponse } from "next/server";
import { ECONOMY_MODEL } from "@/lib/ai-caption-models";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { productDetailModel, imageParts, imagesToDataUrls, openAiKey, PRODUCT_FIELD_KEYS } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { CACHE_POINT } from "@/lib/claude-ai";
import { FIELD_SHAPE, loadProductWritingFacts, loadWritingPrompts } from "@/lib/product-writing-context-server";
import { parentImageKeyGroups, parentImageKeys } from "@/lib/product-image-keys";
import { POPUP_WRITING_RULES, cleanTemplate, templateInstruction } from "@/lib/ai-draft-setup";
import { DESC_AI_MEMORY_KEY, isSimilar, memoryFor, normalizeMemory } from "@/lib/desc-ai-memory";
import {
  DESC_MAX_LINES, NAME_MAX, PHOTO_READ_RULES, applySkuColorTranslations, cleanStyle, styleInstruction, cleanLine, codeParts, draftLengthRules, joinLines, normalizePhotoRead,
  normalizeQuestionTypes, pairLines, partInstruction, previousModels, skuColorsToTranslate, type DraftLine, type PartHow, type PartTarget, type SkuColorRow,
} from "@/lib/product-detail-draft";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const MAX_IMG = 10;   // เจ้าของขอ 10 รูป — รูปสเปค/อินโฟกราฟิกมักอยู่รูปท้าย ๆ
const IMG_SIDE = 1024; // ย่อรูปก่อนส่ง (เจ้าของเลือก 2026-12-13 · ร่าง ≈ ฿2)

const FALLBACK = [
  "คุณคือนักเขียนรายละเอียดสินค้าสำหรับร้านค้าออนไลน์ไทย (Shopee/Lazada/TikTok)",
  "เขียนจากสิ่งที่เห็นในรูปและข้อมูลที่ให้มาเท่านั้น ห้ามแต่งคุณสมบัติที่ไม่เห็น เช่น วัสดุแท้/กันน้ำ/มาตรฐาน ถ้าไม่มีข้อมูล",
  "ห้ามใส่ราคา",
  "โทนสุภาพ อ่านง่าย ชวนซื้อแต่ไม่โฆษณาเกินจริง",
].join(" · ");

type PartDoc = { name_th?: string; name_en?: string; introduction?: string; introduction_en?: string; lines?: { th?: string; en?: string; keep?: boolean }[] };
type Body = {
  parent_id?: string;
  extra?: string;
  /** คำตอบของผู้ใช้ต่อคำถามที่ AI ถามกลับรอบก่อน / หัวข้อตามประเภท */
  answers?: { q?: string; a?: string }[];
  /** ให้เขียนแค่บางกลุ่มช่อง — "name" | "intro" | "desc" (ไม่ส่ง = ทุกกลุ่ม) */
  fields?: string[];
  /** ชุดแม่แบบ (Theme) ที่เลือกในป๊อป */
  template?: unknown;
  /** ข้อมูลที่ผู้ใช้เลือก/กรอกในป๊อป — บรรทัดละเรื่อง */
  facts?: string[];
  /** รูปที่ผู้ใช้เอาออกจากชุดที่ให้ AI ดู (R2 key) */
  skip_keys?: string[];
  /** อ่านแค่ตัวเลขขนาดจากรูป (ของเดิม) */
  sizes_only?: boolean;
  /** ให้ AI อ่านวัสดุ/ขนาด/น้ำหนัก/สาย/ชิ้นในชุด/ลายจากรูปในรอบร่างเดียวกัน (ป๊อป 3 ขั้น) */
  photo?: boolean;
  /** แปลสี SKU ที่ขาดอีกภาษา (ไทย ↔ อังกฤษ) ในรอบร่างเดียวกัน */
  colors?: boolean;
  /** อ่าน 10 รุ่นก่อนหน้า (prefix เดียวกัน) เป็นตัวอย่างการเขียน */
  examples?: boolean;
  /** ช่อง "บอก AI" ตอนคิดใหม่ */
  hint?: string;
  /** รุ่นที่เลือกเฉพาะครั้งนี้ (ECONOMY_MODEL เท่านั้น · ไม่ส่ง = รุ่นของทีม) */
  model?: string;
  /** สไตล์การเขียน standard | short | story */
  style?: string;
  /** ค่าที่ผู้ใช้เปลี่ยนในป๊อปแต่ยังไม่บันทึก (แบรนด์ / Collection / ชื่อรุ่น) */
  override?: { brand_id?: string | null; collection_name?: string | null; model_name?: string | null };
  /** คิดใหม่เฉพาะส่วน (ไม่ส่งรูป) */
  part?: { target?: string; how?: string; doc?: PartDoc; idx?: number[]; count?: number };
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET ?parent_id= → { data: { keys, groups, max } } รูปที่ AI จะดู (ลำดับเดียวกับตอนเขียน) แบ่งกลุ่ม Parent / Description / SKU ลูก
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption)" }, { status: 401 });
  const parentId = (new URL(request.url).searchParams.get("parent_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ error: "ต้องระบุ parent_id" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: p } = await admin.from("parent_skus_v2").select("cover_image_r2_key").eq("id", parentId).maybeSingle();
  if (!p) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });
  const list = await parentImageKeyGroups(admin, parentId, (p.cover_image_r2_key as string | null) ?? null, MAX_IMG * 3);
  return NextResponse.json({ data: { keys: list.map((x) => x.key), groups: Object.fromEntries(list.map((x) => [x.key, x.group])), max: MAX_IMG }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "ai.caption")))
    return NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI (ai.caption) — ขอสิทธิ์จากผู้ดูแลระบบ" }, { status: 401 });
  if (!openAiKey())
    return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY ใน Vercel (Settings → Environment Variables) แล้ว redeploy" }, { status: 400 });

  let body: Body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const parentId = (body.parent_id ?? "").trim();
  const extra = (body.extra ?? "").trim().slice(0, 500);
  const hint = (body.hint ?? "").trim().slice(0, 400);
  if (!parentId) return NextResponse.json({ error: "ต้องระบุ parent_id" }, { status: 400 });

  const ALL_FIELDS = ["name", "intro", "desc"];
  const asked = Array.isArray(body.fields) ? body.fields.map((f) => String(f).trim()).filter((f) => ALL_FIELDS.includes(f)) : [];
  const pickFields = asked.length ? [...new Set(asked)] : ALL_FIELDS;

  const tpl = cleanTemplate(body.template);
  const tplText = tpl ? templateInstruction(tpl) : "";
  const popupFacts = (Array.isArray(body.facts) ? body.facts : [])
    .map((x) => String(x ?? "").trim().slice(0, 400)).filter(Boolean).slice(0, 30)
    .map((x) => `- ${x}`).join("\n");

  const admin = supabaseAdmin();
  const wf = await loadProductWritingFacts(admin, parentId);
  if (!wf) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });
  const p = wf.p;

  // แบรนด์ที่เลือกในป๊อป (ยังไม่บันทึก) ชนะของเดิม — คำสั่ง/ความจำจะได้ตรงแบรนด์ใหม่
  const ov = body.override ?? {};
  const ovBrand = typeof ov.brand_id === "string" && UUID_RE.test(ov.brand_id) ? ov.brand_id : null;
  const brandId = ovBrand ?? wf.brandId;
  let brandName = wf.brandName;
  if (ovBrand && ovBrand !== wf.brandId) {
    const { data: b } = await admin.from("brands").select("name").eq("id", ovBrand).maybeSingle();
    brandName = (b as { name?: string } | null)?.name ?? brandName;
  }
  const collName = ov.collection_name !== undefined ? (String(ov.collection_name ?? "").trim() || null) : wf.collectionName;
  const modelName = String(ov.model_name ?? "").trim().slice(0, 80);

  // ── โหมดอ่านขนาดอย่างเดียว (ของเดิม) ──
  if (body.sizes_only) return sizesOnly(request, admin, parentId, p, body);

  // ── คำสั่ง (prompt) + ความจำ ชอบ/ไม่ชอบ/กฎ ──
  const [{ custom, fieldPrompts }, memRes] = await Promise.all([
    loadWritingPrompts(brandId),
    admin.from("ui_config").select("value").eq("key", DESC_AI_MEMORY_KEY).maybeSingle(),
  ]);
  const memory = memoryFor(normalizeMemory((memRes.data as { value?: unknown } | null)?.value ?? null), brandId);
  const memoryText = [
    memory.liked.length ? `ข้อความที่ผู้ใช้ "ชอบ" (ใส่เมื่อเหมาะกับสินค้านี้เท่านั้น):\n${memory.liked.slice(0, 30).map((e) => `- ${e.text}`).join("\n")}` : "",
    memory.disliked.length ? `ข้อความที่ผู้ใช้ "ไม่ชอบ" (ห้ามเขียนข้อความนี้หรือความหมายคล้ายกันเด็ดขาด):\n${memory.disliked.slice(0, 40).map((e) => `- ${e.text}`).join("\n")}` : "",
    memory.rules.length ? `กฎที่ผู้ใช้ตั้งไว้ (ต้องทำตาม):\n${memory.rules.slice(0, 25).map((e) => `- ${e.text}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  const disliked = memory.disliked.map((e) => e.text);
  const hasCustom = !!custom.trim();
  const hasFieldPrompts = Object.keys(fieldPrompts).length > 0;
  const photoOn = body.photo === true;

  // ── ข้อมูลสินค้า (บริบท) ──
  const answerTxt = (body.answers ?? [])
    .filter((a) => a && a.q && a.a).slice(0, 20)
    .map((a) => `- ${String(a.q).slice(0, 200)} → ${String(a.a).slice(0, 300)}`).join("\n");
  const factsText = [
    `รหัสสินค้า: ${p.code ?? "-"}`,
    brandName ? `แบรนด์: ${brandName}` : "",
    wf.brandCard,
    collName ? `Collection (คอลเลกชัน): ${collName}` : "Collection (คอลเลกชัน): ไม่มี — สินค้าตัวนี้ไม่ได้ระบุคอลเลกชัน ห้ามเดาหรือหยิบคำจากชื่อเดิมมาใช้เป็น Collection",
    modelName ? `ชื่อรุ่น (Model name): ${modelName}` : "",
    wf.categoryName ? `หมวดสินค้า: ${wf.categoryName}` : "",
    wf.tagNames.length ? `แท็ก: ${wf.tagNames.join(", ")}` : "",
    wf.colors.length ? `สี/ลายที่มีขาย (${wf.colors.length} แบบ): ${wf.colors.join(", ")}` : "",
    wf.variants.length ? `ไซซ์/แบบย่อยที่มีจริง: ${wf.variants.join(", ")}` : "",
    wf.priceText ? `ราคาขาย: ${wf.priceText} (ใช้เป็นบริบทได้ แต่ห้ามเขียนราคาลงในข้อความ)` : "",
    p.name_th ? `ชื่อเดิม (ไทย): ${p.name_th}` : "",
    p.introduction ? `Introduction เดิม: ${String(p.introduction).slice(0, 600)}` : "",
    p.description ? `Description เดิม: ${String(p.description).slice(0, 900)}` : "",
    wf.sizeText ? `ขนาดที่วัดไว้แล้วในระบบ: ${wf.sizeText}` : "",
    wf.ruleHints ? `ข้อมูลประจำสินค้าประเภทนี้ (ตั้งไว้ล่วงหน้า เชื่อถือได้): ${wf.ruleHints}` : "",
    extra ? `ข้อมูลเพิ่มเติมจากผู้ใช้ (เชื่อถือได้ ให้ใช้): ${extra}` : "",
    popupFacts ? `ข้อมูลที่ผู้ใช้เลือก/กรอกในป๊อป (เชื่อถือได้ ให้ใช้ให้ครบ):\n${popupFacts}` : "",
    answerTxt ? `ผู้ใช้ตอบคำถามแล้ว (เชื่อถือได้ ให้ใช้และห้ามถามซ้ำ):\n${answerTxt}` : "",
  ].filter(Boolean).join("\n");

  // ── กติกาที่ใช้ร่วมกันทั้งร่างเต็มและคิดใหม่เฉพาะส่วน ──
  const ruleBlock = [
    ...(hasCustom ? [
      "กติกาพื้นฐาน (คำสั่งของผู้ใช้ด้านล่างสำคัญกว่า ถ้าขัดกันให้ทำตามผู้ใช้):",
      "- ห้ามเขียนหัวข้อที่ไม่มีข้อมูล — ถ้าไม่มีข้อมูล ให้ตัดบรรทัดนั้นทิ้ง",
      "- ข้อมูลจริง (น้ำหนัก ประกัน ไซซ์ สี) ให้ใช้ในช่อง introduction/description — ห้ามยัดลงในชื่อสินค้า เว้นแต่คำสั่งเฉพาะช่องชื่อสินค้าสั่งให้ใส่",
      "- ชื่อสินค้าให้ทำตามคำสั่งเฉพาะช่องเป๊ะ ๆ ห้ามเติมอะไรเกินกว่าที่คำสั่งบอก (ห้ามไล่รายชื่อสีทุกสี)",
    ] : [
      "กติกาการเขียนให้ได้คุณภาพ:",
      "- ห้ามเขียนหัวข้อที่ไม่มีข้อมูล เช่น 'อุปกรณ์เสริม: ไม่มี' — ถ้าไม่มีข้อมูล ให้ตัดบรรทัดนั้นทิ้งเลย",
      "- ใช้คำที่คนไทยเขียนจริง เช่น วัสดุ / ขนาด / การใช้งาน / ในชุด",
      "- ห้ามเขียนคำซ้ำซ้อนแบบ 'ขนาดสินค้า: ขนาด L ...' → เขียน 'ขนาด: L 37-41 นิ้ว · M 33-37 นิ้ว'",
      "- Description เรียงจากสิ่งที่ลูกค้าสนใจก่อน (วัสดุ → ขนาด/ไซซ์ → การใช้งาน → ประกัน)",
      "",
      "ตัวอย่างบรรทัด Description ที่ดี (เลียนแบบสไตล์นี้ ไม่ใช่ลอกเนื้อหา):",
      "- วัสดุ: หนังวัวแท้ผิวเรียบ เย็บขอบเก็บงานเรียบร้อย ยิ่งใช้ยิ่งขึ้นเงา",
      "- ไซซ์: S (29-33 นิ้ว) · M (33-37 นิ้ว) · L (37-41 นิ้ว) — วัดรอบเอวจริงแล้วเลือกไซซ์ที่ครอบ",
      "- สลักชื่อบนสายได้ตามต้องการ เหมาะเป็นของขวัญให้คนสำคัญ",
    ]),
    "",
    "กติกาเรื่องตัวเลข:",
    "- ในข้อความ Introduction / Description ห้ามใส่ตัวเลขขนาด/น้ำหนักที่ไม่ได้ 'เขียนอยู่ในรูป' หรือ 'ให้ไว้ในข้อมูล' (ตัวเลขที่ประมาณเองห้ามลงข้อความ)",
    "- ห้ามเดาประกัน — ใช้เฉพาะที่ผู้ใช้เลือกในข้อมูล",
    ...(hasCustom ? [
      "",
      "════════ คำสั่งของเจ้าของร้าน (สำคัญที่สุด — ทำตามนี้เป็นหลัก) ════════",
      custom.trim(),
      "════════════════════════════════════════════════",
      "ถ้าคำสั่งด้านบนนี้ขัดกับกติกาก่อนหน้า ให้ทำตามคำสั่งของเจ้าของร้าน",
      "(ยังคงห้าม: แต่งข้อมูลที่มองไม่เห็น · เขียนตัวเลขขนาดที่ประมาณเองลงข้อความ · ตอบไม่เป็น JSON ตามคีย์ที่กำหนด)",
    ] : []),
    ...(wf.ruleInstruction ? ["", "คำสั่งเพิ่มสำหรับสินค้าประเภทนี้ (ทำร่วมกับคำสั่งเจ้าของร้าน):", wf.ruleInstruction] : []),
    ...(tplText ? ["", tplText] : []),
    ...(styleInstruction(cleanStyle(body.style)) ? ["", styleInstruction(cleanStyle(body.style))] : []),
    "", POPUP_WRITING_RULES,
    "", draftLengthRules(NAME_MAX),
    ...(wf.ruleTopics.length ? ["", "หัวข้อที่ควรมีใน Description (ถ้าดูจากรูปไม่ออก ให้ถามใน questions):", ...wf.ruleTopics.map((t) => `- ${t}`)] : []),
    ...(hasFieldPrompts ? [
      "",
      "════════ คำสั่งเฉพาะแต่ละช่อง (สำคัญสูงสุด — ทับทุกข้อด้านบน) ════════",
      ...PRODUCT_FIELD_KEYS.filter(({ field }) => fieldPrompts[field]).map(({ field, label, en }) =>
        [`▸ ${field} (${label}) — ใช้กับ ${en} ด้วย โดย ${en} = ฉบับแปลอังกฤษของ ${field}:`, fieldPrompts[field], FIELD_SHAPE[field] ? `[${FIELD_SHAPE[field]}]` : ""].filter(Boolean).join("\n")),
      "ห้ามเขียน Checklist / คำแนะนำรูป / คำถาม ลงในข้อความของช่องใด ๆ (ใส่ใน questions / suggestions แทน)",
      "════════════════════════════════════════════════",
    ] : []),
  ];

  // ผู้ใช้เลือก "ประหยัด" เฉพาะครั้งนี้ — รับแค่รุ่นประหยัดตัวเดียว (รุ่นที่แพงกว่าของทีม ตั้งที่ศูนย์ AI เท่านั้น)
  const forceModel = body.model === ECONOMY_MODEL ? ECONOMY_MODEL : null;
  const model = forceModel ?? (await productDetailModel());
  const aiCtx = { request, forceModel };
  const sb = supabaseFromRequest(request);
  const actor = async () => { try { const { data: u } = await sb.auth.getUser(); return { id: u?.user?.id ?? null, name: u?.user?.email ?? null }; } catch { return { id: null, name: null }; } };

  // ════════ คิดใหม่เฉพาะส่วน (ไม่ส่งรูป) ════════
  if (body.part) {
    const target = (["name", "intro", "desc", "all"].includes(String(body.part.target)) ? body.part.target : "desc") as PartTarget;
    const how = (["redo", "shorter", "longer", "lines", "fill"].includes(String(body.part.how)) ? body.part.how : "redo") as PartHow;
    const doc = body.part.doc ?? {};
    const lines = (Array.isArray(doc.lines) ? doc.lines : []).slice(0, 20).map((l) => ({ th: cleanLine(l?.th), en: cleanLine(l?.en), keep: l?.keep !== false }));
    const idx = (Array.isArray(body.part.idx) ? body.part.idx : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < lines.length);
    const count = target === "all"
      ? (pickFields.includes("desc") ? Math.max(0, Math.min(DESC_MAX_LINES, Number(body.part.count) || idx.length)) : 0)
      : target === "desc" ? (how === "longer" ? Math.min(DESC_MAX_LINES, idx.length + 4) : how === "fill" ? Math.max(1, Math.min(8, Number(body.part.count) || 1)) : Math.max(1, idx.length)) : 1;
    const marks = target === "desc" || target === "all";
    const docText = [
      "ข้อความปัจจุบันในป๊อป:",
      `ชื่อสินค้า: ${String(doc.name_th ?? "").slice(0, 200)} | ${String(doc.name_en ?? "").slice(0, 200)}`,
      `Introduction: ${String(doc.introduction ?? "").slice(0, 1500)}`,
      "Description:",
      ...lines.map((l, i) => `${i + 1}. ${l.th}${l.en ? ` | ${l.en}` : ""}${marks ? (idx.includes(i) ? "   ← ให้เขียนใหม่" : "   (เก็บไว้ ห้ามซ้ำ)") : ""}`),
    ].join("\n");
    let out: Record<string, unknown>;
    try {
      out = await aiChat("ai.product_detail", [
        ...(hasCustom ? [] : [FALLBACK, ""]),
        ...ruleBlock,
        "",
        "ตอบเป็น JSON เท่านั้น ตามรูปแบบในคำสั่งท้ายสุด (ภาษาอังกฤษ = แปลจากภาษาไทยให้ตรงกัน)",
      ].join("\n"), [{ type: "text", text: [
        factsText, memoryText, docText,
        hint ? `ผู้ใช้บอก AI เพิ่ม (ทำตามนี้): ${hint}` : "",
        `คำสั่งรอบนี้: ${partInstruction(target, how, { count, fields: pickFields })}`,
      ].filter(Boolean).join("\n\n") }], target === "all" ? 2400 : 1100, model, aiCtx);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "AI ตอบกลับไม่สำเร็จ" }, { status: 502 });
    }
    const data: Record<string, unknown> = { target, how };
    const wantName = target === "name" || (target === "all" && pickFields.includes("name"));
    const wantIntro = target === "intro" || (target === "all" && pickFields.includes("intro"));
    if (wantName) {
      data.name_th = fixName(String(out.name_th ?? ""), p.code);
      data.name_en = fixName(String(out.name_en ?? ""), p.code);
    }
    if (wantIntro) {
      data.introduction = String(out.introduction ?? "").trim().slice(0, 2000);
      data.introduction_en = String(out.introduction_en ?? "").trim().slice(0, 2000);
    }
    if (target === "desc" || (target === "all" && count > 0)) {
      const kept = lines.filter((_, i) => !idx.includes(i)).map((l) => l.th);
      const raw = Array.isArray(out.lines) ? out.lines : [];
      const got: DraftLine[] = raw.map((x) => (x && typeof x === "object" ? { th: cleanLine((x as Record<string, unknown>).th), en: cleanLine((x as Record<string, unknown>).en) } : { th: "", en: "" }))
        .filter((l) => l.th && !disliked.some((d) => isSimilar(d, l.th)) && !kept.some((k) => isSimilar(k, l.th)))
        .slice(0, count);
      data.lines = got;
      data.desc_short_reason = String(out.desc_short_reason ?? "").trim().slice(0, 200);
    }
    if (!data.name_th && !data.introduction && !(Array.isArray(data.lines) && data.lines.length))
      return NextResponse.json({ error: "AI ไม่ได้ส่งข้อความกลับมา — ลองกดอีกครั้ง หรือพิมพ์บอก AI ให้ชัดขึ้น" }, { status: 502 });
    try {
      const a = await actor();
      await writeAudit(admin, { action: "ai_product_detail", entityType: "parent_skus_v2", entityId: parentId, actorId: a.id, actorName: a.name,
        metadata: { code: p.code ?? null, part: `${target}:${how}`, has_hint: !!hint, model } });
    } catch { /* audit ล้มไม่ควรทำให้ผู้ใช้เสียงาน */ }
    return NextResponse.json({ data, error: null });
  }

  // ════════ ร่างเต็ม ════════
  // รูป (ย่อก่อนส่ง) · รูปที่ผู้ใช้ติ๊กเอาออก = ข้ามแล้วเติมรูปถัดไป
  const skip = new Set((Array.isArray(body.skip_keys) ? body.skip_keys : []).map((k) => String(k)).slice(0, 40));
  const [keys, colorRows, exampleRows, catRows] = await Promise.all([
    parentImageKeys(admin, parentId, (p.cover_image_r2_key as string | null) ?? null, MAX_IMG + skip.size).then((ks) => ks.filter((k) => !skip.has(k)).slice(0, MAX_IMG)),
    body.colors
      ? admin.from("skus_v2").select("id, code, color_th, color").eq("parent_sku_id", parentId).not("is_active", "is", false).order("code").limit(200)
        .then((r) => skuColorsToTranslate(((r.data ?? []) as SkuColorRow[])).slice(0, 60))
      : Promise.resolve([] as SkuColorRow[]),
    body.examples && codeParts(p.code)
      ? admin.from("parent_skus_v2").select("code, name_th, introduction, description").ilike("code", `${codeParts(p.code)?.prefix}%`).not("description", "is", null).limit(300)
        .then((r) => previousModels(String(p.code ?? ""), ((r.data ?? []) as { code: string | null; name_th: string | null; introduction: string | null; description: string | null }[]), 10))
      : Promise.resolve([] as { code: string | null; name_th: string | null; introduction: string | null; description: string | null }[]),
    // หมวดกลางสำหรับลงขาย — ให้ AI เลือกจากรายการที่มีจริงเสมอ (เจ้าของสั่ง 2026-12-14) · ส่งเป็นเลขลำดับ (ประหยัด token + จับคู่กลับแน่นอน)
    //   ปุ่ม AI รายช่อง (ไม่ส่ง photo) ไม่ใช้ผลนี้ → ไม่ส่งรายการหมวด ประหยัดค่า AI
    photoOn ? admin.from("platform_central_categories").select("id, name, name_en").not("is_active", "is", false).order("sort_order").limit(200)
      .then((r) => (r.data ?? []) as { id: string; name: string; name_en: string | null }[]) : Promise.resolve([] as { id: string; name: string; name_en: string | null }[]),
  ]);
  const images = keys.length ? await imagesToDataUrls(keys, { maxSide: IMG_SIDE }) : [];

  const shape = [
    "ตอบเป็น JSON เท่านั้น ตามรูปแบบนี้:",
    `{"name_th":"ชื่อสินค้าภาษาไทย","name_en":"ฉบับภาษาอังกฤษของ name_th",`,
    `"introduction":"ข้อความโปรยเปิดภาษาไทย","introduction_en":"ฉบับภาษาอังกฤษของ introduction",`,
    `"desc_th":["บรรทัด Description ภาษาไทย ข้อละ 1 เรื่อง"],"desc_en":["ฉบับอังกฤษ เรียงตรงกับ desc_th"],"desc_short_reason":"ถ้าเขียนได้ไม่ถึงขั้นต่ำ บอกเหตุผลสั้น ๆ ไม่งั้นเว้นว่าง",`,
    ...(photoOn ? [`"photo":{"materials":["วัสดุ"],"materials_en":["material"],"size_length_cm":ตัวเลขหรือ null,"size_height_cm":ตัวเลขหรือ null,"size_thickness_cm":ตัวเลขหรือ null,"weight_g":ตัวเลขหรือ null,"size_from":"written|estimate|none","odd_size":true/false,"has_strap":true/false/null,"has_handle":true/false/null,"strap_drop_cm":ตัวเลขหรือ null,"strap_drop_max_cm":ตัวเลขหรือ null,"handle_drop_cm":ตัวเลขหรือ null,"pieces":"ของในชุด","pattern":"ลาย/สีหลัก","source":"อ่านมาจากรูปไหน"},`] : []),
    ...(colorRows.length ? [`"sku_colors":[{"code":"รหัส SKU","th":"ชื่อสีภาษาไทย","en":"English colour name"}],`] : []),
    ...(catRows.length ? [`"platform_category":{"no":เลขหมวดที่ตรงที่สุด,"confident":true/false,"alternatives":[เลขหมวดสำรองอีก 2 ตัว]},`] : []),
    `"questions":["คำถามภาษาไทยที่อยากถามผู้ใช้ ถ้าไม่แน่ใจ (สูงสุด 5 ข้อ)"],"questions_en":["คำถามชุดเดียวกันฉบับอังกฤษ"],`,
    `"question_types":[{"type":"yesno|number|text","unit":"หน่วยภาษาไทย ถ้า type=number เช่น ซม.","unit_en":"unit เช่น cm"}],`,
    `"suggestions":["สิ่งที่ควรเติมข้อมูลในระบบ (สูงสุด 5 ข้อ)"]}`,
    ...(pickFields.length < 3 ? ["",
      `⚠️ รอบนี้ให้เขียนแค่: ${pickFields.map((f) => ({ name: "ชื่อสินค้า (name_th + name_en)", intro: "Introduction (ไทย + อังกฤษ)", desc: "Description (desc_th + desc_en)" }[f] ?? f)).join(" · ")}`,
      "ช่องข้อความที่ไม่ได้สั่ง ให้ตอบเป็นค่าว่าง (\"\" หรือ []) — ของเดิมในระบบจะไม่ถูกแตะ",
    ] : []),
    "ห้ามใส่คีย์อื่นนอกจากนี้",
  ];
  const system = [
    ...(hasCustom ? [] : [FALLBACK, ""]),
    ...shape, "",
    ...ruleBlock,
    ...(photoOn ? ["", PHOTO_READ_RULES] : []),
    ...(catRows.length ? ["", "หมวดกลางสำหรับลงขาย: เลือก 1 หมวดจากรายการนี้เสมอ (ห้ามตอบหมวดนอกรายการ ห้ามเว้นว่าง) · ดูจากรูป + ชื่อ + ประเภทสินค้า · ไม่มั่นใจ = confident:false แล้วใส่หมวดใกล้เคียงอีก 2 ตัวใน alternatives",
      catRows.map((c, i) => `${i + 1}. ${c.name}${c.name_en ? ` (${c.name_en})` : ""}`).join("\n")] : []),
    ...(colorRows.length ? ["", "สี SKU: แปลชื่อสีให้ฝั่งที่ขาด (ไทย ↔ อังกฤษ) ใช้คำที่ร้านค้าออนไลน์ไทยใช้จริง เช่น Navy → กรมท่า · แดง → Red · คงฝั่งที่มีอยู่ไว้ตามเดิม ใส่ใน sku_colors ทุกรหัสที่ให้มา"] : []),
    "",
    "กติกาเรื่องคำถาม: เขียนข้อความให้ครบทุกช่องก่อนเสมอ ห้ามรอคำตอบ · ส่วนที่ไม่แน่ใจให้เขียนแบบกลาง ๆ · ไม่มีอะไรต้องถาม = []",
    "- question_types เรียงตรงกับ questions ทีละข้อ: yesno = ตอบได้แค่ ใช่/ไม่ใช่ · number = ตอบเป็นตัวเลขตัวเดียว (ใส่หน่วยใน unit/unit_en) · text = ต้องพิมพ์อธิบาย",
    "- ถ้าถามแบบใช่/ไม่ใช่ได้ ให้ถามแบบนั้น (ผู้ใช้กดตอบได้เลย) · ถามขนาด/จำนวน ให้ถามทีละค่าเป็น number",
  ].join("\n");

  const examplesText = exampleRows.length ? [
    `ตัวอย่างงานเขียนของรุ่นก่อนหน้าในแบรนด์เดียวกัน ${exampleRows.length} รุ่น (ดูสไตล์/โครงสร้าง/น้ำเสียง — ห้ามลอกข้อมูลที่ไม่ตรงกับสินค้านี้):`,
    ...exampleRows.map((r) => [`▸ ${r.code}`, r.name_th ? `ชื่อ: ${String(r.name_th).slice(0, 140)}` : "", r.introduction ? `Intro: ${String(r.introduction).slice(0, 420)}` : "", `Description: ${String(r.description ?? "").slice(0, 520)}`].filter(Boolean).join("\n")),
  ].join("\n\n") : "";
  const colorText = colorRows.length
    ? `สี SKU ที่ขาดอีกภาษา (แปลให้ครบทุกรหัส):\n${colorRows.map((r) => `- ${r.code}: ไทย = ${r.color_th?.trim() || "(ว่าง)"} · อังกฤษ = ${r.color?.trim() || "(ว่าง)"}`).join("\n")}`
    : "";
  const tail = hasFieldPrompts
    ? ["กติกาที่ต้องตรวจก่อนตอบ (คำสั่งเฉพาะช่อง — ทำให้ครบทุกข้อ):",
      ...PRODUCT_FIELD_KEYS.filter(({ field }) => fieldPrompts[field])
        .map(({ field, en }) => [`▸ ${field} (และ ${en} = ฉบับแปล):`, fieldPrompts[field], FIELD_SHAPE[field] ? `[${FIELD_SHAPE[field]}]` : ""].filter(Boolean).join("\n"))].join("\n")
    : "";

  let out: Record<string, unknown>;
  try {
    // ลำดับ = ตัวอย่างรุ่นก่อน → รูป → [จำไว้ 5 นาที] → ข้อมูลที่เปลี่ยนได้ (คำบอก AI / ความจำ / คำตอบ) — ส่วนหน้าเหมือนเดิม = จำได้
    out = await aiChat("ai.product_detail", system, [
      ...(examplesText ? [{ type: "text", text: examplesText }] : []),
      ...imageParts(images, "high"),
      { type: CACHE_POINT },
      { type: "text", text: [
        factsText,
        images.length ? `มีรูปสินค้าให้ดู ${images.length} รูป` : "ไม่มีรูปให้ดู — เขียนจากข้อมูลข้อความเท่านั้น และเขียนแบบไม่ระบุรายละเอียดที่มองไม่เห็น",
        colorText, memoryText,
        hint ? `ผู้ใช้บอก AI เพิ่ม (ทำตามนี้): ${hint}` : "",
      ].filter(Boolean).join("\n\n") },
      ...(tail ? [{ type: "text", text: tail }] : []),
    ], 3200, model, aiCtx);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "AI ตอบกลับไม่สำเร็จ" }, { status: 502 });
  }

  const str = (k: string, max: number) => String(out[k] ?? "").trim().slice(0, max);
  const looksLikeLabelDump = (s: string): boolean => {
    const labels = ["ชื่อสินค้า:", "แบรนด์:", "ประเภทสินค้า:", "วัสดุ:", "สีที่มี:", "กลุ่มลูกค้า:", "สไตล์สินค้า:", "โอกาสใช้งาน:", "ขนาด:", "จุดเด่นสินค้า:"];
    return labels.filter((l) => s.includes(l)).length >= 2 || (s.split("·").length >= 4 && s.includes(":"));
  };

  // Description = รายการบรรทัด (ไทย/อังกฤษคู่กัน) · ตัดบรรทัดที่คล้ายของที่ผู้ใช้ "ไม่ชอบ"
  let lines: DraftLine[] = pickFields.includes("desc")
    ? pairLines(out.desc_th ?? out.description, out.desc_en ?? out.english_description).filter((l) => !disliked.some((d) => isSimilar(d, l.th)))
    : [];
  const data = {
    name_th: pickFields.includes("name") ? fixName(str("name_th", 300), p.code) : "",
    name_en: pickFields.includes("name") ? fixName(str("name_en", 300), p.code) : "",
    introduction: pickFields.includes("intro") ? str("introduction", 2000) : "",
    introduction_en: pickFields.includes("intro") ? str("introduction_en", 2000) : "",
    lines,
    description: "",
    english_description: "",
    desc_short_reason: str("desc_short_reason", 200),
    photo: photoOn ? normalizePhotoRead(out.photo) : null,
    sku_colors: applySkuColorTranslations(colorRows, out.sku_colors),
    platform_category: pickCentralCategory(out.platform_category, catRows),
    image_count: images.length,
    examples_used: exampleRows.map((r) => r.code).filter(Boolean),
    model,
    questions: listOf(out.questions),
    questions_en: listOf(out.questions_en),
    question_types: normalizeQuestionTypes(out.question_types, listOf(out.questions)),
    suggestions: listOf(out.suggestions),
    rules_used: wf.ruleNames,
  };
  if (!data.name_th && !lines.length && !data.introduction)
    return NextResponse.json({ error: "AI ไม่ได้ส่งข้อความกลับมา — ลองกดอีกครั้ง" }, { status: 502 });

  // Introduction ออกมาเป็น "รายการป้ายกำกับ" → เขียนใหม่เป็นย่อหน้าขาย (ข้อความล้วน ไม่ส่งรูป = ถูกมาก)
  if (data.introduction && looksLikeLabelDump(data.introduction)) {
    try {
      const fix = await aiChat("ai.product_detail", [
        "คุณคือนักเขียนคำโปรยสินค้าภาษาไทยสำหรับร้านค้าออนไลน์",
        "แปลงข้อมูลที่ได้รับให้เป็นย่อหน้าร้อยแก้วที่อ่านลื่น 4–6 ประโยค",
        "ห้ามพิมพ์ป้ายกำกับใด ๆ ห้ามทำเป็นรายการ · ใช้เฉพาะข้อมูลที่ให้มา ห้ามเพิ่มข้อมูลใหม่ ห้ามใส่ราคา",
        'ตอบ JSON: {"introduction":"…"}',
      ].join("\n"), [{ type: "text", text: data.introduction }], 900, model, aiCtx);
      const v = String(fix.introduction ?? "").trim();
      if (v && !looksLikeLabelDump(v)) { data.introduction = v.slice(0, 2000); data.introduction_en = ""; }
    } catch { /* ใช้ของเดิม ผู้ใช้แก้เองได้ */ }
  }

  // ฝั่งอังกฤษหาย → แปลจากฝั่งไทยให้ (ข้อความล้วน ไม่กี่สตางค์)
  const missLines = lines.map((l, i) => (l.th && !l.en ? i : -1)).filter((i) => i >= 0);
  const missName = !!data.name_th && !data.name_en;
  const missIntro = !!data.introduction && !data.introduction_en;
  if (missLines.length || missName || missIntro) {
    try {
      const enOut = await aiChat("ai.product_detail", [
        "คุณคือนักแปลไทย→อังกฤษสำหรับหน้าสินค้าอีคอมเมิร์ซ · แปลตรงความหมาย คงโครงสร้างเดิม",
        "คำที่เป็นภาษาอังกฤษอยู่แล้ว (ชื่อแบรนด์ Collection รหัสสินค้า) ให้คงไว้ · ห้ามเพิ่ม/ตัดข้อมูล · ตอบ JSON เท่านั้น",
      ].join("\n"), [{ type: "text", text: [
        `ตอบ JSON: {${[missName ? '"name_en":"…"' : "", missIntro ? '"introduction_en":"…"' : "", missLines.length ? '"lines_en":["…"]' : ""].filter(Boolean).join(",")}}`,
        missName ? `name_en ← ${data.name_th}` : "",
        missIntro ? `introduction_en ← ${data.introduction}` : "",
        missLines.length ? `lines_en (เรียงตรงกัน ${missLines.length} ข้อ) ←\n${missLines.map((i) => `- ${lines[i].th}`).join("\n")}` : "",
      ].filter(Boolean).join("\n\n") }], 1400, model, aiCtx);
      if (missName && enOut.name_en) data.name_en = fixName(String(enOut.name_en), p.code);
      if (missIntro && enOut.introduction_en) data.introduction_en = String(enOut.introduction_en).trim().slice(0, 2000);
      const le = Array.isArray(enOut.lines_en) ? enOut.lines_en.map(cleanLine) : [];
      if (le.length) lines = lines.map((l, i) => { const k = missLines.indexOf(i); return k >= 0 && le[k] ? { ...l, en: le[k] } : l; });
    } catch { /* ปล่อยว่าง ผู้ใช้กดแปลทีละบรรทัดได้ */ }
  }
  data.lines = lines;
  data.description = joinLines(lines.map((l) => l.th));
  data.english_description = joinLines(lines.map((l) => l.en));

  try {
    const a = await actor();
    await writeAudit(admin, {
      action: "ai_product_detail", entityType: "parent_skus_v2", entityId: parentId, actorId: a.id, actorName: a.name,
      metadata: { code: p.code ?? null, images: images.length, brand: brandName ?? null, has_extra: !!extra, has_hint: !!hint, photo: photoOn, colors: colorRows.length, examples: exampleRows.length, model },
    });
  } catch { /* audit ล้มไม่ควรทำให้ผู้ใช้เสียงาน */ }

  return NextResponse.json({ data, error: null });
}

/** รายการข้อความจาก AI (คำถาม/คำแนะนำ) สูงสุด 5 ข้อ */
function listOf(v: unknown): string[] {
  return (Array.isArray(v) ? v : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 5);
}

/** ชื่อสินค้า: ตัดป้ายกำกับหน้าข้อความ · บีบช่องว่าง · ปิดท้ายด้วยรหัสสินค้าจริงถ้ายังไม่มี */
function fixName(s: string, codeRaw: unknown): string {
  let v = s.replace(/^\s*(ชื่อสินค้า(ภาษาไทย|ภาษาอังกฤษ)?|ชื่อ|product\s*name|name)\s*[:：]\s*/i, "")
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
  const code = String(codeRaw ?? "").trim();
  if (code && v && !v.toLowerCase().includes(code.toLowerCase())) v = `${v} ${code}`;
  return v.slice(0, 255);
}

/** โหมดอ่านขนาดอย่างเดียว (ของเดิม — ตัวเลขที่เขียนอยู่ในรูปเท่านั้น) */
async function sizesOnly(request: NextRequest, admin: ReturnType<typeof supabaseAdmin>, parentId: string, p: Record<string, unknown>, body: Body): Promise<NextResponse> {
  const skip = new Set((Array.isArray(body.skip_keys) ? body.skip_keys : []).map((k) => String(k)).slice(0, 40));
  const keys = (await parentImageKeys(admin, parentId, (p.cover_image_r2_key as string | null) ?? null, MAX_IMG + skip.size)).filter((k) => !skip.has(k)).slice(0, MAX_IMG);
  const images = keys.length ? await imagesToDataUrls(keys, { maxSide: IMG_SIDE }) : [];
  if (!images.length) return NextResponse.json({ data: { sizes: null, size_source: "ไม่มีรูปให้อ่าน", image_count: 0 }, error: null });
  let so: Record<string, unknown>;
  try {
    so = await aiChat("ai.product_detail", [
      "อ่านตัวเลขขนาด/น้ำหนักของสินค้าที่ 'เขียนอยู่ในรูป' เท่านั้น (รูปสเปค อินโฟกราฟิก ป้ายวัด ตารางไซซ์) — ไม่มีตัวเลขเขียนไว้ให้ใส่ null",
      "แปลงหน่วยเป็น เซนติเมตร และ กรัม · has_strap / has_handle = เห็นสาย/หูหิ้วไหม (ดูไม่ออก = null)",
      'ตอบ JSON เท่านั้น: {"size_length_cm":n|null,"size_height_cm":n|null,"size_thickness_cm":n|null,"weight_g":n|null,"has_strap":true/false/null,"has_handle":true/false/null,"strap_drop_cm":n|null,"strap_drop_max_cm":n|null,"handle_drop_cm":n|null,"source":"อ่านมาจากรูปไหน"}',
    ].join("\n"), [{ type: "text", text: `รหัสสินค้า: ${p.code ?? "-"} · มีรูป ${images.length} รูป` }, ...imageParts(images, "high")], 400, await productDetailModel(), { request });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "AI ตอบกลับไม่สำเร็จ" }, { status: 502 });
  }
  const r = normalizePhotoRead({ ...so, size_from: "written" });
  const sizes = r && r.size_from !== "none" ? { size_length_cm: r.size_length_cm, size_height_cm: r.size_height_cm, size_thickness_cm: r.size_thickness_cm, weight_g: r.weight_g } : null;
  const strap = r ? { has_strap: r.has_strap, has_handle: r.has_handle, strap_drop_cm: r.strap_drop_cm, strap_drop_max_cm: r.strap_drop_max_cm, handle_drop_cm: r.handle_drop_cm } : null;
  return NextResponse.json({ data: { strap, sizes, size_source: String(so.source ?? "").trim().slice(0, 200) || (sizes ? "" : "ไม่พบตัวเลขในรูป"), image_count: images.length }, error: null });
}

/** หมวดกลางที่ AI เลือก (เลขลำดับ) → id จริง · เลขนอกรายการ = ทิ้ง · ไม่มีตัวหลัก = เลื่อนตัวสำรองขึ้นมาแต่ถือว่า "ไม่มั่นใจ" */
function pickCentralCategory(raw: unknown, cats: { id: string; name: string; name_en: string | null }[]): { id: string; confident: boolean; alternatives: string[] } | null {
  if (!raw || typeof raw !== "object" || !cats.length) return null;
  const o = raw as { no?: unknown; confident?: unknown; alternatives?: unknown };
  const at = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= cats.length ? cats[n - 1].id : null; };
  const main = at(o.no);
  const alts = (Array.isArray(o.alternatives) ? o.alternatives : []).map(at).filter((x): x is string => !!x && x !== main);
  const uniq = [...new Set(alts)].slice(0, 3);
  if (main) return { id: main, confident: o.confident !== false, alternatives: uniq };
  if (uniq.length) return { id: uniq[0], confident: false, alternatives: uniq.slice(1) };
  return null;
}
