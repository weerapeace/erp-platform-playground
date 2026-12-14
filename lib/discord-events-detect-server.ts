/**
 * 💬 ตัวจับเหตุการณ์ที่ไม่มีจุดบันทึกเดียว (ฝั่งเซิร์ฟเวอร์) — เรียกจากตัวตั้งเวลา /api/cron/discord-events ก่อนส่งคิว
 *   ข้อ 3 "ทำรายละเอียดสินค้าเสร็จ": ข้อเช็กความพร้อม "รายละเอียดสินค้า" ของงาน (lib/task-readiness ตัวเดียวกับการ์ดงาน)
 *         เปลี่ยนจาก "ยังไม่ผ่าน" → "ผ่าน" · ดูเฉพาะงานที่สินค้าเพิ่งถูกแก้ (parent_skus_v2.updated_at / รูปรายละเอียด) + งานที่ยังไม่เคยดู
 *   ข้อ 4 "ลงสินค้าแล้ว": แถวร่างลงร้าน (platform_listing_drafts) ได้รหัสสินค้าจากร้าน (platform_product_id) หลังจุดอ่านรอบก่อน
 *         ทุกร้าน (Shopee/TikTok/Lazada/LINE) เขียนที่ตารางเดียวกันนี้ → ไม่ต้องแตะโค้ดลงสินค้าของแต่ละร้าน
 *   ข้อ 5 "ปฏิทินใกล้ถึงวัน": ทุกชั้นปฏิทิน (แผนงานทีม · งาน Task · โพสต์คอนเทนต์ — ตาราง/กติกาเดียวกับ lib/unified-calendar)
 *         ตามวันเตือนในหน้าตั้งค่า (remind_days ค่าเริ่ม 3 วันก่อน + วันจริง) · เช็กชั่วโมงละครั้ง · กันซ้ำด้วย รายการ:วันที่:เหลือกี่วัน
 *   ข้อ 6 "ปฏิทินโพสต์แล้ว": โพสต์คอนเทนต์ได้เวลาโพสต์จริง (erp_creative_content.published_at) หลังจุดอ่านรอบก่อน
 *         ครอบทั้งโพสต์อัตโนมัติและกดว่าโพสต์แล้วเอง โดยไม่ต้องแตะโค้ดปฏิทิน
 *   สถานะจับ (จุดอ่าน + งานที่รอรายละเอียด) เก็บที่ china_app_settings skey = DISCORD_TRACK_KEY (ตัวตั้งเวลาเป็นคนเขียนคนเดียว)
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { absoluteUrl } from "@/lib/app-url";
import { loadReadinessParents, loadReadinessRules } from "@/lib/task-readiness-server";
import { readinessKeysFor, readinessOff, readinessSummary, taskReadiness } from "@/lib/task-readiness";
import { openTasksFor } from "@/lib/parent-photo-discord-server";
import { enqueueDiscordEvent, loadDiscordEventSettings } from "@/lib/discord-events-server";
import { itemLink } from "@/lib/unified-calendar";
import { TEAM_PLAN_MODULE } from "@/lib/team-plan";
import { todayBangkok } from "@/lib/date";

type Admin = ReturnType<typeof supabaseAdmin>;
export const DISCORD_TRACK_KEY = "discord_event_track";
const SETTLE_MS = 30_000;
const MAX_TASKS = 25;        // งานที่เช็กความพร้อมต่อรอบ
const SEED_PER_RUN = 10;     // งานที่ยังไม่เคยดู (เริ่มใช้ครั้งแรก) ต่อรอบ
const OK_SYNC = new Set(["created", "created_unlisted", "created_draft", "success", "tier_failed"]);
const SYNC_NOTE: Record<string, string> = { created_unlisted: "ซ่อนไว้", created_draft: "ร่างในร้าน" };

type Track = { cursor_desc: string | null; cursor_post: string | null; cursor_pub: string | null; due_checked_at: string | null; desc_pending: Record<string, string>; seen: string[] };
const DUE_EVERY_MS = 55 * 60_000;   // ข้อ 5 เช็กชั่วโมงละครั้ง (กันซ้ำด้วย dedupeKey อยู่แล้ว)
const cleanTrack = (v: unknown): Track => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const s = (x: unknown) => (typeof x === "string" && x ? x : null);
  return {
    cursor_desc: s(o.cursor_desc), cursor_post: s(o.cursor_post), cursor_pub: s(o.cursor_pub), due_checked_at: s(o.due_checked_at),
    desc_pending: o.desc_pending && typeof o.desc_pending === "object" ? (o.desc_pending as Record<string, string>) : {},
    seen: Array.isArray(o.seen) ? o.seen.map(String).slice(-2000) : [],
  };
};
async function loadTrack(admin: Admin): Promise<Track> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", DISCORD_TRACK_KEY).maybeSingle();
  return cleanTrack((data as { sval?: unknown } | null)?.sval);
}
async function saveTrack(admin: Admin, t: Track) {
  await admin.from("china_app_settings").upsert({ skey: DISCORD_TRACK_KEY, sval: t, updated_at: new Date().toISOString() }, { onConflict: "skey" });
}

const productHref = (id: string) => absoluteUrl(`/master/parent-skus?open=${encodeURIComponent(id)}`) ?? "";
const taskHref = (id: string) => absoluteUrl(`/tasks?task=${encodeURIComponent(id)}`) ?? "";

/** ชื่อคนที่แก้สินค้าล่าสุด (ประวัติ audit) — หาไม่เจอ = null */
async function lastEditors(admin: Admin, parentIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!parentIds.length) return out;
  const { data } = await admin.from("audit_logs").select("entity_id, metadata, created_at").eq("entity_type", "parent_skus_v2").in("entity_id", parentIds)
    .order("created_at", { ascending: false }).limit(200);
  for (const r of (data ?? []) as { entity_id: string; metadata: { actor?: string } | null }[]) {
    const n = r.metadata?.actor;
    if (n && !out.has(r.entity_id)) out.set(r.entity_id, n);
  }
  return out;
}
async function userNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const { data } = await admin.from("user_profiles").select("id, display_name, email").in("id", ids);
  for (const u of (data ?? []) as { id: string; display_name: string | null; email: string | null }[]) out.set(u.id, u.display_name || (u.email ?? "").split("@")[0] || "");
  return out;
}

