/**
 * 🤖 ระบบ prompt กลาง — ฝั่งเซิร์ฟเวอร์ (ใช้กับ API เท่านั้น) · กติกา lib/ai-prompt-mode.ts
 *   promptStatus = ใช้ AI ได้ไหม + เหตุผล (ใช้ไม่ได้ = หน้าจอสลับเป็นโหมด prompt ให้เอง)
 *   loadTemplate = prompt กลางของปุ่มที่แอดมินแก้ไว้ (ไม่มี = ใช้ค่าเริ่มในโค้ด)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiStatus } from "@/lib/paid-services-server";
import { AI_PROMPTS_TABLE, isCopyOnlyKey, offReason, promptButton, type PromptTemplate, type SavedPrompt } from "@/lib/ai-prompt-mode";
import { renderPrompt, type PromptVars } from "@/lib/subtask-prompt";

export async function promptStatus(key: string, request: Request): Promise<{ available: boolean; reason: string | null }> {
  if (isCopyOnlyKey(key)) return { available: false, reason: null };   // คัดลอกอย่างเดียว — ไม่มี AI ในระบบให้เรียก
  const st = await aiStatus(key, { request });
  const reason = offReason(st);
  return { available: reason === null, reason };
}

export async function loadTemplate(admin: SupabaseClient, key: string): Promise<PromptTemplate | null> {
  const { data } = await admin.from(AI_PROMPTS_TABLE).select("id, service_key, body, created_by, updated_at")
    .eq("kind", "template").eq("service_key", key).eq("is_active", true).maybeSingle();
  if (!data) return null;
  const r = data as { id: string; service_key: string; body: string; created_by: string | null; updated_at: string };
  let name: string | null = null;
  if (r.created_by) {
    const { data: u } = await admin.from("user_profiles").select("display_name, username").eq("id", r.created_by).maybeSingle();
    name = (u as { display_name: string | null; username: string | null } | null)?.display_name || (u as { username: string | null } | null)?.username || null;
  }
  return { id: r.id, service_key: r.service_key, body: r.body, created_by_name: name, updated_at: r.updated_at };
}

/** ประวัติ prompt กลางของปุ่ม (อันที่เคยใช้ — ใหม่สุดก่อน) ไว้ย้อนกลับ */
export async function loadTemplateHistory(admin: SupabaseClient, key: string): Promise<{ id: string; body: string; updated_at: string }[]> {
  const { data } = await admin.from(AI_PROMPTS_TABLE).select("id, body, updated_at")
    .eq("kind", "template").eq("service_key", key).eq("is_active", false).order("updated_at", { ascending: false }).limit(20);
  return (data ?? []) as { id: string; body: string; updated_at: string }[];
}

export async function loadSaved(admin: SupabaseClient, userId: string, key: string, trash = false): Promise<SavedPrompt[]> {
  const { data } = await admin.from(AI_PROMPTS_TABLE).select("id, service_key, title, body, deleted_at, created_at, updated_at")
    .eq("kind", "saved").eq("user_id", userId).eq("service_key", key).eq("is_active", !trash).order("updated_at", { ascending: false }).limit(50);
  return (data ?? []) as SavedPrompt[];
}

/**
 * prompt ที่ผู้ใช้คัดลอกในโหมด prompt ของปุ่มที่ประกอบ prompt ฝั่งเซิร์ฟเวอร์ (แคปชั่น · การ์ดแบรนด์ …)
 *   = prompt กลางของปุ่ม (แอดมินแก้ได้ · ไม่มี = ค่าเริ่มในทะเบียน) เติมตัวแปร {{role}} {{details}} ฯลฯ
 */
export async function buttonPrompt(admin: SupabaseClient, key: string, vars: Record<string, string>): Promise<string> {
  const tpl = await loadTemplate(admin, key);
  const base = tpl?.body?.trim() ? tpl.body : (promptButton(key)?.defaultPrompt ?? "{{role}}\n\n{{details}}");
  return renderPrompt(base, vars as PromptVars);
}
