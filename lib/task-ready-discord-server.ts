/**
 * 💬 เตือน Discord "งานพร้อมลงร้าน" — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ) · [CH-d2bbd1]
 *   ตัวตั้งเวลา /api/cron/task-ready-discord (09:00 เวลาไทย) → runTaskReadyDiscord · ปุ่ม "ทดสอบ" หน้า /admin/discord → sendTaskReadyTest
 *   ความพร้อม = lib/task-readiness (loadReadinessParents + taskReadiness ตัวเดียวกับการ์ดงาน) ไม่นับข้อ "ลงครบทุก Platform"
 *   ลงร้านแล้วไหม = lib/product-listing-context loadListingContext + isListingOnSale (กฎเดียวกับแถบ Platform ในลิ้นชักงาน
 *     และแท็บแพลตฟอร์มของ Parent SKU) · ร้านที่ปิด/แบรนด์ซ่อน = ไม่นับ (เหมือนการ์ดงาน เช่น LINE OA)
 *   ส่งผ่านตัวส่ง Discord กลาง (lib/discord) · เคารพสวิตช์ Discord ทั้งระบบ
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { DiscordError, discordReady, discordSend } from "@/lib/discord";
import { loadReportChannels } from "@/lib/email-report/channels";
import { absoluteUrl } from "@/lib/app-url";
import { r2ImageUrl } from "@/lib/r2-image";
import { isSellingPlatform } from "@/lib/selling-platforms";
import { isListingOnSale } from "@/lib/platform-visibility";
import { loadListingContext, type ListingContext } from "@/lib/product-listing-context";
import { loadReadinessParents, loadReadinessRules } from "@/lib/task-readiness-server";
import { readinessKeysFor, taskReadiness } from "@/lib/task-readiness";
import {
  TASK_READY_DISCORD_KEY, TASK_READY_MAX_MESSAGES, cleanTaskReadyDiscordSettings, pendingShops, planTaskReadyDay, taskDoneMessage,
  taskReadyMessage, taskReadyOverflowMessage, thaiDay, type ReadyTask, type ShopState, type TaskReadyDiscordSettings,
} from "@/lib/task-ready-discord";

type Admin = ReturnType<typeof supabaseAdmin>;
type TaskRow = { id: string; task_no: string | null; title: string | null; task_type: string | null; platforms: string[] | null; brand_id: string | null; assignee_id: string | null };
const MAX_PARENTS = 5;   // เหมือนลิ้นชักงาน

export async function loadTaskReadySettings(admin: Admin): Promise<TaskReadyDiscordSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", TASK_READY_DISCORD_KEY).maybeSingle();
  return cleanTaskReadyDiscordSettings((data as { sval?: unknown } | null)?.sval);
}
export async function saveTaskReadySettings(admin: Admin, s: TaskReadyDiscordSettings): Promise<void> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: TASK_READY_DISCORD_KEY, sval: s, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่");
}

/** ลิงก์ตัวจัดการลงสินค้าตรงร้าน (หน้า 📤 ลงสินค้าบนแพลตฟอร์ม) · ร้านที่หน้านั้นไม่รองรับ/ไม่มีแบรนด์ = หน้า Parent SKU */
function listingUrl(code: string, parentId: string, brandId: string | null | undefined): string {
  const path = isSellingPlatform(code) && brandId
    ? `/master/platform-listing?shop=${encodeURIComponent(code)}&brand=${encodeURIComponent(brandId)}&open=${encodeURIComponent(parentId)}`
    : `/master/parent-skus?open=${encodeURIComponent(parentId)}`;
  return absoluteUrl(path) ?? "";
}

/** สถานะร้านของงาน: เฉพาะร้านที่เลือกในงาน + ระบบลงสินค้าได้ (ไม่ซ่อน) · ลงแล้ว = ทุก Parent ของงานลงแล้ว */
function shopStates(codes: string[], ctxs: { id: string; ctx: ListingContext }[]): ShopState[] {
  const out: ShopState[] = [];
  for (const code of [...new Set(codes)]) {
    let name = code; let known = false; let miss: { id: string; brand: string | null } | null = null;
    for (const { id, ctx } of ctxs) {
      const pf = ctx.platforms.find((p) => p.code === code);
      if (!pf || ctx.hiddenPlatformCodes.includes(code)) continue;
      known = true; name = pf.name_th || code;
      const d = ctx.drafts[pf.id] as Parameters<typeof isListingOnSale>[0];
      if (!isListingOnSale(d, ctx.matchedListings[pf.id]) && !miss) miss = { id, brand: ctx.parent?.brand_id ?? null };
    }
    if (known) out.push({ code, name, listed: !miss, url: miss ? listingUrl(code, miss.id, miss.brand) : null });
  }
  return out;
}

