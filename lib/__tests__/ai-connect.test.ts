import { describe, expect, it } from "vitest";
import {
  AI_TEXT_KEYS, DEFAULT_ROLE_MODES, aiFieldLabel, readsThai, uiLang, cleanFieldsPatch, cleanDraftValues, parseSkuKey, skuKey, isParentKey, cleanMeanings, cleanTextPatch, effectiveMode, isTokenShape, normalizeSettings,
  serverInstructions, staleFields, tokenHint, userLang,
} from "@/lib/ai-connect";

const all = () => true;
const viewOnly = (k: string) => k === "products.view";

describe("ai-connect · ระดับที่ใช้ได้ (ตั้งตามตำแหน่ง + ยกเว้นรายคน + ตัดลงตามสิทธิ์)", () => {
  const s = normalizeSettings({ users: { u2: { mode: "direct", lang: "en" }, u3: { mode: "off" } } });

  it("ค่าเริ่มต้นตามที่เจ้าของเลือก: แอดมิน/ผู้จัดการ บันทึกตรง · พนักงาน = ร่าง", () => {
    expect(DEFAULT_ROLE_MODES.admin).toBe("direct");
    expect(DEFAULT_ROLE_MODES.manager).toBe("direct");
    expect(DEFAULT_ROLE_MODES.staff).toBe("draft");
    expect(effectiveMode(s, { id: "u1", role: "staff" }, all)).toBe("draft");
    expect(effectiveMode(s, { id: "u1", role: "admin" }, all)).toBe("direct");
  });
  it("ตำแหน่งที่ไม่ได้ตั้ง = ร่าง (ปลอดภัยไว้ก่อน)", () => {
    expect(effectiveMode(s, { id: "u1", role: "new_role" }, all)).toBe("draft");
  });
  it("ยกเว้นรายคนชนะตำแหน่ง", () => {
    expect(effectiveMode(s, { id: "u2", role: "staff" }, all)).toBe("direct");
    expect(effectiveMode(s, { id: "u3", role: "admin" }, all)).toBe("off");
  });
  it("ไม่มีสิทธิ์แก้สินค้า → อ่านอย่างเดียวเสมอ · ไม่มีสิทธิ์ดู → ปิด", () => {
    expect(effectiveMode(s, { id: "u2", role: "staff" }, viewOnly)).toBe("read");
    expect(effectiveMode(s, { id: "u1", role: "admin" }, () => false)).toBe("off");
  });
  it("รหัสแบบอ่านอย่างเดียว → อ่านอย่างเดียวแม้บัญชีบันทึกตรงได้", () => {
    expect(effectiveMode(s, { id: "u1", role: "admin" }, all, "read")).toBe("read");
  });
  it("ภาษาที่คุยกับ AI รายคน (ไม่ตั้ง = ไทย)", () => {
    expect(userLang(s, "u2")).toBe("en");
    expect(userLang(s, "u1")).toBe("th");
  });
  it("ค่าแปลก ๆ ในการตั้งค่าถูกทิ้ง", () => {
    const n = normalizeSettings({ roles: { staff: "god", designer: "read" }, users: { x: { mode: "boss" }, y: "junk" } });
    expect(n.roles.staff).toBe("draft");
    expect(n.roles.designer).toBe("read");
    expect(n.users).toEqual({});
  });
});

describe("ai-connect · รหัสส่วนตัว", () => {
  it("รูปแบบรหัส erp_pat_ + 32 ตัว", () => {
    expect(isTokenShape(`erp_pat_${"A".repeat(32)}`)).toBe(true);
    expect(isTokenShape(`erp_pat_${"A".repeat(31)}`)).toBe(false);
    expect(isTokenShape("eyJhbGciOi.supabase.jwt")).toBe(false);
  });
  it("ส่วนที่โชว์ไม่เผยรหัสทั้งหมด", () => {
    const t = `erp_pat_${"abcdEFGH".repeat(4)}`;
    expect(tokenHint(t)).toBe("erp_pat_abcd…EFGH");
  });
});

describe("ai-connect · ข้อความที่ AI ส่งมาบันทึก", () => {
  it("รับเฉพาะ 6 ช่องข้อความ · ช่องคำนวณ (platform_description) ถูกปฏิเสธ", () => {
    const { patch, rejected } = cleanTextPatch({ name_th: "  กระเป๋า  ", description: "- ผ้าแคนวาส", platform_description: "x", size_summary: "y" });
    expect(patch).toEqual({ name_th: "กระเป๋า", description: "- ผ้าแคนวาส" });
    expect(rejected.sort()).toEqual(["platform_description", "size_summary"]);
    expect(AI_TEXT_KEYS).not.toContain("platform_description");
  });
  it("ข้อความว่าง = ไม่แตะช่องนั้น · ตัดความยาวเกิน", () => {
    const { patch } = cleanTextPatch({ introduction: "   ", name_en: "x".repeat(500) });
    expect(patch.introduction).toBeUndefined();
    expect(patch.name_en?.length).toBe(300);
  });
  it("คำแปลกลับเก็บเฉพาะช่องไทยที่อยู่ในร่าง", () => {
    const m = cleanMeanings({ name_th: "Canvas tote", name_en: "no", description: "not in patch" }, { name_th: "กระเป๋า" });
    expect(m).toEqual({ name_th: "Canvas tote" });
  });
  it("เตือนช่องที่มีคนแก้หลังร่าง", () => {
    expect(staleFields({ name_th: "เดิม", description: "ก" }, { name_th: "แก้แล้ว", description: "ก" }, ["name_th", "description"])).toEqual(["name_th"]);
  });
  it("คำสั่งให้ AI มีกติกาสำคัญครบ (เรียก whoami ก่อน · โชว์ตัวอย่างก่อนบันทึก · Meaning สำหรับคนอ่านไทยไม่ออก · ห้ามเขียนช่องคำนวณ)", () => {
    const s = serverInstructions();
    expect(s).toContain("whoami");
    expect(s).toContain("preview");
    expect(s).toContain("Meaning:");
    expect(s).toContain("platform_description");
  });
});

