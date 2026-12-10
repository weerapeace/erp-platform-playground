"use client";
/**
 * หมวด "ตัวอักษร" ในแผงขวา (แบบ Illustrator · 2026-12-10 — แทนหน้าต่างพิมพ์ข้อความเดิม)
 *   ฟอนต์ (คลังบริษัท + Google Fonts ไทย · ดาวโปรด · ใช้ล่าสุด) · ขนาด มม. · ระยะตัวอักษร · ระยะบรรทัด · จัดชิด · หนา/เอียง/ขีดเส้นใต้ · สี · เทียบหลายฟอนต์
 *   ใช้กับ: ข้อความที่กำลังพิมพ์บนผ้าใบ · ข้อความที่เลือก · ค่าสำหรับข้อความใหม่ (ไม่ได้เลือกอะไร) — ผู้เรียกตัดสินว่าใส่ให้ใคร
 */
import { useMemo, useState } from "react";
import { FontSelect, type FontOption } from "@/components/font-select";
import { StepInput } from "@/components/step-input";
import { ColorInput } from "@/components/color-picker";
import { Icon } from "@/components/icon";
import { GOOGLE_THAI_FONTS } from "@/lib/brand-fonts-catalog";
import type { BrandFont } from "@/lib/creative-studio-type";
import { useUserPref } from "@/lib/use-user-pref";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";
import type { TextSpec } from "./use-style-actions";

const FAV_MAX = 8;
const parseFav = (r: unknown): string[] => (Array.isArray(r) ? r.filter((x): x is string => typeof x === "string").slice(0, FAV_MAX) : []);

