/**
 * POST /api/ai/product-photo-read — AI อ่านรูปสินค้าเติมข้อมูล (ของกลาง · ไม่บันทึกอะไรเอง)
 *   body { images: [{ key, slot: "product"|"detail"|"size" }], colors?: string[], type?: string, name?: string }
 *   → { fields: PhotoReadResult } — หน้าจอโชว์เป็นสีฟ้า "AI เดา" ให้คนยืนยัน/แก้ก่อนบันทึก
 * สิทธิ์: stock.view หรือ products.edit (คนนับ/ฝ่ายถ่ายรูป/หน้าสินค้า) · เสียเงินต่อครั้ง (ศูนย์ AI key ai.product_photo_read)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { readProductPhotos } from "@/lib/product-photo-read-server";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/product-photo-read";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const KEY_RE = /^[\w\-./]{3,300}$/;

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "products.edit"))) { const denied = await guardApi(request, "stock.view"); if (denied) return denied; }
  let body: { images?: unknown; colors?: unknown; type?: unknown; name?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const images = (Array.isArray(body.images) ? body.images : [])
    .map((x) => (x && typeof x === "object" ? x as { key?: unknown; slot?: unknown } : {}))
    .filter((x): x is { key: string; slot?: unknown } => typeof x.key === "string" && KEY_RE.test(x.key) && !x.key.includes(".."))
    .map((x) => ({ key: x.key, slot: (PHOTO_SLOTS.includes(x.slot as PhotoSlot) ? x.slot : "product") as PhotoSlot }));
  if (!images.length) return NextResponse.json({ error: "ยังไม่มีรูปให้อ่าน" }, { status: 400 });
  const colors = Array.isArray(body.colors) ? body.colors.filter((c): c is string => typeof c === "string").map((c) => c.slice(0, 60)).slice(0, 300) : [];
  const s = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 120) : undefined);
  try {
    const fields = await readProductPhotos(images, { colors, type: s(body.type), name: s(body.name) }, { request });
    return NextResponse.json({ fields, error: null });
  } catch (e) {
    return NextResponse.json({ fields: null, error: e instanceof Error ? e.message : "AI อ่านรูปไม่สำเร็จ" }, { status: 200 });
  }
}
