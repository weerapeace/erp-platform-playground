"use client";
/**
 * 🔀 ป้ายการรวมในหน้าใบงาน (ข้อเสนอ 1+2 ที่เจ้าของเลือก 2026-12-11)
 * ใบที่ถูกรวม → "ใบนี้ถูกรวมเข้า DS-xxxx แล้ว" + ปุ่มเปิดใบหลัก + ย้อนการรวม (ลิงก์เก่าไม่ตาย)
 * ใบหลักที่เพิ่งรวม (≤30 วัน) → แถบเล็ก "รวม DS-yyyy เข้ามา" + ย้อนการรวม
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import { undoSheetMerge } from "./undo";

type Rec = { id: string; winner_id: string; loser_id: string; winner_code: string; loser_code: string; merged_at: string; merged_by_name: string | null; can_undo: boolean };

export function SheetMergeBanner({ sheetId, canEdit, onOpenSheet, onChanged }: {
  sheetId: string;
  canEdit: boolean;
  onOpenSheet: (id: string) => void;
  /** ย้อนแล้ว → โหลดใบนี้ใหม่ */
  onChanged?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [rec, setRec] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setRec(null);
    apiFetch(`/api/design-sheets/merge?sheet=${encodeURIComponent(sheetId)}`).then((r) => r.json())
      .then((j) => { if (alive) setRec((j.data as Rec | null) ?? null); }).catch(() => {});
    return () => { alive = false; };
  }, [sheetId]);

  if (!rec) return null;
  const isLoser = rec.loser_id === sheetId;
  if (!isLoser && !rec.can_undo) return null;

  const undo = async () => {
    setBusy(true);
    const u = await undoSheetMerge(rec.id);
    setBusy(false);
    if (!u.ok) { toast.error(u.msg || t("ย้อนไม่สำเร็จ", "Undo failed")); return; }
    toast.success(t(`แยก ${rec.loser_code} ออกจาก ${rec.winner_code} แล้ว`, `${rec.loser_code} split from ${rec.winner_code}`));
    setRec(null);
    onChanged?.();
  };
  const when = formatDate(rec.merged_at);
  const undoBtn = canEdit && rec.can_undo && (
    <button type="button" disabled={busy} onClick={() => void undo()} className="rounded-md border border-current/30 px-2 py-0.5 text-xs disabled:opacity-50">
      <Icon value="i:arrow-back-up" /> {busy ? t("กำลังย้อน…", "Undoing…") : t("ย้อนการรวม", "Undo merge")}
    </button>
  );

  return isLoser ? (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <Icon value="i:stack" />
      <span className="min-w-0 flex-1">{t(`ใบนี้ถูกรวมเข้า ${rec.winner_code} แล้ว (${when})`, `This sheet was merged into ${rec.winner_code} (${when})`)}</span>
      <button type="button" onClick={() => onOpenSheet(rec.winner_id)} className="rounded-md bg-amber-600 px-2 py-0.5 text-xs text-white">
        {t(`เปิด ${rec.winner_code}`, `Open ${rec.winner_code}`)}
      </button>
      {undoBtn}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
      <Icon value="i:stack" />
      <span className="min-w-0 flex-1">{t(`รวม ${rec.loser_code} เข้ามาในใบนี้แล้ว (${when}) · ย้อนได้ภายใน 30 วัน`, `${rec.loser_code} was merged in (${when}) · undo within 30 days`)}</span>
      {undoBtn}
    </div>
  );
}
