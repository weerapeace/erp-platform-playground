// ============================================================
// ตัวเชื่อม LINE SHOPPING API (ของกลาง, ฝั่งเซิร์ฟเวอร์เท่านั้น — ใช้ api_key จาก platform_credentials)
// เอกสาร: https://medium.com/linedevth/line-shopping-api-public-open-2023-7e78d8b8d32e
// Base: https://developers-oaplus.line.biz/myshop/v1 · ยืนยันตัวตน header X-API-KEY
// สร้าง API Key: oaplus.line.biz → เลือก Channel → ตั้งค่า → API Keys → Generate
// ============================================================

export const LINE_SHOPPING_BASE = "https://developers-oaplus.line.biz/myshop/v1";

function headers(apiKey: string): Record<string, string> {
  return { "X-API-KEY": apiKey, "User-Agent": "ERP-Playground (LINE SHOPPING connector)", "Content-Type": "application/json" };
}

// แปล error ให้เป็นภาษาคน
function friendly(status: number, body: string): string {
  if (status === 401 || status === 403) return "API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง";
  if (status === 404) return "ไม่พบข้อมูล (endpoint หรือรายการไม่ถูกต้อง)";
  if (status === 429) return "เรียก API ถี่เกินไป ลองใหม่อีกครั้ง";
  if (status >= 500) return `ระบบ LINE ขัดข้อง (HTTP ${status})`;
  return `HTTP ${status}${body ? " · " + body.slice(0, 200) : ""}`;
}

// ทดสอบเชื่อมต่อ — เรียก GET /products แบบเบาสุด (perPage=1)
export async function linePing(apiKey: string): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products?page=1&perPage=1`, { headers: headers(apiKey) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) {
    return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` };
  }
}

