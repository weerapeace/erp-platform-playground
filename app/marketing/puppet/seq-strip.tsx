"use client";
/** แถบชุดท่า: การ์ดเลขลำดับ → แตะ = เลือก+ไปเวลานั้น · กดค้างลาก = สลับลำดับ · ปุ่มลบบนการ์ดที่เลือก */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useDragReorder } from "@/components/sortable-list";
import { faceAt } from "@/lib/puppet2d/anim";
import { poseOf, seqOf, stepAt, stepRange } from "@/lib/puppet2d/poses";
import { FACES, type PuppetDoc } from "@/lib/puppet2d/types";
import { useClockTime, type Clock } from "./clock";
import type { Shots } from "./pose-panel";

export function SeqStrip({ doc, clock, sel, shots, canEdit, onSel, onRemove, onMove }: { doc: PuppetDoc; clock: Clock; sel: string | null; shots: Shots | null; canEdit: boolean; onSel: (id: string | null) => void; onRemove: (id: string) => void; onMove: (from: number, to: number) => void }) {
  const t = useT(), seq = seqOf(doc), now = stepAt(doc, useClockTime(clock)), { rowProps, holdProps } = useDragReorder(onMove, { group: "puppet-seq" });
  return (
    <div className="flex items-center gap-2 overflow-x-auto border-b border-[var(--ui-border-soft)] px-2 py-1.5" role="list" aria-label={t("ชุดท่า", "Motion sequence")}>
      {!seq.length && <span className="py-2 text-[13px] text-[var(--ui-text-3)]">{t("ยังไม่มีท่า กดการ์ดท่าเพื่อเริ่ม", "No motions yet. Tap a motion card to start")}</span>}
      {seq.map((s, i) => {
        const p = poseOf(s.pose), name = p ? t(p.th, p.en) : t("ท่าที่ทำเอง", "Your own"), [a, z] = stepRange(doc, s.id)!, on = sel === s.id, face = faceAt(doc.faces, a + 0.01, doc.dur), f = FACES.find((x) => x.key === face)!;
        return (
          <div key={s.id} role="listitem" {...rowProps(i)} className={`flex shrink-0 items-center rounded-lg border bg-[var(--ui-panel)] data-[drag-over=true]:border-[var(--ui-accent)] ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]" : now === s.id ? "border-[var(--ui-accent)]" : "border-[var(--ui-border)]"}`}>
            <button type="button" {...(canEdit ? holdProps(i) : {})} aria-pressed={on} onClick={() => { onSel(on ? null : s.id); if (!on) clock.seek(a); }} title={t("แตะเพื่อเลือก · กดค้างแล้วลากเพื่อสลับลำดับ", "Tap to select. Hold and drag to reorder")} className="flex h-10 items-center gap-1.5 pl-1 pr-2 text-left text-[12px] text-[var(--ui-text)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {shots?.poses[s.pose] ? <img src={shots.poses[s.pose]} alt="" draggable={false} className="h-9 w-7 object-contain" /> : <Icon name="run" />}
              <span><b className="block whitespace-nowrap">{i + 1}. {name}</b><span className="block whitespace-nowrap text-[11px] text-[var(--ui-text-3)]">{(z - a).toFixed(1)} {t("วิ", "s")}{face !== "normal" ? ` · ${t(f.th, f.en)}` : ""}</span></span>
            </button>
            {on && canEdit && <button type="button" className="grid h-10 w-9 place-items-center border-l border-[var(--ui-border-soft)] text-[var(--ui-text-2)] hover:text-red-600" onClick={() => onRemove(s.id)} aria-label={t(`ลบท่า ${name}`, `Remove ${name}`)}><Icon name="x" /></button>}
          </div>);
      })}
    </div>
  );
}
