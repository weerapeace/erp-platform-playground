/**
 * ✨ "ให้ AI ร่าง" แคปชั่น — ฝั่ง server (อ่าน DB ด้วย service key) · ของกลาง pure อยู่ที่ lib/caption-draft.ts
 *   loadDraftSettings — ตั้งค่าของแบรนด์ (ui_config caption_draft_settings) + ของโพสต์ (caption_draft_post:<id>)
 *   loadIssueData     — ข้อมูลที่ป้ายเตือนต้องใช้ (ร้านที่แบรนด์เปิด · ลิงก์ร้าน · ราคา/ขนาด/วัสดุ/สี)
 *   draftCaptions     — เรียก AI รอบเดียวทุกแพลตฟอร์ม (aiChat ai.caption · place "draft") + ย่อเองถ้าเกินลิมิต
 *   generateHashtags / shortenCaption — ปุ่มบนการ์ด
 * ใช้ที่: app/api/ai/caption-draft · app/api/ai/caption-draft-settings · app/api/creative-content/caption-warnings
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { aiChat } from "@/lib/paid-services-server";
import { imageParts, imagesToDataUrls, loadPromptRows, normalizeHashtags, pickPrompt, resolveImageKeys, MAX_IMAGES } from "@/lib/ai-caption";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadCaptionContext, captionContextLines } from "@/lib/caption-context-server";
import { loadProductShopLinks } from "@/lib/product-shop-links";
import { captionLimitCheck } from "@/lib/caption-template";
import {
  BEST_CAPTIONS_KEY, DEFAULT_DRAFT_SETTINGS, DRAFT_SETTINGS_KEY, draftPostKey, hashtagCount, mergeHashtags, normalizeDraftSettings, requiredTags, styleFor, styleMeta,
  type BestCaption, type DraftResult, type DraftSettings, type ProductFacts,
  AI_MEMORY_KEY, EMOJI_OPTS, INCLUDE_OPTS, LENGTH_OPTS, memoryLines, type AiMemory,
} from "@/lib/caption-draft";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
export const DRAFT_AI_KEY = "ai.caption";
export const DRAFT_PLACE = "draft";
const SHOP_CODES = ["shopee", "lazada", "tiktok", "line_shopping"] as const;
const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

// ── ตั้งค่า ──────────────────────────────────────────────────────────────────────

export async function readConfig(admin: Admin, key: string): Promise<unknown> {
  const { data } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  return (data as { value?: unknown } | null)?.value ?? null;
}
export async function writeConfig(admin: Admin, key: string, value: unknown): Promise<string | null> {
  const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return error ? error.message : null;
}

/** brand = ค่าของแบรนด์ (ไม่มี = ค่ากลาง "*" → ค่าเริ่ม) · post = ปรับเฉพาะโพสต์นี้ (null = ใช้ของแบรนด์) */
export async function loadDraftSettings(admin: Admin, brandId: string | null, contentId?: string | null): Promise<{ brand: DraftSettings; post: DraftSettings | null; brandSaved: boolean }> {
  const [all, post] = await Promise.all([readConfig(admin, DRAFT_SETTINGS_KEY), contentId ? readConfig(admin, draftPostKey(contentId)) : Promise.resolve(null)]);
  const brands = ((all as { brands?: Record<string, unknown> } | null)?.brands ?? {}) as Record<string, unknown>;
  const raw = (brandId && brands[brandId]) || brands["*"] || null;
  return { brand: raw ? normalizeDraftSettings(raw) : { ...DEFAULT_DRAFT_SETTINGS }, post: post ? normalizeDraftSettings(post) : null, brandSaved: !!(brandId && brands[brandId]) };
}
export async function saveBrandSettings(admin: Admin, brandId: string | null, value: DraftSettings): Promise<{ before: DraftSettings | null; error: string | null }> {
  const all = ((await readConfig(admin, DRAFT_SETTINGS_KEY)) ?? {}) as { brands?: Record<string, unknown> };
  const brands = { ...(all.brands ?? {}) };
  const k = brandId || "*";
  const before = brands[k] ? normalizeDraftSettings(brands[k]) : null;
  brands[k] = value;
  return { before, error: await writeConfig(admin, DRAFT_SETTINGS_KEY, { ...all, brands }) };
}

