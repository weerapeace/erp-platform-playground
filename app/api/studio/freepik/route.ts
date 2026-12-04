/**
 * 🎨 Creative Studio รอบ 8 — Freepik API (ไอคอน/สติกเกอร์ PNG) · ปิดไว้จนเจ้าของสมัคร Freepik + ใส่ FREEPIK_API_KEY + เปิด "freepik.search" ที่ศูนย์ AI
 * GET  /api/studio/freepik            → { data: { available, reason } }
 * GET  /api/studio/freepik?term=...   → { data: { hits: FreepikHit[] } }  ค้นไอคอน/สติกเกอร์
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
import { logServiceUse, serviceAccess, serviceOn } from "@/lib/paid-services-server";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_TYPE_TABLE } from "@/lib/creative-studio-type";
import { cleanFreepikHits, cleanFreepikTerm, cleanWhat } from "@/lib/creative-studio-elements";
import { loadTypeItems } from "@/lib/creative-studio-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const API = "https://api.freepik.com/v1";
/** ค่าโดยประมาณต่อการดาวน์โหลด 1 ไฟล์ (บาท) — ปรับตามแพ็กเกจที่สมัครจริง */
const THB_PER_DOWNLOAD = 1;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const apiKey = () => process.env.FREEPIK_API_KEY?.trim() || "";

async function gate(request: Request): Promise<string | null> {
  if (!apiKey()) return "ยังไม่ได้เชื่อม Freepik (ต้องสมัคร Freepik API แล้วให้ผู้ดูแลใส่ FREEPIK_API_KEY) — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้";
  if (!(await serviceOn("freepik.search"))) return "ผู้ดูแลปิด Freepik ไว้ — ใช้ปุ่ม \"หาใน Freepik\" แล้วลากไฟล์กลับแทนได้";
  if (!(await serviceAccess("freepik.search", { request }))) return "คุณยังไม่ได้รับสิทธิ์ใช้ Freepik — ขอผู้ดูแลที่ศูนย์ AI";
  return null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const reason = await gate(request);
  const term = cleanFreepikTerm(new URL(request.url).searchParams.get("term"));
  if (!term) return NextResponse.json({ data: { available: !reason, reason }, error: null });
  if (reason) return NextResponse.json({ data: null, error: reason, prompt_mode: true }, { status: 409 });
  try {
    const url = `${API}/icons?term=${encodeURIComponent(term)}&per_page=24&order=relevance`;
    const r = await fetch(url, { headers: { "x-freepik-api-key": apiKey(), "Accept-Language": "en-US" }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const j = await r.json().catch(() => null);
    if (!r.ok) { console.error("[studio/freepik search]", r.status, j); return bad("ค้น Freepik ไม่สำเร็จ ลองใหม่อีกครั้ง", 502); }
    return NextResponse.json({ data: { hits: cleanFreepikHits(j) }, error: null });
  } catch (e) {
    console.error("[studio/freepik search]", e);
    return bad("ค้น Freepik ไม่สำเร็จ ลองใหม่อีกครั้ง", 502);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const reason = await gate(request);
  if (reason) return NextResponse.json({ data: null, error: reason, prompt_mode: true }, { status: 409 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const projectId = String(b.project_id ?? ""); const id = String(b.id ?? "");
  if (!isUuid(projectId) || !/^\d{1,15}$/.test(id)) return bad("ข้อมูลไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const { data: proj } = await admin.from(STUDIO_TABLE).select("id, is_active").eq("id", projectId).maybeSingle();
  if (!proj) return bad("ไม่พบโปรเจกต์นี้", 404);
  if (!(proj as { is_active: boolean }).is_active) return bad("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let me: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); me = user?.id ?? null; } catch { /* */ }
  try {
    const r = await fetch(`${API}/icons/${id}/download?format=png&png_size=512`, { headers: { "x-freepik-api-key": apiKey() }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    const j = (await r.json().catch(() => null)) as { data?: { url?: string } } | null;
    const fileUrl = String(j?.data?.url ?? "");
    let host = ""; try { host = new URL(fileUrl).hostname; } catch { /* */ }
    if (!r.ok || !/^https:\/\//.test(fileUrl) || !/(^|\.)(freepik\.com|flaticon\.com|cdn-icons-png\.flaticon\.com|fpimg\.com)$/i.test(host)) {
      await logServiceUse("freepik.search", { ok: false, error: `download ${r.status}`, userId: me });
      return bad("ดาวน์โหลดจาก Freepik ไม่สำเร็จ", 502);
    }
    const f = await fetch(fileUrl, { signal: AbortSignal.timeout(20000), cache: "no-store" });
    const buf = new Uint8Array(await f.arrayBuffer());
    if (!f.ok || buf.byteLength < 100 || buf.byteLength > 4 * 1024 * 1024) return bad("ไฟล์จาก Freepik ใช้ไม่ได้", 502);
    const itemId = crypto.randomUUID();
    const key = `studio-type/${projectId}/${itemId}.png`;
    await r2PutObject(key, buf, "image/png");
    const words = cleanWhat(b.words) || `Freepik #${id}`;
    const { error } = await admin.from(STUDIO_TYPE_TABLE).insert({ id: itemId, project_id: projectId, kind: "element", words, source: "freepik", r2_key: key, prompt: `freepik:${id}`, cost_thb: THB_PER_DOWNLOAD, requested_by: me });
    if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
    await logServiceUse("freepik.search", { costThb: THB_PER_DOWNLOAD, ok: true, userId: me });
    await writeAuditFor(request, admin, { action: "create", entityType: STUDIO_TYPE_TABLE, entityId: itemId, metadata: { project_id: projectId, kind: "element", source: "freepik", freepik_id: id } });
    return NextResponse.json({ data: await loadTypeItems(admin, { ids: [itemId] }), error: null });
  } catch (e) {
    console.error("[studio/freepik download]", e);
    return bad("ดาวน์โหลดจาก Freepik ไม่สำเร็จ", 502);
  }
}
