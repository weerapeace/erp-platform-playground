"use client";

/** 💎 เพชรสีของเทมเพลตอินโฟกราฟิก: รายการตามกลุ่ม (วัน) + แผงเปลี่ยนสีทีละเม็ด คืนสีตามตำราได้ · กติกาอยู่ lib/studio-tpl-swatches.ts */
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { SwatchColors, SwatchGroup, TplSwatch } from "@/lib/studio-tpl-swatches";
import { BTN } from "./detail-parts";

const Gem = ({ color, px }: { color: string; px: number }) => <span aria-hidden className="inline-block rotate-45 rounded-[15%] border border-black/10" style={{ background: color, width: px, height: px }} />;

export function SwatchList({ groups, colors, active, onPick, onResetAll }: { groups: SwatchGroup[]; colors: SwatchColors | undefined; active: string | null; onPick: (id: string) => void; onResetAll: () => void }) {
  const t = useT(); if (!groups.length) return null;
  const n = Object.keys(colors ?? {}).length;
  return (
    <section className="space-y-1.5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-700">{t("เพชรสี", "Colour gems")}
        {n > 0 && <button type="button" className="ml-auto text-[12px] font-normal text-violet-700 hover:underline" onClick={onResetAll}>{t(`คืนสีเดิมทุกเม็ด (${n})`, `Reset all (${n})`)}</button>}</h3>
      <ul className="divide-y divide-slate-100">
        {groups.map((g) => (
          <li key={g.key} className="flex items-center gap-1 py-0.5">
            <span className="min-w-0 flex-1 truncate text-[13px] text-slate-700">{t(g.th, g.en)}</span>
            {g.items.map((s) => { const name = `${t(g.th, g.en)} · ${t(s.meanTh, s.meanEn)}`; return (
              <button key={s.id} type="button" title={name} aria-label={name} aria-pressed={active === s.id} onClick={() => onPick(s.id)} className={`flex h-8 w-8 items-center justify-center rounded ${active === s.id ? "ring-2 ring-violet-500" : "hover:bg-slate-100"}`}><Gem color={colors?.[s.id] ?? s.color} px={15} /></button>
            ); })}
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-slate-500">{t("กดเพชรเพื่อเปลี่ยนสี ใช้สีเดียวกันทุกขนาด", "Pick a gem to change its colour. It applies to every size")}</p>
    </section>
  );
}

export function SwatchSettings({ s, group, colors, onPick, onColor, onResetAll }: { s: TplSwatch; group: SwatchGroup; colors: SwatchColors | undefined; onPick: (id: string) => void; /** null = คืนสีเดิม */ onColor: (color: string | null) => void; onResetAll: () => void }) {
  const t = useT(), now = colors?.[s.id] ?? s.color, n = Object.keys(colors ?? {}).length;
  return (
    <div className="space-y-4">
      <div className="space-y-0.5" role="radiogroup" aria-label={t(group.th, group.en)}>
        {group.items.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === s.id} onClick={() => onPick(x.id)} className={`flex min-h-9 w-full items-center gap-3 rounded-lg border px-3 text-left text-[13px] ${x.id === s.id ? "border-violet-500 bg-violet-50 text-violet-900" : "border-transparent text-slate-700 hover:bg-slate-50"}`}>
            <Gem color={colors?.[x.id] ?? x.color} px={15} /><span className="min-w-0 flex-1 truncate">{t(x.meanTh, x.meanEn)}</span>{colors?.[x.id] && <span className="text-[11px] text-slate-500">{t("เปลี่ยนแล้ว", "Changed")}</span>}
          </button>
        ))}
      </div>
      <ColorFamilyPicker set="general" value={{ color: now, th: "", en: "" }} allowClear={false} onChange={(v) => { if (v) onColor(v.color); }} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={!colors?.[s.id]} onClick={() => onColor(null)}><Icon value="i:arrow-back-up" /> {t("คืนสีตามตำรา", "Reset this colour")}</button>
        {n > 1 && <button type="button" className={BTN} onClick={onResetAll}>{t("คืนทุกเม็ด", "Reset all")}</button>}
      </div>
    </div>
  );
}
