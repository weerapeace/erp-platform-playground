"use client";

/**
 * 🎨 Creative Studio — ⚙️ ชุดขนาดแพลตฟอร์ม (ข้อเสนอ 2 · สิทธิ์ studio.manage)
 *   เพิ่ม / แก้ชื่อ-ขนาด / เลื่อนลำดับ / เอาออก / กลับค่าเริ่มต้น → บันทึกทีเดียว (PUT /api/studio/sizes)
 *   โปรเจกต์เดิมจำขนาดของตัวเองไว้แล้ว — แก้ชุดนี้ไม่กระทบงานเก่า
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { DEFAULT_STUDIO_SIZES, VERTICAL_SAFE, cleanSizes, type SafeZone, type StudioSize } from "@/lib/creative-studio";
import { studioWrite } from "./use-studio";

type Line = { key: string; label: string; w: string; h: string; safe?: SafeZone };
const toLines = (s: StudioSize[]): Line[] => s.map((x) => ({ key: x.key, label: x.label, w: String(x.w), h: String(x.h), ...(x.safe ? { safe: x.safe } : {}) }));

export function SizesSettingsModal({ open, sizes, onClose, onSaved }: {
  open: boolean; sizes: StudioSize[]; onClose: () => void; onSaved: (s: StudioSize[]) => void;
}) {
  const toast = useToast();
  const [initial] = useState(() => JSON.stringify(toLines(sizes)));
  const [lines, setLines] = useState<Line[]>(() => toLines(sizes));
  const dirty = JSON.stringify(lines) !== initial;

  const patch = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const move = (i: number, dir: -1 | 1) => setLines((ls) => {
    const j = i + dir; if (j < 0 || j >= ls.length) return ls;
    const out = [...ls]; [out[i], out[j]] = [out[j], out[i]]; return out;
  });
  const remove = (i: number) => {
    const before = lines;
    setLines((ls) => ls.filter((_, j) => j !== i));
    toast.undo(`เอา "${before[i].label || "ขนาดนี้"}" ออกแล้ว (ยังไม่บันทึก)`, () => setLines(before));
  };

  async function save() {
    const v = cleanSizes(lines.map((l) => ({ key: l.key, label: l.label, w: Number(l.w), h: Number(l.h), safe: l.safe })));
    if (!v.ok) { toast.warning(v.error); return; }
    try {
      const res = await studioWrite<{ sizes: StudioSize[] }>("/api/studio/sizes", "PUT", { sizes: v.sizes });
      toast.success("บันทึกชุดขนาดแล้ว");
      onSaved(res.sizes);
    } catch (e) { toast.error((e as Error).message); throw e; }
  }

  return (
    <ERPModal open={open} onClose={onClose} title="ขนาดแพลตฟอร์ม" description="ชุดขนาดให้ทีมเลือกตอนสร้างโปรเจกต์ · โปรเจกต์เดิมไม่เปลี่ยนตาม"
      size="md" defaultExpanded={false} storageKey="studio-sizes" hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full items-center gap-2">
          <button type="button" onClick={() => setLines(toLines(DEFAULT_STUDIO_SIZES))} className="rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-50">กลับค่าเริ่มต้น</button>
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50">ยกเลิก</button>
          <SaveButton onSave={save} disabled={!dirty} />
        </div>
      }>
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_72px_72px_84px_auto] gap-2 px-1 text-xs text-slate-500">
          <span>ชื่อ</span><span>กว้าง (px)</span><span>สูง (px)</span><span title="แถบที่แอปบังปุ่ม/คำบรรยาย เช่น TikTok · IG story — จัดขนาดอื่นจะดันข้อความออกจากแถบนี้">เขตแอปบัง</span><span />
        </div>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_72px_72px_84px_auto] items-center gap-2">
            <ERPInput value={l.label} maxLength={60} placeholder="เช่น TikTok cover" onChange={(e) => patch(i, { label: e.target.value })} />
            <ERPInput value={l.w} inputMode="numeric" onChange={(e) => patch(i, { w: e.target.value.replace(/[^\d]/g, "") })} />
            <ERPInput value={l.h} inputMode="numeric" onChange={(e) => patch(i, { h: e.target.value.replace(/[^\d]/g, "") })} />
            <label className="flex items-center gap-1 text-[12px] text-slate-600" title="เปิด = โชว์แถบแอปบัง (บน 12% · ล่าง 20% · ข้าง) บนผืนผ้าใบ และจัดข้อความให้พ้นแถบ">
              <input type="checkbox" checked={!!l.safe} onChange={(e) => patch(i, { safe: e.target.checked ? VERTICAL_SAFE : undefined })} /> มี
            </label>
            <div className="flex items-center">
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="เลื่อนขึ้น" className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><Icon name="chevron-up" /></button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === lines.length - 1} aria-label="เลื่อนลง" className="rounded p-1 text-slate-400 hover:bg-slate-100 disabled:opacity-30"><Icon name="chevron-down" /></button>
              <button type="button" onClick={() => remove(i)} aria-label="เอาออก" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" /></button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => setLines((ls) => [...ls, { key: "", label: "", w: "1080", h: "1080" }])}
          className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
          <Icon name="plus" /> เพิ่มขนาด
        </button>
      </div>
    </ERPModal>
  );
}
