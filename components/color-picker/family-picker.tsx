"use client";

/**
 * 🎨 ColorFamilyPicker — ตัวเลือกสีแบบ "แม่สี → เฉดย่อย" (ของกลาง · เจ้าของขอ 2026-12-10)
 *
 * - กดแม่สี (ทอง · เงิน · น้ำตาล · แดง …) → กางเฉดย่อยให้เลือก · กดแม่สีซ้ำ = หุบ
 * - เปิดโทนของสีปัจจุบันให้เอง (ตรงเป๊ะ หรือโทนที่ใกล้สุด)
 * - "เลือกเอง" = จานสีเดิม (ColorInput) — ระหว่างลากยังไม่ส่งค่า ปล่อยเมาส์ (หรือพิมพ์แล้วหยุด 0.5 วิ) ค่อยส่งครั้งเดียว
 * - ชุดสี (set): hardware / edge / general — แอดมินแก้ได้ที่ /admin/color-families (useColorFamilies อ่านจาก /api/color-families · ยังไม่โหลด = ค่าเริ่มต้น)
 * ใช้ที่: แผนวางผ้า (สีอะไหล่ · สีเพ้นท์ขอบ ผ่าน HardwareEditor)
 * ห้ามใช้: เลือกสีจากพจนานุกรมสีสินค้า (ชื่อสี SKU) → OptionPicker kind สี · จานสีอิสระล้วน → ColorInput
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ColorInput } from "@/components/color-picker";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { DEFAULT_COLOR_FAMILIES, familyLabelEn, familyOfColor, familySwatch, type ColorFamily, type ColorFamilyMap, type ColorFamilySet, type ColorShade } from "@/lib/color-families";

let cache: ColorFamilyMap | null = null;
let loading: Promise<void> | null = null;
const subs = new Set<(m: ColorFamilyMap) => void>();
/** หลังแอดมินบันทึก → ทุกตัวเลือกบนหน้าเปลี่ยนตาม */
export function setColorFamiliesCache(m: ColorFamilyMap) { cache = m; subs.forEach((f) => f(m)); }

export function useColorFamilies(set: ColorFamilySet): ColorFamily[] {
  const [map, setMap] = useState<ColorFamilyMap | null>(cache);
  useEffect(() => {
    subs.add(setMap);
    if (!cache && !loading) {
      loading = apiFetch("/api/color-families").then((r) => r.json()).then((j) => { if (j?.data) setColorFamiliesCache(j.data as ColorFamilyMap); }).catch(() => { /* ใช้ค่าเริ่มต้น */ });
    }
    return () => { subs.delete(setMap); };
  }, []);
  return (map ?? DEFAULT_COLOR_FAMILIES)[set] ?? DEFAULT_COLOR_FAMILIES[set];
}

