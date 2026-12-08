"use client";
/**
 * ตัวเลือกธีมทีวี + ธีมแต่งเอง + ตัวอย่างสด (สเปกรอบ 2 §3.4 แท็บ "หน้าตาจอ")
 *   - TvThemePicker = การ์ดธีม 10 แบบ + ธีมแต่งเอง (มีแถบสีตัวอย่าง)
 *   - TvCustomThemeEditor = สี/ไล่เฉด/ลาย/การ์ด/ขอบ/ฟอนต์/มุมโค้ง/ลาย/ภาพพื้นหลัง (อัปผ่านระบบรูปกลาง ImageAttachKeys)
 *     + เตือนสีอ่านยาก + ปุ่ม "ช่วยปรับ" + สุ่มสี + เริ่มจากธีม
 *   - TvLookPreview = จอทีวีจำลองย่อส่วน (พื้น · หัวจอ · นับถอยหลัง · การ์ด 3 ใบ) วาดจากชุดสีเดียวกับทีวีจริง (palOf)
 *   ของกลางที่ใช้: ColorInput · FontSelect (+webFontOptions) · RangeInput · ImageAttachKeys
 */
import { useMemo } from "react";
import { ColorInput } from "@/components/color-picker";
import { FontSelect } from "@/components/font-select";
import { webFontOptions } from "@/components/website-text-pickers";
import { RangeInput } from "@/components/range-input";
import { ImageAttachKeys } from "@/components/image-attach";
import { Icon } from "@/components/icon";
import { TvBackdrop } from "@/components/tv-dashboard/screen";
import { TvCountdown } from "@/components/tv-dashboard/top-bar";
import { palOf } from "@/lib/tv-theme-pal";
import {
  TV_THEMES, TV_THEME_KEYS, TV_DECOS, TV_PATTERNS, TV_BORDER_STYLES, TV_CD_STYLES, DEFAULT_CUSTOM_THEME,
  effectiveCard, fixThemeContrast, randomThemeColors, seedOf, themeContrastIssues, themeLabel,
  type TvCdStyle, type TvCustomTheme, type TvDeco, type TvPresetKey, type TvThemeKey, type TvThemeSeed,
} from "@/lib/tv-themes";

const chip = (on: boolean) => `rounded-lg border px-3 py-1.5 text-sm ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`;

/** แถบสีตัวอย่างของธีม (พื้น · การ์ด · ตัวหนังสือ · สีหลัก) */
export function ThemeSwatch({ seed, className = "h-10" }: { seed: TvThemeSeed; className?: string }) {
  return (
    <div className={`relative w-full overflow-hidden rounded-md ${className}`} style={{ background: seed.bg2 ? `linear-gradient(160deg,${seed.bg},${seed.bg2})` : seed.bg }}>
      <div className="absolute inset-x-2 bottom-1.5 top-2 rounded" style={{ background: effectiveCard(seed), border: seed.borderW ? `1px solid ${seed.border}` : undefined }}>
        <div className="ml-1.5 mt-1 h-1 w-1/2 rounded" style={{ background: seed.text }} />
        <div className="ml-1.5 mt-1 h-1 w-1/3 rounded" style={{ background: seed.accent }} />
      </div>
    </div>
  );
}

export function TvThemePicker({ value, custom, onChange }: { value: TvThemeKey; custom: TvCustomTheme; onChange: (k: TvThemeKey) => void }) {
  const keys: TvThemeKey[] = [...TV_THEME_KEYS, "custom"];
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {keys.map((k) => (
        <button key={k} type="button" onClick={() => onChange(k)} title={k === "custom" ? "ตั้งสี ฟอนต์ ลาย ภาพพื้นหลังเอง" : TV_THEMES[k].hint}
          className={`rounded-xl border p-1.5 text-left ${value === k ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-400"}`}>
          <ThemeSwatch seed={seedOf(k, custom)} />
          <div className="mt-1 truncate px-0.5 text-xs font-medium">{themeLabel(k)}{value === k ? " ✓" : ""}</div>
        </button>
      ))}
    </div>
  );
}

