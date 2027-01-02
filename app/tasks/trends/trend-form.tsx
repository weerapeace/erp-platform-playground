"use client";

// ============================================================
// ฟอร์มเทรนด์แบบ "ช่องจำกัด" (เจ้าของขอ 2026-12-06 — เลิกใช้กระดานวาดเปล่า)
//   ชื่อ · รูปอ้างอิงสูงสุด 60 · โทนสี 3–5 (เลือก/วางรหัส/ดูดจากรูป) · รายละเอียด · เราจะใช้ยังไง (หลายบรรทัด · 2026-12-27)
//   เห็นที่ไหน (ช่องทาง + ลิงก์) · เห็นเมื่อ / ใช้ได้ถึง · แบรนด์
// ใช้ที่: ป๊อปสร้างเทรนด์ (หน้า /tasks/trends) + หน้าเปิดเทรนด์ (/tasks/trends/[id])
// ของกลาง: ImageAttachKeys · BrandSelect · colorsFromImage · Icon
// ============================================================

import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { BrandSelect } from "@/components/brand-select";
import { ImageAttachKeys } from "@/components/image-attach";
import { type ToastVariant } from "@/components/toast";
import { colorsFromImage } from "@/lib/image-colors-client";
import { TREND_PLATFORMS, type TrendRefMeta } from "@/lib/creative-trends-meta";
import { TREND_MAX_REFS, TREND_MAX_COLORS } from "@/lib/creative-trends-server";


export type TrendDraft = {
  title: string; ref_images: string[]; ref_meta: TrendRefMeta; colors: string[];
  summary: string; how_to_use: string;
  platforms: string[]; source_url: string;
  start_date: string; end_date: string; brand_id: string;
};

/** วันนี้ตามเวลาเครื่อง (YYYY-MM-DD) — ไม่ใช้ toISOString กันวันร่นตอนเช้ามืด */
export function localTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const emptyTrendDraft = (): TrendDraft => ({
  title: "", ref_images: [], ref_meta: {}, colors: [], summary: "", how_to_use: "",
  platforms: [], source_url: "", start_date: localTodayKey(), end_date: "", brand_id: "",
});

const normHex = (v: string): string | null => {
  let s = v.trim().toLowerCase(); if (!s) return null;
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return /^#[0-9a-f]{6}$/.test(s) ? s : null;
};

const inputCls = "mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus:outline-none focus:ring-2 focus:ring-violet-300 disabled:bg-slate-50";
const areaCls = "mt-0.5 w-full resize-y rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-300 disabled:bg-slate-50";
const labelCls = "text-xs text-slate-500";

