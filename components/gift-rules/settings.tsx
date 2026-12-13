"use client";

/**
 * 🎁 ตั้งค่ารวมของแถม — เช็กสต๊อก · ตัดสต๊อกตอนแพ็คเสร็จ (ข้อเสนอ 5 · ค่าเริ่มปิด) · คลังของแถม · % ค่าธรรมเนียมประมาณ
 * ⚠️ ตัดสต๊อก: ถ้าคลังเดียวกันถูกตัดจาก BigSeller/ZORT อยู่แล้ว จะนับซ้ำ — เปิดเฉพาะคลังที่ใช้เก็บของแถมแยก
 */
import { useState } from "react";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Choice } from "@/components/choice";
import { StepInput } from "@/components/step-input";
import { SaveButton } from "@/components/save-button";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useReportUnsaved } from "@/components/save-bar";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { GiftSettings } from "@/lib/gift-rules";
import { Section, type GiftMeta } from "./parts";

const FEE_PLATFORMS = ["shopee", "lazada", "tiktok", "line_shopping"];

export function GiftSettingsPanel({ meta, onSaved }: { meta: GiftMeta; onSaved: (s: GiftSettings) => void }) {
  const t = useT();
  const toast = useToast();
  const ro = !meta.can_manage;
  const [s, setS] = useState<GiftSettings>(meta.settings);
  const [saving, setSaving] = useState(false);
  const [confirmDeduct, setConfirmDeduct] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(meta.settings);
  useReportUnsaved(dirty && !ro);

  const save = async () => {
    if (s.stock_deduct && !s.warehouse_id) { toast.error(t("เลือกคลังของแถมก่อนเปิดตัดสต๊อก", "Pick the gift warehouse before turning on deduction")); return; }
    setSaving(true);
    try {
      const before = meta.settings;
      const r = await apiFetch("/api/gift-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", settings: s }) });
      const j = await r.json();
      if (!r.ok || j.error) { toast.error(j.error ?? t("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
      onSaved(j.settings);
      toast.action(t("บันทึกการตั้งค่าแล้ว", "Settings saved"), t("ย้อนกลับ", "Undo"), async () => {
        const u = await apiFetch("/api/gift-rules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "settings", settings: before }) });
        const uj = await u.json();
        if (u.ok && !uj.error) { onSaved(uj.settings); setS(uj.settings); toast.success(t("ย้อนกลับแล้ว", "Reverted")); } else toast.error(uj.error ?? t("ย้อนกลับไม่สำเร็จ", "Couldn't undo"));
      });
    } finally { setSaving(false); }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Section title={t("สต๊อกของแถม", "Gift stock")} icon="warehouse">
        <div className="space-y-3">
          <Choice use="one" label={t("คลังที่เก็บของแถม", "Gift warehouse")} disabled={ro} value={s.warehouse_id ?? ""}
            onChange={(k) => setS({ ...s, warehouse_id: k || null })} options={[{ key: "", label: "ทุกคลังรวมกัน (ตัดสต๊อกไม่ได้)", label_en: "All warehouses (can't deduct)" }, ...meta.warehouses.map((w) => ({ key: w.id, label: `${w.code} · ${w.name}` }))]} />
          <ToggleSwitch on={s.check_stock} disabled={ro} onChange={(v) => setS({ ...s, check_stock: v })}
            label={t("เช็กสต๊อกของแถมก่อนโชว์ที่หน้าแพ็ค (ของหมด = ทำตามที่กติกาตั้ง)", "Check gift stock before showing at packing (out of stock = follow the rule)")} />
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
            <ToggleSwitch on={s.stock_deduct} disabled={ro} onChange={(v) => (v ? setConfirmDeduct(true) : setS({ ...s, stock_deduct: false }))}
              label={t("ตัดสต๊อกของแถมอัตโนมัติตอนแพ็คเสร็จ", "Auto-deduct gift stock when packing is done")} />
            <p className="mt-1.5 text-[12px] text-amber-800">{t("ตัดเฉพาะของที่พนักงานยิง/ติ๊กว่าใส่แล้ว · ยกเลิกบันทึกแพ็ค = คืนสต๊อกให้เอง · ⚠️ ถ้าคลังนี้ถูกตัดจาก BigSeller/ZORT อยู่แล้ว จะนับซ้ำ", "Only gifts scanned/ticked as packed · voiding a packing record returns the stock · ⚠️ if BigSeller/ZORT already deducts this warehouse, it double-counts")}</p>
          </div>
        </div>
      </Section>

      <Section title={t("% ค่าธรรมเนียมประมาณ", "Estimated fee %")} note={t("ใช้กับฐาน \"เงินเข้าร้าน\" ตอนที่ร้านยังไม่ส่งยอดจริง", "Used for the \"payout\" basis before the shop reports actual payout")} icon="bank">
        <div className="grid gap-2 sm:grid-cols-2">
          {FEE_PLATFORMS.map((code) => {
            const p = meta.platforms.find((x) => x.code === code);
            const hist = meta.fee_hist[code];
            return (
              <div key={code} className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
                <span className="w-28 shrink-0 text-[13px] text-slate-700">{p ? t(p.name, p.name_en || p.name) : code}</span>
                <StepInput value={s.fee_pct[code] ?? null} min={0} max={99} step={0.5} unit="%" compact className="h-8 w-[110px]" disabled={ro}
                  placeholder={hist != null ? String(hist) : t("ไม่ตั้ง", "unset")}
                  onChange={(v) => { const fee = { ...s.fee_pct }; if (v == null) delete fee[code]; else fee[code] = v; setS({ ...s, fee_pct: fee }); }} />
                <span className="truncate text-[11px] text-slate-400">{hist != null ? t(`ของจริง 60 วัน ${hist}%`, `actual 60d ${hist}%`) : t("ยังไม่มียอดจริง", "no actual data")}</span>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11.5px] text-slate-500">{t("ว่าง = ใช้ % จากของจริง 60 วัน · ไม่มีทั้งคู่ = ใช้ยอดหลังหักคูปองร้านแทน", "Blank = use the actual 60-day % · neither = uses the after-coupon amount")}</p>
      </Section>

      {!ro && (
        <div className="flex justify-end gap-2">
          {dirty && <button type="button" onClick={() => setS(meta.settings)} className="h-9 rounded-md px-3 text-[13px] text-slate-600 hover:bg-slate-100">{t("ละทิ้ง", "Discard")}</button>}
          <SaveButton onSave={save} saving={saving} disabled={!dirty} />
        </div>
      )}

      <ConfirmDialog open={confirmDeduct} onClose={() => setConfirmDeduct(false)} onConfirm={() => { setS({ ...s, stock_deduct: true }); setConfirmDeduct(false); }}
        title={t("เปิดตัดสต๊อกของแถม?", "Turn on gift stock deduction?")} variant="danger" confirmText={t("เปิด", "Turn on")}
        message={t("ทุกครั้งที่แพ็คเสร็จ ระบบจะตัดของแถมที่ใส่จริงออกจากคลังที่เลือก — ถ้าคลังนี้ถูกตัดจาก BigSeller/ZORT อยู่แล้ว สต๊อกจะถูกนับซ้ำ", "Every finished pack deducts the gifts actually packed from the chosen warehouse — if BigSeller/ZORT already deducts this warehouse, stock will be double-counted")} />
    </div>
  );
}