export function TvDecoPicker({ value, onChange }: { value: TvDeco | "auto"; onChange: (d: TvDeco | "auto") => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className={chip(value === "auto")} onClick={() => onChange("auto")}>ตามธีม</button>
      {TV_DECOS.map(([k, l]) => <button key={k} type="button" className={chip(value === k)} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

export function TvCdStylePicker({ value, onChange, disabled }: { value: TvCdStyle; onChange: (s: TvCdStyle) => void; disabled?: boolean }) {
  return (
    <div className={`flex flex-wrap gap-2 ${disabled ? "opacity-50" : ""}`}>
      {TV_CD_STYLES.map(([k, l, ex]) => (
        <button key={k} type="button" disabled={disabled} className={chip(value === k)} onClick={() => onChange(k)}>
          {l} <span className="ml-1 font-mono text-xs text-slate-400">{ex}</span>
        </button>
      ))}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="flex flex-wrap items-center gap-2 text-sm"><span className="w-28 shrink-0 text-slate-600">{label}</span><span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</span></label>
);

export function TvCustomThemeEditor({ value, onChange }: { value: TvCustomTheme; onChange: (t: TvCustomTheme) => void }) {
  const set = (p: Partial<TvCustomTheme>) => onChange({ ...value, ...p });
  const issues = useMemo(() => themeContrastIssues(value), [value]);
  const fontOpts = useMemo(() => webFontOptions([{ value: "", label: "ฟอนต์ปกติ" }, { value: "serif", label: "ตัวมีเชิง (คลาสสิก)", family: "Georgia, 'Noto Serif Thai', serif" }]), []);
  const img = value.image;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        เริ่มจากธีม
        <select value={value.base} onChange={(e) => { const b = e.target.value as TvPresetKey; onChange({ ...TV_THEMES[b].seed, base: b, image: value.image }); }} className="rounded-lg border border-slate-300 px-2 py-1">
          {TV_THEME_KEYS.map((k) => <option key={k} value={k}>{TV_THEMES[k].label}</option>)}
        </select>
        <button type="button" className={chip(false)} onClick={() => set(randomThemeColors(Math.random, value.dark))}><Icon value="i:arrows-shuffle" size={14} /> สุ่มสี</button>
        <button type="button" className={chip(false)} onClick={() => onChange({ ...DEFAULT_CUSTOM_THEME })}>ล้างกลับค่าตั้งต้น</button>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-2">
          <Row label="โทน"><button type="button" className={chip(!value.dark)} onClick={() => set({ dark: false })}>สว่าง</button><button type="button" className={chip(value.dark)} onClick={() => set({ dark: true })}>มืด</button></Row>
          <Row label="พื้นจอ"><ColorInput value={value.bg} onChange={(bg) => set({ bg })} /></Row>
          <Row label="ไล่เฉดไปสี">
            {value.bg2 ? <ColorInput value={value.bg2} onChange={(bg2) => set({ bg2 })} /> : <span className="text-xs text-slate-400">สีเดียว</span>}
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={!!value.bg2} onChange={(e) => set({ bg2: e.target.checked ? value.bg : "" })} />ไล่เฉด</label>
          </Row>
          <Row label="ลายพื้น">{TV_PATTERNS.map(([k, l]) => <button key={k} type="button" className={chip(value.pattern === k)} onClick={() => set({ pattern: k })}>{l}</button>)}</Row>
          <Row label="การ์ด"><ColorInput value={value.card} onChange={(card) => set({ card })} /></Row>
          <Row label="การ์ดทึบ"><RangeInput value={value.cardAlpha} onChange={(cardAlpha) => set({ cardAlpha })} min={40} max={100} unit="%" className="w-48" /></Row>
          <Row label="ตัวหนังสือ"><ColorInput value={value.text} onChange={(text) => set({ text })} /></Row>
          <Row label="ตัวหนังสือรอง"><ColorInput value={value.sub} onChange={(sub) => set({ sub })} /></Row>
          <Row label="สีหลัก"><ColorInput value={value.accent} onChange={(accent) => set({ accent })} /></Row>
        </div>
        <div className="space-y-2">
          <Row label="ขอบการ์ด"><ColorInput value={value.border} onChange={(border) => set({ border })} /></Row>
          <Row label="ความหนาขอบ"><RangeInput value={value.borderW} onChange={(borderW) => set({ borderW })} min={0} max={6} unit="px" className="w-40" /></Row>
          <Row label="แบบเส้น">{TV_BORDER_STYLES.map(([k, l]) => <button key={k} type="button" className={chip(value.borderStyle === k)} onClick={() => set({ borderStyle: k })}>{l}</button>)}</Row>
          <Row label="มุมโค้ง"><RangeInput value={value.radius} onChange={(radius) => set({ radius })} min={0} max={48} unit="px" className="w-40" /></Row>
          <Row label="เรืองแสง"><label className="flex items-center gap-1"><input type="checkbox" checked={value.glow} onChange={(e) => set({ glow: e.target.checked })} />การ์ดมีเงาสีหลัก</label></Row>
          <Row label="ฟอนต์"><FontSelect value={value.font} onChange={(font) => set({ font })} options={fontOpts} googleFonts={value.font && value.font !== "serif" ? [value.font] : []} className="w-56" /></Row>
          <Row label="ตัวเลข"><label className="flex items-center gap-1"><input type="checkbox" checked={value.mono} onChange={(e) => set({ mono: e.target.checked })} />แบบจอดิจิทัล</label></Row>
          <Row label="ลายตกแต่ง">
            <select value={value.deco} onChange={(e) => set({ deco: e.target.value as TvDeco })} className="rounded-lg border border-slate-300 px-2 py-1">
              {TV_DECOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Row>
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 p-3">
        <div className="mb-2 text-sm font-medium">ภาพพื้นหลังของเรา <span className="text-xs font-normal text-slate-400">(ไม่ใส่ก็ได้ · อัปผ่านระบบรูปกลาง)</span></div>
        <ImageAttachKeys value={img ? [img.src] : []} folder="tv-themes" maxSize={1920} contextLabel="พื้นหลังทีวี"
          onChange={(keys) => { const src = keys[keys.length - 1]; set({ image: src ? { src, fit: img?.fit ?? "cover", opacity: img?.opacity ?? 35, blur: img?.blur ?? 0 } : null }); }} />
        {img && (
          <div className="mt-2 space-y-2">
            <Row label="จัดภาพ">{([["cover", "เต็มจอ"], ["contain", "พอดีจอ"], ["tile", "ปูซ้ำ"]] as const).map(([k, l]) => <button key={k} type="button" className={chip(img.fit === k)} onClick={() => set({ image: { ...img, fit: k } })}>{l}</button>)}</Row>
            <Row label="ความเข้ม"><RangeInput value={img.opacity} onChange={(opacity) => set({ image: { ...img, opacity } })} min={5} max={100} unit="%" className="w-48" /></Row>
            <Row label="เบลอ"><RangeInput value={img.blur} onChange={(blur) => set({ image: { ...img, blur } })} min={0} max={20} unit="px" className="w-48" /></Row>
          </div>
        )}
      </div>
      {issues.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <Icon value="i:alert-triangle" size={16} />
          อ่านยากบนทีวี: {issues.map((i) => `${i.label} (${i.ratio.toFixed(1)} ต้องได้ ${i.need})`).join(" · ")}
          <button type="button" className="ml-auto rounded-lg border border-amber-500 bg-white px-3 py-1 text-sm hover:bg-amber-100" onClick={() => onChange(fixThemeContrast(value))}>ช่วยปรับ</button>
        </div>
      ) : <div className="flex items-center gap-1 text-xs text-emerald-700"><Icon value="i:check" size={14} />สีอ่านง่ายบนทีวี</div>}
    </div>
  );
}

/** จอทีวีจำลอง (ย่อจาก 1920×1080) — วาดด้วยชุดสีเดียวกับทีวีจริง */
export function TvLookPreview({ theme, custom, deco, cdStyle, countdown, motion }: { theme: TvThemeKey; custom: TvCustomTheme; deco: TvDeco | "auto"; cdStyle: TvCdStyle; countdown: boolean; motion: boolean }) {
  const P = palOf(theme, custom, deco);
  const S = 0.3; // ย่อ 1920 → 576
  const cards: [string, string, string][] = [["งานวันนี้", "128", P.accent.blue], ["เสร็จแล้ว", "86", P.accent.green], ["ล่าช้า", "4", P.due.late]];
  const card = (title: string, num: string, color: string, i: number) => (
    <div key={i} style={{ position: "absolute", left: 40 + i * 620, top: 160, width: 580, height: 400, background: P.card, borderRadius: P.skin.radius, padding: 36, boxShadow: P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined, ...P.skin.card }}>
      <div style={{ fontSize: 40, color: P.cardTitle, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 170, lineHeight: 1.1, fontWeight: 800, color, fontFamily: P.mono ? "ui-monospace, monospace" : undefined }}>{num}</div>
      <div style={{ height: 22, borderRadius: 11, background: P.row, marginTop: 30 }}><div style={{ height: 22, width: `${60 + i * 12}%`, borderRadius: 11, background: P.bar }} /></div>
    </div>
  );
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-black" style={{ width: 1920 * S, height: 1080 * S, maxWidth: "100%" }}>
      <div style={{ width: 1920, height: 1080, transform: `scale(${S})`, transformOrigin: "0 0", position: "relative", background: P.page, fontFamily: P.skin.font, overflow: "hidden" }}>
        <TvBackdrop pal={P} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 110, background: P.head, borderBottom: P.headLine ? `3px solid ${P.headLine}` : undefined, display: "flex", alignItems: "center", padding: "0 40px" }}>
          <span style={{ fontSize: 48, fontWeight: 700, color: P.headText }}>แผนกตัดผ้า</span>
          <span style={{ fontSize: 30, color: P.headSub, marginLeft: 28 }}>ตัด · เย็บ · แพ็ก</span>
          <span style={{ marginLeft: "auto", fontSize: 40, color: P.headText, display: "inline-flex", alignItems: "center" }}>
            {countdown && <span style={{ marginRight: 36 }}><TvCountdown n={12} total={30} style={cdStyle} pal={P} size={56} motion={motion} /></span>}
            <span style={{ fontFamily: P.mono ? "ui-monospace, monospace" : undefined }}>14:25</span>
          </span>
        </div>
        {cards.map(([t, n, c], i) => card(t, n, c, i))}
        <div style={{ position: "absolute", left: 40, right: 40, top: 600, height: 420, background: P.card, borderRadius: P.skin.radius, padding: 36, boxShadow: P.cardBorder ? `inset 0 0 0 2px ${P.cardBorder}` : undefined, ...P.skin.card }}>
          <div style={{ fontSize: 40, color: P.cardTitle, fontWeight: 600, marginBottom: 20 }}>คิวงาน</div>
          {["MO-0412 กระเป๋าผ้า 200 ใบ", "MO-0415 เข็มขัดหนัง 80 เส้น", "MO-0419 สายนาฬิกา 150 เส้น"].map((r, i) => (
            <div key={r} style={{ background: i === 2 ? P.rowLate : P.row, borderRadius: 14, padding: "16px 24px", marginBottom: 14, fontSize: 38, color: P.text, display: "flex" }}>
              {r}<span style={{ marginLeft: "auto", fontSize: 30, padding: "4px 18px", borderRadius: 999, background: P.pill[i === 2 ? "danger" : "info"][0], color: P.pill[i === 2 ? "danger" : "info"][1] }}>{i === 2 ? "เลยกำหนด" : "กำลังทำ"}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
