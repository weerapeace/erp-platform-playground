"use client";

/**
 * ป๊อป "แก้ขนาดชั้น" จากการ์ดช่องเก็บหน้านับสต๊อก (เจ้าของเลือก 2026-12-18 · ข้อเสนอ 3)
 *   ชั้นจริงมีระดับ/ช่องไม่ตรงผัง (ผัง 3×7 แต่จริง 4×9) → เพิ่ม/ลดตรงนี้ บันทึกลงผังคลัง 3D ตัวเดียวกัน (POST /api/inventory/layout set_size)
 *   ลดได้เฉพาะช่องที่ไม่มีของ (API เช็ก) · ช่องใหม่นับเข้ารอบเดิมได้ทันที (ช่องของรอบคิดจากผังสด) · ย้อนได้ในแจ้งผล
 *   เฉพาะคนที่มีสิทธิ์แก้ผัง (stock.layout_edit) · ของกลางที่ใช้: ERPModal · toast.undo · loadWarehouseLayout
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { LIMITS, type WhHolder } from "@/lib/warehouse-layout";

async function saveSize(holder: Pick<WhHolder, "id" | "kind">, levels: number, bins: number): Promise<{ prev: { levels: number; bins: number } }> {
  const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set_size", kind: holder.kind, id: holder.id, levels, bins }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่ได้ ลองใหม่อีกครั้ง");
  return { prev: j.prev };
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const b = "grid h-10 w-10 place-items-center rounded-lg border border-slate-300 bg-white text-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-700">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className={b} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${label} −`}>−</button>
        <span className="w-10 text-center text-lg font-semibold tabular-nums">{value}</span>
        <button type="button" className={b} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${label} +`}>+</button>
      </div>
    </div>
  );
}

export function HolderSizeModal({ holder, onClose, onSaved }: {
  holder: WhHolder; onClose: () => void;
  /** บันทึก/ย้อนแล้ว → ให้การ์ดโหลดผังใหม่ */
  onSaved: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [lv, setLv] = useState(holder.levels), [bn, setBn] = useState(holder.bins);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setLv(holder.levels); setBn(holder.bins); setErr(null); }, [holder.id, holder.levels, holder.bins]);
  const dirty = lv !== holder.levels || bn !== holder.bins;
  const L = Math.max(lv, holder.levels), B = Math.max(bn, holder.bins);
  const diff = lv * bn - holder.levels * holder.bins;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const { prev } = await saveSize(holder, lv, bn);
      onSaved(); onClose();
      toast.undo(t(`${holder.code} เป็น ${lv} ระดับ × ${bn} ช่องแล้ว`, `${holder.code} is now ${lv} levels × ${bn} slots`), async () => {
        try { await saveSize(holder, prev.levels, prev.bins); onSaved(); toast.success(t("ย้อนขนาดเดิมแล้ว", "Size restored")); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่ได้", "Couldn't undo")); }
      });
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่ได้", "Couldn't save")); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} hasUnsavedChanges={dirty} size="sm" title={t(`แก้ขนาด ${holder.code}`, `Resize ${holder.code}`)}
      footer={
        <div className="flex w-full gap-2">
          <button type="button" onClick={onClose} className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white text-sm text-slate-700">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={!dirty || busy} onClick={() => void save()} className="min-h-[44px] flex-[2] rounded-lg bg-blue-600 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? t("กำลังบันทึก…", "Saving…") : t(`บันทึก → ${lv} × ${bn} = ${lv * bn} ช่อง`, `Save → ${lv} × ${bn} = ${lv * bn} slots`)}
          </button>
        </div>
      }>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">{t(`ในผังตอนนี้ ${holder.levels} ระดับ × ${holder.bins} ช่อง — ปรับให้ตรงกับชั้นจริง`, `The layout has ${holder.levels} levels × ${holder.bins} slots — match the real shelf`)}</p>
        <Stepper label={t("จำนวนระดับ", "Levels")} value={lv} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onChange={setLv} />
        <Stepper label={t("ช่องต่อระดับ", "Slots per level")} value={bn} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onChange={setBn} />
        {/* รูปย่อ: เทา = ช่องเดิม · ฟ้า = ช่องใหม่ · แดงจาง = ช่องที่จะหาย */}
        <div className="rounded-lg bg-slate-50 p-2" aria-hidden>
          <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${B}, minmax(0, 1fr))` }}>
            {Array.from({ length: L }, (_, i) => L - i).flatMap((l) => Array.from({ length: B }, (_, j) => {
              const b = j + 1, was = l <= holder.levels && b <= holder.bins, will = l <= lv && b <= bn;
              return <span key={`${l}-${b}`} className={`h-3 rounded-sm ${will && was ? "bg-slate-300" : will ? "bg-blue-400" : "bg-red-200"}`} />;
            }))}
          </div>
        </div>
        <p className="text-xs text-slate-500">
          {diff > 0 ? t(`ช่องใหม่ +${diff} (สีฟ้า) นับเข้ารอบนี้ได้เลย`, `+${diff} new slots (blue) can be counted in this round`)
            : diff < 0 ? t(`ช่องจะหาย ${-diff} (สีแดง) — ลดได้เฉพาะช่องที่ไม่มีของ`, `${-diff} slots removed (red) — only empty slots can be removed`)
            : t("จำนวนช่องเท่าเดิม", "Same number of slots")}
          {" · "}{t("บันทึกลงผังคลัง 3D · ย้อนได้จากแจ้งผล · ป้ายช่องพิมพ์ใหม่ได้ที่ผัง", "Saved to the 3D layout · undo from the notice · reprint slot labels from the layout")}
        </p>
        {err && <p className="flex items-start gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"><Icon name="alert-triangle" />{err}</p>}
      </div>
    </ERPModal>
  );
}
