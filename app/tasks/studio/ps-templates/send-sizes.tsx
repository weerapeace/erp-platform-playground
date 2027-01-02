"use client";

/** 📐 แถบขนาดใต้ภาพ: เห็นทุกขนาดพร้อมกัน · กดรูป = สลับไปแก้ขนาดนั้น · ติ๊ก = ส่งขนาดนั้นเข้า Photoshop ด้วย · กรอบเส้นประ = ขนาดที่ยังไม่มี กดขอได้ (size-ask.tsx) */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { PsdTemplate, TplSize } from "@/lib/studio-psd-templates";
import type { AppliedTheme } from "@/lib/studio-themes";
import type { Draft } from "./detail-parts";
import type { FxArt } from "./fx-art";
import { elementArt, renderLook, useLook, wordsFor } from "./size-look";
import { SizeAskFrames } from "./size-ask";
import type { SizeRequests } from "./use-size-requests";
import { TemplatePreview } from "./template-preview";

export function SizeStrip({ art, tpl, draft, photos, theme, active, picked, onPicked, onOpen, asks }: {
  asks?: SizeRequests; /** รูปที่แต่งแล้ว */ art: FxArt; tpl: PsdTemplate; draft: Draft; photos: Record<string, string>; theme: AppliedTheme | null; active: string; picked: string[]; /** ไม่ส่ง = เลือกขนาดส่งไม่ได้ (กำลังแก้งานเดิม) */ onPicked?: (v: string[]) => void; onOpen: (key: string) => void;
}) {
  const t = useT();
  return (
    <div className="flex shrink-0 items-end gap-2 overflow-x-auto border-t border-slate-200 bg-slate-50 px-3 py-2">
      {tpl.sizes.map((s) => (
        <div key={s.key} className="shrink-0">
          <Thumb art={art} tplId={tpl.id} size={s} draft={draft} photos={photos} theme={theme} active={s.key === active} onOpen={() => onOpen(s.key)} />
          {onPicked ? <label className="mt-1 flex cursor-pointer items-center justify-center gap-1 text-[12px] text-slate-700" title={t("ติ๊ก = ส่งขนาดนี้เข้า Photoshop", "Tick to send this size to Photoshop")}>
            <input type="checkbox" checked={picked.includes(s.key)} onChange={() => onPicked(tpl.sizes.map((x) => x.key).filter((k) => (k === s.key ? !picked.includes(k) : picked.includes(k))))} />{s.label}
          </label> : <span className="mt-1 block text-center text-[12px] text-slate-700">{s.label}</span>}
        </div>
      ))}
      {asks && <SizeAskFrames tpl={tpl} asks={asks} />}
    </div>
  );
}

function Thumb({ art, tplId, size, draft, photos, theme, active, onOpen }: { art: FxArt; tplId: string; size: TplSize; draft: Draft; photos: Record<string, string>; theme: AppliedTheme | null; active: boolean; onOpen: () => void }) {
  const t = useT(), { lettering } = useLook(tplId, size, draft), [hard, setHard] = useState(false), h = 84;
  const words = useMemo(() => wordsFor(size, draft.words), [size, draft.words]);
  return (
    <button type="button" onClick={onOpen} aria-pressed={active} title={`${size.label} · ${size.w}×${size.h}`} aria-label={t(`เปิดขนาด ${size.label}`, `Open size ${size.label}`)} className={`relative block overflow-hidden rounded border bg-slate-100 ${active ? "border-violet-600 ring-2 ring-violet-600" : "border-slate-300 hover:border-violet-400"}`} style={{ height: h, width: (h * size.w) / size.h }}>
      <TemplatePreview bare delay={active ? 500 : 900} templateId={tplId} size={size} photos={photos} words={words} color={draft.color} theme={theme} lettering={lettering} elements={elementArt(draft.elements, size.key, art)} look={renderLook(draft.look, size.key)} onLook={(x) => setHard(!!x?.hard)} />
      {hard && lettering && <span className="absolute inset-x-0 bottom-0 bg-amber-100/95 px-0.5 text-center text-[11px] text-amber-800" title={t("ตัวหนังสือแต่งอ่านยากในขนาดนี้", "Lettering is hard to read at this size")}><Icon name="warning" /></span>}
    </button>
  );
}
