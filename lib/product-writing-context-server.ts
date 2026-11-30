/**
 * 🧾 ข้อมูลประกอบการเขียนรายละเอียดสินค้า (Parent SKU) — ของกลาง ใช้ร่วม 2 ที่:
 *   • ปุ่ม AI ในระบบ (app/api/ai/product-detail) — ส่งให้ GPT ของ ERP
 *   • ประตู Claude/Codex (app/api/mcp เครื่องมือ get_product) — ส่งให้ AI ภายนอกเขียนเอง
 * แก้ที่นี่ที่เดียว ทั้งสองทางได้ข้อมูลชุดเดียวกัน (เดิมโค้ดอยู่ใน route ของปุ่ม AI)
 *
 * รวม: ข้อมูลสินค้า · แบรนด์ + การ์ดรู้จักแบรนด์ · Collection · หมวด · แท็ก · กฎตามประเภทสินค้า (erp_ai_product_rules)
 *      สี/ไซซ์/ช่วงราคาจาก SKU ลูก · ขนาดที่วัดไว้ · คำสั่งการเขียนของเจ้าของร้าน (รวม + รายช่อง)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import { loadPromptRows, pickJobPrompt, PRODUCT_DETAIL_KEY, PRODUCT_FIELD_KEYS, productFieldPromptKey } from "@/lib/ai-caption";

type Admin = ReturnType<typeof supabaseAdmin>;

export const PRODUCT_WRITING_COLS =
  "id, code, name_th, name_en, introduction, introduction_en, description, english_description, brand_id, collection_id, platform_category_id, cover_image_r2_key, size_length_cm, size_height_cm, size_thickness_cm, custom_size, weight_g, warranty, is_active, category_id, handle_drop_cm, strap_drop_cm, strap_drop_max_cm, show_weight, engrave_mode, parcel_size_id, size_description_id, special_description_id";

export type ProductWritingFacts = {
  p: Record<string, unknown> & { id: string; code: string | null; name_th: string | null; brand_id: string | null; cover_image_r2_key: string | null };
  brandId: string | null;
  brandName: string | null;
  collectionName: string | null;
  categoryName: string | null;
  tagNames: string[];
  ruleInstruction: string;
  /** ชื่อกฎตามประเภทสินค้าที่เข้าเงื่อนไข (โชว์ว่า AI ใช้กฎไหน) */
  ruleNames: string[];
  /** id กฎประเภทสินค้าที่เข้าเงื่อนไข (งานที่ Claude ทำได้ใช้ตั้งต่างตามประเภทสินค้า) */
  ruleIds: string[];
  ruleTopics: string[];
  ruleHints: string;
  colors: string[];
  variants: string[];
  /** SKU ลูกทุกตัว (ส่งเสมอแม้ยังไม่มีสี — AI จะได้รู้ว่ามีกี่ตัว รหัสอะไร) */
  skus: { code: string; color_th: string | null; color: string | null; variant: string | null }[];
  priceText: string;
  sizeText: string;
  brandCard: string;
};

