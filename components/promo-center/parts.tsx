"use client";

/** ชิ้นเล็กของศูนย์โปรโมชัน — ป้ายชนิด/สถานะ/ร้าน + ตัวจัดรูปวันเวลา/เงิน */
import { TH_MONTHS } from "@/lib/date-range";
import { PHASE_META, PROMO_KIND_META, PROMO_PLATFORM_LABEL, type PromoPhase, type PromoPlatform } from "@/lib/promo-center";
import type { PromoKind } from "@/lib/shopee-promos";

export const KIND_CLS: Record<PromoKind, string> = {
  voucher: "bg-violet-50 text-violet-700", flash_sale: "bg-orange-50 text-orange-700", discount: "bg-sky-50 text-sky-700",
  bundle: "bg-emerald-50 text-emerald-700", add_on: "bg-pink-50 text-pink-700", shipping: "bg-slate-100 text-slate-600",
};
const PHASE_CLS: Record<PromoPhase, string> = {
  ongoing: "bg-emerald-50 text-emerald-700", upcoming: "bg-amber-50 text-amber-800", ended: "bg-slate-100 text-slate-500", off: "bg-slate-100 text-slate-400 line-through",
};
export const PLATFORM_CLS: Record<string, string> = {
  shopee: "bg-orange-100 text-orange-800", lazada: "bg-blue-100 text-blue-800", tiktok: "bg-slate-800 text-white", line_shopping: "bg-green-100 text-green-800",
};

export const KindBadge = ({ kind }: { kind: PromoKind }) => <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${KIND_CLS[kind]}`}>{PROMO_KIND_META[kind]?.short ?? kind}</span>;
export const PhaseBadge = ({ phase }: { phase: PromoPhase }) => <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${PHASE_CLS[phase]}`}>{PHASE_META[phase].label}</span>;
export const ShopBadge = ({ platform, brand }: { platform: string; brand?: string | null }) => (
  <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-xs ${PLATFORM_CLS[platform] ?? "bg-slate-100 text-slate-700"}`}>
    {PROMO_PLATFORM_LABEL[platform as PromoPlatform] ?? platform}{brand ? ` · ${shortBrand(brand)}` : ""}
  </span>
);
/** ชื่อแบรนด์ย่อ (Louis Montini → LM · IG International → IG) */
export function shortBrand(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length > 1 && /^[A-Z0-9]{2,4}$/.test(words[0])) return words[0];   // IG International → IG
  return words.length > 1 ? words.map((w) => w[0]).join("").toUpperCase().slice(0, 3) : name;
}
const bkk = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000);
export function fmtDT(iso: string | null): string {
  if (!iso) return "ไม่มีกำหนด";
  const t = bkk(iso);
  return `${t.getUTCDate()} ${TH_MONTHS[t.getUTCMonth()]} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}
export function fmtRange(s: string | null, e: string | null): string {
  if (!s && !e) return "ไม่มีกำหนด";
  const a = s ? bkk(s) : null, b = e ? bkk(e) : null;
  const d = (t: Date) => `${t.getUTCDate()} ${TH_MONTHS[t.getUTCMonth()]}`;
  const hm = (t: Date) => `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
  if (a && b && d(a) === d(b)) return `${d(a)} ${hm(a)}–${hm(b)}`;
  return `${a ? d(a) : "…"} – ${b ? d(b) : "ไม่มีกำหนด"}`;
}
export const money = (n: number | null | undefined) => (n == null ? "—" : `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
