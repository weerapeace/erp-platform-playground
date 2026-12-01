/** หน้ารีวิวสินค้า — รูปข้อมูลที่ GET /api/reviews ส่งมา (หน้าเว็บใช้ร่วมกันทุกแท็บ) */
import type { ChatQuickReply } from "@/lib/chat/types";
import type { ReviewListRow, ReviewSettings } from "@/lib/review-center";
import type { LazadaProbe } from "@/lib/review-center-server";

export type ReviewRow = ReviewListRow & {
  replied_at: string | null; replied_by_name: string | null; reply_error: string | null;
  draft_rule: string | null; draft_at: string | null; ai_tagged_at: string | null;
};
export type ShopState = { platform: string; brand_id: string; connected: boolean };
export type ReviewData = {
  rows: ReviewRow[];
  brands: Record<string, string>;
  shops: ShopState[];
  lazada_probes: Record<string, LazadaProbe>;
  templates: ChatQuickReply[];
  settings: ReviewSettings;
  mode_label: string;
  sync: { at?: string; reviews?: { ok: boolean; count: number; error?: string | null } } | null;
  can: { reply: boolean; settings: boolean; ai_draft: boolean; ai_tags: boolean; templates: boolean };
};

export const stars = (n: number | null | undefined) => {
  const k = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return "★".repeat(k) + "☆".repeat(5 - k);
};
export const ago = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 60) return `${Math.max(1, m)} นาที`;
  if (m < 60 * 24) return `${Math.round(m / 60)} ชม.`;
  const d = Math.round(m / 1440);
  return d < 30 ? `${d} วัน` : new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
};