// รายการสินค้า (GET /products) — data[] + paging · แต่ละสินค้ามี variants[{variantId, sku, price, onHandAmount, ...}]
export async function lineListProducts(apiKey: string, params: { page?: number; perPage?: number } = {}): Promise<{ ok: boolean; status: number; rows?: Record<string, unknown>[]; totalPage?: number; totalRow?: number; error?: string }> {
  try {
    const q = new URLSearchParams({ page: String(params.page ?? 1), perPage: String(params.perPage ?? 100) });
    const r = await fetch(`${LINE_SHOPPING_BASE}/products?${q.toString()}`, { headers: headers(apiKey) });
    if (!r.ok) { const body = await r.text().catch(() => ""); return { ok: false, status: r.status, error: friendly(r.status, body) }; }
    const j = await r.json().catch(() => null) as Record<string, unknown> | null;
    const rows = Array.isArray(j?.data) ? j!.data as Record<string, unknown>[] : (Array.isArray(j) ? j as Record<string, unknown>[] : []);
    return { ok: true, status: r.status, rows, totalPage: Number(j?.totalPage ?? 1), totalRow: Number(j?.totalRow ?? rows.length) };
  } catch (e) {
    return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` };
  }
}

// อัปเดตราคาสินค้า (PATCH /products/{id}/prices) — ส่งราคาใหม่ + ส่วนลดต่อ variant
// หมายเหตุ: รูปแบบ body ยังไม่มีในเอกสารสาธารณะ — variant ของ LINE ใช้ฟิลด์ id (ตัวเลข)
// instantDiscount = จำนวนเงินที่ลด (บาท) ต่อ variant · required → 0 = ไม่มีส่วนลด
export async function lineUpdatePrices(apiKey: string, productId: string, variants: { variantId: string | number; price: number; instantDiscount?: number }[]): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    // LINE ต้องการ variants.id เป็นตัวเลข + price ตัวเลข + instantDiscount (ส่วนลดทันที, บาท) required
    const items = variants.map((v) => {
      const price = Number(v.price) || 0;
      let disc = Number(v.instantDiscount) || 0;
      if (disc < 0) disc = 0;
      if (disc > price) disc = price;   // กันส่วนลดเกินราคา (ราคาสุทธิ < 0)
      return { id: Number(v.variantId), price, instantDiscount: disc };
    });
    // LINE ใช้ instantDiscount ระดับสินค้าค่าเดียว (ส่วนลดต่อ variant ไม่มีผล) → ลดไม่เท่ากัน = LINE ไม่ลดเลยแต่ตอบสำเร็จ
    //   (เดิมส่ง 0 เงียบ ๆ — PIX51 2026-12-14) → ไม่ส่ง บอกเหตุผล · ตัวปรับให้เท่ากัน = lineOneDiscount (lib/line-listing-edit)
    const discs = items.map((i) => i.instantDiscount);
    if (discs.some((d) => d !== discs[0])) return { ok: false, status: 0, error: "LINE ตั้งส่วนลดได้ค่าเดียวต่อสินค้า — ทุกตัวเลือกต้องลดเป็นบาทเท่ากัน" };
    const topDisc = discs[0] ?? 0;
    const payload = { instantDiscount: topDisc, variants: items };
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}/prices`, {
      method: "PATCH", headers: headers(apiKey), body: JSON.stringify(payload),
    });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// อัปเดตรายละเอียดสินค้า (PATCH /products/{id}) — ส่งเฉพาะฟิลด์ที่มีค่า (name/description/brand/categoryId/imageUrls)
// imageUrls = รายการรูปทั้งชุด 1–7 รูป (รูปแรก = ปก) — สเปก OpenAPI ของ MyShop (product.UpdateProductDetailsRequest)
export async function lineUpdateProduct(apiKey: string, productId: string, fields: { name?: string; description?: string; brand?: string; categoryId?: number | string; imageUrls?: string[] }): Promise<{ ok: boolean; status: number; sent: string[]; error?: string }> {
  try {
    const body: Record<string, unknown> = {};
    if (fields.name?.trim()) body.name = fields.name.trim();
    if (fields.description != null && String(fields.description).trim()) body.description = String(fields.description).trim();
    if (fields.brand?.trim()) body.brand = fields.brand.trim();
    if (fields.categoryId != null && String(fields.categoryId).trim()) { const n = Number(fields.categoryId); body.categoryId = Number.isFinite(n) ? n : String(fields.categoryId); }
    if (Array.isArray(fields.imageUrls) && fields.imageUrls.length > 0) body.imageUrls = fields.imageUrls.slice(0, 7);
    const sent = Object.keys(body);
    if (sent.length === 0) return { ok: false, status: 0, sent, error: "ไม่มีข้อมูลให้ส่ง (กรอกชื่อ/รายละเอียด/แบรนด์/หมวดก่อน)" };
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}`, { method: "PATCH", headers: headers(apiKey), body: JSON.stringify(body) });
    if (r.ok) return { ok: true, status: r.status, sent };
    const bodyt = await r.text().catch(() => "");
    return { ok: false, status: r.status, sent, error: friendly(r.status, bodyt) };
  } catch (e) { return { ok: false, status: 0, sent: [], error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// เปลี่ยนชื่อค่าตัวเลือก (PATCH /products/{id} { variantOptions: { option1: { name, data: [{ currentValue, newValue }] }, option2? } })
// สเปก product.UpdateProductDetailsRequest ของ MyShop — payload จาก lib/line-variant-structure planRenameOptionValues · ยังไม่ทดสอบกับร้านจริง
export async function lineRenameVariantValues(apiKey: string, productId: string, variantOptions: Record<string, unknown>): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}`, { method: "PATCH", headers: headers(apiKey), body: JSON.stringify({ variantOptions }) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// อัปเดตรายละเอียดตัวเลือก 1 ตัว (PATCH /products/{id}/variant · id ของตัวเลือกอยู่ใน body)
// รับ: barcode / sku / imageUrl / weight (กก. 0.01–999.99) — สเปก product.ProductVariantDetailsUpdateRequest · ไม่ส่งราคา/สต๊อกจากตรงนี้
export async function lineUpdateVariant(apiKey: string, productId: string, v: { id: string | number; weight?: number; barcode?: string; sku?: string; imageUrl?: string }): Promise<{ ok: boolean; status: number; sent: string[]; error?: string }> {
  try {
    const body: Record<string, unknown> = { id: Number(v.id) };
    if (v.weight != null && Number.isFinite(v.weight)) body.weight = Math.round(v.weight * 100) / 100;
    if (v.barcode != null) body.barcode = String(v.barcode).trim();
    if (v.sku != null && String(v.sku).trim()) body.sku = String(v.sku).trim();
    if (v.imageUrl != null && String(v.imageUrl).trim()) body.imageUrl = String(v.imageUrl).trim();
    const sent = Object.keys(body).filter((k) => k !== "id");
    if (sent.length === 0) return { ok: false, status: 0, sent, error: "ไม่มีข้อมูลตัวเลือกให้ส่ง" };
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}/variant`, { method: "PATCH", headers: headers(apiKey), body: JSON.stringify(body) });
    if (r.ok) return { ok: true, status: r.status, sent };
    const bodyt = await r.text().catch(() => "");
    return { ok: false, status: r.status, sent, error: friendly(r.status, bodyt) };
  } catch (e) { return { ok: false, status: 0, sent: [], error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// เพิ่มตัวเลือก (POST /products/{id}/variants) — payload จาก lib/line-variant-structure planAddOptionValue
export async function lineAddVariants(apiKey: string, productId: string, payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}/variants`, { method: "POST", headers: headers(apiKey), body: JSON.stringify(payload) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// ลบค่าตัวเลือก (POST /products/{id}/delete-variant-option { name, value }) — ลบทุกตัวเลือกที่มีค่านี้ (เช่น สี=แดง ทุกไซส์)
export async function lineDeleteVariantOption(apiKey: string, productId: string, name: string, value: string): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}/delete-variant-option`, { method: "POST", headers: headers(apiKey), body: JSON.stringify({ name, value }) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// ลบสินค้าถาวร (DELETE /products/{id} → 204) — ย้อนไม่ได้ · สเปก openapi MyShop (404 = ไม่มีสินค้านี้แล้ว) · เรียกจาก listing-remove เท่านั้น
export async function lineDeleteProduct(apiKey: string, productId: string): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}`, { method: "DELETE", headers: headers(apiKey) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// อ่านสินค้า 1 ตัวจากร้าน (GET /products?ids=…) — ไว้ดึงข้อมูลล่าสุดหลังแก้ (รูปจะกลายเป็นลิงก์ของ LINE เอง)
// API ไม่มี GET /products/{id} → ใช้ตัวกรอง ids ของรายการสินค้า · ไม่เจอ = row null
export async function lineGetProduct(apiKey: string, productId: string): Promise<{ ok: boolean; status: number; row: Record<string, unknown> | null; error?: string }> {
  try {
    const q = new URLSearchParams({ ids: String(productId), page: "1", perPage: "1" });
    const r = await fetch(`${LINE_SHOPPING_BASE}/products?${q.toString()}`, { headers: headers(apiKey) });
    if (!r.ok) { const body = await r.text().catch(() => ""); return { ok: false, status: r.status, row: null, error: friendly(r.status, body) }; }
    const j = await r.json().catch(() => null) as Record<string, unknown> | null;
    const rows = Array.isArray(j?.data) ? j!.data as Record<string, unknown>[] : (Array.isArray(j) ? j as Record<string, unknown>[] : []);
    const row = rows.find((x) => String(x.id ?? "") === String(productId)) ?? null;   // กันตัวกรองไม่ทำงาน → ได้สินค้าตัวอื่นมา
    return { ok: true, status: r.status, row };
  } catch (e) { return { ok: false, status: 0, row: null, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// สร้างสินค้าใหม่ (POST /products) — route เป็นคนประกอบ payload (name/categoryId/imageUrls/variants/...)
export async function lineCreateProduct(apiKey: string, payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; productId?: string; raw?: unknown; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products`, { method: "POST", headers: headers(apiKey), body: JSON.stringify(payload) });
    const j = await r.json().catch(() => null) as Record<string, unknown> | null;
    if (r.ok) return { ok: true, status: r.status, productId: String(j?.id ?? j?.productId ?? ""), raw: j };
    const bodyt = j ? JSON.stringify(j) : await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, bodyt) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

// เปิด/ปิดการขายสินค้า (POST /products/{id}/display-status/{status}) — ไม่มี body
export async function lineSetDisplay(apiKey: string, productId: string, status: "onsale" | "hide"): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/products/${encodeURIComponent(productId)}/display-status/${status}`, { method: "POST", headers: headers(apiKey) });
    if (r.ok) return { ok: true, status: r.status };
    const body = await r.text().catch(() => "");
    return { ok: false, status: r.status, error: friendly(r.status, body) };
  } catch (e) { return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` }; }
}

export type LineOrderListParams = {
  page?: number; perPage?: number;
  sortBy?: "ORDER_NO" | "CREATED_AT" | "UPDATED_AT" | "CHECKED_OUT_AT";
  orderBy?: "ASC" | "DESC";
  orderStatus?: string[];      // FINALIZED | COMPLETED | EXPIRED | CANCELED
  paymentStatus?: string[];    // NO_PAYMENT | PENDING | PAID | REFUND
  shipmentStatus?: string[];   // NO_SHIPMENT | SHIPPED_ALL | SHIPMENT_READY
  startAt?: string; endAt?: string;   // ISO 8601
};

function buildOrderQuery(p: LineOrderListParams): string {
  const q = new URLSearchParams();
  q.set("page", String(p.page ?? 1));
  q.set("perPage", String(p.perPage ?? 50));
  q.set("sortBy", p.sortBy ?? "CREATED_AT");
  q.set("orderBy", p.orderBy ?? "DESC");
  for (const s of p.orderStatus ?? []) q.append("orderStatus", s);
  for (const s of p.paymentStatus ?? []) q.append("paymentStatus", s);
  for (const s of p.shipmentStatus ?? []) q.append("shipmentStatus", s);
  if (p.startAt) q.set("startAt", p.startAt);
  if (p.endAt) q.set("endAt", p.endAt);
  return q.toString();
}

// รายการออเดอร์ (GET /orders) — คืน rows ดิบ + ข้อมูลหน้า
export async function lineListOrders(apiKey: string, params: LineOrderListParams = {}): Promise<{ ok: boolean; status: number; rows?: Record<string, unknown>[]; totalPage?: number; totalRow?: number; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/orders?${buildOrderQuery(params)}`, { headers: headers(apiKey) });
    if (!r.ok) { const body = await r.text().catch(() => ""); return { ok: false, status: r.status, error: friendly(r.status, body) }; }
    const j = await r.json().catch(() => null) as Record<string, unknown> | null;
    // รูปแบบผลลัพธ์อาจเป็น { data: [...], totalPage, totalRow } หรือ array ตรง ๆ — รองรับทั้งคู่
    const rows = Array.isArray(j) ? j as Record<string, unknown>[] : (Array.isArray(j?.data) ? j!.data as Record<string, unknown>[] : (Array.isArray(j?.orders) ? j!.orders as Record<string, unknown>[] : []));
    return { ok: true, status: r.status, rows, totalPage: Number(j?.totalPage ?? 1), totalRow: Number(j?.totalRow ?? rows.length) };
  } catch (e) {
    return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` };
  }
}

// รายละเอียดออเดอร์ (GET /orders/{orderNo}) — มี orderItems
export async function lineGetOrder(apiKey: string, orderNo: string): Promise<{ ok: boolean; status: number; order?: Record<string, unknown>; error?: string }> {
  try {
    const r = await fetch(`${LINE_SHOPPING_BASE}/orders/${encodeURIComponent(orderNo)}`, { headers: headers(apiKey) });
    if (!r.ok) { const body = await r.text().catch(() => ""); return { ok: false, status: r.status, error: friendly(r.status, body) }; }
    const order = await r.json().catch(() => null) as Record<string, unknown> | null;
    return { ok: true, status: r.status, order: order ?? {} };
  } catch (e) {
    return { ok: false, status: 0, error: `เชื่อมต่อไม่ได้: ${(e as Error).message}` };
  }
}
