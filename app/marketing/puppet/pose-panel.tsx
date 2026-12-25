"use client";
/** แผง "ท่า": การ์ดท่า (กด = ต่อท้ายชุด) · การ์ดสีหน้า (ใช้กับท่าที่เลือก) · ความเร็ว — ภาพบนการ์ด = ตัวละครของงานนี้เอง */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { faceAt, scaleDur } from "@/lib/puppet2d/anim";
import { missingFor } from "@/lib/puppet2d/check";
import type { Srcs } from "@/lib/puppet2d/images";
import { POSES, poseOf, stepRange, seqOf, type PoseKey } from "@/lib/puppet2d/poses";
import { DUR_MAX, DUR_MIN, FACES, type FaceKey, type LayerRole, type PuppetDoc } from "@/lib/puppet2d/types";
import { useClockTime, type Clock } from "./clock";
import { btnLine, card, field, lab } from "./ui";

type Change = (n: PuppetDoc | ((d: PuppetDoc) => PuppetDoc)) => void;
export type Shots = { poses: Record<string, string>; faces: Record<string, string> };
export const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-[13px] font-semibold text-[var(--ui-text)]">{children}</h3>;

/** วาดภาพการ์ดใหม่หลังชั้น/กระดูกหยุดเปลี่ยน (ไม่วาดทุกครั้งที่ขยับ) */
export function useShots(doc: PuppetDoc, srcs: Srcs): Shots | null {
  const [s, set] = useState<Shots | null>(null);
  useEffect(() => { let off = false; const h = setTimeout(() => { void import("@/lib/puppet2d/export").then((m) => { if (!off) set(m.cardShots(doc, srcs)); }).catch(() => {}); }, 500); return () => { off = true; clearTimeout(h); }; },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.layers, doc.bones, doc.eyes, srcs]);
  return s;
}
const Pic = ({ src, tall }: { src?: string; tall?: boolean }) => (src
  // eslint-disable-next-line @next/next/no-img-element
  ? <img src={src} alt="" draggable={false} className={`w-full object-contain ${tall ? "h-24" : "h-16"}`} /> : <span className={`block w-full animate-pulse rounded bg-[var(--ui-raised)] ${tall ? "h-24" : "h-16"}`} />);

