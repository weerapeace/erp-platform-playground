"use client";

/**
 * 🖼 รูปสินค้าย่อ + วันเวลาสั่ง ของออเดอร์ในสถานีแพ็ค (สเปก 6 ธ.ค. ข้อ 6.1 / 6.3)
 * ใช้ร่วม 3 ที่ในหน้าแพ็ค: คิวรอแพ็ค · ออเดอร์ที่เลือก (ฝั่งขวา) · แพ็คแล้ววันนี้ — ให้เห็นรูป/เวลาเดียวกัน
 *   PackPics      = รูปเรียงซ้อน 2–3 รูป + ป้าย ×จำนวน + "+N" · ชี้/แตะ = รูปใหญ่ + ชื่อ รหัส สี (ของกลาง HoverImage)
 *   OrderTimeCell = "วันนี้ 09:42" (ตัวจัดรูปเดียวกับศูนย์ออเดอร์ shortOrderDate) + "รอ 3 ชม." + นับถอยหลัง Instant 2 ชม.
 */
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { shortOrderDate } from "@/lib/platform-order-status";
import { instantLeft, queueAge } from "@/lib/packing-summary";
import { isAlarmCarrier } from "@/lib/packing-urgent";

export type PackPic = { image_key: string | null; code: string | null; name: string | null; color: string | null; qty: number; from_set: string | null };

const TONE = { ok: "text-slate-500", warn: "text-amber-700", late: "text-red-600 font-medium" } as const;
const CHIP = { ok: "bg-sky-100 text-sky-800", warn: "bg-amber-100 text-amber-800", late: "bg-red-100 text-red-700" } as const;

export function PackPics({ pics, size = 56, max = 3 }: { pics: PackPic[]; size?: number; max?: number }) {
  const t = useT();
  const list = pics.length ? pics : [{ image_key: null, code: null, name: null, color: null, qty: 1, from_set: null }];
  const shown = list.slice(0, max);
  const more = list.length - shown.length;
  const overlap = Math.round(size * 0.35);
  return (
    // กล่องจองขนาดไว้ก่อน (รูปโหลดช้า/ไม่มีรูป แถวไม่กระโดด)
    <span className="relative inline-flex shrink-0 items-center" style={{ height: size, minWidth: size }}>
      {shown.map((p, i) => (
        <span key={i} className="relative rounded-lg bg-white ring-2 ring-white" style={{ marginLeft: i ? -overlap : 0, zIndex: max - i }}>
          <HoverImage url={r2ImageUrl(p.image_key)} size={size} previewSize={280} rounded="rounded-lg" fallback={<Icon name="image" />}
            alt={p.code ?? p.name ?? ""}
            caption={<span><b>{p.name ?? p.code ?? t("ไม่ทราบสินค้า", "Unknown item")}</b>{[p.code && p.name ? p.code : null, p.color, p.qty > 1 ? `×${p.qty}` : null, p.from_set ? `${t("จากชุด", "from set")} ${p.from_set}` : null].filter(Boolean).map((x) => ` · ${x}`).join("")}</span>} />
          {p.qty > 1 && <span className="pointer-events-none absolute bottom-0.5 right-0.5 rounded bg-slate-900/85 px-1 text-[11px] font-bold leading-4 text-white">×{p.qty}</span>}
        </span>
      ))}
      {more > 0 && <span className="ml-1 rounded-full bg-slate-100 px-1.5 text-[11px] font-medium text-slate-600">+{more}</span>}
    </span>
  );
}

export function OrderTimeCell({ orderedAt, carrier, now = Date.now(), showAge = true, className = "" }: { orderedAt: string | null; carrier?: string | null; now?: number; showAge?: boolean; className?: string }) {
  const t = useT();
  const { lang } = useLang();
  if (!orderedAt) return null;
  const inst = isAlarmCarrier(carrier) ? instantLeft(orderedAt, now, lang) : null;
  const age = showAge ? queueAge(orderedAt, now, lang) : null;
  return (
    <span className={`flex shrink-0 flex-col items-end text-right leading-tight ${className}`} title={t("เวลาที่ลูกค้าสั่ง (เวลาไทย)", "Time the customer ordered (Thai time)")}>
      <span className="text-xs font-medium tabular-nums text-slate-700">{shortOrderDate(orderedAt, now)}</span>
      {inst ? <span className={`mt-0.5 rounded-full px-1.5 text-[11px] tabular-nums ${CHIP[inst.tone]}`}>{inst.text}</span>
        : age ? <span className={`text-[11px] ${TONE[age.tone]}`}>{age.text}</span> : null}
    </span>
  );
}