/** ความจำ AI (ชอบ/ไม่ชอบ) ของแบรนด์ */
export async function loadMemory(admin: Admin, brandId: string | null): Promise<AiMemory[]> {
  if (!brandId) return [];
  const all = ((await readConfig(admin, AI_MEMORY_KEY)) ?? {}) as Record<string, AiMemory[]>;
  return Array.isArray(all[brandId]) ? all[brandId] : [];
}

export async function loadBest(admin: Admin, brandId: string | null): Promise<BestCaption[]> {
  if (!brandId) return [];
  const all = ((await readConfig(admin, BEST_CAPTIONS_KEY)) ?? {}) as Record<string, BestCaption[]>;
  return Array.isArray(all[brandId]) ? all[brandId] : [];
}

// ── ข้อมูลโพสต์ + ป้ายเตือน ─────────────────────────────────────────────────────────

export type ContentLite = {
  id: string; title: string | null; brand_id: string | null; sku_id: string | null; parent_sku_id: string | null; platforms: string[] | null; product_links: unknown;
  post_type: string | null; note: string | null; brief: string | null; goal: string | null; task_id: string | null; platform_images: unknown; campaign_id: string | null;
};
const CONTENT_SELECT = "id, title, brand_id, sku_id, parent_sku_id, platforms, product_links, post_type, note, brief, goal, task_id, platform_images, campaign_id";

export async function loadContents(admin: Admin, ids: string[]): Promise<ContentLite[]> {
  if (!ids.length) return [];
  const { data } = await admin.from("erp_creative_content").select(CONTENT_SELECT).in("id", ids);
  return (data ?? []) as unknown as ContentLite[];
}

/** ร้านที่แบรนด์เปิดอยู่จริง (platform_accounts ที่ active) — ใช้ตัดสินว่า "ร้านไหนควรมีลิงก์" */
export async function brandShops(admin: Admin, brandIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(brandIds.filter(Boolean))];
  if (!ids.length) return out;
  const { data } = await admin.from("platform_accounts").select("brand_id, platform:erp_platforms!platform_id(code)").in("brand_id", ids).eq("is_active", true);
  for (const r of (data ?? []) as Row[]) {
    const p = (Array.isArray(r.platform) ? r.platform[0] : r.platform) as { code?: string } | null;
    const code = p?.code ?? "";
    if (!(SHOP_CODES as readonly string[]).includes(code)) continue;
    const list = out.get(String(r.brand_id)) ?? out.set(String(r.brand_id), []).get(String(r.brand_id))!;
    if (!list.includes(code)) list.push(code);
  }
  for (const [k, v] of out) out.set(k, SHOP_CODES.filter((c) => v.includes(c)));
  return out;
}

