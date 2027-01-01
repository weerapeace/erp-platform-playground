"use client";

/** 📐 ส่งทีเดียวหลายขนาด: ติ๊กขนาด → เห็นทุกขนาดข้างกัน · แตะขนาดไหน = เปิดขนาดนั้นเพื่อขยับตัวหนังสือ/แก้คำเฉพาะขนาด */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { PsdTemplate, TplSize } from "@/lib/studio-psd-templates";
import type { AppliedTheme } from "@/lib/studio-themes";
import type { Draft } from "./detail-parts";
import { useLook, wordsFor } from "./size-look";
import { TemplatePreview } from "./template-preview";

export function SendSizes({ tpl, draft, photos, theme, active, picked, onPicked, onOpen }: {
  tpl: PsdTemplate; draft: Draft; photos: Record<string, string>; theme: AppliedTheme | null; active: string; picked: string[]; onPicked: (v: string[]) => void; onOpen: (key: string) => void;
}) {
  const t = useT(), show = tpl.sizes.filter((s) => picked.includes(s.key));
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700">{t("ขนาดที่จะส่ง", "Sizes to send")}</h3>
      <div className="flex flex-wrap gap-2">
        {tpl.sizes.map((s) => (
          <label key={s.key} className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm ${picked.includes(s.key) ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-300 bg-white text-slate-700"}`}>
            <input type="checkbox" checked={picked.includes(s.key)} onChange={() => onPicked(tpl.sizes.map((x) => x.key).filter((k) => (k === s.key ? !picked.includes(k) : picked.includes(k))))} />{s.label}
          </label>
        ))}
      </div>
      {show.length > 1 && <>
        <div className="flex items-end gap-2 overflow-x-auto pb-1">{show.map((s) => <Thumb key={s.key} tplId={tpl.id} size={s} draft={draft} photos={photos} theme={theme} active={s.key === active} onOpen={() => onOpen(s.key)} />)}</div>
        <p className="text-[12px] text-slate-500">{t("แตะรูปเพื่อเปิดขนาดนั้น แล้วขยับตัวหนังสือแต่งแยกกันได้", "Tap a picture to open that size. Lettering can be positioned separately for each size")}</p>
      </>}
    </section>
  );
}

function Thumb({ tplId, size, draft, photos, theme, active, onOpen }: { tplId: string; size: TplSize; draft: Draft; photos: Record<string, string>; theme: AppliedTheme | null; active: boolean; onOpen: () => void }) {
  const t = useT(), { lettering } = useLook(tplId, size, draft), [hard, setHard] = useState(false), h = 150;
  return (
    <button type="button" onClick={onOpen} aria-pressed={active} className={`shrink-0 rounded-lg border p-1 text-left ${active ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300"}`} style={{ width: (h * size.w) / size.h + 10 }}>
      <TemplatePreview small templateId={tplId} size={size} photos={photos} words={wordsFor(size, draft.words)} color={draft.color} theme={theme} lettering={lettering} onLook={(x) => setHard(!!x?.hard)} />
      <span className="block truncate pt-1 text-center text-[12px] text-slate-600">{size.label}{active ? t(" · เปิดอยู่", " · open") : ""}</span>
      {hard && lettering && <span className="block truncate text-center text-[12px] text-amber-700"><Icon name="warning" /> {t("อ่านยาก", "Hard to read")}</span>}
    </button>
  );
}