/** งาน WIP ที่ความพร้อมครบ (ไม่นับข้อลงร้าน) แยกเป็น ยังลงไม่ครบ / ลงครบแล้ว */
export async function collectReadyTasks(admin: Admin): Promise<{ ready: ReadyTask[]; allListed: ReadyTask[]; checked: number }> {
  const { data: term } = await admin.from("erp_creative_statuses").select("key").eq("is_terminal", true);
  const closed = new Set(((term ?? []) as { key: string }[]).map((x) => x.key));
  const { data, error } = await admin.from("erp_creative_tasks").select("id, task_no, title, task_type, platforms, brand_id, assignee_id, status").eq("is_active", true).limit(2000);
  if (error) throw new Error("โหลดงานไม่สำเร็จ");
  const tasks = ((data ?? []) as (TaskRow & { status: string })[]).filter((t) => !closed.has(t.status) && (t.platforms ?? []).length);
  const rules = await loadReadinessRules(admin);

  type Hit = { t: TaskRow; parents: { id: string; code: string; name: string; thumb: string | null }[]; shops: ShopState[] };
  const hits: Hit[] = [];
  for (const t of tasks) {
    try {
      const r = await loadReadinessParents(admin, t.id);
      if (!r.ok || !r.parents.length) continue;
      const keys = readinessKeysFor(rules, t.task_type).filter((k) => k !== "platform");
      if (!keys.length) continue;   // งานไม่เช็กความพร้อม (งานอื่น ๆ) — ไม่มีข้อ ≠ ครบ
      if (!taskReadiness(r.parents, keys, {}).every((i) => i.ok)) continue;
      const ps = r.parents.slice(0, MAX_PARENTS);
      const ctxs = await Promise.all(ps.map(async (p) => ({ id: p.id, ctx: await loadListingContext(admin, p.id) })));
      const shops = shopStates(t.platforms ?? [], ctxs);
      if (!shops.length) continue;   // งานเลือกแต่ร้านที่ระบบลงไม่ได้ = การ์ดงานก็ไม่นับ
      hits.push({ t, shops, parents: ps.map((p) => ({ id: p.id, code: p.code, name: p.name, thumb: p.thumbs?.[0] ?? null })) });
    } catch (e) { console.error("[task-ready-discord] task", t.id, e); }   // งานเดียวพังไม่ทำให้ทั้งรอบล้ม
  }

  // คนรับผิดชอบ (ช่องหลัก + คนช่วย) → ชื่อ + Discord id ที่ผูกไว้
  const ids = hits.map((h) => h.t.id);
  const people = new Map<string, Set<string>>();
  for (const h of hits) if (h.t.assignee_id) people.set(h.t.id, new Set([h.t.assignee_id]));
  if (ids.length) {
    const { data: extra } = await admin.from("erp_creative_task_assignees").select("task_id, user_id").in("task_id", ids);
    for (const r of (extra ?? []) as { task_id: string; user_id: string }[]) people.set(r.task_id, (people.get(r.task_id) ?? new Set()).add(r.user_id));
  }
  const userIds = [...new Set([...people.values()].flatMap((s) => [...s]))];
  const names = new Map<string, string>(); const discord = new Map<string, string>();
  if (userIds.length) {
    const [{ data: ps }, { data: links }] = await Promise.all([
      admin.from("user_profiles").select("id, display_name, email").in("id", userIds),
      admin.from("erp_discord_links").select("user_id, discord_user_id").in("user_id", userIds),
    ]);
    for (const p of (ps ?? []) as { id: string; display_name: string | null; email: string | null }[]) names.set(p.id, p.display_name || p.email || "ไม่ทราบชื่อ");
    for (const l of (links ?? []) as { user_id: string; discord_user_id: string }[]) discord.set(l.user_id, l.discord_user_id);
  }
  const brandIds = [...new Set(hits.map((h) => h.t.brand_id).filter(Boolean))] as string[];
  const brands = new Map<string, string>();
  if (brandIds.length) {
    const { data: b } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const x of (b ?? []) as { id: string; name: string }[]) brands.set(x.id, x.name);
  }

  const ready: ReadyTask[] = [], allListed: ReadyTask[] = [];
  for (const h of hits) {
    const who = [...(people.get(h.t.id) ?? [])];
    const first = h.parents[0];
    const item: ReadyTask = {
      task_id: h.t.id, task_no: h.t.task_no, title: h.t.title ?? first.code,
      product_code: h.parents.map((p) => p.code).join(", "), product_name: first.name,
      brand: h.t.brand_id ? brands.get(h.t.brand_id) ?? null : null,
      image_url: first.thumb ? absoluteUrl(r2ImageUrl(first.thumb, 400)) : null,
      task_url: absoluteUrl(`/tasks?task=${encodeURIComponent(h.t.id)}`) ?? "",
      people: who.map((u) => names.get(u)).filter(Boolean) as string[],
      mention_ids: who.map((u) => discord.get(u)).filter(Boolean) as string[],
      shops: h.shops,
    };
    (pendingShops(item).length ? ready : allListed).push(item);
  }
  return { ready, allListed, checked: tasks.length };
}

