"use client";

/**
 * ✋ ป๊อปเลือกเหตุผลติ๊กมือ (รอบ 6 · 2026-11-19) — กด "ติ๊กมือ" ที่สินค้า → เลือกเหตุผลแบบปุ่มใหญ่ (แทนช่องเลือกเดิม)
 *   2026-12-16: ปุ่มไอคอนใหญ่ (คอม 3 ช่อง · มือถือ 2 ช่อง) + กดเลข 1-5 บนคีย์บอร์ด — ของกลางในสถานี big-choice.tsx
 *   จำเหตุผลล่าสุดในเครื่องนี้ไว้ปุ่มแรก ไฮไลต์ฟ้า · "อื่น ๆ" = พิมพ์เอง · ใช้ ERPModal กลาง (ระหว่างเปิด เครื่องสแกนไม่ยิงใส่สถานี)
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { MANUAL_REASONS, manualReasonLabel } from "@/lib/packing";
import { useT, useLang } from "@/components/i18n";
import { BigChoiceGrid, type BigChoice } from "./big-choice";

const LAST = "erp.packing.manual.last";
const OTHER = "อื่น ๆ";
/** ไอคอนจากคลังไอคอนกลาง (lib/icon-registry) ต่อเหตุผล */
const REASON_ICON: Record<string, string> = { "ไม่มีสติกเกอร์บาร์โค้ด": "tag", "สติกเกอร์อ่านไม่ออก": "warning", "เครื่องยิงเสีย": "tool", "สินค้าจับคู่ไม่ได้": "search", [OTHER]: "edit" };
const readLast = (): string | null => { try { return localStorage.getItem(LAST); } catch { return null; } };

export function ManualTickModal({ itemLabel, onPick, onClose }: { itemLabel: string; onPick: (reason: string) => void; onClose: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const [last] = useState(readLast);
  const [other, setOther] = useState<string | null>(null);
  const pick = (reason: string) => {
    try { localStorage.setItem(LAST, reason); } catch { /* โหมดส่วนตัว */ }
    onPick(reason);
  };
  const lastValid = last && last !== OTHER && MANUAL_REASONS.includes(last) ? last : null;
  // "ใช้ล่าสุด" ขึ้นปุ่มแรก ไฮไลต์ฟ้า · ที่เหลือตามลำดับเดิม
  const order = lastValid ? [lastValid, ...MANUAL_REASONS.filter((r) => r !== lastValid)] : MANUAL_REASONS;
  const options: BigChoice[] = order.map((r) => ({
    key: r,
    icon: REASON_ICON[r] ?? "help",
    label: r === OTHER ? t("อื่น ๆ (พิมพ์เอง)", "Other (type it)") : manualReasonLabel(r, lang),
    highlight: r === lastValid,
    badge: r === lastValid ? t("ล่าสุด", "Last") : undefined,
  }));
  return (
    <ERPModal open onClose={onClose} title={t("ติ๊กมือ (ไม่ยิงบาร์โค้ด)", "Tick by hand (no barcode scan)")} description={itemLabel} size="md"
      footer={<div className="flex items-center justify-between gap-2"><span className="hidden text-xs text-slate-500 sm:inline">{other === null ? t("กดเลข 1-5 บนคีย์บอร์ดเลือกได้เลย", "Press 1-5 on the keyboard to choose") : ""}</span><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button></div>}>
      {other === null ? (
        <BigChoiceGrid options={options} onPick={(r) => (r === OTHER ? setOther("") : pick(r))} />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); const txt = other.trim(); pick(txt ? `${OTHER}: ${txt.slice(0, 80)}` : OTHER); }} className="grid gap-2">
          <p className="text-sm text-slate-600">{t("ทำไมไม่ยิงบาร์โค้ด?", "Why no barcode scan?")}</p>
          <input value={other} onChange={(e) => setOther(e.target.value)} autoFocus maxLength={80} placeholder={t("เช่น สติกเกอร์หลุด", "e.g. sticker came off")} className="rounded-lg border border-slate-300 px-3 py-2" />
          <div className="flex justify-between gap-2">
            <button type="button" onClick={() => setOther(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("กลับ", "Back")}</button>
            <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{t("ติ๊ก", "Tick")}</button>
          </div>
        </form>
      )}
    </ERPModal>
  );
}
