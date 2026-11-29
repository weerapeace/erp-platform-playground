"use client";

/**
 * 🎓 ศูนย์เรียนรู้ — ภาษาที่อ่าน: TH · EN · ไทย+EN
 *   TH / EN = สลับภาษาทั้งแอปด้วยระบบกลาง (components/i18n setLang · จำใน erp-lang) — ปุ่ม/เมนูเปลี่ยนตาม
 *   ไทย+EN = หน้าจอเป็นไทย แต่เนื้อหาบทเรียนโชว์อังกฤษใต้ไทย (ช่วยจำศัพท์) — จำในเครื่อง learn-read-both
 *   เนื้อหาที่ยังไม่มีอังกฤษ = โชว์ไทยแทน (กฎกลาง lib/content-i18n)
 */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLang } from "@/components/i18n";
import type { ReadLang } from "@/lib/learn";

const KEY = "learn-read-both";
const Ctx = createContext<ReadLang>("th");

export function useReadLangState(): [ReadLang, (m: ReadLang) => void] {
  const { lang, setLang } = useLang();
  const [both, setBoth] = useState(false);
  useEffect(() => { try { setBoth(localStorage.getItem(KEY) === "1"); } catch { /* ไม่เป็นไร */ } }, []);
  const mode: ReadLang = both && lang === "th" ? "both" : lang;
  const set = useCallback((m: ReadLang) => {
    const b = m === "both";
    setBoth(b);
    try { if (b) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch { /* ไม่เป็นไร */ }
    setLang(m === "en" ? "en" : "th");
  }, [setLang]);
  return [mode, set];
}

export const ReadLangProvider = Ctx.Provider;
export const useReadLang = () => useContext(Ctx);

/** ปุ่ม TH | EN | ไทย+EN */
export function ReadLangSwitch({ mode, onChange }: { mode: ReadLang; onChange: (m: ReadLang) => void }) {
  const opts: [ReadLang, string, string][] = [
    ["th", "TH", "อ่านภาษาไทย"],
    ["en", "EN", "Read in English"],
    ["both", "ไทย+EN", "ไทยหลัก + อังกฤษใต้ (ช่วยจำศัพท์)"],
  ];
  return (
    <div className="inline-flex h-9 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white" role="group" aria-label="Language">
      {opts.map(([k, label, title], i) => (
        <button key={k} type="button" aria-pressed={mode === k} title={title} onClick={() => onChange(k)}
          className={`px-2.5 text-[12px] font-semibold ${i ? "border-l border-slate-200" : ""} ${mode === k ? "bg-indigo-50 text-indigo-700" : "text-slate-500 hover:bg-slate-50"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

/** ข้อความเนื้อหา 2 ภาษา ตามโหมดอ่าน · en = null → ไทยอย่างเดียว */
export function Bi({ v, className = "", enClassName = "" }: { v: { th: string; en: string | null }; className?: string; enClassName?: string }) {
  const mode = useReadLang();
  if (mode === "en") return <span className={className}>{v.en ?? v.th}</span>;
  if (mode === "both" && v.en) {
    return (
      <span className={className}>
        {v.th}
        <span className={`mt-0.5 block text-[0.85em] font-normal text-slate-500 ${enClassName}`} lang="en">{v.en}</span>
      </span>
    );
  }
  return <span className={className}>{v.th}</span>;
}