/** วันที่ YYYY-MM-DD บวก n วัน (ไม่ขึ้นกับเขตเวลาเครื่อง) */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
/** "12 ธ.ค." */
export function thaiShortDate(ymd: string): string {
  return new Date(`${ymd}T12:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });
}
export const daysLeftText = (n: number) => (n <= 0 ? "วันนี้" : n === 1 ? "พรุ่งนี้" : `อีก ${n} วัน`);
const bkkTime = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" });
const calHref = (src: "plan" | "task" | "content", id: string) => absoluteUrl(itemLink(src, id)) ?? "";

type DueItem = { src: "plan" | "task" | "content"; id: string; title: string; who: string[] };
/** รายการทุกชั้นปฏิทินที่ครบกำหนดวัน ymd (เวลาไทย) — ยังไม่เสร็จ/ไม่ยกเลิก */
async function dueOn(admin: Admin, ymd: string): Promise<DueItem[]> {
  const from = `${ymd}T00:00:00+07:00`, to = `${addDaysYmd(ymd, 1)}T00:00:00+07:00`;
  const [plan, task, content] = await Promise.all([
    admin.from("erp_record_tasks").select("id, title, assigned_to").eq("module_key", TEAM_PLAN_MODULE).eq("record_id", "").neq("status", "resolved")
      .gte("due_at", from).lt("due_at", to).limit(200),
    admin.from("erp_creative_tasks").select("id, task_no, title, assignee_id").not("is_active", "is", false).not("status", "in", "(done,cancelled)")
      .eq("due_date", ymd).limit(200),
    admin.from("erp_creative_content").select("id, content_no, title, assignee_id, assignee_ids").eq("is_active", true).not("is_template", "is", true)
      .not("status", "in", "(published,cancelled)").or(NOT_PROPOSAL_OR).gte("scheduled_at", from).lt("scheduled_at", to).limit(200),
  ]);
  type R = Record<string, unknown>;
  const str = (v: unknown) => (v == null ? "" : String(v));
  const taskRows = (task.data ?? []) as R[];
  const asg = new Map<string, string[]>();
  if (taskRows.length) {
    const { data } = await admin.from("erp_creative_task_assignees").select("task_id, user_id").in("task_id", taskRows.map((r) => str(r.id)));
    for (const a of (data ?? []) as { task_id: string; user_id: string }[]) asg.set(a.task_id, [...(asg.get(a.task_id) ?? []), a.user_id]);
  }
  return [
    ...((plan.data ?? []) as R[]).map((r) => ({ src: "plan" as const, id: str(r.id), title: str(r.title) || "แผนงาน", who: r.assigned_to ? [str(r.assigned_to)] : [] })),
    ...taskRows.map((r) => ({ src: "task" as const, id: str(r.id), title: [str(r.task_no), str(r.title)].filter(Boolean).join(" · ") || "งาน",
      who: [...new Set([...(asg.get(str(r.id)) ?? []), ...(r.assignee_id ? [str(r.assignee_id)] : [])])] })),
    ...((content.data ?? []) as R[]).map((r) => ({ src: "content" as const, id: str(r.id), title: [str(r.content_no), str(r.title)].filter(Boolean).join(" · ") || "คอนเทนต์",
      who: [...new Set([...(Array.isArray(r.assignee_ids) ? (r.assignee_ids as string[]) : []), ...(r.assignee_id ? [str(r.assignee_id)] : [])])] })),
  ];
}

export type DetectResult = { desc: number; posted: number; checked: number; due: number; published: number };

export async function detectDiscordEvents(admin: Admin, now = new Date()): Promise<DetectResult> {
  const s = await loadDiscordEventSettings(admin);
  const t = await loadTrack(admin);
  const until = new Date(now.getTime() - SETTLE_MS).toISOString();
  const out: DetectResult = { desc: 0, posted: 0, checked: 0, due: 0, published: 0 };

  // ---- ข้อ 6 ปฏิทินโพสต์แล้ว ----
  if (s.rules.calendar_posted.enabled && t.cursor_pub && t.cursor_pub < until) {
    const { data } = await admin.from("erp_creative_content").select("id, content_no, title, platforms, published_at, status")
      .eq("is_active", true).eq("status", "published").gt("published_at", t.cursor_pub).lte("published_at", until).order("published_at").limit(100);
    for (const r of (data ?? []) as { id: string; content_no: string | null; title: string | null; platforms: string[] | null; published_at: string }[]) {
      const ok = await enqueueDiscordEvent(admin, "calendar_posted", {
        dedupeKey: r.id,
        vars: { title: [r.content_no, r.title].filter(Boolean).join(" · "), platform: (r.platforms ?? []).join(", ") || "-", time: bkkTime(r.published_at) },
        link: calHref("content", r.id), createdBy: "ระบบ",
      });
      if (ok) out.published++;
    }
  }
  t.cursor_pub = until;

  // ---- ข้อ 5 ปฏิทินใกล้ถึงวัน ----
  if (s.rules.calendar_due.enabled && (!t.due_checked_at || now.getTime() - new Date(t.due_checked_at).getTime() >= DUE_EVERY_MS)) {
    t.due_checked_at = now.toISOString();
    const today = todayBangkok(now);
    for (const lead of [...new Set(s.remind_days)].sort((a, b) => b - a)) {
      const ymd = addDaysYmd(today, lead);
      try {
        const items = await dueOn(admin, ymd);
        const names = await userNames(admin, [...new Set(items.flatMap((i) => i.who))]);
        for (const it of items) {
          const ok = await enqueueDiscordEvent(admin, "calendar_due", {
            dedupeKey: `${it.src}:${it.id}:${ymd}:${lead}`,
            vars: { item: it.title, date: thaiShortDate(ymd), days_left: daysLeftText(lead), owner: it.who.map((u) => names.get(u)).filter(Boolean).join(", ") || "-" },
            link: calHref(it.src, it.id), createdBy: "ระบบ",
          });
          if (ok) out.due++;
        }
      } catch (e) { console.error("[discord-events] due", ymd, e); }
    }
  }

  // ---- ข้อ 4 ลงสินค้าแล้ว ----
  if (s.rules.product_posted.enabled && t.cursor_post && t.cursor_post < until) {
    const { data } = await admin.from("platform_listing_drafts").select("id, parent_sku_id, platform_id, platform_product_id, last_sync_status, last_synced_at, updated_by")
      .not("platform_product_id", "is", null).gt("last_synced_at", t.cursor_post).lte("last_synced_at", until).limit(300);
    const rows = ((data ?? []) as { id: string; parent_sku_id: string; platform_id: string; platform_product_id: string; last_sync_status: string | null; updated_by: string | null }[])
      .filter((r) => OK_SYNC.has(r.last_sync_status ?? ""));
    if (rows.length) {
      const parentIds = [...new Set(rows.map((r) => r.parent_sku_id))];
      const [pf, par, names] = await Promise.all([
        admin.from("erp_platforms").select("id, name_th, code").in("id", [...new Set(rows.map((r) => r.platform_id))]),
        admin.from("parent_skus_v2").select("id, code, name_th").in("id", parentIds),
        userNames(admin, [...new Set(rows.map((r) => r.updated_by).filter(Boolean))] as string[]),
      ]);
      const pfName = new Map(((pf.data ?? []) as { id: string; name_th: string | null; code: string }[]).map((p) => [p.id, p.name_th || p.code]));
      const parent = new Map(((par.data ?? []) as { id: string; code: string; name_th: string | null }[]).map((p) => [p.id, p]));
      for (const pid of parentIds) {
        const mine = rows.filter((r) => r.parent_sku_id === pid);
        const p = parent.get(pid);
        const ok = await enqueueDiscordEvent(admin, "product_posted", {
          dedupeKey: mine.map((r) => `${r.id}:${r.platform_product_id}`).sort().join("|"),
          vars: {
            product: p?.code ?? "", name: p?.name_th ?? "",
            platforms: mine.map((r) => `${pfName.get(r.platform_id) ?? "ร้าน"}${SYNC_NOTE[r.last_sync_status ?? ""] ? ` (${SYNC_NOTE[r.last_sync_status ?? ""]})` : ""}`).join(", "),
            by: [...new Set(mine.map((r) => (r.updated_by ? names.get(r.updated_by) : null)).filter(Boolean))].join(", "),
          },
          link: productHref(pid), createdBy: "ระบบ",
        });
        if (ok) out.posted++;
      }
    }
  }
  t.cursor_post = until;

  // ---- ข้อ 3 ทำรายละเอียดเสร็จ ----
  if (s.rules.desc_done.enabled) {
    const since = t.cursor_desc ?? until;
    let touched: string[] = [];
    if (since < until) {
      const [p, a] = await Promise.all([
        admin.from("parent_skus_v2").select("id").gt("updated_at", since).lte("updated_at", until).limit(200),
        admin.from("asset_usages").select("record_id").eq("module", "parent_sku_description").gt("created_at", since).lte("created_at", until).limit(200),
      ]);
      touched = [...new Set([...((p.data ?? []) as { id: string }[]).map((x) => String(x.id)), ...((a.data ?? []) as { record_id: string }[]).map((x) => String(x.record_id))])];
    }
    const touchedTasks = touched.length ? await openTasksFor(admin, touched) : [];
    // งานที่ยังไม่เคยดู (เพิ่งเปิดใช้ / งานใหม่) → จดว่ายังไม่ผ่าน เพื่อรอบหน้าจับตอนเสร็จได้
    const seen = new Set(t.seen);
    const { data: term } = await admin.from("erp_creative_statuses").select("key").eq("is_terminal", true);
    const closed = new Set(((term ?? []) as { key: string }[]).map((x) => x.key));
    const { data: openRows } = await admin.from("erp_creative_tasks").select("id, task_no, title, task_type, status, updated_at").eq("is_active", true).order("updated_at", { ascending: false }).limit(500);
    const open = ((openRows ?? []) as { id: string; task_no: string | null; title: string | null; task_type: string | null; status: string }[]).filter((x) => !closed.has(x.status));
    const openIds = new Set(open.map((x) => x.id));
    const unseen = open.filter((x) => !seen.has(x.id)).slice(0, SEED_PER_RUN);
    const queue = new Map<string, { id: string; task_no: string | null; title: string | null; task_type: string | null }>();
    for (const x of touchedTasks) queue.set(x.id, x);
    for (const x of unseen) if (!queue.has(x.id)) queue.set(x.id, x);
    const rules = queue.size ? await loadReadinessRules(admin) : null;
    for (const task of [...queue.values()].slice(0, MAX_TASKS)) {
      try {
        const r = await loadReadinessParents(admin, task.id);
        out.checked++;
        seen.add(task.id);
        if (!r.ok || !r.parents.length) continue;
        const keys = readinessKeysFor(rules!, task.task_type).filter((k) => k !== "platform");
        if (readinessOff(rules, task.task_type)) continue;   // งานอื่น ๆ ไม่เช็กความพร้อม
        const items = taskReadiness(r.parents, keys.includes("desc") ? keys : [...keys, "desc"], {});
        const descOk = !!items.find((i) => i.key === "desc")?.ok;
        if (!descOk) { t.desc_pending[task.id] = until; continue; }
        if (!t.desc_pending[task.id]) continue;          // ผ่านอยู่แล้วตั้งแต่ก่อนเราเห็น = ไม่ใช่ "เพิ่งเสร็จ"
        delete t.desc_pending[task.id];
        const sum = readinessSummary(items.filter((i) => (keys as string[]).includes(i.key)));
        const editors = await lastEditors(admin, r.parents.map((x) => x.id));
        const ok = await enqueueDiscordEvent(admin, "desc_done", {
          dedupeKey: `${task.id}:desc`,
          vars: {
            product: r.parents.map((x) => x.code).slice(0, 4).join(", "), name: r.parents.length === 1 ? r.parents[0].name ?? "" : "",
            task_no: task.task_no ?? "", title: task.title ?? "", readiness: `${sum.done}/${sum.total}`,
            by: [...new Set(r.parents.map((x) => editors.get(x.id)).filter(Boolean))].join(", "),
          },
          link: r.parents[0] ? productHref(r.parents[0].id) : taskHref(task.id), createdBy: "ระบบ",
        });
        if (ok) out.desc++;
      } catch (e) { console.error("[discord-events] desc", task.id, e); }
    }
    // เก็บกวาด: งานที่ปิดแล้วไม่ต้องจำ
    for (const id of Object.keys(t.desc_pending)) if (!openIds.has(id)) delete t.desc_pending[id];
    t.seen = [...seen].filter((id) => openIds.has(id));
  }
  t.cursor_desc = until;
  await saveTrack(admin, t);
  return out;
}
