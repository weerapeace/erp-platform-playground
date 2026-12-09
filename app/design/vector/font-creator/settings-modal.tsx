"use client";
/** ตั้งค่าฟอนต์ (สร้างใหม่ / แก้) — ชื่อ · สไตล์ (ภาษาคน + แท็ก + ภาษาอังกฤษใน prompt) · น้ำหนัก · ตัวต้นแบบ · ย้ายลงถังขยะ */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ALL_GLYPHS, STYLE_TAGS, WEIGHTS, styleSentence } from "@/lib/font-creator/glyphs";
import type { FontProject } from "@/lib/font-creator/types";

type Form = { name: string; style_desc: string; style_prompt: string; style_tags: string[]; weight: number; ref_glyph: string };
const fromProject = (p: FontProject | null): Form => ({
  name: p?.name ?? "", style_desc: p?.style_desc ?? "", style_prompt: p?.style_prompt ?? "", style_tags: p?.style_tags ?? ["head", "contrast"],
  weight: p?.weight ?? 400, ref_glyph: p?.ref_glyph ?? "ก",
});

export function SettingsModal({ open, onClose, project, onSave, onDelete, canEdit }: {
  open: boolean; onClose: () => void; project: FontProject | null;
  onSave: (f: Form) => Promise<void>; onDelete?: () => void; canEdit: boolean;
}) {
  const [f, setF] = useState<Form>(fromProject(project));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF(fromProject(project)); setErr(null); } }, [open, project]);
  const dirty = JSON.stringify(f) !== JSON.stringify(fromProject(project));
  const submit = async () => {
    if (!f.name.trim()) { setErr("ตั้งชื่อฟอนต์ก่อน"); return; }
    setBusy(true); setErr(null);
    try { await onSave(f); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const inp = "w-full rounded-lg border border-[#DCDBD6] px-3 py-2 text-sm";
  return (
    <ERPModal open={open} onClose={onClose} size="md" title={project ? "ตั้งค่าฟอนต์" : "ฟอนต์ใหม่"} hasUnsavedChanges={dirty && !busy} defaultExpanded={false}
      footer={<div className="flex w-full items-center gap-2">
        {project && onDelete && canEdit && <button type="button" onClick={onDelete} className="h-10 px-2 text-sm text-[#A32626]">ย้ายลงถังขยะ</button>}
        <span className="flex-1 text-xs text-[#A32626]">{err}</span>
        <button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-4 text-sm">ยกเลิก</button>
        <button type="button" onClick={() => void submit()} disabled={busy || !canEdit} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white disabled:opacity-50">{project ? "บันทึก" : "สร้างฟอนต์"}</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <label className="block"><span className="text-xs text-[#6B6B66]">ชื่อฟอนต์ (ชื่อนี้จะอยู่ในไฟล์ฟอนต์)</span>
          <input className={inp} value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="เช่น Siam Craft" /></label>
        <label className="block"><span className="text-xs text-[#6B6B66]">สไตล์ของฟอนต์ (ภาษาคน · ใช้คุมทุกตัวให้หน้าตาไปทางเดียวกัน)</span>
          <textarea className={`${inp} h-20`} value={f.style_desc} maxLength={400} onChange={(e) => setF({ ...f, style_desc: e.target.value })} placeholder="เช่น หรู คลาสสิก ตัวไทยมีหัว เส้นหนาบางชัด" /></label>
        <div><span className="text-xs text-[#6B6B66]">ลักษณะ (เลือกแล้วระบบเขียน prompt ภาษาอังกฤษให้)</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {STYLE_TAGS.map((t) => { const on = f.style_tags.includes(t.key); return (
              <button key={t.key} type="button" onClick={() => setF({ ...f, style_tags: on ? f.style_tags.filter((k) => k !== t.key) : [...f.style_tags, t.key] })}
                className={`rounded-full px-2.5 py-1 text-xs ${on ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A]"}`}>{t.th}</button>
            ); })}
          </div></div>
        <label className="block"><span className="text-xs text-[#6B6B66]">สไตล์ใน prompt (ภาษาอังกฤษ · ว่าง = ใช้จากลักษณะที่เลือก)</span>
          <textarea className={`${inp} h-16 font-mono text-xs`} value={f.style_prompt} maxLength={600} onChange={(e) => setF({ ...f, style_prompt: e.target.value })} placeholder={styleSentence({ style_tags: f.style_tags, weight: f.weight })} /></label>
        <div className="flex gap-3">
          <label className="block flex-1"><span className="text-xs text-[#6B6B66]">น้ำหนัก</span>
            <select className={inp} value={f.weight} onChange={(e) => setF({ ...f, weight: Number(e.target.value) })}>
              {WEIGHTS.map((w) => <option key={w.w} value={w.w}>{w.th}</option>)}
            </select></label>
          <label className="block w-32"><span className="text-xs text-[#6B6B66]">ตัวต้นแบบ</span>
            <select className={inp} value={f.ref_glyph} onChange={(e) => setF({ ...f, ref_glyph: e.target.value })}>
              {ALL_GLYPHS.map((g) => <option key={g.ch} value={g.ch}>{g.ch}</option>)}
            </select></label>
        </div>
      </div>
    </ERPModal>
  );
}
export type SettingsForm = Form;
