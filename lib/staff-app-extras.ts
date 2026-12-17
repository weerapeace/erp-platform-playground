/**
 * แอปพนักงาน รอบ 3 — ตัวเลขงานค้างบนปุ่ม · ประกาศจากหัวหน้า · สถิติการใช้ (ไฟล์ pure ห้ามใส่ "use client")
 * เอกสาร: docs/staff-apps.md §รอบ 3
 *
 * ตัวนับงานค้าง (แยกไฟล์ lib/staff-app-counters.ts — กันไฟล์แผนผังใหญ่หลุดเข้าหน้าแอป) = ใช้ทะเบียนตัวเลขสดของแผนผังการทำงาน (lib/flow-map FLOW_METRICS + app/api/flow-map/metrics countFlowMetric)
 *   → ไม่มีระบบนับตัวที่ 2 · ตัวเลขบนปุ่มตรงกับตัวเลขในแผนผังเสมอ · เพิ่มตัวนับใหม่ = เพิ่มใน FLOW_METRICS ที่เดียว
 * ประกาศ = ตาราง erp_app_announcements (soft delete · หมดอายุได้) · เขียนได้ด้วยสิทธิ์ staff_apps.announce
 * ประกาศหลายแบบ (รอบ 4 · เจ้าของเลือก 2026-12-17): display bar แถบ · ack ป๊อปอัปต้องกดรับทราบ · popup ป๊อปเตือนปิดได้ · toast การ์ดมุมจอ
 *   repeat (เด้งซ้ำ) · pop_anim · recur (วนซ้ำตามวันในสัปดาห์/วันที่) · audience (ใครเห็น) · image_key (รูปแนบ)
 *   รับทราบ = ตาราง erp_app_announcement_acks (1 คน 1 ครั้งต่อประกาศ) · เตือนคนที่ยังไม่รับทราบ = กระดิ่ง erp_notifications
 * สถิติ = page_view_daily (บันทึกการเปิดหน้าที่มีอยู่แล้ว) จับคู่ path กับลิงก์ของเมนูในแอป
 */

import { cleanAnnounceStyle, type AnnounceStyle } from "./announce-ticker";
import { cleanAudience, menuVisibleTo, type MenuAudience } from "./menu-audience";

export const ANNOUNCE_PERM = "staff_apps.announce";

// ── ประกาศ ──
export const ANNOUNCE_DISPLAYS = ["bar", "ack", "popup", "toast"] as const;
export type AnnounceDisplay = (typeof ANNOUNCE_DISPLAYS)[number];
export const ANNOUNCE_DISPLAY_LABEL: Record<AnnounceDisplay, [string, string]> = {
  bar: ["แถบบนหน้า", "Banner"],
  ack: ["ป๊อปอัปกดรับทราบ", "Pop-up, must tap Got it"],
  popup: ["ป๊อปเตือน (ปิดได้)", "Pop-up reminder"],
  toast: ["การ์ดมุมจอ", "Corner card"],
};
export const ANNOUNCE_REPEATS = ["once", "day", "open"] as const;
export type AnnounceRepeat = (typeof ANNOUNCE_REPEATS)[number];
export const ANNOUNCE_REPEAT_LABEL: Record<AnnounceRepeat, [string, string]> = {
  once: ["ครั้งเดียว", "Once"],
  day: ["วันละครั้ง", "Once a day"],
  open: ["ทุกครั้งที่เปิดแอป", "Every time the app opens"],
};
export const POP_ANIMS = ["bounce", "slide", "zoom", "shake"] as const;
export type PopAnim = (typeof POP_ANIMS)[number];
export const POP_ANIM_LABEL: Record<PopAnim, [string, string]> = {
  bounce: ["เด้ง", "Bounce"],
  slide: ["สไลด์ขึ้น", "Slide up"],
  zoom: ["ซูม", "Zoom"],
  shake: ["เด้ง + ส่าย", "Bounce + shake"],
};
/** วนซ้ำ: dow = วันในสัปดาห์ (0 อาทิตย์ … 6 เสาร์) · dom = วันที่ของเดือน (1-31) · ไม่ตั้ง = ทุกวันในช่วงแสดง */
export type AnnounceRecur = { dow?: number[]; dom?: number[] };
export const QUICK_DAYS = [1, 3, 7, 30] as const;

