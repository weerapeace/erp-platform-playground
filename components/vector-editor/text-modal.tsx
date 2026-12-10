"use client";
/**
 * Vector Editor — หน้าต่างพิมพ์/แก้ข้อความ (เซสชัน 3b · สเปก 5 ข้อความ · 24.3 ไทยเต็มรูปแบบ)
 *   ข้อความหลายบรรทัด · ฟอนต์จากคลังฟอนต์บริษัท + Google Fonts ไทย (FontSelect กลาง) · ขนาด มม. · ระยะตัวอักษร/บรรทัด · จัดชิด · หนา/เอียง/ขีดเส้นใต้ · สี (ColorInput กลาง)
 *   พรีวิวใช้ฟอนต์จริง (เบราว์เซอร์จัดสระ/วรรณยุกต์ไทยให้) · "เทียบหลายฟอนต์" = ดูข้อความลูกค้าในฟอนต์โปรด 6 ตัวพร้อมกันแล้วกดเลือก
 *   PC = ERPModal · มือถือ = BottomSheet · ปิดตอนแก้ค้าง = ถามก่อน (hasUnsavedChanges)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useEffect, useMemo, useState } from "react";
import { BottomSheet, ERPModal } from "@/components/modal";
import { FontSelect, type FontOption } from "@/components/font-select";
import { StepInput } from "@/components/step-input";
import { ColorInput } from "@/components/color-picker";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { GOOGLE_THAI_FONTS } from "@/lib/brand-fonts-catalog";
import type { BrandFont } from "@/lib/creative-studio-type";
import { useUserPref } from "@/lib/use-user-pref";
import { RECENT_KEYS, loadRecent, useRecentPicks } from "@/lib/recent-picks";
import { DEFAULT_TEXT, type TextSpec } from "./use-style-actions";

type Props = {
  open: boolean; phone: boolean; onClose: () => void;
  /** null = พิมพ์ใหม่ */
  initial: TextSpec | null;
  library: BrandFont[];
  onSave: (spec: TextSpec) => void;
};

const FAV_MAX = 8;
const parseFav = (r: unknown): string[] => (Array.isArray(r) ? r.filter((x): x is string => typeof x === "string").slice(0, FAV_MAX) : []);

const loadRecentFont = () => loadRecent<{ id: string }>(RECENT_KEYS.vectorFonts)[0]?.id ?? null;

