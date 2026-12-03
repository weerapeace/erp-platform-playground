/**
 * ทะเบียน "ตัวสร้างสินค้าบนร้าน" (ของกลาง · pure) — ร้านไหนลงสินค้าจริงได้ / ดูก่อนส่งได้ / ใช้ปลายทางไหน
 * --------------------------------------------------------------------------
 * ตัวช่วยลงสินค้า (components/platform-listing/add-to-platform-wizard) อ่านจากที่นี่ที่เดียว
 * เพิ่มร้านใหม่ (Shopee / TikTok / Amaze …) = ทำตัวประกอบข้อมูล + API create-product ของร้านนั้น (GET ดูก่อนส่ง · POST ลงจริง)
 *   แล้วเพิ่ม 1 แถวที่นี่ — หน้าจอ ด่านกันลงซ้ำ ประวัติ ใช้ของเดิมทั้งหมด
 * live = เปิดลงจริงแล้ว (false = ดูก่อนส่ง + บันทึกร่างได้ · ปุ่มลงจริงปิด)
 * ห้าม import "@/..." (ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์)
 */

export type PlatformCreator = {
  code: string;
  label: string;
  /** POST { parent_sku_id, display? } = ลงจริง · GET ?parent_sku_id= = ดูก่อนส่ง */
  endpoint: string;
  live: boolean;
  /** ทำไมยังไม่เปิดลงจริง (โชว์ในตัวช่วย) */
  notLiveReason?: string;
  /** "draft" = ลงเป็นฉบับร่างบนร้าน (ยังไม่ขึ้นขาย — เจ้าของกดเผยแพร่เองในหลังร้าน) · ไม่ใส่ = ลงขายตามปกติ */
  mode?: "draft";
  /** อธิบายสั้น ๆ ใต้ชื่อร้านในตัวช่วย */
  note?: string;
};

/**
 * Lazada: ตัวสร้างพร้อมแล้ว (lib/lazada-create-plan + /api/lazada/create-product) แต่ Lazada ปิดการสร้างสินค้าผ่าน API ช่วงแคมเปญ
 * (เจอ 2026-11-10 "sellers will be blocked from creating products … Only Stock and Price updates") → เปิดเมื่อพ้นแคมเปญ + ทดสอบ 1 ตัว
 * 2026-12-03 เจ้าของสั่ง "เปิดและทดสอบ" → เปิดแล้ว · ⚠️ ช่วงแคมเปญใหญ่ (เช่น 12.12) Lazada อาจปิดอีก → ตัวสร้างแปลข้อความ Lazada ให้คนอ่านเอง (lazErrorText)
 */
export const LAZADA_CREATE_LIVE = true;

/**
 * Shopee (เฟส 5 · เจ้าของ "เริ่ม 5A" 2026-11-15): lib/shopee-create-plan + /api/shopee/create-product
 *   5A = ดูก่อนส่ง + บันทึกร่าง (ไม่แตะร้าน) · 5B (เจ้าของ "เริ่ม 5B" 2026-11-15) = ลงจริง → เปิดแล้ว
 *   ลงแบบ "ปิดขาย" (UNLIST) + สต๊อก 0 เสมอ — BigSeller ยังคุมสต๊อก · ลองครั้งแรก = เจ้าของกด MGW318 ตัวเดียว
 */
export const SHOPEE_CREATE_LIVE = true;