/** ราคา · ขนาด · วัสดุ · สี ของสินค้าหลักในโพสต์ (parent ก่อน แล้ว SKU) — ไม่ผูกสินค้า = null */
export async function loadFacts(admin: Admin, c: Pick<ContentLite, "sku_id" | "parent_sku_id">): Promise<ProductFacts | null> {
  let parentId = c.parent_sku_id;
  let sku: Row | null = null;
  if (c.sku_id) {
    const { data } = await admin.from("skus_v2").select("parent_sku_id, list_price, fake_price, materials, color_th, color, size_w, size_h, size_t, size_unit").eq("id", c.sku_id).maybeSingle();
    sku = (data as Row | null) ?? null;
    parentId = parentId || (sku?.parent_sku_id as string | null) || null;
  }
  if (!parentId && !sku) return null;
  const [{ data: par }, { data: kids }] = await Promise.all([
    parentId ? admin.from("parent_skus_v2").select("id, code, sale_price, final_price, fake_price, size_summary, custom_size, size_length_cm, size_height_cm, size_thickness_cm, size_not_needed, materials").eq("id", parentId).maybeSingle() : Promise.resolve({ data: null }),
    parentId && !sku ? admin.from("skus_v2").select("color_th, color, list_price, materials").eq("parent_sku_id", parentId).limit(40) : Promise.resolve({ data: [] }),
  ]);
  const p = (par as Row | null) ?? {};
  const kidRows = (kids ?? []) as Row[];
  const num = (v: unknown) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const price = num(sku?.list_price) ?? num(p.sale_price) ?? num(p.final_price) ?? num(kidRows.find((k) => num(k.list_price) != null)?.list_price) ?? num(p.fake_price) ?? num(sku?.fake_price);
  const dims = [p.size_length_cm, p.size_height_cm, p.size_thickness_cm].map(num).filter((x): x is number => x != null && x > 0);
  const skuDims = [sku?.size_w, sku?.size_h, sku?.size_t].map(num).filter((x): x is number => x != null && x > 0);
  const size = s(p.size_summary) || s(p.custom_size) || (dims.length ? `${dims.join(" × ")} ซม.` : "") || (skuDims.length ? `${skuDims.join(" × ")} ${s(sku?.size_unit) || "ซม."}` : "") || (p.size_not_needed ? "-" : "");
  const material = s(sku?.materials) || s(p.materials) || s(kidRows.find((k) => s(k.materials))?.materials);
  const colors = sku ? [s(sku.color_th) || s(sku.color)].filter(Boolean) : [...new Set(kidRows.map((k) => s(k.color_th) || s(k.color)).filter(Boolean))];
  return { parent_id: parentId, parent_code: s(p.code) || null, price, size: size || null, material: material || null, colors };
}

export type IssueData = { content_id: string; platforms: string[]; expectedShops: string[]; links: { platform: string; url?: string | null; off?: boolean }[]; shopLinks: { platform: string; url: string | null }[]; facts: ProductFacts | null };

/** ข้อมูลป้ายเตือนของหลายโพสต์ (ปฏิทินเรียกทีเดียว) — ทำทีละ 6 ใบพร้อมกัน */
export async function loadIssueData(admin: Admin, contents: ContentLite[]): Promise<IssueData[]> {
  const shops = await brandShops(admin, contents.map((c) => c.brand_id ?? ""));
  const out: IssueData[] = [];
  for (let i = 0; i < contents.length; i += 6) {
    out.push(...(await Promise.all(contents.slice(i, i + 6).map(async (c) => {
      const facts = await loadFacts(admin, c).catch(() => null);
      let shopLinks: { platform: string; url: string | null }[] = [];
      if (facts?.parent_id && facts.parent_code) {
        shopLinks = await loadProductShopLinks(admin, { id: facts.parent_id, code: facts.parent_code, brand_id: c.brand_id }, { preferBrandId: c.brand_id }).catch(() => []);
        const { data: par } = await admin.from("parent_skus_v2").select("shopee_url, lazada_url, tiktok_url").eq("id", facts.parent_id).maybeSingle();
        for (const pf of ["shopee", "lazada", "tiktok"]) { const u = s((par as Row | null)?.[`${pf}_url`]); if (u) shopLinks.push({ platform: pf, url: u }); }
      }
      const links = Array.isArray(c.product_links) ? (c.product_links as { platform: string; url?: string | null; off?: boolean }[]).filter((l) => l && typeof l.platform === "string") : [];
      return { content_id: c.id, platforms: c.platforms ?? [], expectedShops: shops.get(c.brand_id ?? "") ?? [], links, shopLinks, facts };
    }))));
  }
  return out;
}

// ── AI ─────────────────────────────────────────────────────────────────────────────

const LANG_LINE: Record<string, string> = {
  th: "เขียนเป็นภาษาไทย",
  en: "Write in English (natural, for Thai shoppers who read English)",
  both: "เขียน 2 ภาษา: ภาษาไทยก่อน เว้น 1 บรรทัด แล้วตามด้วยภาษาอังกฤษความหมายเดียวกัน (ในช่อง caption เดียวกัน)",
};

