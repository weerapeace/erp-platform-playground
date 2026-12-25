"use client";
/** แผงขวาของสตูดิโอขยับรูปวาด: ท่า/สีหน้า/กระดูก · ตั้งค่าชั้น · ตรวจชั้น */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import { PRESETS, faceAt, scaleDur, type PresetKey } from "@/lib/puppet2d/anim";
import type { Check } from "@/lib/puppet2d/check";
import { newId } from "@/lib/puppet2d/images";
import { flipArm, removeBone } from "@/lib/puppet2d/rig";
import { DUR_MAX, DUR_MIN, FACES, type Bone, type FaceKey, type LayerRole, type PuppetDoc, type PuppetLayer } from "@/lib/puppet2d/types";
import { useClockTime, type Clock } from "./clock";
import { btnLine, card, chip, field, lab } from "./ui";

type Change = (n: PuppetDoc | ((d: PuppetDoc) => PuppetDoc)) => void;
const H = ({ children }: { children: React.ReactNode }) => <h3 className="mb-2 text-[13px] font-semibold text-[var(--ui-text)]">{children}</h3>;

export function MovePanel({ doc, clock, canEdit, showBones, onShowBones, selBone, onSelBone, onPreset, onFace, onChange }: {
  doc: PuppetDoc; clock: Clock; canEdit: boolean; showBones: boolean; onShowBones: (v: boolean) => void; selBone: string | null; onSelBone: (id: string | null) => void;
  onPreset: (k: PresetKey) => void; onFace: (f: FaceKey) => void; onChange: Change;
}) {
  const t = useT(), toast = useToast();
  const b = doc.bones.find((x) => x.id === selBone);
  const setBone = (p: Partial<Bone>) => onChange((d) => ({ ...d, bones: d.bones.map((x) => (x.id === selBone ? { ...x, ...p } : x)) }));
  const addBone = () => {
    const par = b ?? doc.bones.find((x) => x.id === "body") ?? doc.bones[0]; const id = newId("b");
    const x = par ? par.tx : doc.w / 2, y = par ? par.ty : doc.h / 2;
    onChange((d) => ({ ...d, bones: [...d.bones, { id, name: "กระดูกใหม่", name_en: "New bone", parent: par?.id ?? null, kind: "joint", x, y, tx: Math.round(x + d.w * 0.12), ty: Math.round(y + d.h * 0.04) }] }));
    onSelBone(id); toast.info(t("เพิ่มแล้ว กด \"จัดกระดูก\" แล้วลากจุดให้ตรงรูป จากนั้นผูกชั้นในแท็บตั้งค่าชั้น", "Added. Use \"Place bones\" to position it, then link layers in Layer setup."));
  };
  return (
    <div className="space-y-5">
      <section><H>{t("ท่าสำเร็จรูป", "Ready-made motions")}</H>
        <div className="grid grid-cols-3 gap-2">{PRESETS.map((p) => <button key={p.key} type="button" disabled={!canEdit} onClick={() => onPreset(p.key)} className={`${card} flex flex-col items-center gap-1 px-1 py-2.5 text-[12px] text-[var(--ui-text)] hover:bg-[var(--ui-hover)] disabled:opacity-40`}><Icon name={p.icon} size={22} />{t(p.th, p.en)}</button>)}</div>
        <p className="mt-1.5 text-[12px] text-[var(--ui-text-3)]">{t("เลือกแล้วแทนจังหวะเดิม กดย้อนกลับได้", "Replaces the current keys. You can undo.")}</p>
      </section>
      <section><H>{t("สีหน้า ณ เวลานี้", "Face at this moment")}</H><FaceButtons doc={doc} clock={clock} canEdit={canEdit} onFace={onFace} /></section>
      <section className="space-y-3">
        <RangeInput label={t("ความเร็ว", "Speed")} min={0.5} max={2} step={0.1} unit="x" value={doc.speed} defaultValue={1} disabled={!canEdit} onChange={(v) => { clock.speed = v; }} onCommit={(v) => onChange((d) => (d.speed === v ? d : { ...d, speed: v }))} />
        <RangeInput label={t("ความยาว 1 รอบ (วินาที)", "Loop length (seconds)")} min={DUR_MIN} max={DUR_MAX} step={0.5} value={doc.dur} disabled={!canEdit} onChange={() => {}} onCommit={(v) => onChange((d) => (d.dur === v ? d : scaleDur(d, v)))} />
      </section>
      <section className="flex flex-col gap-3">
        <ToggleSwitch on={showBones} onChange={onShowBones} label={t("เห็นกระดูก", "Show bones")} />
        <ToggleSwitch on={doc.autoSway} disabled={!canEdit} onChange={(v) => onChange((d) => ({ ...d, autoSway: v }))} label={t("ผม/กระโปรงพลิ้วเอง", "Hair and skirt sway")} />
        <ToggleSwitch on={doc.autoBlink} disabled={!canEdit} onChange={(v) => onChange((d) => ({ ...d, autoBlink: v }))} label={t("กะพริบตาเอง", "Automatic blinking")} />
      </section>
      <section><H>{t("กระดูก", "Bones")}</H>
        <div className="flex flex-wrap gap-1.5">{doc.bones.map((x) => <button key={x.id} type="button" className={chip(selBone === x.id)} aria-pressed={selBone === x.id} onClick={() => onSelBone(selBone === x.id ? null : x.id)}>{t(x.name, x.name_en || x.name)}</button>)}</div>
        {canEdit && <div className="mt-2 flex flex-wrap gap-2"><button type="button" className={btnLine} onClick={addBone}><Icon name="plus" /> {t("เพิ่มกระดูก", "Add bone")}</button><button type="button" className={btnLine} onClick={() => onChange((d) => ({ ...d, bones: flipArm(d.bones) }))}>{t("สลับข้างแขน", "Swap arm side")}</button></div>}
        {b && canEdit && (
          <div className={`${card} mt-3 space-y-2 p-3`}>
            <div className="grid grid-cols-2 gap-2">
              <label className={lab}>{t("ชื่อไทย", "Thai name")}<input key={`${b.id}t${b.name}`} className={`${field} mt-1`} defaultValue={b.name} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== b.name) setBone({ name: v }); }} /></label>
              <label className={lab}>{t("ชื่ออังกฤษ", "English name")}<input key={`${b.id}e${b.name_en}`} className={`${field} mt-1`} defaultValue={b.name_en} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v !== b.name_en) setBone({ name_en: v }); }} /></label>
            </div>
            <ToggleSwitch size="sm" on={b.kind === "sway"} onChange={(v) => setBone({ kind: v ? "sway" : "joint", ...(v ? { amp: b.amp ?? 3 } : {}) })} label={t("พลิ้วตามเอง (ผม ผ้า หาง)", "Sways by itself (hair, cloth, tail)")} />
            {b.kind === "sway" && <RangeInput label={t("พลิ้วแรงแค่ไหน", "Sway strength")} min={0} max={12} step={0.5} value={b.amp ?? 3} onChange={() => {}} onCommit={(v) => { if (v !== (b.amp ?? 3)) setBone({ amp: v }); }} />}
            <button type="button" className={btnLine} disabled={doc.bones.length < 2} onClick={() => { onChange((d) => removeBone(d, b.id)); onSelBone(null); toast.info(t("ลบกระดูกแล้ว กดย้อนกลับ (Ctrl+Z) ได้", "Bone deleted. Press Ctrl+Z to undo.")); }}><Icon name="trash" /> {t("ลบกระดูกนี้และข้อที่ต่ออยู่", "Delete this bone and its children")}</button>
          </div>
        )}
      </section>
    </div>
  );
}
function FaceButtons({ doc, clock, canEdit, onFace }: { doc: PuppetDoc; clock: Clock; canEdit: boolean; onFace: (f: FaceKey) => void }) {
  const t = useT(), cur = faceAt(doc.faces, useClockTime(clock), doc.dur);
  return <div className="grid grid-cols-2 gap-2">{FACES.map((f) => <button key={f.key} type="button" disabled={!canEdit} aria-pressed={cur === f.key} className={chip(cur === f.key)} onClick={() => onFace(f.key)}>{t(f.th, f.en)}</button>)}</div>;
}