export function ColorFamilyPicker({ set, value, onChange, ro, nameOf, allowClear = true, families: given, extra }: {
  set: ColorFamilySet;
  value: ColorShade | null;
  onChange: (v: ColorShade | null) => void;
  ro?: boolean;
  /** ตั้งชื่อสีที่เลือกเอง (ไม่มี = ใช้รหัสสี) */
  nameOf?: (hex: string) => { th?: string; en?: string };
  /** กดเฉดที่เลือกอยู่ซ้ำ = ยกเลิก (ค่าเริ่มต้น true) */
  allowClear?: boolean;
  /** แม่สีเพิ่มเฉพาะที่นี่ วางก่อนชุดกลาง เช่น สีของแบรนด์ (ต้องเป็นค่าคงที่ ไม่สร้างใหม่ทุก render) */
  extra?: ColorFamily[];
  /** ส่งชุดสีมาเอง (หน้าแอดมินดูตัวอย่าง) */
  families?: ColorFamily[];
}) {
  const t = useT();
  const loaded = useColorFamilies(set);
  const base = given ?? loaded;
  const fams = useMemo(() => (extra ? [...extra, ...base] : base), [extra, base]);
  const [open, setOpen] = useState<string | null>(() => familyOfColor(fams, value?.color).family);
  const lastColor = useRef(value?.color ?? null);
  useEffect(() => {
    if ((value?.color ?? null) === lastColor.current) return;
    lastColor.current = value?.color ?? null;
    const fm = familyOfColor(fams, value?.color).family;
    if (fm) setOpen(fm);
  }, [value?.color, fams]);

  // เลือกเอง: ส่งค่าตอนปล่อยเมาส์
  const [draft, setDraft] = useState<string | null>(null);
  const pend = useRef<string | null>(null), down = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useRef<(v: string) => void>(() => {});
  commit.current = (v) => { const n = nameOf?.(v) ?? {}; onChange({ color: v.toLowerCase(), th: n.th || v.toLowerCase(), en: n.en || "custom" }); };
  const flush = useRef(() => {});
  flush.current = () => { if (timer.current) clearTimeout(timer.current); const v = pend.current; pend.current = null; setDraft(null); if (v) commit.current(v); };
  useEffect(() => {
    const d = () => { down.current = true; };
    const u = () => { down.current = false; if (pend.current) flush.current(); };
    window.addEventListener("pointerdown", d, true); window.addEventListener("pointerup", u, true); window.addEventListener("pointercancel", u, true);
    return () => { window.removeEventListener("pointerdown", d, true); window.removeEventListener("pointerup", u, true); window.removeEventListener("pointercancel", u, true); if (timer.current) clearTimeout(timer.current); };
  }, []);
  const pickCustom = (v: string) => {
    if (!/^#[0-9a-f]{6}$/i.test(v)) return;
    setDraft(v); pend.current = v;
    if (timer.current) clearTimeout(timer.current);
    if (!down.current) timer.current = setTimeout(() => flush.current(), 500);
  };

  const cur = draft ?? value?.color ?? null;
  const inSet = !!cur && fams.some((fm) => fm.shades.some((x) => x.color === cur));
  const fam = fams.find((fm) => fm.key === open) ?? null;
  return (
    <div className={`space-y-1.5 text-[11px] ${ro ? "pointer-events-none opacity-70" : ""}`}>
      <div className="flex flex-wrap items-center gap-1">
        {fams.map((fm) => {
          const has = !!cur && fm.shades.some((x) => x.color === cur);
          return (
            <button key={fm.key} type="button" onClick={() => setOpen(open === fm.key ? null : fm.key)} aria-expanded={open === fm.key}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 ${open === fm.key ? "border-indigo-400 bg-indigo-50 text-indigo-700" : has ? "border-indigo-200 bg-white text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
              <span className="h-3 w-3 rounded-full border border-slate-300" style={{ background: familySwatch(fm) }} />{t(fm.label, familyLabelEn(fm))}
            </button>
          );
        })}
        <span className={`inline-flex items-center gap-1 rounded-full border px-1 py-0.5 ${cur && !inSet ? "border-indigo-300 bg-indigo-50" : "border-slate-200"}`} title={t("เลือกสีเอง (บันทึกตอนปล่อยเมาส์)", "Pick your own colour (applies when you release the mouse)")}>
          <ColorInput value={cur && !inSet ? cur : "#999999"} onChange={pickCustom} allowText={false} />
          <span className="pr-1 text-slate-500">{cur && !inSet ? (draft ? (t(nameOf?.(draft)?.th ?? "", nameOf?.(draft)?.en ?? "") || draft) : value ? t(value.th, value.en || value.th) : "") : t("เลือกเอง", "Custom")}</span>
        </span>
      </div>
      {fam && (
        <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1.5">
          {fam.shades.map((x) => {
            const on = cur === x.color;
            return (
              <button key={x.color} type="button" onClick={() => onChange(on && allowClear ? null : x)} title={t(`${x.th} · ${x.en} ${x.color}`, `${x.en || x.th} ${x.color}`)}
                className={`flex w-[68px] flex-col items-center gap-0.5 rounded-md border-2 px-1 py-1 ${on ? "border-indigo-500 bg-white" : "border-transparent hover:bg-white"}`}>
                <span className="h-6 w-6 rounded-full border border-slate-300" style={{ background: x.color }} />
                <span className="w-full truncate text-center leading-tight text-slate-600">{t(x.th, x.en || x.th)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