export const PLATFORM_CREATORS: Record<string, PlatformCreator> = {
  line_shopping: { code: "line_shopping", label: "LINE SHOPPING", endpoint: "/api/line-shopping/create-product", live: true },
  lazada: {
    code: "lazada", label: "Lazada", endpoint: "/api/lazada/create-product", live: LAZADA_CREATE_LIVE,
    notLiveReason: "ดูก่อนส่ง + บันทึกร่างได้ · ลงจริงเปิดเมื่อ Lazada ให้สร้างสินค้าอีกครั้ง (ปิดช่วงแคมเปญ)",
    note: "ลงแบบ \"ปิดขาย\" (หรือเปิดขายทันทีถ้าเลือกในขั้นยืนยัน) + สต๊อก 0 — ตรวจในลิ้นชักสินค้าบนร้าน แล้วค่อยเปิดขาย · ช่วงแคมเปญใหญ่ Lazada อาจไม่ให้สร้างสินค้า",
  },
  shopee: {
    code: "shopee", label: "Shopee", endpoint: "/api/shopee/create-product", live: SHOPEE_CREATE_LIVE,
    notLiveReason: "ดูก่อนส่ง + บันทึกร่างได้ · ลงจริงเปิดในขั้นถัดไป (ลงแบบปิดขาย + สต๊อก 0)",
    note: "ลงแบบ \"ปิดขาย\" (หรือเปิดขายทันทีถ้าเลือกในขั้นยืนยัน) + สต๊อก 0 (BigSeller ยังคุมสต๊อก) — ตรวจในลิ้นชักสินค้าบนร้าน แล้วค่อยเปิดขาย/ใส่สต๊อก",
  },
  // TikTok Shop (เฟส D 2026-11-12 · เจ้าของเลือก "ลงเป็นร่าง"): lib/tiktok-create-plan + /api/tiktok-shop/create-product
  //   ลงเป็นฉบับร่างเสมอ (ไม่ขึ้นขาย) · TikTok บังคับสต๊อก ≥ 1 แม้เป็นร่าง (เจอจริง 2026-11-13) → ร่างใส่ 1 ชิ้น แก้ก่อนเผยแพร่
  tiktok: {
    code: "tiktok", label: "TikTok Shop", endpoint: "/api/tiktok-shop/create-product", live: true, mode: "draft",
    note: "ลงเป็นฉบับร่างใน Seller Center (ยังไม่ขึ้นขาย · สต๊อกตั้งต้นในร่าง 1 ชิ้น เพราะ TikTok บังคับ) — ตรวจ กรอกช่องที่เหลือ แก้สต๊อกเป็นจำนวนจริง แล้วกดเผยแพร่เอง",
  },
};

/**
 * สถานะทีละขั้นของการลงสินค้า 1 ตัว (ตัวสร้างส่งกลับใน POST ทั้งสำเร็จ/ไม่สำเร็จ) — ตัวช่วยลงสินค้าโชว์ให้เห็นว่าผ่าน/ติดขั้นไหน
 * ok = ผ่าน · fail = ไม่ผ่าน (หยุดที่ขั้นนี้) · skip = ข้าม/ทำไม่ได้แต่ไม่ทำให้ล้ม
 */
export type CreateStep = { key: string; label: string; state: "ok" | "fail" | "skip"; detail?: string };

export const creatorOf = (code: string | null | undefined): PlatformCreator | null => PLATFORM_CREATORS[String(code ?? "")] ?? null;
/** ปลายทางลงจริง (null = ร้านนี้ยังลงจริงไม่ได้) */
export const liveCreateEndpoint = (code: string | null | undefined): string | null => { const c = creatorOf(code); return c?.live ? c.endpoint : null; };
/** ร้านที่มีหน้าดูก่อนส่ง (ลงจริงได้ หรือเตรียมไว้แล้ว) */
export const hasCreatePreview = (code: string | null | undefined): boolean => !!creatorOf(code);
/** ร้านที่ "ลงทุกร้าน" ติ๊กให้ (มีตัวสร้าง) */
export const CREATOR_CODES = Object.keys(PLATFORM_CREATORS);

/** ผลของตัวส่งขึ้นร้าน (app/api/<ร้าน>/create-product/run.ts) — route คืนเป็น JSON ตรง ๆ · ประตู Claude อ่าน body */
export type CreateRunResult = { status: number; body: Record<string, unknown> };
