"use client";

/**
 * ตั้งคนรับผิดชอบแต่ละกอง (แดชบอร์ดผลิต รอบ 4) — แอดมินเท่านั้น
 *   เก็บ ui_config key admin_prod_pile_owners ผ่าน PATCH /api/ui-config (ด่านแอดมิน + audit setting_change อยู่ที่นั่น)
 *   ชื่อโชว์บนการ์ด + ตัวกรอง "กองของฉัน" · แก้/ลบได้ทุกกอง · บันทึกแล้วย้อนกลับในแจ้งผล
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { UserPicker } from "@/components/pickers/master";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { ACTION_PILES, PILE_OWNERS_KEY, prodPileLabel, type PileOwners } from "@/lib/prod-home-piles";

export function PileOwnersModal({ open, onClose, owners, onSaved }: { open: boolean; onClose: () => void; owners: PileOwners; onSaved: () => void }) {
  const t = useT();
  const toast = useToast();
  const [draft, setDraft] = useState<PileOwners>(owners);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setDraft(owners); }, [open, owners]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(owners);

  const save = async (value: PileOwners) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: PILE_OWNERS_KEY, value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) throw new Error(j?.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
  };
  const submit = async () => {
    setBusy(true);
    const before = owners;
    try {
      await save(draft);
      onSaved(); onClose();
      toast.undo(t("บันทึกคนรับผิดชอบแล้ว", "Owners saved"), async () => {
        try { await save(before); onSaved(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title={t("คนรับผิดชอบแต่ละกอง", "Pile owners")} size="md" loading={busy} hasUnsavedChanges={dirty}
      description={t("ชื่อจะขึ้นบนการ์ด และคนนั้นกรอง \"กองของฉัน\" ได้", "Names show on the cards; that person can filter \"My piles\"")}
      footer={<div className="flex justify-end gap-2">
        <button type="button" className="px-3 py-1.5 border rounded-md text-sm" onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={busy || !dirty} className="px-3 py-1.5 rounded-md text-sm bg-slate-900 text-white disabled:opacity-50" onClick={() => void submit()}>{t("บันทึก", "Save")}</button>
      </div>}>
      <div className="divide-y">
        {ACTION_PILES.map(({ key }) => (
          <div key={key} className="flex items-center gap-3 py-2">
            <div className="w-44 shrink-0 text-sm text-slate-700">{prodPileLabel(key, t)}</div>
            <div className="min-w-0 flex-1">
              <UserPicker value={draft[key] ? { id: draft[key]!.id, code: null, name: draft[key]!.name } : null}
                onChange={(u) => setDraft((d) => { const n = { ...d }; if (u) n[key] = { id: u.id, name: u.name }; else delete n[key]; return n; })}
                placeholder={t("— ยังไม่ตั้ง —", "— Not set —")} />
            </div>
          </div>
        ))}
      </div>
    </ERPModal>
  );
}