export type DraftCtx = { request?: Request | null; forceModel?: string | null };
type Rules = Awaited<ReturnType<typeof loadCaptionContext>>["rules"];

async function trendLines(admin: Admin, brandId: string | null): Promise<string> {
  const { data } = await admin.from("erp_creative_trends").select("title, summary, heat, brand_id, end_date").eq("is_active", true).limit(30);
  const today = new Date().toISOString().slice(0, 10);
  const rows = ((data ?? []) as Row[]).filter((r) => (!r.brand_id || r.brand_id === brandId) && (!r.end_date || String(r.end_date) >= today)).slice(0, 5);
  return rows.length ? `เทรนด์ที่ทีมบันทึกไว้ (หยิบมาใช้ถ้าเข้ากับสินค้า ไม่ต้องใช้ทุกอัน):\n${rows.map((r) => `- ${s(r.title)}${s(r.summary) ? `: ${s(r.summary).slice(0, 160)}` : ""}`).join("\n")}` : "";
}
function factLines(f: ProductFacts | null): string {
  if (!f) return "";
  return [
    "ข้อมูลสินค้า (ใช้ตัวเลขตามนี้เท่านั้น ห้ามเดาหรือแต่งตัวเลขที่ไม่มี):",
    f.parent_code ? `- รหัสรุ่น: ${f.parent_code}` : "",
    f.price != null ? `- ราคา: ${f.price.toLocaleString("th-TH")} บาท` : "- ราคา: (ไม่มีข้อมูล — ห้ามใส่ราคา)",
    f.size && f.size !== "-" ? `- ขนาด: ${f.size}` : "- ขนาด: (ไม่มีข้อมูล — ห้ามใส่ตัวเลขขนาด)",
    f.material ? `- วัสดุ: ${f.material}` : "- วัสดุ: (ไม่มีข้อมูล — ห้ามระบุวัสดุ)",
    f.colors.length ? `- สี: ${f.colors.join(", ")}` : "",
  ].filter(Boolean).join("\n");
}
const limitOf = (rules: Rules, p: string) => ({ chars: rules[p]?.chars ?? null, hashtags: rules[p]?.hashtags ?? null });

/** ย่อแคปชั่นให้อยู่ในลิมิต (ข้อความล้วน ไม่ส่งรูป = ถูก) */
export async function shortenCaption(platform: string, text: string, maxChars: number, ctx: DraftCtx): Promise<string> {
  const out = await aiChat("ai.caption", "คุณเป็นบรรณาธิการแคปชั่นโซเชียล ย่อข้อความโดยคงความหมาย โทน และข้อมูลสินค้าเดิม ห้ามเพิ่มข้อมูลใหม่",
    [{ type: "text", text: `ย่อแคปชั่น ${platform} นี้ให้ไม่เกิน ${Math.floor(maxChars * 0.9)} ตัวอักษร (นับรวมอีโมจิ) ไม่ต้องใส่แฮชแท็ก\n\n${text}\n\nตอบ JSON: {"caption":"..."}` }],
    Math.min(1500, Math.ceil(maxChars * 1.2) + 100), undefined, { request: ctx.request, place: "draft", forceModel: ctx.forceModel });
  const c = s(out.caption);
  return c ? Array.from(c).slice(0, maxChars).join("") : Array.from(text).slice(0, maxChars).join("");
}