export function LayerPanel({ doc, ids, canEdit, onPatch }: { doc: PuppetDoc; ids: string[]; canEdit: boolean; onPatch: (ids: string[], p: Partial<PuppetLayer>) => void }) {
  const t = useT(), ls = doc.layers.filter((l) => ids.includes(l.id));
  if (!ls.length) return <p className="py-6 text-center text-[13px] text-[var(--ui-text-3)]">{t("เลือกชั้นภาพก่อน เลือกหลายชั้นพร้อมกันได้", "Select one or more layers first")}</p>;
  const role = ls.every((l) => l.role === ls[0].role) ? ls[0].role : "", face = ls.every((l) => (l.face ?? "") === (ls[0].face ?? "")) ? ls[0].face ?? "" : "mix";
  const all = (id: string) => ls.every((l) => l.bones.includes(id)), some = (id: string) => ls.some((l) => l.bones.includes(id));
  const common = doc.bones.map((b) => b.id).filter(all);
  return (
    <div className="space-y-4 text-[13px] text-[var(--ui-text)]">
      <div className="font-semibold">{ls.length === 1 ? ls[0].name : t(`เลือกอยู่ ${ls.length} ชั้น`, `${ls.length} layers selected`)}</div>
      <fieldset disabled={!canEdit}><legend className="mb-1 text-[13px] font-semibold">{t("ขยับตามกระดูก", "Follows these bones")}</legend>
        <p className="mb-1 text-[12px] text-[var(--ui-text-3)]">{t("ติ๊กตัวเดียว = ตามทั้งชิ้น · หลายตัว = งอตามข้อต่อ", "One = moves as a solid piece. Several = bends at the joints.")}</p>
        <div className="grid grid-cols-2 gap-x-2">{doc.bones.map((b) => <label key={b.id} className="flex min-h-9 cursor-pointer items-center gap-2"><input type="checkbox" checked={all(b.id)} ref={(el) => { if (el) el.indeterminate = some(b.id) && !all(b.id); }} onChange={(e) => onPatch(ls.map((l) => l.id), { bones: e.target.checked ? [...common, b.id] : common.filter((x) => x !== b.id) })} />{t(b.name, b.name_en || b.name)}</label>)}</div>
      </fieldset>
      <label className="block font-semibold">{t("ชั้นนี้คือ", "This layer is")}
        <select className={`${field} mt-1 font-normal`} disabled={!canEdit} value={role} onChange={(e) => { const r = e.target.value as LayerRole; onPatch(ls.map((l) => l.id), { role: r, ...(r !== "none" && !common.length ? { bones: ["head"].filter((x) => doc.bones.some((b) => b.id === x)) } : {}) }); }}>
          {role === "" && <option value="">{t("หลายแบบ", "Mixed")}</option>}<option value="none">{t("ส่วนอื่น", "Something else")}</option><option value="eye">{t("ตา (กะพริบ ยิ้มได้)", "Eyes (blink, smile)")}</option><option value="mouth">{t("ปาก (อ้าได้)", "Mouth (opens)")}</option></select></label>
      <label className="block font-semibold">{t("โชว์ตอนไหน", "Show when")}
        <select className={`${field} mt-1 font-normal`} disabled={!canEdit} value={face} onChange={(e) => onPatch(ls.map((l) => l.id), { face: (e.target.value || null) as FaceKey | null })}>
          {face === "mix" && <option value="mix">{t("หลายแบบ", "Mixed")}</option>}<option value="">{t("ตลอดเวลา", "Always")}</option>{FACES.map((f) => <option key={f.key} value={f.key}>{t(`เฉพาะตอน${f.th}`, `Only: ${f.en}`)}</option>)}</select>
        <span className="mt-1 block text-[12px] font-normal text-[var(--ui-text-3)]">{t("มีตายิ้มหรือปากอ้าที่วาดแยกไว้ ให้ตั้งเป็น \"เฉพาะตอน…\" ระบบจะสลับให้แทนการบีบภาพ", "If you drew separate smiling eyes or an open mouth, set them to \"Only\" and they will be swapped in.")}</span></label>
    </div>
  );
}