/** ช่องโทนสี: เลือกสี · วางรหัส · ดูดจากรูป — ใช้ร่วมกันทั้งฟอร์มช่วง (TrendFields) และป๊อปแก้หมวด */
export function TrendColors({ value, onChange, imageKey, disabled = false, onMessage }: {
  value: string[]; onChange: (colors: string[]) => void; imageKey?: string; disabled?: boolean; onMessage: (type: ToastVariant, m: string) => void;
}) {
  const t = useT();
  const [hexInput, setHexInput] = useState("");
  const [picking, setPicking] = useState(false);
  const setColor = (i: number, hex: string) => { const next = [...value]; next[i] = hex; onChange(next); };
  const addHexes = (raw: string) => {
    const found = raw.split(/[\s,;]+/).map(normHex).filter((x): x is string => !!x);
    if (!found.length) { onMessage("warning", t("ไม่พบรหัสสี เช่น #F4C0D1", "No colour code found, e.g. #F4C0D1")); return; }
    const next = [...value];
    for (const h of found) if (!next.includes(h) && next.length < TREND_MAX_COLORS) next.push(h);
    onChange(next); setHexInput("");
  };
  const pickFromImage = async () => {
    const key = imageKey;
    if (!key) { onMessage("info", t("ใส่รูปอ้างอิงก่อน แล้วค่อยดูดสี", "Add a reference image first")); return; }
    setPicking(true);
    try {
      const cols = await colorsFromImage(key, TREND_MAX_COLORS);
      if (!cols.length) onMessage("warning", t("ดูดสีจากรูปนี้ไม่ได้", "Couldn't read colours from this image"));
      else onChange(cols.slice(0, TREND_MAX_COLORS));
    } catch { onMessage("error", t("โหลดรูปเพื่อดูดสีไม่ได้ ลองรูปอื่น", "Couldn't load the image, try another")); }
    finally { setPicking(false); }
  };
  return (
    <div>
      <span className={labelCls}>{t(`โทนสี (3–${TREND_MAX_COLORS} สี)`, `Colour tone (3–${TREND_MAX_COLORS})`)}</span>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        {value.map((c, i) => (
          <div key={`${c}-${i}`} className="group relative">
            <label className="block h-9 w-9 cursor-pointer rounded-lg border border-slate-300" style={{ background: c }} title={`${c} — ${t("กดเพื่อเปลี่ยนสี", "click to change")}`}>
              <input type="color" value={c} disabled={disabled} onChange={(e) => setColor(i, e.target.value)} className="sr-only" />
            </label>
            {!disabled && (
              <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={t("เอาสีนี้ออก", "Remove colour")}
                className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white group-hover:flex">×</button>
            )}
            <span className="mt-0.5 block text-center text-[9px] uppercase text-slate-400">{c.slice(1)}</span>
          </div>
        ))}
        {!disabled && value.length < TREND_MAX_COLORS && (
          <label className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-400 hover:border-violet-400 hover:text-violet-600" title={t("เพิ่มสี", "Add colour")}>
            <Icon name="add" />
            <input type="color" value="#cccccc" onChange={(e) => onChange([...value, e.target.value])} className="sr-only" />
          </label>
        )}
      </div>
      {!disabled && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <input value={hexInput} onChange={(e) => setHexInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addHexes(hexInput); } }}
            placeholder={t("วางรหัสสี #F4C0D1, #CECBF6", "Paste hex #F4C0D1, #CECBF6")} className="h-8 w-52 rounded-lg border border-slate-200 px-2 text-xs" />
          <button type="button" onClick={() => addHexes(hexInput)} className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50">{t("เพิ่ม", "Add")}</button>
          <button type="button" onClick={() => void pickFromImage()} disabled={picking}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            <Icon name="design" />{picking ? t("กำลังดูดสี…", "Reading…") : t("ดูดสีจากรูปแรก", "Pick from first image")}
          </button>
        </div>
      )}
    </div>
  );
}

