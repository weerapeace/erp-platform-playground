/**
 * ตัวดึง "งานที่ปิดแล้ววันนี้" (เซิร์ฟเวอร์) → TvFeed.done · รูปแบบข้อมูล + กติกาดู lib/tv-done-today.ts
 * อ่านอย่างเดียว · ไม่ดึงค่าแรง (wage) · เวลาไทย
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { attachItemImages } from "@/lib/order-ops-server";
import { taskAssigneesMap } from "@/lib/creative-tasks-server";
import { bkkDayStart, summarizeDone, type TvDoneEvent, type TvDoneToday } from "@/lib/tv-done-today";

type Admin = ReturnType<typeof supabaseAdmin>;

type SubRow = { id: string; wo_no: string | null; mo_no: string | null; sku: string | null; sku_name: string | null; craftsman_name: string | null; department_name: string | null; qty: number | null; created_at: string };
type TaskRow = { id: string; task_no: string | null; title: string | null; completed_at: string; cover_image_r2_key: string | null };

/** ผลิต: ใบส่งงานช่างที่ "บันทึก" วันนี้ (submitted_at เก็บแค่วันที่ → ใช้ created_at เป็นเวลา) */
async function productionDone(admin: Admin, startIso: string): Promise<TvDoneEvent[]> {
  const { data, error } = await admin.from("wo_submissions")
    .select("id, wo_no, mo_no, sku, sku_name, craftsman_name, department_name, qty, created_at")
    .gte("created_at", startIso).order("created_at", { ascending: false }).limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as SubRow[]).map((r) => ({
    id: `wo_sub:${r.id}`, dept: "production", team: r.department_name?.trim() || null,
    people: r.craftsman_name ? [r.craftsman_name] : [],
    code: r.wo_no ?? r.mo_no, title: r.sku_name || r.sku || "(ไม่มีชื่อ)", sku: r.sku?.trim() || null,
    qty: Number(r.qty) || 0, at: r.created_at, image: null,
  }));
}

/** ทีมโปรดักชัน: งาน WIP ที่จบวันนี้ (completed_at) · คนปิด = ผู้รับผิดชอบงาน */
async function wipDone(admin: Admin, startIso: string): Promise<TvDoneEvent[]> {
  const { data, error } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, completed_at, cover_image_r2_key")
    .eq("is_active", true).gte("completed_at", startIso).limit(500);
  if (error) throw new Error(error.message);
  const list = (data ?? []) as TaskRow[];
  const asg = list.length ? await taskAssigneesMap(admin, list.map((t) => t.id)) : new Map();
  return list.map((t) => ({
    id: `task:${t.id}`, dept: "production-wip", team: null,
    people: ((asg.get(t.id) ?? []) as { label: string }[]).map((a) => a.label).filter(Boolean),
    code: t.task_no, title: t.title || "(ไม่มีชื่อ)", sku: null, qty: null,
    at: t.completed_at, image: t.cover_image_r2_key || null,
  }));
}

/** รวมทุกแหล่ง · แหล่งไหนพัง = ข้ามแหล่งนั้น (จอไม่ดับทั้งก้อน) · รูปเติมเฉพาะ N รายการล่าสุด */
export async function loadDoneToday(admin: Admin, now: Date = new Date()): Promise<TvDoneToday> {
  const { day, startIso } = bkkDayStart(now);
  const parts = await Promise.all([
    productionDone(admin, startIso).catch((e) => { console.error("[tv] done production", e); return []; }),
    wipDone(admin, startIso).catch((e) => { console.error("[tv] done wip", e); return []; }),
  ]);
  const out = summarizeDone(parts.flat(), day);
  const needImg = out.recent.filter((e) => !e.image && e.sku);
  if (needImg.length) {
    const items = needImg.map((e) => ({ sku: e.sku as string, sku_id: null as string | null, image_key: null as string | null }));
    try { await attachItemImages(admin, items); needImg.forEach((e, i) => { e.image = items[i].image_key ?? null; }); }
    catch (e) { console.error("[tv] done images", e); }
  }
  return out;
}