export type Announcement = {
  id: string; app_key: string; title: string; body: string | null; level: "info" | "warn" | "urgent";
  starts_at: string | null; expires_at: string | null; pinned: boolean;
  /** หน้าตาป้ายเลื่อนต่อประกาศ (lib/announce-ticker) — ว่าง = ตามค่าของแอป */
  style: AnnounceStyle | null;
  created_by_name: string | null; created_at: string; updated_at: string | null; deleted_at: string | null;
  display?: AnnounceDisplay | null; repeat?: AnnounceRepeat | null; pop_anim?: PopAnim | null;
  audience?: MenuAudience | null; image_key?: string | null; recur?: AnnounceRecur | null;
  /** (GET ฝั่งพนักงาน) คนนี้กดรับทราบแล้วหรือยัง — เฉพาะแบบ ack */
  acked?: boolean;
};
export type AnnouncementInput = {
  title: string; body: string | null; level: Announcement["level"]; starts_at: string | null; expires_at: string | null; pinned: boolean; style: AnnounceStyle;
  display: AnnounceDisplay; repeat: AnnounceRepeat; pop_anim: PopAnim; audience: MenuAudience | null; image_key: string | null; recur: AnnounceRecur | null;
};

const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d);
const nums = (v: unknown, min: number, max: number) => (Array.isArray(v) ? [...new Set(v.map((x) => Math.round(Number(x))).filter((n) => Number.isFinite(n) && n >= min && n <= max))].sort((a, b) => a - b) : []);

/** ล้างค่าวนซ้ำ — ว่าง = null (ทุกวัน) */
export function cleanRecur(raw: unknown): AnnounceRecur | null {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const dow = nums(r.dow, 0, 6);
  const dom = nums(r.dom, 1, 31);
  if (dow.length) return { dow };
  if (dom.length) return { dom };
  return null;
}

const iso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** ตรวจค่าที่ส่งมา — ผิด = ข้อความภาษาคน */
export function cleanAnnouncement(raw: unknown): { ok: true; value: AnnouncementInput } | { ok: false; error: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const title = String(r.title ?? "").trim().slice(0, 120);
  if (!title) return { ok: false, error: "ใส่หัวข้อประกาศก่อน" };
  const body = String(r.body ?? "").trim().slice(0, 2000) || null;
  const level = r.level === "warn" || r.level === "urgent" ? r.level : "info";
  const starts_at = iso(r.starts_at);
  const expires_at = iso(r.expires_at);
  if (starts_at && expires_at && expires_at <= starts_at) return { ok: false, error: "วันหมดอายุต้องหลังวันเริ่มแสดง" };
  const display = oneOf(ANNOUNCE_DISPLAYS, r.display, "bar");
  const repeat = display === "ack" ? "once" : oneOf(ANNOUNCE_REPEATS, r.repeat, "once");
  const image = String(r.image_key ?? "").trim().slice(0, 300) || null;
  return { ok: true, value: {
    title, body, level, starts_at, expires_at, pinned: !!r.pinned, style: cleanAnnounceStyle(r.style),
    display, repeat, pop_anim: oneOf(POP_ANIMS, r.pop_anim, "bounce"), audience: cleanAudience(r.audience), image_key: image, recur: cleanRecur(r.recur),
  } };
}

/** วัน/วันที่ ตามเวลาไทย (UTC+7 ไม่มีเวลาออมแสง) — server บน Vercel เป็น UTC ต้องคิดแบบนี้ */
export function bangkokDay(now: Date = new Date()): { dow: number; dom: number; ymd: string } {
  const b = new Date(now.getTime() + 7 * 3600_000);
  return { dow: b.getUTCDay(), dom: b.getUTCDate(), ymd: b.toISOString().slice(0, 10) };
}

/** วันนี้ตรงรอบวนซ้ำไหม (ไม่ตั้ง = ตรงทุกวัน) */
export function recurToday(recur: AnnounceRecur | null | undefined, now: Date = new Date()): boolean {
  const r = cleanRecur(recur);
  if (!r) return true;
  const d = bangkokDay(now);
  if (r.dow) return r.dow.includes(d.dow);
  if (r.dom) return r.dom.includes(d.dom);
  return true;
}

/** ประกาศนี้ต้องโชว์ตอนนี้ไหม (ไม่ถูกลบ · ถึงวันเริ่ม · ยังไม่หมดอายุ · ตรงรอบวนซ้ำ) */
export function announcementActive(a: Pick<Announcement, "deleted_at" | "starts_at" | "expires_at"> & { recur?: AnnounceRecur | null }, now: Date = new Date()): boolean {
  if (a.deleted_at) return false;
  const t = now.getTime();
  if (a.starts_at && new Date(a.starts_at).getTime() > t) return false;
  if (a.expires_at && new Date(a.expires_at).getTime() <= t) return false;
  return recurToday(a.recur, now);
}

/** คนนี้เห็นประกาศนี้ไหม (audience ของประกาศ · ว่าง = ทุกคนที่เห็นแอป) */
export function announcementVisibleTo(a: { audience?: unknown }, user: { id?: string | null; role?: string | null }): boolean {
  return menuVisibleTo(a.audience, user);
}

