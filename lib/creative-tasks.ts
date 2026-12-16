// ============================================================
// Creative Task Manager — ค่าคงที่กลาง (pure, ใช้ได้ทั้ง client + server)
// ห้าม import server-only ในไฟล์นี้ (UI หยิบไปใช้ทำป้ายสี/ปุ่มเปลี่ยนสถานะ)
// ตารางจริง: erp_creative_tasks / _campaigns / _subtasks / _comments / _attachments
// ============================================================

import { tr } from "./lang";

export type CreativeStatus =
  | "backlog" | "ready" | "in_progress" | "details_done" | "listing_done" | "need_review" | "revision"
  | "approved" | "scheduled" | "published" | "done" | "blocked" | "cancelled";

export type CreativePriority = "urgent" | "high" | "normal" | "low";
export type ApprovalStatus = "none" | "pending" | "approved" | "rejected" | "revision";
export type AssetStatus = "missing" | "draft" | "final" | "approved";
// ④ ขั้นตอนใหม่: todo → in_progress → submitted → approved (คงค่าเดิม doing/done/posted ไว้รองรับข้อมูลเก่า)
export type SubtaskStatus = "todo" | "in_progress" | "submitted" | "approved" | "revision_requested" | "canceled" | "doing" | "done" | "posted";

// ---- ป้ายสถานะงาน (label ไทย + คลาส Tailwind) ----
export const STATUS_META: Record<CreativeStatus, { label: string; label_en: string; cls: string; dot: string }> = {
  backlog:     { label: "รอคิว",        label_en: "Queue",       cls: "bg-slate-50 text-slate-600 border-slate-200",     dot: "bg-slate-400" },
  ready:       { label: "พร้อมทำ",      label_en: "Ready",       cls: "bg-sky-50 text-sky-700 border-sky-200",           dot: "bg-sky-500" },
  in_progress: { label: "กำลังทำ",      label_en: "In progress", cls: "bg-indigo-50 text-indigo-700 border-indigo-200",  dot: "bg-indigo-500" },
  details_done:{ label: "รายละเอียดครบ", label_en: "Details done", cls: "bg-cyan-50 text-cyan-700 border-cyan-200",       dot: "bg-cyan-500" },
  listing_done:{ label: "ลงร้านครบ",    label_en: "Listed",      cls: "bg-teal-50 text-teal-700 border-teal-200",         dot: "bg-teal-500" },
  need_review: { label: "รอตรวจ",       label_en: "In review",   cls: "bg-amber-50 text-amber-700 border-amber-200",     dot: "bg-amber-500" },
  revision:    { label: "ต้องแก้",      label_en: "Needs fix",   cls: "bg-orange-50 text-orange-700 border-orange-200",   dot: "bg-orange-500" },
  approved:    { label: "อนุมัติแล้ว",  label_en: "Approved",    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",dot: "bg-emerald-500" },
  scheduled:   { label: "ตั้งเวลาโพสต์", label_en: "Scheduled",   cls: "bg-violet-50 text-violet-700 border-violet-200",   dot: "bg-violet-500" },
  published:   { label: "เผยแพร่แล้ว",  label_en: "Published",   cls: "bg-teal-50 text-teal-700 border-teal-200",         dot: "bg-teal-500" },
  done:        { label: "เสร็จ",        label_en: "Done",        cls: "bg-green-50 text-green-700 border-green-200",      dot: "bg-green-500" },
  blocked:     { label: "ติดปัญหา",     label_en: "Blocked",     cls: "bg-red-50 text-red-700 border-red-200",            dot: "bg-red-500" },
  cancelled:   { label: "ยกเลิก",       label_en: "Cancelled",   cls: "bg-slate-100 text-slate-400 border-slate-200",     dot: "bg-slate-300" },
};

export const PRIORITY_META: Record<CreativePriority, { label: string; label_en: string; cls: string }> = {
  urgent: { label: "ด่วนมาก", label_en: "Urgent", cls: "bg-red-50 text-red-700 border-red-200" },
  high:   { label: "ด่วน",    label_en: "High",   cls: "bg-orange-50 text-orange-700 border-orange-200" },
  normal: { label: "ปกติ",    label_en: "Normal", cls: "bg-slate-50 text-slate-600 border-slate-200" },
  low:    { label: "ต่ำ",     label_en: "Low",    cls: "bg-slate-50 text-slate-400 border-slate-200" },
};

/** ลำดับความสำคัญ → ใช้เรียงงานในคิว (เลขน้อย = สำคัญกว่า) */
export const PRIORITY_RANK: Record<CreativePriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };

export const APPROVAL_META: Record<ApprovalStatus, { label: string; label_en: string; cls: string }> = {
  none:     { label: "—",        label_en: "—",        cls: "bg-slate-50 text-slate-400 border-slate-200" },
  pending:  { label: "รออนุมัติ", label_en: "Pending",  cls: "bg-amber-50 text-amber-700 border-amber-200" },
  approved: { label: "อนุมัติ",   label_en: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  rejected: { label: "ไม่ผ่าน",   label_en: "Rejected", cls: "bg-red-50 text-red-700 border-red-200" },
  revision: { label: "ให้แก้",    label_en: "Revise",   cls: "bg-orange-50 text-orange-700 border-orange-200" },
};

export const ASSET_META: Record<AssetStatus, { label: string; label_en: string; cls: string }> = {
  missing:  { label: "ยังไม่มีไฟล์", label_en: "No file",       cls: "bg-slate-100 text-slate-500 border-slate-200" },
  draft:    { label: "ร่าง",         label_en: "Draft",         cls: "bg-sky-50 text-sky-700 border-sky-200" },
  final:    { label: "ไฟล์จริง",     label_en: "Final",         cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  approved: { label: "อนุมัติไฟล์",  label_en: "File approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

// helper: ป้ายตามภาษาปัจจุบัน (reactive ผ่าน tr — component ที่ใช้ useT จะ re-render เมื่อสลับภาษา)
export const priorityLabel = (k: CreativePriority) => tr(PRIORITY_META[k]?.label ?? k, PRIORITY_META[k]?.label_en ?? k);
export const approvalLabel = (k: ApprovalStatus) => tr(APPROVAL_META[k]?.label ?? k, APPROVAL_META[k]?.label_en ?? k);
export const assetLabel = (k: AssetStatus) => tr(ASSET_META[k]?.label ?? k, ASSET_META[k]?.label_en ?? k);
export const statusLabelFb = (k: string) => { const m = STATUS_META[k as CreativeStatus]; return m ? tr(m.label, m.label_en) : k; };

// ---- ประเภทงาน creative ----
export const TASK_TYPES: { value: string; label: string }[] = [
  { value: "photo_shoot",     get label() { return tr("ถ่ายรูปสินค้า", "Product photo shoot"); } },
  { value: "photo_edit",      get label() { return tr("แต่งรูปสินค้า", "Product photo editing"); } },
  { value: "product_image",   get label() { return tr("รูปสินค้า (ปก/Detail)", "Product images (cover/detail)"); } },
  { value: "banner",          label: "Content Banner" },
  { value: "promote_banner",  get label() { return tr("Banner โปรโมต", "Promo banner"); } },
  { value: "video",           label: "Video Content" },
  { value: "social_post",     get label() { return tr("โพสต์ Social", "Social post"); } },
  { value: "product_listing", get label() { return tr("ลงสินค้า Marketplace", "Marketplace listing"); } },
  { value: "caption",         get label() { return tr("เขียน Caption", "Write caption"); } },
  { value: "hashtag",         get label() { return tr("หา Hashtag", "Find hashtags"); } },
  { value: "campaign_plan",   get label() { return tr("วางแผนแคมเปญ", "Campaign planning"); } },
  { value: "approval",        get label() { return tr("งานอนุมัติ", "Approval task"); } },
  { value: "other",           get label() { return tr("อื่น ๆ", "Other"); } },
];

// ---- แพลตฟอร์ม ----
export const PLATFORMS: { value: string; label: string }[] = [
  { value: "shopee",    label: "Shopee" },
  { value: "lazada",    label: "Lazada" },
  { value: "website",   label: "Website" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok",    label: "TikTok" },
  { value: "facebook",  label: "Facebook" },
  { value: "line_oa",   label: "LINE OA" },
  { value: "youtube",   label: "YouTube" },
  { value: "pinterest", label: "Pinterest" },
  { value: "x",         label: "X" },
];

// ---- เส้นทางสถานะ (workflow) — from → สถานะปลายทางที่อนุญาต ----
export const TRANSITIONS: Record<CreativeStatus, CreativeStatus[]> = {
  backlog:     ["ready", "in_progress", "cancelled"],
  ready:       ["in_progress", "cancelled"],
  in_progress: ["need_review", "blocked", "cancelled"],
  details_done:["need_review", "blocked", "cancelled"],
  listing_done:["need_review", "blocked", "cancelled"],
  need_review: ["approved", "revision", "cancelled"],
  revision:    ["in_progress", "cancelled"],
  approved:    ["scheduled", "published", "done"],
  scheduled:   ["published", "done"],
  published:   ["done"],
  blocked:     ["in_progress", "cancelled"],
  done:        ["in_progress"],
  cancelled:   ["backlog"],
};

/** ปุ่ม action ที่เด่น ๆ ต่อสถานะ (ใช้ใน Queue/Kanban) */
export const PRIMARY_ACTIONS: Record<CreativeStatus, { to: CreativeStatus; label: string }[]> = {
  backlog:     [{ to: "in_progress", get label() { return tr("▶ เริ่มงาน", "▶ Start"); } }],
  ready:       [{ to: "in_progress", get label() { return tr("▶ เริ่มงาน", "▶ Start"); } }],
  in_progress: [{ to: "need_review", get label() { return tr("📤 ส่งตรวจ", "📤 Submit for review"); } }, { to: "blocked", get label() { return tr("⚠ ติดปัญหา", "⚠ Blocked"); } }],
  details_done:[{ to: "need_review", get label() { return tr("📤 ส่งตรวจ", "📤 Submit for review"); } }, { to: "blocked", get label() { return tr("⚠ ติดปัญหา", "⚠ Blocked"); } }],
  listing_done:[{ to: "need_review", get label() { return tr("📤 ส่งตรวจ", "📤 Submit for review"); } }, { to: "blocked", get label() { return tr("⚠ ติดปัญหา", "⚠ Blocked"); } }],
  need_review: [{ to: "approved", get label() { return tr("✓ อนุมัติ", "✓ Approve"); } }, { to: "revision", get label() { return tr("↩ ตีกลับแก้", "↩ Send back"); } }],
  revision:    [{ to: "in_progress", get label() { return tr("▶ แก้ต่อ", "▶ Continue fixing"); } }],
  approved:    [{ to: "published", get label() { return tr("🚀 เผยแพร่", "🚀 Publish"); } }, { to: "scheduled", get label() { return tr("🗓 ตั้งเวลา", "🗓 Schedule"); } }],
  scheduled:   [{ to: "published", get label() { return tr("🚀 เผยแพร่", "🚀 Publish"); } }],
  published:   [{ to: "done", get label() { return tr("✓ ปิดงาน", "✓ Close task"); } }],
  blocked:     [{ to: "in_progress", get label() { return tr("▶ ทำต่อ", "▶ Resume"); } }],
  done:        [{ to: "in_progress", get label() { return tr("↩ เปิดใหม่", "↩ Reopen"); } }],
  cancelled:   [{ to: "backlog", get label() { return tr("↩ เปิดใหม่", "↩ Reopen"); } }],
};

/** ความคืบหน้าอัตโนมัติตามสถานะ (Option 2 ในสเปค — แก้เองทับได้) */
export const STATUS_PROGRESS: Record<CreativeStatus, number> = {
  backlog: 0, ready: 5, in_progress: 30, details_done: 45, listing_done: 60, need_review: 70, revision: 50,
  approved: 85, scheduled: 90, published: 95, done: 100, blocked: 30, cancelled: 0,
};

export function canTransition(from: string, to: string): boolean {
  return (TRANSITIONS as Record<string, string[]>)[from]?.includes(to) ?? false;
}

export const ALL_STATUSES = Object.keys(STATUS_META) as CreativeStatus[];

// ============================================================
// Content / Social module
// ============================================================
export type ContentStatus = "draft" | "ready" | "scheduled" | "published" | "cancelled";

export const CONTENT_STATUS_META: Record<ContentStatus, { label: string; label_en: string; cls: string; dot: string }> = {
  draft:     { label: "ร่าง",        label_en: "Draft",     cls: "bg-slate-50 text-slate-600 border-slate-200",      dot: "bg-slate-400" },
  ready:     { label: "พร้อมโพสต์",   label_en: "Ready",     cls: "bg-sky-50 text-sky-700 border-sky-200",            dot: "bg-sky-500" },
  scheduled: { label: "ตั้งเวลาแล้ว", label_en: "Scheduled", cls: "bg-violet-50 text-violet-700 border-violet-200",   dot: "bg-violet-500" },
  published: { label: "โพสต์แล้ว",    label_en: "Published", cls: "bg-emerald-50 text-emerald-700 border-emerald-200",dot: "bg-emerald-500" },
  cancelled: { label: "ยกเลิก",      label_en: "Cancelled", cls: "bg-slate-100 text-slate-400 border-slate-200",     dot: "bg-slate-300" },
};
/** คอนเทนต์ที่นับว่า "พร้อม/เสร็จ" ในความคืบหน้าของงาน (ยกเลิก = ไม่นับทั้งตัวตั้งและตัวหาร) */
export const CONTENT_DONE: ReadonlySet<ContentStatus> = new Set<ContentStatus>(["ready", "scheduled", "published"]);
export const contentStatusLabel = (k: ContentStatus) => { const m = CONTENT_STATUS_META[k]; return m ? tr(m.label, m.label_en) : k; };

export const POST_TYPES: { value: string; label: string; label_en: string; icon: string }[] = [
  { value: "image",  label: "รูปภาพ",    label_en: "Image",      icon: "🖼️" },
  { value: "album",  label: "อัลบั้มรูป", label_en: "Album",      icon: "🗂️" },
  { value: "video",  label: "วิดีโอ",    label_en: "Video",      icon: "🎬" },
  { value: "reel",   label: "Reel/Short", label_en: "Reel/Short", icon: "🎞️" },
  { value: "story",  label: "Story",      label_en: "Story",      icon: "📱" },
  { value: "live",   label: "ไลฟ์",      label_en: "Live",       icon: "🔴" },
];
// post_type เก็บเป็น text — เลือกได้หลายประเภท (คั่นด้วย ",") เช่น "image,video" · ค่าเดิมค่าเดียวยังอ่านได้ปกติ
export const splitPostTypes = (v?: string | null): string[] => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
export const joinPostTypes = (vs: string[]): string | null => { const u = Array.from(new Set(vs.map((x) => x.trim()).filter(Boolean))); return u.length ? u.join(",") : null; };
const onePostTypeLabel = (v: string) => { const o = POST_TYPES.find((x) => x.value === v); return o ? tr(o.label, o.label_en) : v; };
export const postTypeLabel = (v?: string | null) => splitPostTypes(v).map(onePostTypeLabel).join(" · ");

export const HASHTAG_CATEGORIES: { value: string; label: string; label_en: string }[] = [
  { value: "brand",    label: "แบรนด์",        label_en: "Brand" },
  { value: "product",  label: "สินค้า",        label_en: "Product" },
  { value: "campaign", label: "แคมเปญ",        label_en: "Campaign" },
  { value: "seasonal", label: "ตามฤดู/เทศกาล", label_en: "Seasonal" },
  { value: "platform", label: "แพลตฟอร์ม",     label_en: "Platform" },
  { value: "trend",    label: "เทรนด์",        label_en: "Trend" },
  { value: "general",  label: "ทั่วไป",        label_en: "General" },
];

/** งานย่อยเลิกใช้แล้ว (เจ้าของสั่ง 2026-11-22) — ใช้รายการคอนเทนต์ของงานแทน
 *  ซ่อน: รายการ "งานย่อยของฉัน" (คิวงาน/ภาพรวม) + แท็บตั้งค่า · ข้อมูลเดิมยังอยู่ ดู/จัดการได้ในแถบพับ "งานย่อยเดิม" ของลิ้นชักงาน
 *  ย้อนกลับ = ตั้งเป็น false */
export const SUBTASKS_RETIRED = true;
