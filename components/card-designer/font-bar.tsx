"use client";

// ============================================================
// CardFontBar — แถบเลือกฟอนต์ข้อความลูกค้าตอนเลือกการ์ด (ของกลาง · เจ้าของเลือก widget 2026-12-17 ข้อเสนอ 1-5)
//   • ปุ่มละฟอนต์ โชว์คำตัวอย่างเป็นฟอนต์นั้นจริง (เลื่อนแนวนอนได้) · ฟอนต์ที่ใช้อยู่มีกรอบ
//   • เปลี่ยนทั้ง ข้อความ + ถึง + จาก พร้อมกัน (ผู้เรียกใช้ withRoleLook) · หัวการ์ดของแม่แบบไม่แตะ
//   • ข้อความมีภาษาไทย = โชว์เฉพาะฟอนต์ที่อ่านไทยได้ (ฟอนต์แบรนด์ที่อัปโหลดโชว์เสมอ)
//   • ฟอนต์ที่ใช้ล่าสุดขึ้นก่อน (ของกลาง lib/recent-picks · RECENT_KEYS.giftCardFonts)
//   • ปุ่มขนาดตัวอักษร เล็กลง/ใหญ่ขึ้น (ส่ง onSize) · "กลับเป็นฟอนต์ของแม่แบบ" เมื่อเปลี่ยนไปแล้ว
// ใช้: คำสั่งพิเศษ › กล่องการ์ด (app/order-ops/command-boxes.tsx) · ทำตัวอย่างให้ลูกค้า › แท็บการ์ด (customer-preview/card-tab.tsx)
// ไม่ใช่: แต่งฟอนต์ทีละชิ้นในตัวออกแบบ (TextStyleControl ใน CardDesigner) · ไม่บันทึกอะไรเอง — ผู้เรียกเก็บค่า + ทำปุ่มย้อนกลับ
// ============================================================

import { useMemo } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";
import { findCardFont, fontStack, hasThaiText, isUploadFont, ROLE_SCALE_MAX, ROLE_SCALE_MIN } from "@/lib/gift-card-design";
import { cardFontOptions, type UploadedFont } from "./preview";

export function CardFontBar({ font, templateFont, text, uploaded = [], onFont, scale = 1, onSize, className = "" }: {
  /** ฟอนต์ที่ใช้อยู่ตอนนี้ */
  font: string | null;
  /** ฟอนต์ของแม่แบบ (ไว้ปุ่ม "กลับเป็นฟอนต์ของแม่แบบ") */
  templateFont: string | null;
  /** ข้อความลูกค้า — ใช้เป็นคำตัวอย่าง + ดูว่ามีภาษาไทยไหม */
  text: string;
  uploaded?: UploadedFont[];
  onFont: (font: string) => void;
  /** ขนาดเทียบแม่แบบ (1 = เท่าแม่แบบ) · ไม่ส่ง onSize = ไม่มีปุ่มขนาด */
  scale?: number;
  onSize?: (dir: 1 | -1) => void;
  className?: string;
}) {
  const t = useT();
  const { recent, remember } = useRecentPicks<{ id: string }>(RECENT_KEYS.giftCardFonts);
  const thai = hasThaiText(text);
  const opts = useMemo(() => {
    const all = cardFontOptions(uploaded, t).filter((o) => !thai || isUploadFont(o.value) || findCardFont(o.value)?.thai);
    const rank = new Map(recent.map((r, i) => [r.id, i]));
    // ใช้ล่าสุดขึ้นก่อน · ที่เหลือคงลำดับเดิม
    return [...all].sort((a, b) => (rank.get(a.value) ?? 99) - (rank.get(b.value) ?? 99));
  }, [uploaded, t, thai, recent]);
  // คำตัวอย่างสั้น ๆ จากข้อความจริง (ไม่มีข้อความ = คำมาตรฐาน)
  const sample = (text.trim().split(/\s+/)[0] || "").slice(0, 8) || (thai ? "สุขสันต์" : t("สุขสันต์", "Happy"));
  const pick = (v: string) => { remember({ id: v }); onFont(v); };
  const changed = !!templateFont && !!font && font !== templateFont;
  const sizeBtn = "grid h-8 w-8 place-items-center rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-slate-500">{t("ฟอนต์ข้อความ", "Message font")}</span>
        {thai && <span className="text-[10px] text-slate-400">{t("· โชว์เฉพาะฟอนต์ที่อ่านไทยได้", "· Thai-ready fonts only")}</span>}
        <span className="flex-1" />
        {onSize && (
          <span className="flex items-center gap-1" role="group" aria-label={t("ขนาดตัวอักษร", "Text size")}>
            <button type="button" onClick={() => onSize(-1)} disabled={scale <= ROLE_SCALE_MIN} className={sizeBtn} aria-label={t("ตัวเล็กลง", "Smaller text")} title={t("ตัวเล็กลง", "Smaller text")}><span className="text-[11px] font-semibold">A-</span></button>
            <span className="w-10 text-center text-[11px] tabular-nums text-slate-500">{Math.round(scale * 100)}%</span>
            <button type="button" onClick={() => onSize(1)} disabled={scale >= ROLE_SCALE_MAX} className={sizeBtn} aria-label={t("ตัวใหญ่ขึ้น", "Bigger text")} title={t("ตัวใหญ่ขึ้น", "Bigger text")}><span className="text-[13px] font-semibold">A+</span></button>
          </span>
        )}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1" role="listbox" aria-label={t("ฟอนต์ข้อความ", "Message font")}>
        {opts.map((o) => {
          const on = o.value === font;
          return (
            <button key={o.value} type="button" role="option" aria-selected={on} onClick={() => pick(o.value)} title={o.label}
              className={`flex min-w-[84px] max-w-[120px] shrink-0 flex-col items-center rounded-lg border px-2 py-1 text-center ${on ? "border-sky-500 bg-sky-50 ring-1 ring-sky-300" : "border-slate-200 bg-white hover:border-sky-300"}`}>
              <span className="block max-w-full truncate text-[17px] leading-snug text-slate-800" style={{ fontFamily: o.css ?? fontStack(o.value) }}>{sample}</span>
              <span className="block max-w-full truncate text-[10px] text-slate-500">{o.label.replace(/\s*\(.*\)\s*$/, "")}</span>
            </button>
          );
        })}
      </div>
      {changed && (
        <button type="button" onClick={() => pick(templateFont)} className="mt-1 inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline">
          <Icon value="i:arrow-back-up" className="h-3 w-3" />{t("กลับเป็นฟอนต์ของแม่แบบ", "Back to the template font")}
        </button>
      )}
    </div>
  );
}
