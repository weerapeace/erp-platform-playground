"use client";

/** 🔤 การ์ดตัวหนังสือ 1 ชิ้น (พื้นลายให้เห็นว่าโปร่งใส + สีพื้นตามสีตัวหนังสือ) — ใช้ในหน้าตัวหนังสือและป๊อปเลือกในเทมเพลต */
import type { ReactNode } from "react";
import { r2ImageUrl } from "@/lib/r2-image";
import { artStyle } from "@/lib/studio-lettering-styles";
import { backdropFor, letteringWords, type Lettering } from "@/lib/studio-lettering";

export function LetteringCard({ x, active = false, onPick, badge, children }: { x: Lettering; active?: boolean; onPick?: () => void; badge?: ReactNode; children?: ReactNode }) {
  const dark = x.color ? backdropFor(x.color) === "red" : false;
  const pic = (
    <>
      <span className="flex h-28 items-center justify-center p-3" style={{ background: artStyle(x.style_key)?.back ?? (dark ? "#8f1218" : "#f3eadb") }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={r2ImageUrl(x.r2_key, 480) ?? ""} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
      </span>
      <span className="block truncate px-2 pt-1.5 text-[13px] font-medium text-slate-800">{letteringWords(x)}</span>
    </>
  );
  return (
    <li className={`overflow-hidden rounded-xl border bg-white ${active ? "border-violet-500 ring-1 ring-violet-500" : "border-slate-200"}`}>
      {onPick ? <button type="button" aria-pressed={active} className="block w-full text-left" onClick={onPick}>{pic}</button> : <div>{pic}</div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 pb-2 pt-0.5 text-[12px] text-slate-500">{badge}{children}</div>
    </li>
  );
}