/** null = ไม่พบสินค้า */
export async function loadProductWritingFacts(admin: Admin, parentId: string): Promise<ProductWritingFacts | null> {
  const { data: pd } = await admin.from("parent_skus_v2").select(PRODUCT_WRITING_COLS).eq("id", parentId).maybeSingle();
  const p = pd as unknown as ProductWritingFacts["p"] | null;
  if (!p) return null;

  const brandId = (p.brand_id as string | null) ?? null;
  const [{ data: brand }, { data: cat }, { data: tagLinks }, { data: allRules }, { data: coll }, { data: kids }, brandCard] = await Promise.all([
    brandId ? admin.from("brands").select("name").eq("id", brandId).maybeSingle() : Promise.resolve({ data: null }),
    // หมวดกลางสำหรับลงขาย → platform_central_categories (FK จริง · เดิมอ่าน platform_categories ผิดตาราง ชื่อหมวดเลยว่างทุกตัว — แก้ 2026-11-30)
    p.platform_category_id ? admin.from("platform_central_categories").select("name").eq("id", p.platform_category_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("parent_skus_v2_product_family_m2m").select("tgt_id, product_families!inner(id, name, name_en)").eq("src_id", parentId),
    admin.from("erp_ai_product_rules").select("*").eq("is_active", true).order("sort_order", { ascending: true }),
    // Collection (คอลเลกชัน) — คำสั่งของเจ้าของอ้างถึงช่องนี้ตรง ๆ ("ถ้าไม่มี Collection ก็ไม่ต้องใส่")
    p.collection_id ? admin.from("collections").select("name").eq("id", p.collection_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from("skus_v2").select("code, color_th, color, list_price, attribute_values").eq("parent_sku_id", parentId).not("is_active", "is", false).order("code").limit(200),
    brandProfileBlock(admin, brandId, { forProduct: true }),   // การ์ดรู้จักแบรนด์ (ของกลาง) — ว่าง = ยังไม่ได้ทำการ์ด
  ]);

  // ── กฎตามประเภทสินค้า — เข้าเงื่อนไขเมื่อ "ติดแท็กไว้" หรือ "ชื่อสินค้ามีคำที่กำหนด" ──
  //    (จับ 2 ทางเพราะของจริงแท็กประเภทสินค้ายังติดกันน้อยมาก) · กฎที่เข้าเงื่อนไขใช้ได้พร้อมกันหลายกฎ
  const tagIds = ((tagLinks ?? []) as { tgt_id: string }[]).map((t) => t.tgt_id);
  // ชื่อแท็ก 2 ภาษา — ส่งคำอังกฤษไปด้วย เพื่อให้ข้อความฝั่ง EN ใช้ศัพท์เดียวกับที่เราตั้งไว้ (Wallet/Belt)
  const tagNames = ((tagLinks ?? []) as { product_families?: { name?: string; name_en?: string | null } }[])
    .map((t) => {
      const th = t.product_families?.name; if (!th) return null;
      const en = (t.product_families?.name_en ?? "").trim();
      return en ? `${th} (EN: ${en})` : th;
    })
    .filter((n): n is string => !!n);
  const nameLower = String(p.name_th ?? "").toLowerCase();
  type Rule = { id: string; name: string; tag_ids: string[]; name_keywords: string[]; brand_id: string | null; instruction: string; required_topics: string[]; hint: string | null };
  const rules = ((allRules ?? []) as Rule[]).filter((r) => {
    if (r.brand_id && r.brand_id !== brandId) return false;
    const byTag = (r.tag_ids ?? []).some((t) => tagIds.includes(t));
    const byName = (r.name_keywords ?? []).some((k) => k && nameLower.includes(k.toLowerCase()));
    return byTag || byName;
  });

  // ── ข้อมูลจาก SKU ลูก: สี/ลาย + ไซซ์ที่มีจริง + ช่วงราคา ──
  const kidRows = (kids ?? []) as { code: string | null; color_th: string | null; color: string | null; list_price: number | string | null; attribute_values: Record<string, unknown> | null }[];
  const skus = kidRows.filter((k) => !!k.code).map((k) => ({
    code: String(k.code), color_th: k.color_th?.trim() || null, color: k.color?.trim() || null,
    variant: ((k.attribute_values?.variant_option as { value?: string } | undefined)?.value ?? "").trim() || null,
  }));
  const colors = [...new Set(kidRows.map((k) => String(k.color_th ?? "").split("/")[0].trim()).filter(Boolean))].slice(0, 20);
  const variants = [...new Set(kidRows
    .map((k) => (k.attribute_values?.variant_option as { value?: string } | undefined)?.value)
    .filter((v): v is string => !!v))].slice(0, 20);
  const prices = kidRows.map((k) => Number(k.list_price)).filter((n) => Number.isFinite(n) && n > 0);
  const priceText = prices.length
    ? (Math.min(...prices) === Math.max(...prices) ? `${Math.min(...prices).toLocaleString("th-TH")} บาท` : `${Math.min(...prices).toLocaleString("th-TH")}-${Math.max(...prices).toLocaleString("th-TH")} บาท`)
    : "";

  const pos = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
  const sizeText = [
    pos(p.size_length_cm) && `กว้าง ${pos(p.size_length_cm)} ซม.`,
    pos(p.size_height_cm) && `สูง ${pos(p.size_height_cm)} ซม.`,
    pos(p.size_thickness_cm) && `หนา ${pos(p.size_thickness_cm)} ซม.`,
    p.custom_size && `ขนาดพิเศษ: ${p.custom_size}`,
    pos(p.weight_g) && `น้ำหนัก ${pos(p.weight_g)} กรัม`,
    p.warranty && `ประกัน ${p.warranty}`,
  ].filter(Boolean).join(" · ");

  return {
    p, brandId,
    brandName: (brand as { name?: string } | null)?.name ?? null,
    collectionName: (coll as { name?: string } | null)?.name ?? null,
    categoryName: (cat as { name?: string } | null)?.name ?? null,
    tagNames,
    ruleInstruction: rules.map((r) => r.instruction).filter(Boolean).join("\n"),
    ruleNames: rules.map((r) => r.name),
    ruleIds: rules.map((r) => r.id),
    ruleTopics: [...new Set(rules.flatMap((r) => r.required_topics ?? []).filter(Boolean))],
    ruleHints: rules.map((r) => r.hint).filter(Boolean).join(" · "),
    colors, variants, skus, priceText, sizeText, brandCard,
  };
}

/** คำสั่งการเขียนของเจ้าของร้าน — เจาะจงรายแบรนด์ชนะค่ากลาง · custom = คำสั่งรวม · fieldPrompts = รายช่อง (ตั้งไว้เท่านั้น) */
export async function loadWritingPrompts(brandId: string | null): Promise<{ custom: string; fieldPrompts: Record<string, string> }> {
  const rows = await loadPromptRows();
  const custom = pickJobPrompt(rows, brandId, PRODUCT_DETAIL_KEY);
  const fieldPrompts = Object.fromEntries(
    PRODUCT_FIELD_KEYS.map(({ field }) => [field, pickJobPrompt(rows, brandId, productFieldPromptKey(field)).trim()]).filter(([, v]) => v),
  ) as Record<string, string>;
  return { custom, fieldPrompts };
}

/**
 * รูปแบบผลลัพธ์ของแต่ละช่อง (โค้ดคุม ไม่ใช่ผู้ใช้คุม) — กันเคสจริงที่เจอ:
 * คำสั่งของเจ้าของเขียนเป็น "รายการหัวข้อ" AI ไปพิมพ์ป้ายกำกับพวกนั้นลงใน Introduction ตรง ๆ แทนที่จะเขียนเป็นย่อหน้าขาย
 */
export const FIELD_SHAPE: Record<string, string> = {
  name_th: "รูปแบบผลลัพธ์: ข้อความบรรทัดเดียว · ห้ามมีป้ายกำกับ (ห้ามขึ้นต้นด้วย 'ชื่อสินค้า:') · ห้ามใช้คำหรือวลีเดิมซ้ำในชื่อ · ถ้าตัวอย่างในคำสั่งมีรหัสสินค้าอยู่ท้ายชื่อ ให้ปิดท้ายด้วยรหัสสินค้าจริงของสินค้านี้",
  introduction: "รูปแบบผลลัพธ์: ย่อหน้าร้อยแก้วที่อ่านลื่น · หัวข้อที่ระบุไว้ในคำสั่งคือ 'ข้อมูลที่ต้องกล่าวถึงในเนื้อความ' ไม่ใช่รูปแบบผลลัพธ์ — ห้ามพิมพ์ชื่อหัวข้อเป็นป้ายกำกับ (ห้ามมี 'ชื่อสินค้า:', 'แบรนด์:', 'วัสดุ:', 'สีที่มี:', 'กลุ่มลูกค้า:') และห้ามใช้ · หรือ - คั่นเป็นรายการ",
  description: "รูปแบบผลลัพธ์: รายการ บรรทัดละ 1 ข้อ ขึ้นต้นด้วย '- ' เท่านั้น คั่นด้วยการขึ้นบรรทัดใหม่ (ห้ามใช้ '·' ห้ามใช้ '· -' ห้ามเอาทุกข้อมาต่อกันในบรรทัดเดียว)",
};
