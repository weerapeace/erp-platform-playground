"use client";
/** ชิ้นที่ต้องแยก — ตัวละครแบบกระจายชิ้น: เขียว = แยกแล้ว · ฟ้า = รวมทั้งแขน/ขาเป็นชิ้นเดียว (งอที่ข้อ) · เส้นประ = ยังไม่แยก · แตะ = เปิดกรรไกรส่วนนั้น */
import { useT } from "@/components/i18n";
import { GUIDE, partState } from "@/lib/puppet2d/check";
import type { PuppetDoc } from "@/lib/puppet2d/types";

export function PartsGuide({ doc, canEdit, onCut }: { doc: PuppetDoc; canEdit: boolean; onCut: (part: string) => void }) {
  const t = useT(), st = GUIDE.map((g) => ({ g, s: partState(doc, g) })), ok = st.filter((x) => x.s !== "none").length;
  const C = { own: ["#10b98133", "#059669"], joined: ["#3b82f633", "#2563eb"], none: ["transparent", "#94a3b8"] } as const, L = { own: t("แยกแล้ว", "separate"), joined: t("รวมทั้งแขนหรือขาเป็นชิ้นเดียว งอที่ข้อ", "whole limb in one piece, bends at the joints"), none: t("ยังไม่แยก แตะเพื่อเปิดกรรไกร", "not separate yet, tap to cut") };
  return (
    <div className="mb-4">
      <div className="mb-1 flex items-center justify-between text-[13px]"><b className="text-[var(--ui-text)]">{t("ชิ้นที่ต้องแยก", "Parts to separate")}</b><span className="text-[var(--ui-text-3)]">{ok} / {GUIDE.length}</span></div>
      <svg viewBox="0 0 240 300" className="mx-auto block w-full max-w-[260px]" role="group" aria-label={t("แผนที่ชิ้นส่วน", "Parts map")}>
        {st.map(({ g, s }) => { const tap = canEdit && s !== "own", go = () => { if (tap) onCut(g.cut); }, name = t(g.th, g.en); return (
          <g key={g.key} role={tap ? "button" : "img"} tabIndex={tap ? 0 : undefined} aria-label={`${name}: ${L[s]}`} onClick={go} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } }} style={{ cursor: tap ? "pointer" : "default" }}>
            <title>{`${name}: ${L[s]}`}</title><path d={g.d} fill={C[s][0]} stroke={C[s][1]} strokeWidth={1.6} strokeDasharray={s === "none" ? "4 3" : undefined} strokeLinejoin="round" pointerEvents="all" />
          </g>); })}
      </svg>
      <div className="flex flex-wrap justify-center gap-x-3 text-[12px] text-[var(--ui-text-2)]">{([["own", t("แยกแล้ว", "Separate")], ["joined", t("แขน/ขาชิ้นเดียว", "Whole limb")], ["none", t("ยังไม่แยก", "Not yet")]] as const).map(([k, l]) => <span key={k} className="inline-flex items-center gap-1"><svg width="14" height="14" aria-hidden><rect x="1.5" y="1.5" width="11" height="11" rx="3" fill={C[k][0]} stroke={C[k][1]} strokeWidth="1.5" strokeDasharray={k === "none" ? "3 2" : undefined} /></svg>{l}</span>)}</div>
    </div>
  );
}
