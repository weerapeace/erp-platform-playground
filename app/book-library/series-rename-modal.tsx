"use client";

/**
 * ✏️ แก้ชื่อเรื่อง — เปลี่ยนชื่อเรื่องครั้งเดียว ทุกเล่มในเรื่องเปลี่ยนตาม (ทำฝั่งเซิร์ฟเวอร์ทีเดียว)
 * - ชื่อไทย + ชื่ออังกฤษ ในป๊อปเดียว · ติ๊กได้ว่าจะเปลี่ยนชื่อเล่มที่ขึ้นต้นด้วยชื่อเดิมด้วยไหม
 * - บอกก่อนว่ากระทบกี่เล่ม · เสร็จแล้วแจ้งผลพร้อมปุ่ม "ย้อนกลับ" ทั้งรอบ · audit ทุกเล่ม
 * ของกลาง: ERPModal · SaveButton (Ctrl+S) · useToast · lib/book-series-rename
 */

import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useToast } from "@/components/toast";
import { renameBookSeries } from "@/lib/book-series-rename";
import { bookEnTitleFor, seriesEnOf, titleFollowsSeries } from "@/lib/book-series";

export type RenameBook = { id: string; title: string; title_en: string; series: string; volume: string };

export function SeriesRenameModal({ open, seriesName, books, existingSeries, onClose, onChanged }: {
  open: boolean;
  seriesName: string;
  /** ทุกเล่มของเรื่องนี้ (ไม่ใช่แค่ที่ผ่านตัวกรอง) */
  books: RenameBook[];
  /** ชื่อเรื่องอื่นที่มีอยู่ — กันตั้งชื่อซ้ำ (รวมเรื่องโดยไม่ตั้งใจ) */
  existingSeries: string[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const currentEn = useMemo(() => seriesEnOf(books.find((b) => (b.title_en ?? "").trim())?.title_en ?? ""), [books]);
  const [name, setName] = useState(seriesName);
  const [nameEn, setNameEn] = useState(currentEn);
  const [withTitles, setWithTitles] = useState(true);

  useEffect(() => {
    if (!open) return;
    setName(seriesName); setNameEn(currentEn); setWithTitles(true);
  }, [open, seriesName, currentEn]);

  const to = name.trim();
  const toEn = nameEn.trim();
  const renamed = to !== "" && to !== seriesName;
  const renamedEn = toEn !== currentEn;
  const dirty = renamed || renamedEn;
  const clash = renamed && existingSeries.some((s) => s !== seriesName && s.trim() === to);
  const titleCount = useMemo(() => books.filter((b) => titleFollowsSeries(b.title, seriesName)).length, [books, seriesName]);
  const sample = books.find((b) => titleFollowsSeries(b.title, seriesName));

  const save = async () => {
    if (!to) { toast.warning("ใส่ชื่อเรื่องก่อน"); return; }
    if (clash) { toast.warning(`มีเรื่องชื่อ "${to}" อยู่แล้ว — ตั้งชื่ออื่น`); return; }
    try {
      await renameBookSeries(
        { from: seriesName, to, toEn: renamedEn ? toEn : undefined, renameTitles: withTitles },
        { toast, onChanged },
      );
      onClose();
    } catch (e) { toast.error((e as Error).message ?? "เปลี่ยนชื่อไม่สำเร็จ"); }
  };

  const field = "h-9 w-full px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-200";
  const label = "block text-xs font-medium text-slate-600 mb-1";

  return (
    <ERPModal
      open={open} onClose={onClose} size="sm"
      title="✏️ แก้ชื่อเรื่อง"
      description={`${seriesName} — ${books.length} เล่ม`}
      hasUnsavedChanges={dirty}
      footer={
        <>
          <button onClick={onClose}
            className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">ยกเลิก</button>
          <SaveButton onSave={save} disabled={!dirty || clash} label={`เปลี่ยน ${books.length} เล่ม`} />
        </>
      }
    >
      <div className="space-y-3">
        <div>
          <label className={label}>ชื่อเรื่อง (ไทย)</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus />
          {clash && <p className="mt-1 text-[11px] text-rose-600">มีเรื่องชื่อนี้อยู่แล้ว — ตั้งชื่ออื่น</p>}
        </div>
        <div>
          <label className={label}>ชื่อเรื่อง (อังกฤษ)</label>
          <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="เช่น Demon Slayer — เว้นว่างได้" className={field} />
          {renamedEn && toEn && (
            <p className="mt-1 text-[11px] text-slate-500">ทุกเล่มจะได้ชื่ออังกฤษ &quot;{bookEnTitleFor(toEn, "1")}&quot;, &quot;{bookEnTitleFor(toEn, "2")}&quot; …</p>
          )}
          {renamedEn && !toEn && currentEn && <p className="mt-1 text-[11px] text-amber-600">จะลบชื่ออังกฤษออกจากทุกเล่ม</p>}
        </div>
        {renamed && titleCount > 0 && (
          <label className="flex items-start gap-2 text-sm text-slate-700 cursor-pointer">
            <input type="checkbox" checked={withTitles} onChange={(e) => setWithTitles(e.target.checked)} className="mt-1" />
            <span>
              เปลี่ยนชื่อเล่มด้วย ({titleCount} เล่ม)
              {sample && (
                <span className="block text-[11px] text-slate-400">
                  &quot;{sample.title}&quot; → &quot;{to + sample.title.slice(seriesName.length)}&quot;
                </span>
              )}
            </span>
          </label>
        )}
        {dirty && !clash && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            จะเปลี่ยน <b>{books.length}</b> เล่มในเรื่องนี้ · บันทึกประวัติทุกเล่ม · กด &quot;ย้อนกลับ&quot; ในแจ้งผลเพื่อคืนทั้งรอบได้
          </div>
        )}
      </div>
    </ERPModal>
  );
}
