"use client";
/** ส่งออกฟอนต์ — TTF (ใช้ทั่วไป · Windows/Mac/มือถือ) หรือ OTF · เลือกเฉพาะตัวที่อนุมัติ หรือทุกตัวที่มีเส้น */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { exportFont } from "@/lib/font-creator/client";
import type { FontGlyph, FontProject } from "@/lib/font-creator/types";

export function ExportModal({ open, onClose, project, glyphs }: { open: boolean; onClose: () => void; project: FontProject; glyphs: FontGlyph[] }) {
  const toast = useToast();
  const [fmt, setFmt] = useState<"ttf" | "otf">("ttf");
  const [approvedOnly, setApprovedOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const approved = glyphs.filter((g) => g.status === 3 && g.path).length;
  const drawn = glyphs.filter((g) => g.status > 0 && g.path).length;
  const n = approvedOnly ? approved : drawn;
  const run = async () => {
    setBusy(true);
    try {
      const r = await exportFont(project, glyphs, fmt, approvedOnly);
      toast.success(`ดาวน์โหลด ${r.fileName} แล้ว (${r.count} ตัว)`);
      onClose();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const opt = (on: boolean) => `flex-1 rounded-xl border p-3 text-left ${on ? "border-[#2B55C8] bg-[#EEF2FC]" : "border-[#E6E5E1] bg-white"}`;
  return (
    <ERPModal open={open} onClose={onClose} size="sm" title="ส่งออกฟอนต์" defaultExpanded={false}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-4 text-sm">ยกเลิก</button>
        <button type="button" onClick={() => void run()} disabled={busy || n === 0} className="h-10 rounded-lg bg-[#1C1C1B] px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? "กำลังสร้างไฟล์…" : `ดาวน์โหลด .${fmt}`}</button>
      </div>}>
      <div className="space-y-3 text-sm">
        <div className="flex gap-2">
          <button type="button" className={opt(fmt === "ttf")} onClick={() => setFmt("ttf")}><div className="font-semibold">TTF</div><div className="text-xs text-[#6B6B66]">ใช้ได้ทุกเครื่อง แนะนำ</div></button>
          <button type="button" className={opt(fmt === "otf")} onClick={() => setFmt("otf")}><div className="font-semibold">OTF</div><div className="text-xs text-[#6B6B66]">สำหรับโปรแกรมออกแบบ</div></button>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={approvedOnly} onChange={(e) => setApprovedOnly(e.target.checked)} />เอาเฉพาะตัวที่อนุมัติแล้ว ({approved} ตัว)</label>
        {!approvedOnly && <div className="text-xs text-[#6B6B66]">รวมตัวที่ยังเป็นร่าง — ทั้งหมด {drawn} ตัว</div>}
        {n === 0 && <div className="rounded-lg bg-[#FFF6E5] p-2 text-xs text-[#8A5A00]">ยังไม่มีตัวที่ส่งออกได้ — อนุมัติอย่างน้อย 1 ตัว หรือเอาติ๊กออกเพื่อรวมตัวร่าง</div>}
        <div className="text-xs text-[#6B6B66]">สระ/วรรณยุกต์ไทยจัดตำแหน่งอัตโนมัติ (วรรณยุกต์ลงต่ำเมื่อไม่มีสระบน · หลบหาง ป ฝ ฟ · สระล่างหลบ ฎ ฏ) — ตรงกับตัวอย่างในหน้า · ยังไม่ตัดเชิง ญ ฐ</div>
      </div>
    </ERPModal>
  );
}
