/**
 * 🎨 Creative Studio รอบ 8 — Freepik API (ไอคอน/สติกเกอร์ PNG) · ปิดไว้จนเจ้าของสมัคร Freepik + ใส่ FREEPIK_API_KEY + เปิด "freepik.search" ที่ศูนย์ AI
 * GET  /api/studio/freepik            → { data: { available, reason } }
 * GET  /api/studio/freepik?term=...&kind=icon|png → { data: { hits: FreepikResult[] } }  ค้นไอคอน/สติกเกอร์ หรือ PNG พื้นใส
 *   รอบ 13: เติมคำค้นให้ได้ภาพเดี่ยว (enrichTerm) + ป้ายสิทธิ์ใช้ · หน้าเว็บใช้ "ส่ง PS" (/api/studio/freepik/sends) ไม่เก็บไฟล์
 *   POST ด้านล่าง (ดึงไฟล์เก็บ R2 แบบรอบ 8) ไม่มีปุ่มเรียกแล้ว — เจ้าของสั่งให้ Freepik ไป Photoshop อย่างเดียว
 * POST /api/studio/freepik  { project_id, id, words? }  → ดาวน์โหลด PNG → เก็บเป็นป้าย/สติกเกอร์ของโปรเจกต์ (studio_type_items kind=element source=freepik)
 * ยังไม่เปิด = ใช้ปุ่ม "หาใน Freepik" (เปิดหน้าเว็บค้นหา ฟรี) แล้วลากไฟล์กลับแทน
 * สิทธิ์ studio.edit · audit · log การใช้ที่ศูนย์ AI
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { logServiceUse } from "@/lib/paid-services-server";
import { FREEPIK_THB_PER_DOWNLOAD, freepikApiKey, freepikGate } from "@/lib/creative-studio-freepik-server";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_TYPE_TABLE } from "@/lib/creative-studio-type";
import { cleanFreepikTerm, cleanWhat } from "@/lib/creative-studio-elements";
import { cleanFreepikResults, freepikSearchApi, isFreepikKind } from "@/lib/creative-studio-freepik";
import { loadTypeItems } from "@/lib/creative-studio-server";
import { registerStudioStickers } from "@/lib/sticker-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const API = "https://api.freepik.com/v1";
const THB_PER_DOWNLOAD = FREEPIK_THB_PER_DOWNLOAD;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const apiKey = freepikApiKey;
const gate = freepikGate;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const reason = await gate(request);
  const sp = new URL(request.url).searchParams;
  const term = cleanFreepikTerm(sp.get("term"));
  const kind = isFreepikKind(sp.get("kind")) ? (sp.get("kind") as "icon" | "png") : "icon";
  if (!term) return NextResponse.json({ data: { available: !reason, reason }, error: null });
  if (reason) return NextResponse.json({ data: null, error: reason, prompt_mode: true }, { status: 409 });
  try {
    const url = freepikSearchApi(term, kind);
    const r = await fetch(url, { headers: { "x-freepik-api-key": apiKey(), "Accept-Language": "en-US" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (!r.ok) { console.error("[studio/freepik search]", r.status, j); return bad(t("ค้น Freepik ไม่สำเร็จ ลองใหม่อีกครั้ง", "Freepik search failed. Please try again"), 502); }
    return NextResponse.json({ data: { hits: cleanFreepikResults(j, kind) }, error: null });
  } catch (e) {
    console.error("[studio/freepik search]", e);
    return bad(t("ค้น Freepik ไม่สำเร็จ ลองใหม่อีกครั้ง", "Freepik search failed. Please try again"), 502);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const reason = await gate(request);
  if (reason) return NextResponse.json({ data: null, error: reason, prompt_mode: true }, { status: 409 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const projectId = String(b.project_id ?? ""); const id = String(b.id ?? "");
  if (!isUuid(projectId) || !/^\d{1,15}$/.test(id)) return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid"));
  const admin = supabaseAdmin();
  const { data: proj } = await admin.from(STUDIO_TABLE).select("id, is_active, brand_id").eq("id", projectId).maybeSingle();
  if (!proj) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  if (!(proj as { is_active: boolean }).is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This project is in the trash — restore it first"), 409);
  let me: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); me = user?.id ?? null; } catch { /* */ }
  try {
    const r = await fetch(`${API}/icons/${id}/download?format=png&png_size=512`, { headers: { "x-freepik-api-key": apiKey() }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const j = (await r.json().catch(() => null)) as { data?: { url?: string } } | null;
    const fileUrl = String(j?.data?.url ?? "");
    let host = ""; try { host = new URL(fileUrl).hostname; } catch { /* */ }
    if (!r.ok || !/^https:\/\//.test(fileUrl) || !/(^|\.)(freepik\.com|flaticon\.com|cdn-icons-png\.flaticon\.com|fpimg\.com)$/i.test(host)) {
      await logServiceUse("freepik.search", { ok: false, error: `download ${r.status}`, userId: me });
      return bad(t("ดาวน์โหลดจาก Freepik ไม่สำเร็จ", "Could not download from Freepik"), 502);
    }
    const f = await fetch(fileUrl, { signal: AbortSignal.timeout(20000), cache: "no-store" });
    const buf = new Uint8Array(await f.arrayBuffer());
    if (!f.ok || buf.byteLength < 100 || buf.byteLength > 4 * 1024 * 1024) return bad(t("ไฟล์จาก Freepik ใช้ไม่ได้", "The Freepik file cannot be used"), 502);
    const itemId = crypto.randomUUID();
    const key = `studio-type/${projectId}/${itemId}.png`;
    await r2PutObject(key, buf, "image/png");
    const words = cleanWhat(b.words) || `Freepik #${id}`;
    const { error } = await admin.from(STUDIO_TYPE_TABLE).insert({ id: itemId, project_id: projectId, kind: "element", words, source: "freepik", r2_key: key, prompt: `freepik:${id}`, cost_thb: THB_PER_DOWNLOAD, requested_by: me });
    if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
    await logServiceUse("freepik.search", { costThb: THB_PER_DOWNLOAD, ok: true, userId: me });
    await writeAuditFor(request, admin, { action: "create", entityType: STUDIO_TYPE_TABLE, entityId: itemId, metadata: { project_id: projectId, kind: "element", source: "freepik", freepik_id: id } });
    await registerStudioStickers(admin, [{ item_id: itemId, r2_key: key, words, category: null, source: "freepik", content_type: "image/png", width: null, height: null, bytes: buf }], { brandId: (proj as { brand_id?: string | null }).brand_id ?? null, userId: me });   // เข้าคลังสติกเกอร์กลางเอง
    return NextResponse.json({ data: await loadTypeItems(admin, { ids: [itemId] }), error: null });
  } catch (e) {
    console.error("[studio/freepik download]", e);
    return bad(t("ดาวน์โหลดจาก Freepik ไม่สำเร็จ", "Could not download from Freepik"), 502);
  }
}
