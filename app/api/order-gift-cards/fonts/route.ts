/**
 * 💌 ฟอนต์ของแบรนด์สำหรับการ์ดของขวัญ (ข้อ 8) — อัปโหลด .ttf / .otf / .woff / .woff2 (ไม่เกิน 4 MB)
 * POST multipart: file, name? → เก็บไฟล์ใน R2 (gift-card-fonts/<id>.<ext>) + แถว gift_card_fonts
 * ใช้ในการ์ดเป็นฟอนต์ "upload:<id>" · ไฟล์เสิร์ฟที่ /api/order-gift-cards/fonts/<id> · ลบ = DELETE /api/order-gift-cards {kind:"font"} (ถังขยะ)
 * ตัวอัปโหลดจริง = ของกลาง lib/brand-fonts-server (ใช้ร่วมกับ Creative Studio /api/studio/fonts)
 * สิทธิ์ order_ops.manage · audit
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { whoAmI } from "@/lib/order-ops-server";
import { uploadBrandFont } from "@/lib/brand-fonts-server";

export const dynamic = "force-dynamic";

const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

export async function POST(request: Request): Promise<NextResponse> {
  const denied = await guardApi(request, "order_ops.manage"); if (denied) return denied;
  let form: FormData;
  try { form = await request.formData(); } catch { return bad("ไฟล์ไม่ถูกต้อง"); }
  const file = form.get("file");
  if (!(file instanceof File)) return bad("ยังไม่ได้เลือกไฟล์ฟอนต์");
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const r = await uploadBrandFont(admin, file, String(form.get("name") ?? ""), me.name);
  if (!r.ok) return bad(r.error, r.status);
  await writeAudit(admin, { action: "create", entityType: "gift_card_fonts", entityId: r.font.id, actorId: me.id, actorName: me.name, metadata: { name: r.font.name, format: r.font.format, size_bytes: r.font.size_bytes } });
  return NextResponse.json({ ok: true, font: { id: r.font.id, name: r.font.name, format: r.font.format } });
}
