"use client";

/**
 * แก้ข้อมูลตระกูลฟอนต์ — ชื่อ · ประเภท · ใช้กับงาน · สิทธิ์ · หมายเหตุสิทธิ์ · น้ำหนักรายไฟล์
 *   บันทึก = PATCH /api/studio/fonts/family (ทุกน้ำหนักพร้อมกัน · audit) · กด "ย้อนกลับ" หลังบันทึก = คืนค่าเดิม
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPFormField, ERPInput, ERPSelect, ERPTextarea } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { FONT_LICENSES, FONT_USES, type FontLicense, type FontType, type FontUse } from "@/lib/creative-studio-type";
import { FONT_TYPE_LIST, FONT_WEIGHTS, type FontFamily } from "@/lib/font-family";
import type { FamilyPatch, FontLibraryApi } from "./use-font-library";

const chip = (on: boolean) => `h-8 rounded-full px-3 text-[13px] ${on ? "bg-slate-900 text-white" : "bg-[#F0EFEB] text-slate-700 hover:bg-slate-200"}`;

export function FontEditModal({ family, onClose, api, onRenamed }: { family: FontFamily | null; onClose: () => void; api: FontLibraryApi; onRenamed: (key: string) => void }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [type, setType] = useState<FontType | null>(null);
  const [uses, setUses] = useState<FontUse[]>([]);
  const [license, setLicense] = useState<FontLicense>("unknown");
  const [note, setNote] = useState("");
  const [weights, setWeights] = useState<{ id: string; file: string; weight: number; italic: boolean }[]>([]);

  useEffect(() => {
    if (!family) return;
    setName(family.name); setType(family.font_type); setUses(family.uses); setLicense(family.license); setNote(family.main.license_note ?? "");
    setWeights(family.weights.map((w) => ({ id: w.id, file: `${w.name}.${w.format}`, weight: w.weight, italic: w.italic })));
  }, [family]);
  if (!family) return null;

  const before: FamilyPatch = { rename: family.name, font_type: family.font_type, uses: family.uses, license: family.license, license_note: family.main.license_note ?? null,
    weights: family.weights.map((w) => ({ id: w.id, weight: w.weight, italic: w.italic })) };
  const now: FamilyPatch = { rename: name.trim(), font_type: type, uses, license, license_note: note.trim() || null, weights: weights.map(({ id, weight, italic }) => ({ id, weight, italic })) };
  const dirty = JSON.stringify(before) !== JSON.stringify(now);

  const save = async () => {
    if (!now.rename) { toast.error("กรุณาใส่ชื่อฟอนต์"); return; }
    try {
      await api.patchFamily(family.name, now);
      onRenamed(now.rename.toLowerCase());
      toast.undo("บันทึกข้อมูลฟอนต์แล้ว", async () => {
        try { await api.patchFamily(now.rename!, before); onRenamed(family.key); toast.success("คืนค่าเดิมแล้ว"); } catch (e) { toast.error((e as Error).message); }
      });
      onClose();
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <ERPModal open onClose={onClose} title={`แก้ข้อมูล · ${family.name}`} size="md" defaultExpanded={false} storageKey="vector-font-edit" hasUnsavedChanges={dirty}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm">ยกเลิก</button>
        <SaveButton onSave={save} disabled={!dirty} />
      </div>}>
      <div className="space-y-4">
        <ERPFormField label="ชื่อฟอนต์"><ERPInput value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></ERPFormField>
        <div>
          <div className="mb-1.5 text-xs text-slate-500">ประเภท</div>
          <div className="flex flex-wrap gap-1.5">{FONT_TYPE_LIST.map((t) => <button key={t.key} type="button" onClick={() => setType(t.key)} className={chip(type === t.key)}>{t.short}</button>)}</div>
        </div>
        <div>
          <div className="mb-1.5 text-xs text-slate-500">ใช้กับงาน</div>
          <div className="flex gap-1.5">{FONT_USES.map((u) => <button key={u.key} type="button" onClick={() => setUses((l) => (l.includes(u.key) ? l.filter((x) => x !== u.key) : [...l, u.key]))} className={chip(uses.includes(u.key))}>{u.th}</button>)}</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <ERPFormField label="สิทธิ์ใช้งาน">
            <ERPSelect value={license} onChange={(e) => setLicense(e.target.value as FontLicense)} options={FONT_LICENSES.map((l) => ({ value: l.key, label: l.key === "commercial" ? "ใช้เชิงพาณิชย์ได้" : l.th }))} />
          </ERPFormField>
          <ERPFormField label="หมายเหตุสิทธิ์" span={2}><ERPTextarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="เช่น ซื้อจาก f0nt.com ใบเสร็จเลขที่…" /></ERPFormField>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold text-slate-700">น้ำหนักแต่ละไฟล์</div>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            {weights.map((w) => (
              <div key={w.id} className="flex items-center gap-2 border-b border-[#F0EFEB] px-3 py-2 text-[13px] last:border-0">
                <span className="min-w-0 flex-1 truncate text-slate-600">{w.file}</span>
                <ERPSelect aria-label="น้ำหนัก" value={String(w.weight)} className="!h-8 !w-32"
                  onChange={(e) => setWeights((l) => l.map((x) => (x.id === w.id ? { ...x, weight: Number(e.target.value) } : x)))}
                  options={[...FONT_WEIGHTS.map((o) => ({ value: String(o.w), label: `${o.label} · ${o.w}` })), ...(FONT_WEIGHTS.some((o) => o.w === w.weight) ? [] : [{ value: String(w.weight), label: String(w.weight) }])]} />
                <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={w.italic} onChange={(e) => setWeights((l) => l.map((x) => (x.id === w.id ? { ...x, italic: e.target.checked } : x)))} />เอียง</label>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ERPModal>
  );
}
