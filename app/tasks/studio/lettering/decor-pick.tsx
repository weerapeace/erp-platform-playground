"use client";

/** 🎀 เลือกรูปประกอบรอบตัวหนังสือ: ชุดวาดเอง 18 แบบ · ลายโลหะ 4 แบบ · แสงประกาย · รูปของทีมจากคลังรูป · ไม่ใส่ */
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { DECORS, METAL_DECORS, PIC, decorPic, joinDecor, splitDecor } from "@/lib/studio-lettering-styles";
import { ToggleSwitch } from "@/components/toggle-switch";
import { drawDecorIcon } from "./lettering-art";
import { drawMetalIcon } from "./lettering-metal";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });
const TILE = "flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-slate-100";
const on = (v: boolean) => (v ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200 hover:border-violet-300");

export function DecorPick({ value: full, onChange: put }: { value: string | null; onChange: (v: string | null) => void }) {
  const t = useT(), [lib, setLib] = useState(false), { glow, base: value } = splitDecor(full), pic = decorPic(value), onChange = (v: string | null) => put(joinDecor(glow, v));
  return (
    <div className="space-y-1.5">
      <h3 className="text-[13px] font-medium text-slate-700">{t("รูปประกอบ", "Decorations")}</h3>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={!value} onClick={() => onChange(null)} className={`${TILE} text-[12px] text-slate-600 ${on(!value)}`}>{t("ไม่ใส่", "None")}</button>
        {DECORS.map((x) => (
          <button key={x.key} type="button" aria-pressed={value === x.key} aria-label={t(x.th, x.en)} title={t(x.th, x.en)} onClick={() => onChange(x.key)} className={`${TILE} ${on(value === x.key)}`}>
            <canvas ref={(c) => { if (c && !c.dataset.done) { c.dataset.done = "1"; drawDecorIcon(c, x.key); } }} width={88} height={88} className="h-11 w-11" aria-hidden />
          </button>
        ))}
        {METAL_DECORS.map((x) => (
          <button key={x.key} type="button" aria-pressed={value === x.key} aria-label={t(x.th, x.en)} title={t(x.th, x.en)} onClick={() => onChange(x.key)} className={`${TILE} ${on(value === x.key)}`}>
            <canvas ref={(c) => { if (c && !c.dataset.done) { c.dataset.done = "1"; void drawMetalIcon(c, x.key); } }} width={88} height={88} className="h-11 w-11" aria-hidden />
          </button>
        ))}
        <button type="button" aria-pressed={!!pic} onClick={() => setLib(true)} title={t("เลือกรูปของทีมจากคลังรูป", "Pick your own picture from the library")} className={`${TILE} ${on(!!pic)}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {pic ? <img src={r2ImageUrl(pic, 160) ?? ""} alt={t("รูปของทีม", "Your picture")} className="h-full w-full object-contain" /> : <span className="flex flex-col items-center text-[11px] text-slate-600"><Icon name="library" />{t("รูปของเรา", "Ours")}</span>}
        </button>
      </div>
      <ToggleSwitch on={glow} onChange={(v) => put(joinDecor(v, value))} label={t("แสงวิบวับ", "Light flares")} />
      {pic && <p className="text-[12px] text-slate-500">{t("รูปพื้นใสจะดูสวยที่สุด แตะที่รูปเพื่อเปลี่ยน", "Transparent pictures look best. Tap the picture to change it")}</p>}
      {lib && <AssetPicker open typeFilter="image" title={t("เลือกรูปประกอบ", "Pick a decoration")} favoriteKey="studio-lettering" onClose={() => setLib(false)}
        onSelect={(a) => { setLib(false); if (a[0]?.r2_key) onChange(PIC + a[0].r2_key); }} />}
    </div>
  );
}
