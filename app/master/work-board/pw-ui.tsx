/** ตัวช่วยหน้าตาร่วมของหน้าจ่ายงานเหมา (ทุกแท็บใช้ร่วม) */
import { bkkDate } from "@/lib/mo-sales-match";
import { useT } from "@/components/i18n";
/** ไอคอนงานที่ยังไม่ได้ตั้งไอคอน (อยู่ที่นี่ ไม่อยู่ใน pw-job-picker — ป๊อปนั้นโหลดตอนกด) */
export const PW_FALLBACK_ICON = "i:list-check";
export type PwPerson = { id: string; name: string; nickname?: string | null; code?: string | null; department_id?: string | null; photo?: string | null };
export const pwFmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
export const pwToday = () => bkkDate(new Date().toISOString());
export const pwNewId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
export const pwBtn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-50";
export const pwPersonLabel = (p?: PwPerson | null) => (p ? p.nickname?.trim() || p.name : "");

/** ป้ายราคา (รอบ 4 เจ้าของเลือก: ราคามาจาก BOM ของสินค้าเท่านั้น) — "฿x จาก BOM" · พิมพ์เอง · "รอใส่ราคา" (ไม่นับค่าแรงจนกว่าจะใส่) */
export function PwRateBadge({ rate, fromBom }: { rate: number; fromBom?: boolean }) {
  const t = useT();
  if (!(Number(rate) > 0)) return <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200">{t("รอใส่ราคา", "Awaiting rate")}</span>;
  if (fromBom) return <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700 ring-1 ring-emerald-200">{t(`฿${pwFmt(rate)} จาก BOM`, `฿${pwFmt(rate)} from BOM`)}</span>;
  return <span className="rounded bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-500 ring-1 ring-slate-200">{t("ใส่เอง", "Typed in")}</span>;
}
