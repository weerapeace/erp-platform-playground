/**
 * 🔤 ตัวหนังสือแต่งแบนเนอร์ (Creative Studio)
 * GET  /api/studio/letterings[?trash=1] → { data: Lettering[], can: { edit, manage } } · คนที่ไม่มีสิทธิ์แก้เห็นเฉพาะที่พร้อมใช้ (คำ AI ต้องตรวจคำสะกดแล้ว)
 * POST multipart { file: PNG, kind: "typed" | "ai", line1, line2, style_key, color?, prompt? } → เก็บชุดที่พิมพ์เอง / วางรูปจากโหมด prompt ฟรี
 * ไม่เรียก AI เสียเงิน: หน้าเว็บสร้างพร้อมป์ให้ไปวาดใน ChatGPT / Gemini เอง แล้ววางรูปกลับ (เจ้าของสั่ง 2027-01-01)
 * สิทธิ์ studio.view (ดู) · studio.edit (เขียน) · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW } from "@/lib/creative-studio";
import { LETTERINGS_TABLE, cleanHero, cleanLettering, isReady } from "@/lib/studio-lettering";
import { loadLetterings, putLetteringPng } from "@/lib/studio-lettering-server";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const FILE_MAX = 4 * 1024 * 1024;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const [rows, edit, manage] = await Promise.all([loadLetterings(supabaseAdmin(), { trash }), apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE)]);
    return NextResponse.json({ data: edit ? rows : trash ? [] : rows.filter(isReady), can: { edit, manage }, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const admin = supabaseAdmin(), uid = await requestUserId(request), who = { created_by: uid, updated_by: uid };
  let form: FormData;
  try { form = await request.formData(); } catch { return bad(t("ไฟล์ไม่ถูกต้อง", "The file is not valid")); }
  const f = form.get("file"), b = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")), typed = b.kind !== "ai";
  if (!(f instanceof File)) return bad(t("ไม่พบรูปตัวหนังสือ ลองใหม่อีกครั้ง", "Lettering image not found. Please try again"));
  if (f.size > FILE_MAX) return bad(t("รูปใหญ่เกิน 4 MB", "The image is larger than 4 MB"));
  const r = typed ? runInLang(reqLang(request), () => cleanLettering(b)) : runInLang(reqLang(request), () => cleanHero(b));
  if (!r.ok) return bad(r.error);
  const p = await putLetteringPng(new Uint8Array(await f.arrayBuffer()), t);
  if ("error" in p) return bad(p.error);
  const row = { color: null as string | null, ...r.input, ...who, kind: typed ? "typed" : "ai", prompt: typed ? null : String(b.prompt ?? "").slice(0, 8000) || null, r2_key: p.key, width: p.w, height: p.h };
  const { data, error } = await admin.from(LETTERINGS_TABLE).insert(row).select("id");
  if (error || !data?.length) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const ids = (data as { id: string }[]).map((x) => x.id);
  await writeAuditFor(request, admin, { action: "create", entityType: LETTERINGS_TABLE, entityId: ids[0], metadata: { words: [row.line1, row.line2].filter(Boolean).join(" "), kind: row.kind, style: row.style_key, color: row.color } });
  return NextResponse.json({ data: await loadLetterings(admin, { ids }), error: null });
}
