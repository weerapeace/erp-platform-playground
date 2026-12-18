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

async function saveSize(holder: Pick<WhHolder, "id" | "kind">, levels: number, bins: number, top?: boolean): Promise<{ prev: { levels: number; bins: number; top_usable?: boolean } }> {
  const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set_size", kind: holder.kind, id: holder.id, levels, bins, ...(top !== undefined ? { top_usable: top } : {}) }) });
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
  // ระดับของชั้นวางจริง (ไม่นับ "บนสุด" ที่เป็นด้านบนชั้นวาง) · บนสุด = ติ๊กแยก (เจ้าของ: ปกติต้องนับชั้นบนสุดด้วย 2026-12-18)
  const isRack = !!holder.canTop;   // ชั้นวาง / ชั้นจากคลังที่เก็บของ (ฝั่ง API เช็กซ้ำ)
  const top0 = !!holder.topLevel, base0 = holder.levels - (top0 ? 1 : 0);
  const [lv, setLv] = useState(base0), [bn, setBn] = useState(holder.bins), [top, setTop] = useState(top0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setLv(base0); setBn(holder.bins); setTop(top0); setErr(null); }, [holder.id, base0, holder.bins, top0]);
  const dirty = lv !== base0 || bn !== holder.bins || top !== top0;
  const all = (l: number, tp: boolean) => l + (tp ? 1 : 0);
  const L = Math.max(all(lv, top), holder.levels), B = Math.max(bn, holder.bins);
  const diff = all(lv, top) * bn - holder.levels * holder.bins;

  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const { prev } = await saveSize(holder, lv, bn, isRack ? top : undefined);
      onSaved(); onClose();
      toast.undo(t(`${holder.code} เป็น ${lv} ระดับ${top ? " + บนสุด" : ""} × ${bn} ช่องแล้ว`, `${holder.code} is now ${lv} levels${top ? " + top" : ""} × ${bn} slots`), async () => {
        try { await saveSize(holder, prev.levels, prev.bins, isRack ? !!prev.top_usable : undefined); onSaved(); toast.success(t("ย้อนขนาดเดิมแล้ว", "Size restored")); }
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
            {busy ? t("กำลังบันทึก…", "Saving…") : t(`บันทึก → ${all(lv, top)} × ${bn} = ${all(lv, top) * bn} ช่อง`, `Save → ${all(lv, top)} × ${bn} = ${all(lv, top) * bn} slots`)}
          </button>
        </div>
      }>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">{t(`ในผังตอนนี้ ${base0} ระดับ${top0 ? " + บนสุด" : ""} × ${holder.bins} ช่อง — ปรับให้ตรงกับชั้นจริง`, `The layout has ${base0} levels${top0 ? " + top" : ""} × ${holder.bins} slots — match the real shelf`)}</p>
        <Stepper label={t("จำนวนระดับ", "Levels")} value={lv} min={LIMITS.levels[0]} max={LIMITS.levels[1]} onChange={setLv} />
        <Stepper label={t("ช่องต่อระดับ", "Slots per level")} value={bn} min={LIMITS.bins[0]} max={LIMITS.bins[1]} onChange={setBn} />
        {isRack && (
          <label className="flex min-h-[44px] items-center justify-between gap-3 rounded-lg border border-slate-200 px-3">
            <span className="text-sm text-slate-700">{t("นับชั้นบนสุดด้วย (ด้านบนชั้นวาง)", "Also count the top (rack top)")}</span>
            <input type="checkbox" className="h-5 w-5" checked={top} onChange={(e) => setTop(e.target.checked)} />
          </label>
        )}
        {/* รูปย่อ: เทา = ช่องเดิม · ฟ้า = ช่องใหม่ · แดงจาง = ช่องที่จะหาย */}
        <div className="rounded-lg bg-slate-50 p-2" aria-hidden>
          <div className="grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${B}, minmax(0, 1fr))` }}>
            {Array.from({ length: L }, (_, i) => L - i).flatMap((l) => Array.from({ length: B }, (_, j) => {
              const b = j + 1, was = l <= holder.levels && b <= holder.bins, will = l <= all(lv, top) && b <= bn;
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
