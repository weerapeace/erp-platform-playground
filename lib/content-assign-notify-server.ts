/**
 * 🔔 แจ้งคนที่ถูกมอบโพสต์/แผนคอนเทนต์ (กระดิ่งในระบบ) — เจ้าของเลือก 2026-12-14
 *   ใช้ตอน "มอบงาน/แผน" จากกล่องคอนเทนต์ในงาน (หัวหน้ามอบให้พนักงานไปทำ)
 *   แจ้งเฉพาะ "คนที่เพิ่งถูกเพิ่ม" (ไม่แจ้งซ้ำคนเดิม · ไม่แจ้งตัวเอง) · ส่งผ่าน notify() กลาง (เคารพสวิตช์กระดิ่ง lib/bell-switch)
 *   ใช้ที่: app/api/creative-content/run-create.ts · app/api/creative-content/[id]/run-patch.ts
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { notify } from "@/lib/creative-tasks-server";

export const CONTENT_ASSIGNED_EVENT = "content_assigned";

const thDate = (d: string) => { const [y, m, dd] = d.slice(0, 10).split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }); };

export async function notifyContentAssignees(admin: SupabaseClient, p: {
  contentId: string; title: string; dueDate?: string | null; planned?: boolean;
  before: (string | null | undefined)[]; after: (string | null | undefined)[]; actorId: string | null;
}): Promise<number> {
  const had = new Set(p.before.filter(Boolean).map(String));
  const added = [...new Set(p.after.filter(Boolean).map(String))].filter((id) => !had.has(id) && id !== p.actorId);
  if (!added.length) return 0;
  const body = [p.planned ? "แผน — ทำเสร็จแล้วกด \"เปลี่ยนเป็นของจริง\"" : null, p.dueDate ? `ส่งภายใน ${thDate(p.dueDate)}` : null].filter(Boolean).join(" · ") || null;
  await Promise.all(added.map((uid) => notify(admin, {
    userId: uid, eventType: CONTENT_ASSIGNED_EVENT, priority: "normal",
    title: `มีคอนเทนต์ให้ทำ: ${p.title}`, body, linkUrl: `/tasks/content-calendar?content=${p.contentId}`, entityId: p.contentId,
  })));
  return added.length;
}
