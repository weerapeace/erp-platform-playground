"use client";
/** แผงขวาของสตูดิโอขยับรูปวาด: ท่า/สีหน้า/กระดูก · ตั้งค่าชั้น · ตรวจชั้น */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { RangeInput } from "@/components/range-input";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import type { Check } from "@/lib/puppet2d/check";
import type { FillWay } from "@/lib/puppet2d/fill";
import { newId } from "@/lib/puppet2d/images";
import { addFullBody, flipArm, isFullBody, removeBone } from "@/lib/puppet2d/rig";
import { FACES, type Bone, type FaceKey, type LayerRole, type PuppetDoc, type PuppetLayer } from "@/lib/puppet2d/types";
import { H } from "./pose-panel";
import { btnLine, card, chip, field, lab } from "./ui";

type Change = (n: PuppetDoc | ((d: PuppetDoc) => PuppetDoc)) => void;

export function BonePanel({ doc, canEdit, showBones, onShowBones, selBone, onSelBone, onChange }: {
  doc: PuppetDoc; canEdit: boolean; showBones: boolean; onShowBones: (v: boolean) => void; selBone: string | null; onSelBone: (id: string | null) => void; onChange: Change;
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
      <ToggleSwitch on={showBones} onChange={onShowBones} label={t("เห็นกระดูก", "Show bones")} />
      {canEdit && !isFullBody(doc.bones) && <button type="button" className={btnLine} onClick={() => onChange(addFullBody)}><Icon name="plus" /> {t("เพิ่มขาสองข้างและแขนอีกข้าง", "Add both legs and the other arm")}</button>}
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
export function LayerPanel({ doc, ids, canEdit, filling, onFill, onPatch }: { doc: PuppetDoc; ids: string[]; canEdit: boolean; /** ข้อความตอนกำลังเติมภาพ */ filling: string | null; onFill: (id: string, way: FillWay) => void; onPatch: (ids: string[], p: Partial<PuppetLayer>) => void }) {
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
          {role === "" && <option value="">{t("หลายแบบ", "Mixed")}</option>}<option value="none">{t("ส่วนอื่น", "Something else")}</option><option value="eye">{t("ตา (กะพริบ ยิ้มได้)", "Eyes (blink, smile)")}</option><option value="mouth">{t("ปาก (อ้าได้ พูดได้)", "Mouth (opens, talks)")}</option><option value="brow">{t("คิ้ว (ขมวดได้)", "Eyebrows (frown)")}</option></select></label>
      <label className="block font-semibold">{t("โชว์ตอนไหน", "Show when")}
        <select className={`${field} mt-1 font-normal`} disabled={!canEdit} value={face} onChange={(e) => onPatch(ls.map((l) => l.id), { face: (e.target.value || null) as FaceKey | null })}>
          {face === "mix" && <option value="mix">{t("หลายแบบ", "Mixed")}</option>}<option value="">{t("ตลอดเวลา", "Always")}</option>{FACES.map((f) => <option key={f.key} value={f.key}>{t(`เฉพาะตอน${f.th}`, `Only: ${f.en}`)}</option>)}</select>
        <span className="mt-1 block text-[12px] font-normal text-[var(--ui-text-3)]">{t("มีตายิ้มหรือปากอ้าที่วาดแยกไว้ ให้ตั้งเป็น \"เฉพาะตอน…\" ระบบจะสลับให้แทนการบีบภาพ", "If you drew separate smiling eyes or an open mouth, set them to \"Only\" and they will be swapped in.")}</span></label>
      {canEdit && ls.length === 1 && <div><div className="mb-1 font-semibold">{t("เติมส่วนที่ถูกชิ้นอื่นบัง", "Fill what other pieces hide")}</div>
        <div className="flex flex-wrap gap-2"><button type="button" className={btnLine} disabled={!!filling || ls[0].locked} onClick={() => onFill(ls[0].id, "fast")}><Icon name="bolt" /> {t("เติมเร็ว", "Quick fill")}</button><button type="button" className={btnLine} disabled={!!filling || ls[0].locked} onClick={() => onFill(ls[0].id, "ai")}><Icon name="wand" /> {t("เติมแบบละเอียด", "Detailed fill")}</button></div>
        {filling ? <p role="status" className="mt-1 text-[12px]">{filling}</p> : <p className="mt-1 text-[12px] text-[var(--ui-text-3)]">{t("ทำในเครื่องนี้ ไม่มีค่า AI · แบบละเอียดครั้งแรกโหลดตัวช่วย 208 MB · ลายซับซ้อนอาจต้องวาดแต่งเอง", "Runs on this computer at no AI cost. The detailed fill downloads a 208 MB helper the first time. Complex patterns may need touching up.")}</p>}</div>}
    </div>
  );
}

export function CheckPanel({ checks, canEdit, onFix, onHover }: { checks: Check[]; canEdit: boolean; onFix: (c: Check) => void; onHover: (id: string | null) => void }) {
  const t = useT();
  const FIX: Record<string, [string, string]> = { cut: ["เปิดกรรไกร", "Open scissors"], hide: ["ซ่อนชั้นนี้", "Hide this layer"], fill: ["เติมภาพให้", "Fill it in"], "full-body": ["เพิ่มขาและแขนอีกข้าง", "Add legs and the other arm"], "mark-eye": ["ตัดตาด้วยกรรไกร", "Cut out the eyes"], "mark-mouth": ["ตัดปากด้วยกรรไกร", "Cut out the mouth"], "bind-hair": ["เลือกชั้นผม", "Pick hair layers"] };
  return (
    <ul className="space-y-2">{checks.map((c) => (
      <li key={c.key} className={`${card} p-3 text-[13px] text-[var(--ui-text)]`} onMouseEnter={() => onHover(c.layerId ?? null)} onMouseLeave={() => onHover(null)}>
        <div className="flex items-start gap-2"><Icon name={c.level === "ok" ? "circle-check" : "alert-triangle"} size={18} className={c.level === "ok" ? "text-emerald-600" : c.level === "bad" ? "text-red-600" : "text-amber-600"} /><b>{t(c.th, c.en)}</b></div>
        {c.hintTh && <p className="mt-1 pl-[26px] text-[12px] text-[var(--ui-text-2)]">{t(c.hintTh, c.hintEn ?? c.hintTh)}</p>}
        {c.fix && canEdit && <button type="button" className={`${btnLine} ml-[26px] mt-2`} onClick={() => onFix(c)}>{t(...FIX[c.fix])}</button>}
      </li>))}</ul>
  );
}
