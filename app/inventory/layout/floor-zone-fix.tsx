"use client";

/**
 * กล่องเตือน "ชั้นวางยังไม่ตั้งโซนสต๊อก" ในป๊อปเปิดรอบนับชั้น — ตั้งโซนได้ตรงนี้เลย (เจ้าของสั่ง 2026-12-16 "เพิ่มเลย")
 *   ตัวเลือกโซน = ชุดเดียว/ป้ายเดียวกับช่อง "โซนสต็อก" ในโหมดจัดผัง (panels.tsx) · บันทึกผ่าน POST /api/inventory/layout { action: "set_zone" }
 *   เฉพาะคนที่มีสิทธิ์แก้ผัง (stock.layout_edit) · คนอื่นเห็นคำเตือนเดิม + ขอให้หัวหน้าตั้ง
 *   ตั้งแล้วย้อนได้ (toast.undo ส่งค่าเดิมกลับ) · ประวัติลง audit ที่ฝั่ง API (changes: auditDiff)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { codeRange } from "@/lib/stock-count-parts";

export type ZoneFixHolder = { id: string; kind?: "rack" | "item"; code: string; warehouse_id: string | null };
export type ZoneFixOption = { id: string; code: string; name: string | null };
type SetItem = { kind: "rack" | "item"; id: string; warehouse_id: string | null };

/** ป้ายโซนแบบเดียวกับหน้าจัดผัง: "FG · สินค้าสำเร็จรูป" */
export const zoneOptionLabel = (z: ZoneFixOption) => `${z.code.replace(/^WH-/, "")}${z.name ? ` · ${z.name}` : ""}`;

export function FloorZoneFix({ holders, zones, canEdit, onChanged }: {
  /** ที่เก็บของชั้น (ตัวที่ warehouse_id ว่าง = ยังไม่ตั้งโซน) */ holders: ZoneFixHolder[];
  zones: ZoneFixOption[]; canEdit: boolean; onChanged: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [saving, setSaving] = useState(false);
  const noZone = holders.filter((h) => !h.warehouse_id);
  if (!noZone.length) return null;
  const codes = noZone.map((h) => h.code);
  const nameOf = (id: string | null) => { const z = zones.find((x) => x.id === id); return z ? zoneOptionLabel(z) : "—"; };

  const send = async (items: SetItem[]) => {
    const res = await apiFetch("/api/inventory/layout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "set_zone", holders: items }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(j.error || t("บันทึกโซนไม่ได้", "Couldn't save the zone"));
    return (Array.isArray(j.prev) ? j.prev : []) as SetItem[];
  };
  const setZone = async (targets: ZoneFixHolder[], zoneId: string) => {
    if (!zoneId || saving) return;
    setSaving(true);
    try {
      const prev = await send(targets.map((h) => ({ kind: h.kind ?? "rack", id: h.id, warehouse_id: zoneId })));
      onChanged();
      if (!prev.length) return;
      const what = codeRange(targets.map((h) => h.code));
      toast.undo(t(`ตั้งโซน ${nameOf(zoneId)} ให้ ${what} แล้ว`, `Set zone ${nameOf(zoneId)} for ${what}`), async () => {
        try { await send(prev); onChanged(); toast.success(t("ย้อนแล้ว — กลับเป็นยังไม่ตั้งโซน", "Undone, zone cleared")); }
        catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกโซนไม่ได้", "Couldn't save the zone")); }
    finally { setSaving(false); }
  };

  const select = "h-8 min-w-0 max-w-[13rem] flex-1 rounded-lg border border-amber-300 bg-white px-1.5 text-xs text-slate-700 disabled:opacity-50";
  const options = (
    <>
      <option value="">{t("— เลือกโซน —", "— Pick a zone —")}</option>
      {zones.map((z) => <option key={z.id} value={z.id}>{zoneOptionLabel(z)}</option>)}
    </>
  );

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <p><Icon name="alert-triangle" /> {canEdit
        ? t(`ยังไม่ได้ตั้งโซนสต๊อก ${noZone.length} ตัว (${codeRange(codes)}) — ไม่เข้ารอบนับ · เลือกโซนให้ตรงนี้ได้เลย`,
          `${noZone.length} without a stock zone (${codeRange(codes)}) won't be counted. Pick their zone here.`)
        : t(`ยังไม่ได้ตั้งโซนสต๊อก ${noZone.length} ตัว (${codeRange(codes)}) — ไม่เข้ารอบนับ · ขอให้หัวหน้า (คนที่แก้ผังได้) ตั้งโซนให้ก่อน`,
          `${noZone.length} without a stock zone (${codeRange(codes)}) won't be counted. Ask a supervisor (who can edit the layout) to set their zone.`)}</p>
      {canEdit && (
        <div className="mt-1.5 space-y-1">
          {noZone.length > 1 && (
            <label className="flex items-center gap-2 border-b border-amber-200 pb-1.5">
              <span className="w-24 shrink-0 font-medium">{t("ตั้งทุกตัวเป็น", "Set all to")}</span>
              <select className={select} value="" disabled={saving || !zones.length} aria-label={t("ตั้งทุกตัวเป็นโซน", "Set all to zone")}
                onChange={(e) => void setZone(noZone, e.target.value)}>{options}</select>
            </label>
          )}
          {noZone.slice(0, 30).map((h) => (
            <label key={h.id} className="flex items-center gap-2">
              <span className="w-24 shrink-0 truncate font-medium text-slate-700">{h.code}</span>
              <select className={select} value="" disabled={saving || !zones.length} aria-label={t(`โซนสต๊อกของ ${h.code}`, `Stock zone for ${h.code}`)}
                onChange={(e) => void setZone([h], e.target.value)}>{options}</select>
            </label>
          ))}
          {noZone.length > 30 && <p className="text-amber-700">{t(`…อีก ${noZone.length - 30} ตัว ใช้ "ตั้งทุกตัวเป็น" หรือไปที่โหมดจัดผัง`, `…${noZone.length - 30} more — use "Set all to" or Arrange mode`)}</p>}
          {saving && <p className="text-amber-700">{t("กำลังบันทึก…", "Saving…")}</p>}
        </div>
      )}
    </div>
  );
}