export type TaskReadyRun = { ok: boolean; skipped: string | null; ready: number; reminded: number; done: number; error: string | null };

/** รอบเช้า: เตือนงานที่พร้อม+ยังลงไม่ครบ (วันละครั้ง) · งานที่เคยเตือนแล้วลงครบ → แจ้งครบ 1 ครั้งแล้วเลิกติดตาม */
export async function runTaskReadyDiscord(admin: Admin): Promise<TaskReadyRun> {
  const s = await loadTaskReadySettings(admin);
  const skip = (why: string): TaskReadyRun => ({ ok: true, skipped: why, ready: 0, reminded: 0, done: 0, error: null });
  if (!s.enabled || !s.channel_id) return skip("ปิดเตือนงานพร้อมลงร้านไว้");
  if (!(await loadReportChannels(admin)).discord) return skip("ปิด Discord ทั้งระบบอยู่");
  if (!discordReady().bot) return skip("ยังไม่ได้ตั้งบอท Discord");

  const today = thaiDay();
  const { ready, allListed } = await collectReadyTasks(admin);
  const plan = planTaskReadyDay(s.tracking, ready, allListed, today);
  const remind = [...plan.remind].sort((a, b) => b.day - a.day);   // ค้างนานก่อน
  let reminded = 0, error: string | null = null;
  try {
    for (const r of remind.slice(0, TASK_READY_MAX_MESSAGES)) { await discordSend(s.channel_id, taskReadyMessage(r.task, r.day)); reminded++; }
    const rest = remind.slice(TASK_READY_MAX_MESSAGES).map((r) => r.task);
    if (rest.length) await discordSend(s.channel_id, taskReadyOverflowMessage(rest, absoluteUrl("/tasks") ?? ""));
    for (const t of plan.done) await discordSend(s.channel_id, taskDoneMessage(t, s.tracking[t.task_id]?.days ?? 0));
  } catch (e) { error = e instanceof DiscordError ? e.message : "ส่งเข้า Discord ไม่สำเร็จ"; console.error("[task-ready-discord]", e); }
  await saveTaskReadySettings(admin, { ...s, tracking: plan.next, last: { at: new Date().toISOString(), ready: ready.length, done: plan.done.length, error } });
  return { ok: !error, skipped: null, ready: ready.length, reminded, done: plan.done.length, error };
}

/** ปุ่มทดสอบ: ส่งงานที่พร้อมตอนนี้ (สูงสุด 3 · ป้าย "ทดสอบ" · ไม่แท็ก · ไม่นับวัน) · ไม่มีงานพร้อม = ส่งข้อความบอกว่าบอทส่งเข้าห้องได้ */
export async function sendTaskReadyTest(admin: Admin, channelId: string): Promise<{ sent: number; ready: number }> {
  const { ready } = await collectReadyTasks(admin);
  if (!ready.length) {
    await discordSend(channelId, { content: "🧪 ทดสอบเตือนงานพร้อมลงร้าน — บอทส่งเข้าห้องนี้ได้แล้ว · ตอนนี้ยังไม่มีงานที่พร้อมลง ระบบจะเตือนเองทุกวัน 09:00 เมื่อมี", allowed_mentions: { parse: [] } });
    return { sent: 0, ready: 0 };
  }
  for (const t of ready.slice(0, 3)) await discordSend(channelId, taskReadyMessage(t, 1, { test: true }));
  return { sent: Math.min(3, ready.length), ready: ready.length };
}
