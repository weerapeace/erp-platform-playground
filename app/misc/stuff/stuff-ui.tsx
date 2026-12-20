"use client";
/** 📦 ของของฉัน — ชิ้นเล็กที่หน้าแอปกับฟอร์มใช้ร่วม (ลิงก์รูป · สีสถานะ · ป้ายสถานะ) */
import { useLang, useT } from "@/components/i18n";
import { STUFF_COLOR_HEX, stuffName, type StuffColor, type StuffStatus } from "@/lib/stuff";

export const photoUrl = (key: string | null | undefined, w = 400) => (key ? `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}` : null);
export const colorHex = (c: string | null | undefined) => STUFF_COLOR_HEX[(c ?? "slate") as StuffColor] ?? STUFF_COLOR_HEX.slate;

export function StatusChip({ status }: { status: StuffStatus | undefined }) {
  const { lang } = useLang();
  const t = useT();
  if (!status) return <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{t("ไม่มีสถานะ", "No status")}</span>;
  const hex = colorHex(status.color);
  return (
    <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ background: `${hex}1a`, color: hex }}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: hex }} />{stuffName(status, lang)}
    </span>
  );
}
