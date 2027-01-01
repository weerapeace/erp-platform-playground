"use client";

/** ป้ายช่วงเทศกาล: ช่วงนี้ · อีกกี่วัน · ผ่านไปแล้ว */
import { useT } from "@/components/i18n";
import { formatDate } from "@/lib/date";
import { bkkToday, themeWhen, type ThemeInput } from "@/lib/studio-themes";

export function WhenBadge({ theme }: { theme: ThemeInput }) {
  const t = useT(), w = themeWhen(theme, bkkToday());
  if (w.when === "always") return null;
  const [text, cls] = w.when === "now" ? [t(`ช่วงนี้ ถึง ${formatDate(w.to)}`, `Now, until ${formatDate(w.to)}`), "bg-emerald-100 text-emerald-800"]
    : w.when === "over" ? [t("ผ่านไปแล้ว ตั้งวันรอบใหม่", "Over. Set the next dates"), "bg-rose-100 text-rose-700"]
    : [t(`อีก ${w.left} วัน (${formatDate(w.from)})`, `In ${w.left} days (${formatDate(w.from)})`), w.when === "soon" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"];
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] ${cls}`}>{text}</span>;
}