export function PosePanel({ doc, clock, canEdit, shots, selStep, atMoment, onPose, onFace, onOwnFace, onChange }: {
  doc: PuppetDoc; clock: Clock; canEdit: boolean; shots: Shots | null; selStep: string | null; /** เลือกแถวสีหน้าบนไทม์ไลน์อยู่ = ใส่ ณ วินาทีนั้น */ atMoment: boolean;
  onPose: (k: PoseKey) => void; onFace: (f: FaceKey) => void; onOwnFace: (f: FaceKey, role: LayerRole) => void; onChange: Change;
}) {
  const t = useT(), [own, setOwn] = useState<{ face: FaceKey; role: LayerRole } | null>(null);
  const seq = seqOf(doc), i = seq.findIndex((s) => s.id === selStep), step = i >= 0 && stepRange(doc, selStep) ? seq[i] : null, name = step ? t(poseOf(step.pose)?.th ?? "ท่าที่ทำเอง", poseOf(step.pose)?.en ?? "Your own") : "";
  return (
    <div className="space-y-5">
      <section><H>{t("กดท่าเพื่อต่อท้ายชุด", "Tap a motion to add it")}</H>
        <div className="grid grid-cols-3 gap-2">{POSES.map((p) => { const miss = missingFor(doc, p.needs); return (
          <button key={p.key} type="button" disabled={!canEdit} onClick={() => onPose(p.key)} title={miss.length ? t(`ท่านี้จะสวยเมื่อแยก: ${miss.map((m) => m.th).join(", ")}`, `Looks best once these are separate: ${miss.map((m) => m.en).join(", ")}`) : undefined}
            className={`${card} relative overflow-hidden p-1 text-[12px] text-[var(--ui-text)] hover:border-[var(--ui-accent)] disabled:opacity-40`}>
            <Pic tall src={shots?.poses[p.key]} /><span className="block truncate py-1">{t(p.th, p.en)}</span>
            {miss.length > 0 && <span className="absolute right-1 top-1 text-amber-600" aria-label={t("ยังแยกชิ้นไม่ครบ", "Some parts aren't separate yet")}><Icon name="alert-triangle" size={16} /></span>}
          </button>); })}</div>
      </section>
      <section><H>{atMoment ? t("สีหน้า ณ วินาทีนี้", "Face at this moment") : step ? t(`สีหน้าตอน ${i + 1}. ${name}`, `Face during ${i + 1}. ${name}`) : t("สีหน้าทั้งรอบ", "Face for the whole loop")}</H>
        <FaceCards doc={doc} clock={clock} canEdit={canEdit} shots={shots} onFace={onFace} />
        {canEdit && (own ? (
          <div className={`${card} mt-2 space-y-2 p-3`}>
            <div className="grid grid-cols-2 gap-2">
              <label className={lab}>{t("ใช้กับหน้า", "For face")}<select className={`${field} mt-1`} value={own.face} onChange={(e) => setOwn({ ...own, face: e.target.value as FaceKey })}>{FACES.filter((f) => f.key !== "normal").map((f) => <option key={f.key} value={f.key}>{t(f.th, f.en)}</option>)}</select></label>
              <label className={lab}>{t("ภาพนี้คือ", "This picture is")}<select className={`${field} mt-1`} value={own.role} onChange={(e) => setOwn({ ...own, role: e.target.value as LayerRole })}><option value="eye">{t("ตาสองข้าง", "Both eyes")}</option><option value="mouth">{t("ปาก", "Mouth")}</option><option value="brow">{t("คิ้ว", "Eyebrows")}</option></select></label>
            </div>
            <div className="flex justify-end gap-2"><button type="button" className={btnLine} onClick={() => setOwn(null)}>{t("ยกเลิก", "Cancel")}</button><button type="button" className={btnLine} onClick={() => { onOwnFace(own.face, own.role); setOwn(null); }}><Icon name="photo" /> {t("เลือกภาพ", "Choose picture")}</button></div>
          </div>
        ) : <button type="button" className={`${btnLine} mt-2`} onClick={() => setOwn({ face: "smile", role: "eye" })}><Icon name="brush" /> {t("ใช้ตาหรือปากที่วาดเอง", "Use your own eyes or mouth")}</button>)}
      </section>
      <section className="space-y-3">
        <RangeInput label={t("ความเร็ว", "Speed")} min={0.5} max={2} step={0.1} unit="x" value={doc.speed} defaultValue={1} disabled={!canEdit} onChange={(v) => { clock.speed = v; }} onCommit={(v) => onChange((d) => (d.speed === v ? d : { ...d, speed: v }))} />
        {!doc.voice && <RangeInput label={t("ความยาว 1 รอบ (วินาที)", "Loop length (seconds)")} min={DUR_MIN} max={DUR_MAX} step={0.5} value={doc.dur} disabled={!canEdit} onChange={() => {}} onCommit={(v) => onChange((d) => (d.dur === v ? d : scaleDur(d, v)))} />}
        <ToggleSwitch on={doc.autoSway} disabled={!canEdit} onChange={(v) => onChange((d) => ({ ...d, autoSway: v }))} label={t("ผม/กระโปรงพลิ้วเอง", "Hair and skirt sway")} />
        <ToggleSwitch on={doc.autoBlink} disabled={!canEdit} onChange={(v) => onChange((d) => ({ ...d, autoBlink: v }))} label={t("กะพริบตาเอง", "Automatic blinking")} />
      </section>
    </div>
  );
}
function FaceCards({ doc, clock, canEdit, shots, onFace }: { doc: PuppetDoc; clock: Clock; canEdit: boolean; shots: Shots | null; onFace: (f: FaceKey) => void }) {
  const t = useT(), cur = faceAt(doc.faces, useClockTime(clock), doc.dur);
  return <div className="grid grid-cols-3 gap-2">{FACES.map((f) => <button key={f.key} type="button" disabled={!canEdit} aria-pressed={cur === f.key} onClick={() => onFace(f.key)} className={`overflow-hidden rounded-xl border bg-[var(--ui-panel)] p-1 text-[12px] text-[var(--ui-text)] disabled:opacity-40 ${cur === f.key ? "border-[var(--ui-accent)] font-semibold ring-1 ring-[var(--ui-accent)]" : "border-[var(--ui-border-soft)] hover:border-[var(--ui-accent)]"}`}><Pic src={shots?.faces[f.key]} /><span className="block truncate pt-1">{t(f.th, f.en)}</span></button>)}</div>;
}