export function TrendFields({ value, onChange, brands, disabled = false, onMessage, side = false }: {
  value: TrendDraft;
  onChange: (patch: Partial<TrendDraft>) => void;
  brands: { id: string; name: string }[];
  disabled?: boolean;
  onMessage: (type: ToastVariant, m: string) => void;
  /** true = คอลัมน์ข้างในหน้าเทรนด์ (1 คอลัมน์ · ไม่มีช่องรูป เพราะผนังรูปอยู่ข้าง ๆ แล้ว) */
  side?: boolean;
}) {
  const t = useT();
  const v = value;

  const togglePlatform = (p: string) => onChange({ platforms: v.platforms.includes(p) ? v.platforms.filter((x) => x !== p) : [...v.platforms, p] });

  return (
    <div className={`grid grid-cols-1 gap-4 ${side ? "" : "md:grid-cols-2"}`}>
      {/* ซ้าย: ชื่อ · รูป · สี */}
      <div className="space-y-3">
        <label className="block">
          <span className={labelCls}>{t("ชื่อเทรนด์", "Trend name")} *</span>
          <input value={v.title} disabled={disabled} maxLength={80} onChange={(e) => onChange({ title: e.target.value })}
            placeholder={t("เช่น โทนพาสเทลหน้าหนาว", "e.g. Winter pastel tone")} className={inputCls} />
        </label>
        {!side && (
          <div>
            <span className={labelCls}>{t(`รูปอ้างอิง (สูงสุด ${TREND_MAX_REFS} รูป)`, `Reference images (up to ${TREND_MAX_REFS})`)}</span>
            <div className="mt-1">
              <ImageAttachKeys value={v.ref_images} disabled={disabled} folder="content-brief" libraryKey="creative-trend" contextLabel={v.title || undefined}
                onChange={(keys) => {
                  if (keys.length > TREND_MAX_REFS) onMessage("info", t(`ใส่ได้สูงสุด ${TREND_MAX_REFS} รูป`, `Up to ${TREND_MAX_REFS} images`));
                  onChange({ ref_images: keys.slice(0, TREND_MAX_REFS) });
                }} />
            </div>
          </div>
        )}
        <TrendColors value={v.colors} onChange={(colors) => onChange({ colors })} imageKey={v.ref_images[0]} disabled={disabled} onMessage={onMessage} />
      </div>

      {/* ขวา: คืออะไร · ใช้ยังไง · เห็นที่ไหน · วันที่ · แบรนด์ */}
      <div className="space-y-3">
        <label className="block">
          <span className={labelCls}>{t("รายละเอียด", "Details")}</span>
          <textarea value={v.summary} disabled={disabled} maxLength={2000} rows={6} onChange={(e) => onChange({ summary: e.target.value })}
            placeholder={t("เช่น สีอ่อนนุ่ม ฟ้า-ชมพู พื้นครีม · รูปทรง · วัสดุ · จุดเด่น", "e.g. soft blue-pink on cream · shapes · materials · key points")} className={areaCls} />
        </label>
        <label className="block">
          <span className={labelCls}>{t("เราจะใช้ยังไง", "How we use it")}</span>
          <textarea value={v.how_to_use} disabled={disabled} maxLength={2000} rows={3} onChange={(e) => onChange({ how_to_use: e.target.value })}
            placeholder={t("เช่น แบนเนอร์ 12.12 + ปกรีลกระเป๋า", "e.g. 12.12 banner + bag reel covers")} className={areaCls} />
        </label>
        <div>
          <span className={labelCls}>{t("เห็นที่ไหน (ไม่บังคับ)", "Where it was seen (optional)")}</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {TREND_PLATFORMS.map((p) => (
              <button key={p.value} type="button" disabled={disabled} onClick={() => togglePlatform(p.value)}
                className={`rounded-full border px-2.5 py-1 text-xs ${v.platforms.includes(p.value) ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                <Icon value={p.icon} className="mr-1" />{p.label}
              </button>
            ))}
          </div>
          <input value={v.source_url} disabled={disabled} onChange={(e) => onChange({ source_url: e.target.value })} placeholder="https://..." className={inputCls} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelCls}>{t("เห็นเมื่อ", "Seen on")}</span>
            <input type="date" value={v.start_date} disabled={disabled} onChange={(e) => onChange({ start_date: e.target.value })} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>{t("ใช้ได้ถึง (ไม่บังคับ)", "Valid until (optional)")}</span>
            <input type="date" value={v.end_date} disabled={disabled} onChange={(e) => onChange({ end_date: e.target.value })} className={inputCls} />
          </label>
        </div>
        <label className="block">
          <span className={labelCls}>{t("แบรนด์ (ไม่บังคับ)", "Brand (optional)")}</span>
          <BrandSelect plain brands={brands} value={v.brand_id} disabled={disabled} onChange={(b) => onChange({ brand_id: b })}
            emptyLabel={`— ${t("ใช้ได้ทุกแบรนด์", "All brands")} —`} className={inputCls} />
        </label>
      </div>
    </div>
  );
}

/** แปลงร่างฟอร์ม → ค่าที่ส่ง API (ช่องว่าง = null) */
export function draftToPatch(d: Partial<TrendDraft>) {
  const out: Record<string, unknown> = {};
  if (d.title !== undefined) out.title = d.title.trim();
  if (d.ref_images !== undefined) out.ref_images = d.ref_images;
  if (d.ref_meta !== undefined) out.ref_meta = d.ref_meta;
  if (d.colors !== undefined) out.colors = d.colors;
  if (d.summary !== undefined) out.summary = d.summary.trim() || null;
  if (d.how_to_use !== undefined) out.how_to_use = d.how_to_use.trim() || null;
  if (d.platforms !== undefined) out.platforms = d.platforms;
  if (d.source_url !== undefined) out.source_url = d.source_url.trim() || null;
  if (d.start_date !== undefined) out.start_date = d.start_date || null;
  if (d.end_date !== undefined) out.end_date = d.end_date || null;
  if (d.brand_id !== undefined) out.brand_id = d.brand_id || null;
  return out;
}

/** ข้อมูลเทรนด์จาก API → ร่างฟอร์ม */
export function trendToDraft(x: { title: string; ref_images?: string[]; ref_meta?: TrendRefMeta; colors?: string[]; summary: string | null; how_to_use?: string | null; platforms: string[]; source_url: string | null; start_date: string | null; end_date: string | null; brand_id: string | null }): TrendDraft {
  return {
    title: x.title, ref_images: x.ref_images ?? [], ref_meta: x.ref_meta ?? {}, colors: x.colors ?? [], summary: x.summary ?? "", how_to_use: x.how_to_use ?? "",
    platforms: x.platforms ?? [], source_url: x.source_url ?? "", start_date: x.start_date ?? "", end_date: x.end_date ?? "", brand_id: x.brand_id ?? "",
  };
}
