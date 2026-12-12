"use client";

/**
 * ป๊อปตั้งค่าหน้าตาผังพนักงาน (ส่วนกลาง — ทุกคนเห็นเหมือนกัน) — ระบายสีตามอะไร · สีแต่ละหมวด · หน้าการ์ด
 * ป๊อปกลาง ERPModal (ถามก่อนปิดถ้าแก้ค้าง) · บันทึกแล้วย้อนกลับได้จากแจ้งเตือน
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { ColorInput } from "@/components/color-picker";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";

export type BoardLook = { color_by: string; colors: Record<string, string>; show_photo: boolean; card_face: "chibi" | "photo" };

export const FALLBACK_COLOR = "#cbd5e1";

export const colorByOptions = (t: (th: string, en: string) => string) => [
  { v: "contract_type", label: t("ประเภทสัญญา", "Contract type") },
  { v: "employment_status", label: t("สถานะการทำงาน", "Employment status") },
  { v: "department", label: t("แผนก", "Department") },
  { v: "position", label: t("ตำแหน่ง", "Position") },
];

const pick = (c: BoardLook): BoardLook => ({ color_by: c.color_by, colors: c.colors, show_photo: c.show_photo, card_face: c.card_face });

export function BoardSettings({ open, look, categories, onClose, onSaved }: {
  open: boolean;
  look: BoardLook;
  categories: { key: string; label: string }[];
  onClose: () => void;
  onSaved: (next: BoardLook) => void;
}) {
  const t = useT(); const toast = useToast();
  const [draft, setDraft] = useState<BoardLook>(look);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = JSON.stringify(pick(draft)) !== JSON.stringify(pick(look));
  const changedColorBy = draft.color_by !== look.color_by;

  const put = async (v: BoardLook) => {
    const j = await apiFetch("/api/payroll/board/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pick(v)) }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
    return j.config as BoardLook;
  };
  const save = async () => {
    setBusy(true); setErr(null);
    const before = pick(look);
    try {
      const next = await put(draft);
      onSaved(next);
      toast.undo(t("บันทึกการตั้งค่าผังแล้ว", "Board settings saved"), async () => { onSaved(await put(before)); });
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };

  const seg = (on: boolean) => `h-9 rounded-lg border text-sm transition ${on ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 text-slate-600 hover:bg-slate-50"}`;
  return (
    <ERPModal open={open} onClose={onClose} title={t("ตั้งค่าหน้าตาผังพนักงาน", "Org board look")} description={t("ตั้งครั้งเดียว — ทุกคนเห็นเหมือนกัน", "Shared — everyone sees the same")}
      size="md" hasUnsavedChanges={dirty} loading={busy}
      footer={(
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="h-9 rounded-lg border border-slate-300 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => void save()} disabled={busy || !dirty} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      )}>
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 text-xs font-medium text-slate-500">{t("ระบายสีป้ายชื่อตาม", "Colour name tags by")}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {colorByOptions(t).map((o) => (
              <button key={o.v} type="button" onClick={() => setDraft((d) => ({ ...d, color_by: o.v }))} className={seg(draft.color_by === o.v)}>{o.label}</button>
            ))}
          </div>
          {changedColorBy && <div className="mt-1.5 text-[11px] text-amber-600">{t("กดบันทึกแล้วรายการสีจะเปลี่ยนไปตามหมวดใหม่", "After saving, the colour list switches to the new grouping")}</div>}
        </div>

        {!changedColorBy && (
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-500">{t("สีของแต่ละหมวด", "Colour per group")}</div>
            <div className="space-y-2">
              {categories.map((c) => (
                <div key={c.key} className="flex items-center gap-2">
                  <span className="flex-1 truncate text-sm text-slate-700">{c.label}</span>
                  <div className="w-36">
                    <ColorInput value={draft.colors[c.key] ?? FALLBACK_COLOR} onChange={(hex) => setDraft((d) => ({ ...d, colors: { ...d.colors, [c.key]: hex } }))} />
                  </div>
                </div>
              ))}
              {categories.length === 0 && <div className="text-sm text-slate-400">{t("ยังไม่มีข้อมูลให้ตั้งสี", "Nothing to colour yet")}</div>}
            </div>
          </div>
        )}

        <div>
          <div className="mb-1.5 text-xs font-medium text-slate-500">{t("หน้าการ์ด", "Card picture")}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {([["chibi", t("ตัวละครจิบิ", "Chibi character")], ["photo", t("รูปถ่าย", "Photo")]] as const).map(([v, label]) => (
              <button key={v} type="button" onClick={() => setDraft((d) => ({ ...d, card_face: v }))} className={seg(draft.card_face === v)}>{label}</button>
            ))}
          </div>
        </div>

        {draft.card_face === "photo" && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={draft.show_photo} onChange={(e) => setDraft((d) => ({ ...d, show_photo: e.target.checked }))} className="h-4 w-4 accent-emerald-600" />
            {t("โชว์รูปพนักงาน (ไม่มีรูป = โชว์ตัวย่อ)", "Show employee photos (no photo = initials)")}
          </label>
        )}

        {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
      </div>
    </ERPModal>
  );
}
