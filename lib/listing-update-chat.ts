/**
 * แก้สินค้าที่ขึ้นร้านแล้วจากแชต — กติกา pure (เทสต์ได้ · ไม่เรียก API) · ใช้โดย lib/mcp/erp-listing-update-server
 *
 * ย้อน = "ส่งค่าเดิมกลับ" ด้วยตัวส่งแก้ตัวเดิมของแต่ละร้าน โดยสลับ before ↔ ค่าใหม่ในคำสั่งที่ส่งไป
 *   (route ของแต่ละร้านเช็กว่าค่าบนร้านตอนนี้ยังตรง before — มีคนแก้บนร้านระหว่างนั้น = ไม่ทับ)
 *   LINE      → ส่งสำเนาฝั่งร้านก่อนแก้ทั้งชุด (ชื่อ/รายละเอียด/รูป/ราคา) · รูปในรายละเอียดย้อนไม่ได้ (LINE ต่อท้ายได้อย่างเดียว)
 *   Shopee    → ชื่อ/รายละเอียด (ข้อความ) + ราคา ย้อนได้ · รูป/รูปในรายละเอียด/ข้อมูลจำเพาะ ย้อนจากแชตไม่ได้ (บอกก่อนส่ง)
 *   TikTok    → ชื่อ/รายละเอียด ย้อนได้ · รูป/ตัวเลือก ย้อนจากแชตไม่ได้
 */
import type { DriftKey } from "@/lib/platform-listing-drift";
import type { LineEditState } from "@/lib/line-listing-edit";

/** เรื่องที่ส่งจากแชตได้ (ชื่อตัวเลือก/รูปตัวเลือก/ข้อมูลจำเพาะ = ลิ้นชักร้านในหน้า ERP) */
export const CHAT_UPDATE_KEYS = ["title", "description", "images", "desc_images", "price"] as const satisfies readonly DriftKey[];
export const LISTING_UPDATE_UNDO_MS = 3600_000;

export type UndoCall = { url: string; label: string; body: Record<string, unknown> };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

/** คำสั่งที่ส่งไปแล้ว 1 คำสั่ง → คำสั่งย้อน (null = ย้อนจากแชตไม่ได้) + ส่วนที่ย้อนไม่ได้ */
export function chatUndoCall(call: { url: string; label: string; body: Obj }, opt: { lineBefore: LineEditState | null }): { call: UndoCall | null; lost: string[] } {
  const b = call.body; const listing_id = b.listing_id;
  if (call.url === "/api/line-shopping/listing-edit") {
    return opt.lineBefore ? { call: { url: call.url, label: `${call.label} (คืนค่าเดิม)`, body: { listing_id, edit: opt.lineBefore } }, lost: [] } : { call: null, lost: [call.label] };
  }
  if (call.url === "/api/line-shopping/desc-images") return { call: null, lost: ["รูปในรายละเอียด (LINE)"] };
  if (call.url === "/api/shopee/listing-prices") {
    const before = Array.isArray(b.before) ? (b.before as Obj[]) : []; const prices = Array.isArray(b.prices) ? (b.prices as Obj[]) : [];
    const changed = new Set(prices.map((x) => String(x.model_id)));
    const newOf = new Map(prices.map((x) => [String(x.model_id), x.price]));
    const back = before.filter((x) => changed.has(String(x.model_id)));
    if (!back.length) return { call: null, lost: ["ราคา"] };
    return {
      call: { url: call.url, label: "ราคา (คืนค่าเดิม)", body: {
        listing_id,
        before: before.map((x) => ({ model_id: x.model_id, price: changed.has(String(x.model_id)) ? newOf.get(String(x.model_id)) : x.price })),
        prices: back.map((x) => ({ model_id: x.model_id, label: prices.find((p) => String(p.model_id) === String(x.model_id))?.label ?? null, price: x.price })),
      } },
      lost: [],
    };
  }
  if (call.url === "/api/shopee/listing-edit") {
    const lost: string[] = [];
    if (b.images) lost.push("รูป (Shopee)");
    if (b.desc_images) lost.push("รูปในรายละเอียด (Shopee)");
    if (b.attributes) lost.push("ข้อมูลจำเพาะ (Shopee)");
    if (b.options) lost.push("ตัวเลือก (Shopee)");
    const before = obj(b.before); const edit = obj(b.edit);
    if (!before || !edit || (edit.name == null && edit.description == null)) return { call: null, lost };
    const nowName = edit.name != null ? edit.name : before.name;
    const nowDesc = edit.description != null ? edit.description : before.description;
    return {
      call: { url: call.url, label: "ชื่อ/รายละเอียด Shopee (คืนค่าเดิม)", body: {
        listing_id,
        before: { name: nowName, description: nowDesc },
        edit: { name: edit.name != null ? before.name : null, description: edit.description != null ? before.description : null },
      } },
      lost,
    };
  }
  if (call.url === "/api/tiktok-shop/listing-edit") {
    const lost: string[] = [];
    if (b.media) lost.push("รูป (TikTok)");
    if (b.skus) lost.push("ตัวเลือก (TikTok)");
    if (b.extra) lost.push("ข้อมูลจำเพาะ (TikTok)");
    const body: Obj = { listing_id };
    if (typeof b.title === "string" && typeof b.before_title === "string") { body.before_title = b.title; body.title = b.before_title; }
    if (typeof b.description === "string" && typeof b.before_description === "string") { body.before_description = b.description; body.description = b.before_description; }
    return Object.keys(body).length > 1 ? { call: { url: call.url, label: "ชื่อ/รายละเอียด TikTok (คืนค่าเดิม)", body }, lost } : { call: null, lost };
  }
  return { call: null, lost: [call.label] };
}