export function CheckPanel({ checks, canEdit, onFix, onHover }: { checks: Check[]; canEdit: boolean; onFix: (c: Check) => void; onHover: (id: string | null) => void }) {
  const t = useT();
  const FIX: Record<string, [string, string]> = { "cut-arm": ["เปิดกรรไกร", "Open scissors"], "mark-eye": ["ตัดตาด้วยกรรไกร", "Cut out the eyes"], "mark-mouth": ["ตัดปากด้วยกรรไกร", "Cut out the mouth"], "bind-hair": ["เลือกชั้นผม", "Pick hair layers"] };
  return (
    <ul className="space-y-2">{checks.map((c) => (
      <li key={c.key} className={`${card} p-3 text-[13px] text-[var(--ui-text)]`} onMouseEnter={() => onHover(c.layerId ?? null)} onMouseLeave={() => onHover(null)}>
        <div className="flex items-start gap-2"><Icon name={c.level === "ok" ? "circle-check" : "alert-triangle"} size={18} className={c.level === "ok" ? "text-emerald-600" : c.level === "bad" ? "text-red-600" : "text-amber-600"} /><b>{t(c.th, c.en)}</b></div>
        {c.hintTh && <p className="mt-1 pl-[26px] text-[12px] text-[var(--ui-text-2)]">{t(c.hintTh, c.hintEn ?? c.hintTh)}</p>}
        {c.fix && canEdit && <button type="button" className={`${btnLine} ml-[26px] mt-2`} onClick={() => onFix(c)}>{t(...FIX[c.fix])}</button>}
      </li>))}</ul>
  );
}
