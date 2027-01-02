"use client";

/** 🔤 ตัวเลือกสไตล์และสีของตัวหนังสือแต่ง — ใช้ร่วมกัน: หน้าตัวหนังสือ (type-tab) และแท็บ Typography ในหน้าแก้เทมเพลต · เพิ่มสไตล์ที่ lib/studio-lettering-styles.ts แล้วขึ้นทั้งสองที่ */
import { useEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { Choice } from "@/components/choice";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { GOLD, LETTERING_COLORS, LETTERING_STYLES, backdropFor, colorHex } from "@/lib/studio-lettering";
import { ART_GROUPS, ART_STYLES, METAL_COLORS, artStyle, type ArtGroup } from "@/lib/studio-lettering-styles";
import { drawLettering, loadLetteringFonts, type LetteringDraft } from "./lettering-render";

export type StyleGroup = "classic" | ArtGroup;
export const groupOf = (k: string): StyleGroup => artStyle(k)?.group ?? "classic";
const stylesIn = (g: StyleGroup) => (g === "classic" ? LETTERING_STYLES : ART_STYLES.filter((x) => x.group === g));
const homeColor = (k: string) => artStyle(k)?.color ?? GOLD;
/** เปลี่ยนสไตล์: ยังใช้สีตั้งต้นของสไตล์เดิมอยู่ = ใช้สีตั้งต้นของสไตล์ใหม่ · เลือกสีเองแล้ว = คงสีนั้น */
export const withStyle = <D extends LetteringDraft>(d: D, k: string): D => ({ ...d, style_key: k, color: d.color === homeColor(d.style_key) ? homeColor(k) : d.color });
export const backOf = (d: LetteringDraft) => artStyle(d.style_key)?.back ?? (backdropFor(d.color) === "red" ? "#a5141b" : "#f3eadb");

export function StylePick({ d, group, onGroup, onPick, active = d.style_key, small = false }: { d: LetteringDraft; group: StyleGroup; onGroup: (g: StyleGroup) => void; onPick: (key: string) => void; /** สไตล์ที่ใช้อยู่ · null = ยังไม่ได้วาง */ active?: string | null; small?: boolean }) {
  const t = useT(), thumbs = useRef<Record<string, HTMLCanvasElement | null>>({}), run = useRef(0);
  useEffect(() => {
    const me = ++run.current;
    const h = setTimeout(async () => {
      for (const s of stylesIn(group)) {
        await new Promise((r) => setTimeout(r)); // พักระหว่างแบบ พิมพ์ต่อได้ไม่สะดุด
        const one = withStyle(d, s.key); await loadLetteringFonts(one);
        if (me !== run.current) return;
        const c = thumbs.current[s.key], g = c?.getContext("2d"), a = c && g ? drawLettering(one, 360, 212) : null;
        if (!c || !g) continue;
        c.width = 360; c.height = 220; g.fillStyle = backOf(one); g.fillRect(0, 0, 360, 220);
        if (a) { const k = Math.min(300 / a.width, 170 / a.height, 1); g.drawImage(a, 180 - (a.width * k) / 2, 110 - (a.height * k) / 2, a.width * k, a.height * k); }
      }
    }, 120);
    return () => { clearTimeout(h); run.current++; };
  }, [d, group]);
  return (
    <div className="space-y-3">
      <Choice use="one" collapseAt={false} collapseAtMobile={false} value={group} onChange={onGroup} options={[{ key: "classic" as StyleGroup, label: "ตัวเขียน/เรียบ", label_en: "Classic" }, ...ART_GROUPS.map((g) => ({ key: g.key as StyleGroup, label: g.th, label_en: g.en }))]} />
      <div className={small ? "grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2" : "grid grid-cols-2 gap-2 xl:grid-cols-3"} role="group" aria-label={t("สไตล์", "Style")}>
        {stylesIn(group).map((s) => (
          <button key={s.key} type="button" aria-pressed={active === s.key} onClick={() => onPick(s.key)} className={`overflow-hidden rounded-xl border text-left ${active === s.key ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`}>
            <canvas ref={(c) => { thumbs.current[s.key] = c; }} width={360} height={220} className="block w-full" aria-hidden />
            <span className={`block px-2 text-slate-700 ${small ? "truncate py-1 text-[12px]" : "py-1.5 text-[13px]"}`}>{t(s.th, s.en)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function LetteringColor({ d, onChange }: { d: LetteringDraft; onChange: (color: string) => void }) {
  const t = useT(), art = artStyle(d.style_key), home = homeColor(d.style_key);
  const base: { value: string; hex: string; th: string; en: string }[] = art?.group === "metal" ? METAL_COLORS : [...(art ? [{ value: home, hex: home, th: "สีของสไตล์", en: "Style colour" }] : []), ...LETTERING_COLORS.filter((c) => !art || (c.value !== GOLD && c.value !== home))];
  const shade = d.color === GOLD || d.color === home || base.some((c) => c.value === d.color) ? null : { color: d.color, th: "", en: "" };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {base.map((c) => (
          <button key={c.value} type="button" aria-pressed={d.color === c.value} onClick={() => onChange(c.value)} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[13px] ${d.color === c.value ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 bg-white text-slate-700"}`}>
            <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: colorHex(c.value) }} />{t(c.th, c.en)}
          </button>
        ))}
      </div>
      <ColorFamilyPicker set="general" value={shade} allowClear={false} onChange={(v) => { if (v) onChange(v.color.toLowerCase()); }} />
    </div>
  );
}