export function TextModal({ open, phone, onClose, initial, library, onSave }: Props) {
  const [spec, setSpec] = useState<TextSpec>(initial ?? DEFAULT_TEXT);
  const [compare, setCompare] = useState(false);
  const [fav, setFav] = useUserPref<string[]>("vector_editor_fav_fonts", [], parseFav);
  // ฟอนต์ที่ใช้ล่าสุด (ของกลาง recent picks) — ชุดเทียบเริ่มต้นโดยไม่ต้องติดดาวเอง (E7)
  const { recent: recentFonts, remember: rememberFont } = useRecentPicks<{ id: string }>(RECENT_KEYS.vectorFonts, open);
  useEffect(() => { if (open) { setSpec(initial ?? { ...DEFAULT_TEXT, family: fav[0] ?? loadRecentFont() ?? DEFAULT_TEXT.family }); setCompare(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<TextSpec>) => setSpec((s) => ({ ...s, ...p }));

  const live = library.filter((f) => !f.deleted_at);
  const options: FontOption[] = useMemo(() => [
    ...live.map((f) => ({ value: f.name, label: f.name, family: `'${f.name.replace(/'/g, "")}', 'Sarabun', sans-serif`, group: "คลังฟอนต์บริษัท" })),
    ...GOOGLE_THAI_FONTS.map((g) => ({ value: g.family, label: `${g.family} · ${g.th}`, family: `'${g.family}', sans-serif`, group: "Google Fonts ไทย (ฟรี)" })),
  ], [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const googleNames = GOOGLE_THAI_FONTS.map((g) => g.family);
  const dirty = JSON.stringify(spec) !== JSON.stringify(initial ?? { ...DEFAULT_TEXT, family: spec.family });
  const isFav = fav.includes(spec.family);
  const toggleFav = () => setFav(isFav ? fav.filter((f) => f !== spec.family) : [spec.family, ...fav].slice(0, FAV_MAX));
  const compareFonts = [...new Set([spec.family, ...recentFonts.map((r) => r.id), ...fav, ...live.slice(0, 4).map((f) => f.name), "Sarabun", "Kanit"])].slice(0, 6);
  const famCss = (f: string) => options.find((o) => o.value === f)?.family ?? `'${f}', sans-serif`;

  const save = async () => { if (!spec.text.trim()) return; rememberFont({ id: spec.family }); onSave(spec); onClose(); };

  const Toggle = ({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) => (
    <button type="button" onClick={onClick} aria-pressed={on} title={label} aria-label={label}
      className={`flex h-8 w-8 items-center justify-center rounded-md border text-[13px] ${on ? "border-[#1C1C1B] bg-[#1C1C1B] text-white" : "border-[#E6E5E1] text-[#4A4A46] hover:bg-[#F6F6F4]"}`}>{children}</button>
  );

  const body = (
    <div className="space-y-3 text-[13px]">
      <textarea value={spec.text} onChange={(e) => set({ text: e.target.value })} rows={3} autoFocus placeholder="พิมพ์ข้อความ (Enter = ขึ้นบรรทัดใหม่)"
        className="w-full rounded-lg border border-[#E6E5E1] px-3 py-2 text-[15px] focus:border-[#1C1C1B] focus:outline-none" />
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1"><FontSelect value={spec.family} onChange={(v) => set({ family: v })} options={options} googleFonts={googleNames} sample={spec.text.split("\n")[0] || "ทดสอบ ภาษาไทย ABC"} size="sm" /></div>
        <button type="button" onClick={toggleFav} title={isFav ? "เอาออกจากฟอนต์โปรด" : "เพิ่มเป็นฟอนต์โปรด"} aria-label="ฟอนต์โปรด" className={`flex h-8 w-8 items-center justify-center rounded-md border border-[#E6E5E1] text-[15px] ${isFav ? "text-[#D68A00]" : "text-[#8A8984]"} hover:bg-[#F6F6F4]`}><Icon name={isFav ? "star-filled" : "star"} /></button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <label className="space-y-1"><span className="text-[11px] text-[#8A8984]">ขนาด (มม.)</span><StepInput value={spec.sizeMm} step={0.5} min={0.5} unit="มม." className="h-8" onChange={(n) => n != null && n > 0 && set({ sizeMm: n })} /></label>
        <label className="space-y-1"><span className="text-[11px] text-[#8A8984]">ระยะตัวอักษร</span><StepInput value={spec.tracking} step={10} unit="/1000" className="h-8" onChange={(n) => set({ tracking: n ?? 0 })} /></label>
        <label className="space-y-1"><span className="text-[11px] text-[#8A8984]">ระยะบรรทัด</span><StepInput value={spec.leading} step={5} min={50} unit="%" className="h-8" onChange={(n) => set({ leading: n ?? 120 })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Toggle on={spec.anchor === "start"} onClick={() => set({ anchor: "start" })} label="ชิดซ้าย"><Icon name="align-left" /></Toggle>
        <Toggle on={spec.anchor === "middle"} onClick={() => set({ anchor: "middle" })} label="กึ่งกลาง"><Icon name="align-center" /></Toggle>
        <Toggle on={spec.anchor === "end"} onClick={() => set({ anchor: "end" })} label="ชิดขวา"><Icon name="align-right" /></Toggle>
        <span className="mx-1 h-6 w-px bg-[#E6E5E1]" />
        <Toggle on={spec.bold} onClick={() => set({ bold: !spec.bold })} label="ตัวหนา"><b>B</b></Toggle>
        <Toggle on={spec.italic} onClick={() => set({ italic: !spec.italic })} label="ตัวเอียง"><i>I</i></Toggle>
        <Toggle on={spec.underline} onClick={() => set({ underline: !spec.underline })} label="ขีดเส้นใต้"><u>U</u></Toggle>
        <span className="mx-1 h-6 w-px bg-[#E6E5E1]" />
        <span className="text-[11px] text-[#8A8984]">สี</span>
        <div className="w-32"><ColorInput value={spec.fill} onChange={(v) => set({ fill: v })} /></div>
      </div>
      <div className="rounded-lg border border-[#EEEDE9] bg-[#FAFAF8] px-3 py-3" style={{ fontFamily: famCss(spec.family), fontWeight: spec.bold ? 700 : 400, fontStyle: spec.italic ? "italic" : "normal", textDecoration: spec.underline ? "underline" : "none", letterSpacing: `${spec.tracking / 1000}em`, lineHeight: spec.leading / 100, textAlign: spec.anchor === "middle" ? "center" : spec.anchor === "end" ? "right" : "left", color: spec.fill, fontSize: 22, whiteSpace: "pre-wrap" }}>
        {spec.text || "ตัวอย่างข้อความ"}
      </div>
      <button type="button" onClick={() => setCompare((c) => !c)} className="inline-flex items-center gap-1 text-[12px] text-[#2B55C8] hover:underline"><Icon name="columns" />{compare ? "ซ่อนการเทียบฟอนต์" : "เทียบข้อความนี้ในหลายฟอนต์"}</button>
      {compare && (
        <div className="grid gap-1.5 sm:grid-cols-2">
          {compareFonts.map((f) => (
            <button key={f} type="button" onClick={() => set({ family: f })} className={`rounded-lg border px-3 py-2 text-left ${f === spec.family ? "border-[#1C1C1B]" : "border-[#E6E5E1] hover:bg-[#F6F6F4]"}`}>
              <div className="truncate text-[18px]" style={{ fontFamily: famCss(f) }}>{spec.text.split("\n")[0] || "ตัวอย่างข้อความ"}</div>
              <div className="text-[11px] text-[#8A8984]">{f}</div>
            </button>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 border-t border-[#F1F0EC] pt-3">
        <span className="text-[11px] text-[#8A8984]">ระยะตัวอักษร/ขีดเส้นใต้ บนผ้าใบอาจโชว์ไม่ตรง 100% — ไฟล์ที่ส่งออกถูกต้อง</span>
        <div className="ml-auto"><SaveButton onSave={save} saving={false} disabled={!spec.text.trim()} label={initial ? "บันทึกข้อความ" : "ใส่ข้อความ"} /></div>
      </div>
    </div>
  );
  const title = initial ? "แก้ข้อความ" : "พิมพ์ข้อความ";
  return phone
    ? <BottomSheet open={open} onClose={onClose} title={title}>{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title={title} size="md" hasUnsavedChanges={dirty}>{body}</ERPModal>;
}

/** ค้นหา-แทนที่ข้อความทั้งไฟล์ (สเปก 24.3) · ย้อนได้ด้วย Ctrl+Z */
export function FindReplaceModal({ open, phone, onClose, onRun }: { open: boolean; phone: boolean; onClose: () => void; onRun: (find: string, repl: string, matchCase: boolean) => number }) {
  const [find, setFind] = useState("");
  const [repl, setRepl] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  useEffect(() => { if (open) setResult(null); }, [open]);
  const run = async () => { const n = onRun(find, repl, matchCase); setResult(n ? `แทนที่แล้ว ${n.toLocaleString()} จุด — Ctrl+Z เพื่อย้อน` : "ไม่พบคำนี้ในไฟล์ (ข้อความที่ล็อกอยู่จะถูกข้าม)"); };
  const inp = "h-9 w-full rounded-lg border border-[#E6E5E1] px-3 text-[14px] focus:border-[#1C1C1B] focus:outline-none";
  const body = (
    <div className="space-y-3 text-[13px]">
      <label className="block space-y-1"><span className="text-[11px] text-[#8A8984]">ค้นหา</span><input autoFocus value={find} onChange={(e) => { setFind(e.target.value); setResult(null); }} className={inp} /></label>
      <label className="block space-y-1"><span className="text-[11px] text-[#8A8984]">แทนที่ด้วย (เว้นว่าง = ลบคำนั้น)</span><input value={repl} onChange={(e) => setRepl(e.target.value)} className={inp} /></label>
      <label className="inline-flex items-center gap-2 text-[12px]"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />ตัวพิมพ์เล็ก/ใหญ่ต้องตรง (ภาษาอังกฤษ)</label>
      {result && <p className="rounded-md bg-[#F6F6F4] px-3 py-2 text-[12px] text-[#4A4A46]">{result}</p>}
      <div className="flex justify-end border-t border-[#F1F0EC] pt-3"><SaveButton onSave={run} saving={false} disabled={!find} label="แทนที่ทั้งหมด" shortcut={false} /></div>
    </div>
  );
  return phone
    ? <BottomSheet open={open} onClose={onClose} title="ค้นหา-แทนที่ข้อความ">{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title="ค้นหา-แทนที่ข้อความ" size="sm">{body}</ERPModal>;
}