describe("ai-connect · ภาษาพม่า (พนักงานพม่า สลับอังกฤษได้)", () => {
  it("ตั้งภาษาพม่ารายคนได้ · ค่าแปลก ๆ ถูกทิ้ง", () => {
    const s = normalizeSettings({ users: { m1: { lang: "my" }, x: { lang: "jp" } } });
    expect(userLang(s, "m1")).toBe("my");
    expect(s.users.x).toBeUndefined();
  });
  it("คนพม่า/อังกฤษ = อ่านไทยไม่ออก (ต้องมี Meaning) · ข้อความระบบเป็นอังกฤษ", () => {
    expect(readsThai("my")).toBe(false);
    expect(readsThai("th")).toBe(true);
    expect(uiLang("my")).toBe("en");
    expect(aiFieldLabel("name_th", "my")).toBe("Name (TH)");
  });
  it("คำสั่งให้ AI: ตอบตามภาษาที่พิมพ์ · รู้จักพม่า · Meaning ในภาษาที่ผู้ใช้ใช้", () => {
    const s = serverInstructions();
    expect(s).toContain("Burmese");
    expect(s).toContain("reply in the language the user writes in");
    expect(s).toContain("my");
  });
});

describe("ai-connect · รอบ 3 ช่องเพิ่ม (หมวด/รับประกัน/ขนาด/น้ำหนัก/สี SKU)", () => {
  const SKU = "11111111-2222-3333-4444-555555555555";
  it("คีย์สี SKU เข้า-ออกได้ · ปฏิเสธคอลัมน์อื่น", () => {
    expect(parseSkuKey(skuKey(SKU, "color"))).toEqual({ skuId: SKU, col: "color" });
    expect(parseSkuKey(`sku:${SKU}:standard_price`)).toBeNull();   // ราคาทุนห้าม (สเปก A1)
    expect(parseSkuKey(`sku:${SKU}:list_price`)).toEqual({ skuId: SKU, col: "list_price" });
    expect(cleanFieldsPatch({}, [{ sku_id: SKU, list_price: "1,290", fake_price: -5 }])).toEqual({ patch: { [`sku:${SKU}:list_price`]: "1290" }, rejected: ["fake_price -5 (ราคาไม่ถูกต้อง)"] });
    expect(isParentKey("category_id")).toBe(true);
    expect(isParentKey("platform_description")).toBe(false);
  });
  it("ตัวเลขต้อง > 0 และไม่เกินเพดาน · ห้ามช่องคำนวณ", () => {
    const { patch, rejected } = cleanFieldsPatch({ weight_g: "120", size_length_cm: -3, size_height_cm: 9999, warranty: " 1 ปี ", size_summary: "x" }, [{ sku_id: SKU, color: "Brown", color_th: "" }]);
    expect(patch).toEqual({ weight_g: "120", warranty: "1 ปี", [skuKey(SKU, "color")]: "Brown" });
    expect(rejected.join(" ")).toContain("size_length_cm");
    expect(rejected.join(" ")).toContain("size_height_cm");
    expect(rejected).toContain("size_summary");
  });
  it("SKU ต้องมี id จริง", () => {
    expect(cleanFieldsPatch({}, [{ sku_id: "MGN407-08", color: "Brown" }]).rejected[0]).toContain("sku");
  });
  it("หัวหน้าแก้ร่างก่อนใช้: ทำความสะอาดทุกชนิดคีย์", () => {
    const out = cleanDraftValues({ name_th: " ชื่อใหม่ ", weight_g: "abc", [skuKey(SKU, "color_th")]: "น้ำตาล", junk: "x" });
    expect(out).toEqual({ name_th: "ชื่อใหม่", [skuKey(SKU, "color_th")]: "น้ำตาล" });
  });
  it("ป้ายช่องอ่านง่าย", () => {
    expect(aiFieldLabel("weight_g")).toBe("น้ำหนัก (กรัม)");
    expect(aiFieldLabel(skuKey(SKU, "color"), "en")).toBe("Color (EN)");
  });
  it("คำสั่งให้ AI รู้จักงาน WIP และถามกลับเมื่อกำกวม", () => {
    const s = serverInstructions();
    expect(s).toContain("list_tasks");
    expect(s).toContain("ask which one");
  });
});
