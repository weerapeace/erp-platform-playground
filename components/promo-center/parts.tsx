"use client";

/** ชิ้นเล็กของศูนย์โปรโมชัน — ป้ายชนิด/สถานะ/ร้าน + ตัวจัดรูปวันเวลา/เงิน */
import { TH_MONTHS } from "@/lib/date-range";
import { Icon } from "@/components/icon";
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
/** ปี พ.ศ. 2 หลัก (2569 → 69) — สเปก 4.4 "วันที่แสดงปี (พ.ศ.)" */
const yy = (t: Date) => String((t.getUTCFullYear() + 543) % 100).padStart(2, "0");
const hm = (t: Date) => `${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
const dm = (t: Date) => `${t.getUTCDate()} ${TH_MONTHS[t.getUTCMonth()]}`;
/** 11 ธ.ค. 69 19:59 */
export function fmtDT(iso: string | null): string {
  if (!iso) return "ไม่มีกำหนด";
  const t = bkk(iso);
  return `${dm(t)} ${yy(t)} ${hm(t)}`;
}
/** 1 ธ.ค. – 11 ธ.ค. 69 · ข้ามปี: 31 ต.ค. 69 – 6 พ.ค. 70 · วันเดียว: 12 ธ.ค. 69 00:00–02:00 */
export function fmtRange(s: string | null, e: string | null): string {
  if (!s && !e) return "ไม่มีกำหนด";
  const a = s ? bkk(s) : null, b = e ? bkk(e) : null;
  if (a && b && dm(a) === dm(b) && yy(a) === yy(b)) return `${dm(a)} ${yy(a)} ${hm(a)}–${hm(b)}`;
  if (a && b && yy(a) === yy(b)) return `${dm(a)} – ${dm(b)} ${yy(b)}`;
  return `${a ? `${dm(a)} ${yy(a)}` : "…"} – ${b ? `${dm(b)} ${yy(b)}` : "ไม่มีกำหนด"}`;
}
/** "เหลือ 6 วัน" / "เริ่มใน 2 วัน" / "จบแล้ว" */
export function leftLabel(p: { phase: string; start_at: string | null; end_at: string | null }, now = Date.now()): { text: string; tone: "warn" | "muted" | "normal" } {
  const DAY = 86400_000;
  if (p.phase === "ended" || p.phase === "off") return { text: p.phase === "off" ? "ปิดแล้ว" : "จบแล้ว", tone: "muted" };
  if (p.phase === "upcoming" && p.start_at) { const d = Math.ceil((Date.parse(p.start_at) - now) / DAY); return { text: d <= 1 ? "เริ่มพรุ่งนี้" : `เริ่มใน ${d} วัน`, tone: "normal" }; }
  if (!p.end_at) return { text: "ไม่มีกำหนด", tone: "muted" };
  const d = Math.ceil((Date.parse(p.end_at) - now) / DAY);
  return { text: d <= 1 ? "หมดวันนี้" : `เหลือ ${d} วัน`, tone: d <= 7 ? "warn" : "normal" };
}
export const money = (n: number | null | undefined) => (n == null ? "—" : `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
export const baht0 = (n: number) => `฿${Math.round(n).toLocaleString("th-TH")}`;
/** ป้าย % เปลี่ยน (+18% เขียว · -5% แดง) */
export function ChangeTag({ pct, suffix = "" }: { pct: number | null; suffix?: string }) {
  if (pct == null) return null;
  return <span className={`text-xs ${pct >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{pct >= 0 ? "+" : ""}{pct}%{suffix}</span>;
}
/** คำอธิบายสั้นตอนชี้ไอคอน ? */
export function HelpTip({ text }: { text: string }) {
  return <span title={text} aria-label={text} className="inline-flex cursor-help align-middle text-slate-400"><Icon name="help-circle" size={13} /></span>;
}
