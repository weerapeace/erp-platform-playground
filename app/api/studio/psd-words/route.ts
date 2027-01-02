/**
 * 💬 คลังคำโปรโมชันของเทมเพลต Photoshop (ui_config key studio_tpl_words)
 * GET → { data: WordSet[], custom } · PUT { words } บันทึกทั้งชุด · PUT { reset: true } กลับไปใช้ชุดตั้งต้น
 * สิทธิ์ studio.view (ดู) · studio.edit (เพิ่ม/แก้/ลบ) · audit setting_change
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_VIEW } from "@/lib/creative-studio";
import { DEFAULT_WORDS, TPL_WORDS_KEY, cleanWords, wordsFromConfig, wordsValue, type WordSet } from "@/lib/studio-tpl-words";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const text = (l: WordSet[]) => l.map((w) => `${w.top} ${w.mid} ${w.bottom}`.trim()).join(", ");
async function load() {
  const { data, error } = await supabaseAdmin().from("ui_config").select("value").eq("key", TPL_WORDS_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { value: unknown } | null)?.value ?? null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try { const v = await load(); return NextResponse.json({ data: wordsFromConfig(v), error: null }); }
  catch { return NextResponse.json({ data: null, error: t("โหลดคลังคำไม่สำเร็จ กรุณาลองใหม่", "Could not load the word bank. Please try again") }, { status: 500 }); }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: { words?: unknown; reset?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid") }, { status: 400 }); }
  const r = body.reset === true ? { ok: true as const, words: DEFAULT_WORDS } : runInLang(reqLang(request), () => cleanWords(body.words));
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  let before: WordSet[];
  try { before = wordsFromConfig(await load()); } catch { return NextResponse.json({ error: t("โหลดคลังคำเดิมไม่ได้ ยังไม่ได้บันทึก ลองใหม่", "Could not load the current word bank. Nothing was saved. Try again") }, { status: 500 }); }
  const admin = supabaseAdmin();
  const { error } = await admin.from("ui_config").upsert({ key: TPL_WORDS_KEY, value: wordsValue(r.words), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again") }, { status: 500 });
  await writeAuditFor(request, admin, { action: "setting_change", entityType: "ui_config", entityId: null, metadata: { key: TPL_WORDS_KEY, name: "คลังคำเทมเพลต Photoshop", changes: [{ field: "words", label: "สำนวน", old: text(before), new: text(r.words) }] } });
  return NextResponse.json({ data: r.words, error: null });
}
