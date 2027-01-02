/**
 * 🎨 Creative Studio รอบ 13 — Freepik เข้า Photoshop ตรง (ไม่เก็บไฟล์ใน R2)
 * GET  /api/studio/freepik/sends?project=<id>[&trash=1] → { data: FreepikSend[] }  ประวัติของโปรเจกต์ (หน้าเว็บ)
 * GET  /api/studio/freepik/sends?queue=1[&all=1]        → { data: FreepikSend[] }  คิวที่รอวาง (แผง ISG Studio · ของฉัน/ทั้งทีม)
 * POST /api/studio/freepik/sends { project_id, items: FreepikResult[] } → { data: FreepikSend[] }  เข้าคิว (เก็บแค่ ID/ชื่อ/สิทธิ์)
 * สิทธิ์ ดู = studio.view · ส่ง = studio.edit + Freepik เปิดอยู่ · audit studio_freepik_send · ด่านเปิด-ปิด = freepikGate (ศูนย์ AI key "freepik.search")
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_TABLE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { FREEPIK_SENDS_TABLE, cleanSendItems } from "@/lib/creative-studio-freepik";
import { freepikGate } from "@/lib/creative-studio-freepik-server";
import { loadFreepikSends } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
async function me(request: NextRequest): Promise<string | null> {
  try { return (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { return null; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  if (sp.get("queue") === "1") {
    const all = sp.get("all") === "1";
    return NextResponse.json({ data: await loadFreepikSends(admin, { queueFor: all ? null : await me(request), allQueue: all }), error: null });
  }
  const project = sp.get("project");
  if (!project || !isUuid(project)) return bad(t("ระบุโปรเจกต์", "No project given"));
  return NextResponse.json({ data: await loadFreepikSends(admin, { projectId: project, trash: sp.get("trash") === "1" }), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const reason = await freepikGate(request);
  if (reason) return NextResponse.json({ data: null, error: reason, prompt_mode: true }, { status: 409 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const projectId = String(b.project_id ?? "");
  if (!isUuid(projectId)) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  const items = cleanSendItems(b.items);
  if (!items.length) return bad(t("เลือกชิ้นที่จะส่งอย่างน้อย 1 ชิ้น", "Pick at least 1 item to send"));
  const admin = supabaseAdmin();
  const { data: proj } = await admin.from(STUDIO_TABLE).select("id, is_active").eq("id", projectId).maybeSingle();
  if (!proj) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  if (!(proj as { is_active: boolean }).is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This project is in the trash — restore it first"), 409);
  const uid = await me(request);
  const rows = items.map((it) => ({
    project_id: projectId, freepik_id: it.id, kind: it.kind, title: it.title, thumb_url: it.thumb || null, page_url: it.page, author: it.author,
    license: it.license, status: "queued", requested_by: uid,
  }));
  const { data, error } = await admin.from(FREEPIK_SENDS_TABLE).insert(rows).select("id");
  if (error || !data) return bad(t("ส่งเข้าคิวไม่สำเร็จ กรุณาลองใหม่", "Could not add to the queue. Please try again"), 500);
  const ids = (data as { id: string }[]).map((r) => r.id);
  for (const [i, id] of ids.entries()) {
    await writeAuditFor(request, admin, { action: "studio_freepik_send", entityType: FREEPIK_SENDS_TABLE, entityId: id, metadata: { project_id: projectId, freepik_id: items[i].id, kind: items[i].kind, license: items[i].license } });
  }
  return NextResponse.json({ data: await loadFreepikSends(admin, { ids }), error: null });
}