/** ร่างแคปชั่นทุกแพลตฟอร์มในคำถามเดียว (รูปส่งครั้งเดียว) → ตัดแฮชแท็กตามจำนวน/ลิมิต → ย่อเองถ้าเกิน */
export async function draftCaptions(admin: Admin, c: ContentLite, platforms: string[], settings: DraftSettings, existing: Map<string, string>, ctx: DraftCtx, extra = ""): Promise<{ results: DraftResult[]; images: number; template: string | null }> {
  const src = new Set(settings.sources);
  const brandId = c.brand_id;
  const want = platforms.filter((p) => !(settings.existing === "skip" && (existing.get(p) ?? "").trim()));
  const skipped: DraftResult[] = platforms.filter((p) => !want.includes(p)).map((p) => ({ platform: p, caption: existing.get(p) ?? "", hashtags: [], skipped: "has_caption" }));
  if (!want.length) return { results: skipped, images: 0, template: settings.template };

  const [{ data: brand }, promptRows, brandCard, capCtx, best, trends, facts, { data: campaign }, memory] = await Promise.all([
    brandId ? admin.from("brands").select("name").eq("id", brandId).maybeSingle() : Promise.resolve({ data: null }),
    loadPromptRows(),
    src.has("brand") ? brandProfileBlock(admin, brandId) : Promise.resolve(""),
    loadCaptionContext(admin, brandId, want),
    src.has("best") ? loadBest(admin, brandId) : Promise.resolve([] as BestCaption[]),
    src.has("trends") ? trendLines(admin, brandId) : Promise.resolve(""),
    src.has("product") ? loadFacts(admin, c) : Promise.resolve(null),
    src.has("brief") && c.campaign_id ? admin.from("erp_creative_campaigns").select("name").eq("id", c.campaign_id).maybeSingle() : Promise.resolve({ data: null }),
    loadMemory(admin, brandId),
  ]);
  // รูป: รวมทุกแพลตฟอร์ม (ตามลำดับ · ไม่ซ้ำ) ส่งครั้งเดียว
  let images: string[] = [];
  if (src.has("images")) {
    const seen = new Set<string>(); const keys: string[] = [];
    for (const p of want) for (const k of (await resolveImageKeys(c, p)).keys) if (!seen.has(k)) { seen.add(k); keys.push(k); }
    images = keys.length ? await imagesToDataUrls(keys.slice(0, MAX_IMAGES)) : [];
  }
  const rules = capCtx.rules;
  const reqTags = requiredTags(settings);
  const perPlatform = want.map((p) => {
    const st = styleMeta(styleFor(p, settings), settings);
    const lim = limitOf(rules, p);
    const n = hashtagCount(p, settings);
    const bestFor = best.filter((b) => b.platform === p).slice(0, 4);
    return [
      `### แพลตฟอร์ม: ${p}`,
      `คำสั่งประจำแพลตฟอร์ม: ${pickPrompt(promptRows, brandId, p)}`,
      `สไตล์ที่ต้องใช้: ${st.th} — ${st.prompt}`,
      settings.extra[p] ? `คำสั่งเพิ่มของแพลตฟอร์มนี้: ${settings.extra[p]}` : "",
      ...(() => {   // ตั้งละเอียดต่อแพลตฟอร์ม (2026-12-15)
        const tu = settings.per?.[p] ?? {};
        return [
          tu.length ? `ความยาว: ${LENGTH_OPTS.find((x) => x.key === tu.length)?.ai}` : "",
          tu.lang && tu.lang !== settings.lang ? `ภาษาของแพลตฟอร์มนี้ (ชนะค่ารวม): ${LANG_LINE[tu.lang]}` : "",
          tu.emoji ? `อีโมจิ: ${EMOJI_OPTS.find((x) => x.key === tu.emoji)?.ai}` : "",
          tu.include?.length ? `ต้องพูดถึงในแคปชั่น: ${tu.include.map((k) => INCLUDE_OPTS.find((x) => x.key === k)?.ai).filter(Boolean).join(", ")}` : "",
        ];
      })(),
      memoryLines(memory, p),
      lim.chars ? `ความยาวแคปชั่นไม่เกิน ${Math.floor(lim.chars * 0.85).toLocaleString("th-TH")} ตัวอักษร` : "",
      `แฮชแท็ก: ${n} อัน${lim.hashtags ? ` (แพลตฟอร์มรับได้ไม่เกิน ${lim.hashtags})` : ""}`,
      settings.existing === "alternative" && (existing.get(p) ?? "").trim() ? `แคปชั่นเดิม (เขียนแบบใหม่ที่ต่างจากนี้ชัดเจน):\n${existing.get(p)}` : "",
      src.has("best") ? captionContextLines(capCtx, p, p) : "",
      bestFor.length ? `แคปชั่นที่ทีมกดดาวว่า "ดี" (เขียนให้เข้าแนวนี้ ห้ามลอก):\n${bestFor.map((b, i) => `${i + 1}) ${b.text.replace(/\n+/g, " / ").slice(0, 500)}`).join("\n")}` : "",
    ].filter(Boolean).join("\n");
  });
  const hashtagRules = [
    settings.hashtags.must.includes("brand") ? "ต้องมีแท็กชื่อแบรนด์" : "",
    settings.hashtags.must.includes("product") ? "ต้องมีแท็กประเภทสินค้า" : "",
    settings.hashtags.must.includes("trend") ? "มีแท็กเทรนด์ถ้าเข้ากับสินค้า" : "",
    settings.hashtags.must.includes("english") ? "มีแท็กภาษาอังกฤษปน" : "",
    reqTags.length ? `แท็กที่ระบบใส่ให้เองแล้ว (ไม่ต้องใส่ซ้ำ): ${reqTags.join(" ")}` : "",
  ].filter(Boolean).join(" · ");
  const facts_ = [
    c.title ? `ชื่อโพสต์: ${c.title}` : "",
    (brand as { name?: string } | null)?.name ? `แบรนด์: ${(brand as { name: string }).name}` : "",
    brandCard,
    c.post_type ? `ประเภทโพสต์: ${c.post_type}` : "",
    src.has("brief") ? [(campaign as { name?: string } | null)?.name ? `แคมเปญ/แผน: ${(campaign as { name: string }).name}` : "", s(c.goal) ? `เป้าหมาย: ${s(c.goal)}` : "", s(c.brief) ? `brief: ${s(c.brief).slice(0, 1500)}` : "", s(c.note) ? `โน้ต: ${s(c.note).slice(0, 600)}` : ""].filter(Boolean).join("\n") : "",
    factLines(facts),
    trends,
    LANG_LINE[settings.lang],
    hashtagRules ? `กติกาแฮชแท็ก: ${hashtagRules}` : "",
    extra ? `คำสั่งเพิ่มจากผู้ใช้ครั้งนี้ (สำคัญ): ${extra}` : "",
    images.length ? `มีรูปให้ดู ${images.length} รูป — เขียนจากสิ่งที่เห็นในรูปจริง` : "ไม่มีรูป — เขียนจากข้อมูลข้อความเท่านั้น",
    perPlatform.join("\n\n"),
    `ตอบ JSON เท่านั้น: {"results":[{"platform":"${want[0]}","caption":"...","hashtags":["#..."]}]} — ครบทุกแพลตฟอร์ม: ${want.join(", ")} · ไม่ต้องใส่แฮชแท็กในช่อง caption · ไม่ต้องพิมพ์ลิงก์ร้าน`,
  ].filter(Boolean).join("\n\n");

  const out = await aiChat("ai.caption",
    "คุณเป็นนักเขียนแคปชั่นการตลาดมืออาชีพของแบรนด์ไทย เขียนตามสไตล์และคำสั่งของแต่ละแพลตฟอร์มอย่างเคร่งครัด ห้ามแต่งข้อมูลหรือตัวเลขที่ไม่ได้ให้มา",
    [{ type: "text", text: facts_ }, ...imageParts(images, "low")],
    Math.min(4000, 500 * want.length + 400), undefined, { request: ctx.request, place: "draft", forceModel: ctx.forceModel });

  const got = new Map<string, { caption: string; hashtags: string[] }>();
  for (const r of Array.isArray(out.results) ? (out.results as Row[]) : []) {
    const p = s(r?.platform); if (!want.includes(p) || got.has(p)) continue;
    got.set(p, { caption: s(r?.caption).replace(/(^|\s)#[^\s#]+/g, "$1").trim(), hashtags: normalizeHashtags(r?.hashtags) });
  }
  const results: DraftResult[] = [...skipped];
  for (const p of want) {
    const g = got.get(p); if (!g?.caption) continue;
    const lim = limitOf(rules, p);
    const n = hashtagCount(p, settings);
    const tags = mergeHashtags(reqTags, g.hashtags, Math.min(n, lim.hashtags ?? n));
    let caption = g.caption; let shortened = false;
    const check = captionLimitCheck(p, [caption, tags.join(" ")].filter(Boolean).join("\n\n"), lim);
    if (check.over > 0 && lim.chars) {   // ข้อ 2 ที่เจ้าของเลือก: เกินลิมิต = ย่อให้เอง
      caption = await shortenCaption(p, caption, Math.max(40, lim.chars - Array.from(tags.join(" ")).length - 4), ctx).catch(() => caption);
      shortened = true;
    }
    results.push({ platform: p, caption, hashtags: tags, shortened, alternative: settings.existing === "alternative" && !!(existing.get(p) ?? "").trim() });
  }
  results.sort((a, b) => platforms.indexOf(a.platform) - platforms.indexOf(b.platform));
  return { results, images: images.length, template: settings.template };
}

/** ปุ่ม "สร้างแฮชแท็ก" — ข้อความล้วน (ไม่ส่งรูป) · ตามที่ตั้งว่าต้องมีอะไร/กี่อัน · แท็กบังคับอยู่หน้าเสมอ */
export async function generateHashtags(admin: Admin, c: ContentLite, platform: string, settings: DraftSettings, caption: string, ctx: DraftCtx): Promise<string[]> {
  const brandId = c.brand_id;
  const must = new Set(settings.hashtags.must);
  const [{ data: brand }, facts, lib, trends, capCtx] = await Promise.all([
    brandId ? admin.from("brands").select("name").eq("id", brandId).maybeSingle() : Promise.resolve({ data: null }),
    loadFacts(admin, c),
    must.has("library") ? (() => { let q = admin.from("erp_creative_hashtags").select("text").eq("status", "active").order("usage_count", { ascending: false }).limit(60); if (brandId) q = q.or(`brand_id.eq.${brandId},brand_id.is.null`); return q; })() : Promise.resolve({ data: [] }),
    must.has("trend") ? trendLines(admin, brandId) : Promise.resolve(""),
    loadCaptionContext(admin, brandId, [platform]),
  ]);
  const n = hashtagCount(platform, settings);
  const max = Math.min(n, capCtx.rules[platform]?.hashtags ?? n);
  const req = requiredTags(settings);
  if (max <= req.length) return req.slice(0, Math.max(max, req.length));
  const libTags = ((lib.data ?? []) as Row[]).map((r) => s(r.text)).filter(Boolean);
  const ask = [
    (brand as { name?: string } | null)?.name ? `แบรนด์: ${(brand as { name: string }).name}` : "",
    c.title ? `โพสต์: ${c.title}` : "",
    factLines(facts),
    caption ? `แคปชั่น:\n${caption.slice(0, 1500)}` : "",
    `แพลตฟอร์ม: ${platform} · ต้องการแฮชแท็กใหม่ ${max - req.length} อัน`,
    must.has("brand") ? "ต้องมีแท็กชื่อแบรนด์" : "",
    must.has("product") ? "ต้องมีแท็กประเภทสินค้า" : "",
    must.has("english") ? "มีแท็กภาษาอังกฤษปน" : "ใช้แท็กภาษาไทยเป็นหลัก",
    libTags.length ? `เลือกจากคลังแฮชแท็กของทีมก่อนถ้าเข้ากัน: ${libTags.slice(0, 60).join(" ")}` : "",
    trends,
    req.length ? `ห้ามซ้ำกับ: ${req.join(" ")}` : "",
    `ตอบ JSON: {"hashtags":["#..."]}`,
  ].filter(Boolean).join("\n");
  const out = await aiChat("ai.caption", "คุณคัดแฮชแท็กสำหรับโพสต์ขายสินค้า เลือกแท็กที่คนค้นหาจริง ไม่ยาวเกินไป ไม่ซ้ำความหมาย",
    [{ type: "text", text: ask }], 400, undefined, { request: ctx.request, place: "draft", forceModel: ctx.forceModel });
  return mergeHashtags(req, normalizeHashtags(out.hashtags), max);
}