/** ปุ่ม "แสดงกี่วัน": วันหมดอายุ = 23:59 ของวันที่ (เริ่ม + วัน − 1) ตามเวลาเครื่อง · คืน YYYY-MM-DDTHH:mm (ค่าช่องวันเวลา) */
export function expiryForDays(days: number, from: Date): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.max(1, Math.round(days)) - 1, 23, 59);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** ปุ่มไหนตรงกับวันหมดอายุตอนนี้ (ไว้ไฮไลต์) · ไม่มีวันหมด = 0 · ไม่ตรงปุ่มไหน = null (กำหนดเอง) */
export function quickDaysOf(expiresLocal: string, from: Date): number | null {
  if (!expiresLocal) return 0;
  return QUICK_DAYS.find((n) => expiryForDays(n, from) === expiresLocal) ?? null;
}

/** ป๊อปแบบปิดได้ (popup/toast) ต้องเด้งตอนนี้ไหม — lastShown = วัน (YYYY-MM-DD) ที่เด้งล่าสุดบนเครื่องนี้ */
export function popupDue(repeat: AnnounceRepeat | null | undefined, lastShown: string | null, today: string, shownThisSession: boolean): boolean {
  if (shownThisSession) return false;
  if (repeat === "open") return true;
  if (repeat === "day") return lastShown !== today;
  return !lastShown;
}

/** สรุปคนรับทราบ — expected = คนที่ควรเห็น · acks = คนที่กดแล้ว (คนกดที่ไม่อยู่ในรายชื่อ เช่น แอดมิน ก็นับว่ารับทราบ) */
export type AckPerson = { id: string; name: string; role: string | null; acked_at: string | null };
export function ackSummary(expected: { id: string; name: string; role: string | null }[], acks: { user_id: string; user_name: string | null; acked_at: string }[]): { done: AckPerson[]; pending: AckPerson[] } {
  const byUser = new Map(acks.map((a) => [a.user_id, a]));
  const done: AckPerson[] = [];
  const pending: AckPerson[] = [];
  const seen = new Set<string>();
  for (const u of expected) {
    seen.add(u.id);
    const a = byUser.get(u.id);
    (a ? done : pending).push({ ...u, acked_at: a?.acked_at ?? null });
  }
  for (const a of acks) if (!seen.has(a.user_id)) done.push({ id: a.user_id, name: a.user_name ?? "", role: null, acked_at: a.acked_at });
  done.sort((x, y) => (y.acked_at ?? "").localeCompare(x.acked_at ?? ""));
  pending.sort((x, y) => x.name.localeCompare(y.name, "th"));
  return { done, pending };
}

/** เรียง: ปักหมุดก่อน → ด่วนก่อน → ใหม่ก่อน */
export function sortAnnouncements<T extends Pick<Announcement, "pinned" | "level" | "created_at">>(list: T[]): T[] {
  const rank = { urgent: 0, warn: 1, info: 2 } as const;
  return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || rank[a.level] - rank[b.level] || b.created_at.localeCompare(a.created_at));
}

// ── สถิติ ──
export type ViewRow = { path: string; user_id: string; views: number; last_at: string | null };
export type MenuUsage = { menu_id: string; views: number; users: number; last_at: string | null };

const base = (h: string) => h.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

/**
 * รวมยอดเปิดหน้าเข้าเมนู — หน้าลึกใต้ลิงก์เมนู (เช่น /mo/:id) นับเข้าเมนูนั้น · ตรงหลายเมนู = เมนูที่ลิงก์ยาวสุด
 * onlyUsers = นับเฉพาะคนกลุ่มนี้ (เช่น คนที่เห็นแอป) · ไม่ส่ง = ทุกคน
 */
export function usageByMenu(rows: ViewRow[], menus: { id: string; href: string }[], onlyUsers?: Set<string> | null): MenuUsage[] {
  const ms = menus.map((m) => ({ id: m.id, b: base(m.href) })).filter((m) => m.b.startsWith("/") && m.b !== "/");
  const acc = new Map<string, { views: number; users: Set<string>; last: string | null }>();
  for (const m of ms) acc.set(m.id, { views: 0, users: new Set(), last: null });
  for (const r of rows) {
    if (onlyUsers && !onlyUsers.has(r.user_id)) continue;
    const p = base(r.path);
    let best: { id: string; b: string } | null = null;
    for (const m of ms) if ((p === m.b || p.startsWith(`${m.b}/`)) && (!best || m.b.length > best.b.length)) best = m;
    if (!best) continue;
    const a = acc.get(best.id)!;
    a.views += Number(r.views) || 0;
    a.users.add(r.user_id);
    if (r.last_at && (!a.last || r.last_at > a.last)) a.last = r.last_at;
  }
  return ms.map((m) => { const a = acc.get(m.id)!; return { menu_id: m.id, views: a.views, users: a.users.size, last_at: a.last }; })
    .sort((x, y) => y.views - x.views);
}
