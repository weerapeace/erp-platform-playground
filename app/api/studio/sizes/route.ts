/**
 * 🎨 Creative Studio — ชุดขนาดแพลตฟอร์ม (ให้เลือกตอนสร้างโปรเจกต์)
 * PUT /api/studio/sizes { sizes: [{key,label,w,h}] } → บันทึกชุดใหม่ (ui_config key studio_sizes)
 * สิทธิ์ studio.manage · audit setting_change (จดชุดเดิม → ชุดใหม่)
 * โปรเจกต์เดิมเก็บสำเนาขนาดของตัวเองไว้แล้ว → แก้ชุดนี้ไม่กระทบงานเก่า
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_MANAGE, STUDIO_SIZES_KEY, cleanSizes, sizeText } from "@/lib/creative-studio";
import { loadStudioSizes } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_MANAGE); if (denied) return denied;
  let body: { sizes?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid") }, { status: 400 }); }
  const v = runInLang(reqLang(request), () => cleanSizes(body.sizes));
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
  const admin = supabaseAdmin();
  const before = await loadStudioSizes(admin);
  const { error } = await admin.from("ui_config").upsert({ key: STUDIO_SIZES_KEY, value: { sizes: v.sizes }, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again") }, { status: 500 });
  await writeAuditFor(request, admin, {
    action: "setting_change", entityType: "ui_config", entityId: null,
    metadata: { key: STUDIO_SIZES_KEY, name: "ขนาดแพลตฟอร์ม Creative Studio", changes: [{ field: "sizes", label: "ขนาด", old: before.map(sizeText).join(", "), new: v.sizes.map(sizeText).join(", ") }] },
  });
  return NextResponse.json({ sizes: v.sizes, error: null });
}