export function useFontOptions(library: BrandFont[]) {
  const live = library.filter((f) => !f.deleted_at);
  const options: FontOption[] = useMemo(() => [
    ...live.map((f) => ({ value: f.name, label: f.name, family: `'${f.name.replace(/'/g, "")}', 'Sarabun', sans-serif`, group: "คลังฟอนต์บริษัท" })),
    ...GOOGLE_THAI_FONTS.map((g) => ({ value: g.family, label: `${g.family} · ${g.th}`, family: `'${g.family}', sans-serif`, group: "Google Fonts ไทย (ฟรี)" })),
  ], [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const famCss = (f: string) => options.find((o) => o.value === f)?.family ?? `'${f}', sans-serif`;
  return { options, live, famCss };
}

type Props = {
  spec: TextSpec;
  /** mergeKey = ปรับต่อเนื่อง (พิมพ์ตัวเลข) รวมเป็น 1 ก้าวย้อน */
  onChange: (p: Partial<TextSpec>, mergeKey?: string) => void;
  library: BrandFont[];
  /** ข้อความตัวอย่างสำหรับเทียบฟอนต์ */
  sample?: string;
};

export function CharacterControls({ spec, onChange, library, sample }: Props) {
  const [compare, setCompare] = useState(false);
  const [fav, setFav] = useUserPref<string[]>("vector_editor_fav_fonts", [], parseFav);
  const { recent: recentFonts, remember: rememberFont } = useRecentPicks<{ id: string }>(RECENT_KEYS.vectorFonts, true);
  const { options, live, famCss } = useFontOptions(library);
  const isFav = fav.includes(spec.family);
  const toggleFav = () => setFav(isFav ? fav.filter((f) => f !== spec.family) : [spec.family, ...fav].slice(0, FAV_MAX));
  const pickFont = (f: string) => { rememberFont({ id: f }); onChange({ family: f }); };
  const compareFonts = [...new Set([spec.family, ...recentFonts.map((r) => r.id), ...fav, ...live.slice(0, 4).map((f) => f.name), "Sarabun", "Kanit"])].slice(0, 6);
  const text = (sample ?? "").split("\n")[0] || "ตัวอย่างข้อความ";

  const Toggle = ({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) => (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick} aria-pressed={on} title={label} aria-label={label}
      className={`flex h-7 w-7 items-center justify-center rounded-md border text-[12px] ${on ? "border-[#1C1C1B] bg-[#1C1C1B] text-white" : "border-[#E6E5E1] text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>{children}</button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1"><FontSelect value={spec.family} onChange={pickFont} options={options} googleFonts={GOOGLE_THAI_FONTS.map((g) => g.family)} sample={text} size="sm" /></div>
        <button type="button" onClick={toggleFav} title={isFav ? "เอาออกจากฟอนต์โปรด" : "เพิ่มเป็นฟอนต์โปรด"} aria-label="ฟอนต์โปรด" className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#E6E5E1] text-[14px] ${isFav ? "text-[#D68A00]" : "text-[#8A8984]"} hover:bg-[#F6F6F4]`}><Icon name={isFav ? "star-filled" : "star"} /></button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <label className="space-y-0.5"><span className="text-[10px] text-[#8A8984]">ขนาด</span><StepInput value={spec.sizeMm} step={0.5} min={0.5} unit="มม." className="h-7 text-[12px]" ariaLabel="ขนาดตัวอักษร มม." onChange={(n) => n != null && n > 0 && onChange({ sizeMm: n }, "char:size")} /></label>
        <label className="space-y-0.5"><span className="text-[10px] text-[#8A8984]">ระยะตัวอักษร</span><StepInput value={spec.tracking} step={10} unit="/1000" className="h-7 text-[12px]" ariaLabel="ระยะตัวอักษร" onChange={(n) => onChange({ tracking: n ?? 0 }, "char:tracking")} /></label>
        <label className="space-y-0.5"><span className="text-[10px] text-[#8A8984]">ระยะบรรทัด</span><StepInput value={spec.leading} step={5} min={50} unit="%" className="h-7 text-[12px]" ariaLabel="ระยะบรรทัด %" onChange={(n) => onChange({ leading: n ?? 120 }, "char:leading")} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Toggle on={spec.anchor === "start"} onClick={() => onChange({ anchor: "start" })} label="ชิดซ้าย"><Icon name="align-left" /></Toggle>
        <Toggle on={spec.anchor === "middle"} onClick={() => onChange({ anchor: "middle" })} label="กึ่งกลาง"><Icon name="align-center" /></Toggle>
        <Toggle on={spec.anchor === "end"} onClick={() => onChange({ anchor: "end" })} label="ชิดขวา"><Icon name="align-right" /></Toggle>
        <span className="mx-0.5 h-5 w-px bg-[#E6E5E1]" />
        <Toggle on={spec.bold} onClick={() => onChange({ bold: !spec.bold })} label="ตัวหนา"><b>B</b></Toggle>
        <Toggle on={spec.italic} onClick={() => onChange({ italic: !spec.italic })} label="ตัวเอียง"><i>I</i></Toggle>
        <Toggle on={spec.underline} onClick={() => onChange({ underline: !spec.underline })} label="ขีดเส้นใต้"><u>U</u></Toggle>
      </div>
      <div className="flex items-center gap-1.5"><span className="w-9 shrink-0 text-[11px] text-[#8A8984]">สี</span><div className="min-w-0 flex-1"><ColorInput value={spec.fill} onChange={(v) => v && onChange({ fill: v }, "char:fill")} /></div></div>
      <button type="button" onClick={() => setCompare((c) => !c)} className="inline-flex items-center gap-1 text-[11px] text-[#2B55C8] hover:underline"><Icon name="columns" />{compare ? "ซ่อนการเทียบฟอนต์" : "เทียบข้อความนี้ในหลายฟอนต์"}</button>
      {compare && (
        <div className="grid gap-1">
          {compareFonts.map((f) => (
            <button key={f} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickFont(f)} className={`rounded-md border px-2 py-1 text-left ${f === spec.family ? "border-[#1C1C1B]" : "border-[#E6E5E1] hover:bg-[#F6F6F4]"}`}>
              <div className="truncate text-[15px]" style={{ fontFamily: famCss(f) }}>{text}</div>
              <div className="text-[10px] text-[#8A8984]">{f}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
