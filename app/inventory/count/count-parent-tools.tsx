"use client";

/**
 * สร้าง Parent SKU / ใส่เข้า Parent เดิม / เอาออกจาก Parent — จากรายการที่ติ๊กในรอบนับ (สเปกข้อ 5)
 * ใช้ของกลางเดิมทั้งหมด (ไม่เขียนตรรกะแม่-ลูกใหม่):
 *   สร้างแม่ = ParentSkuCreateModal (POST /api/master-v2/parent-skus · ตัวเช็กรหัสซ้ำ/รหัสถัดไปกลาง)
 *   เลือกแม่เดิม = ParentSkuPicker
 *   ลูก (SKU เดิม) = PATCH /api/master-v2/skus/[id] { parent_sku_id } (audit + สิทธิ์ระดับฟิลด์ของระบบเดิม)
 *   ลูก (สินค้าใหม่ยังไม่มี SKU) = จำ Parent ไว้ (set_new_item_parent) → ผูกให้ตอนได้ SKU จริง (ข้อเสนอ 4)
 * เตือนก่อนทำ: มีแม่อยู่แล้ว (ถามว่าจะย้ายไหม) · ประเภท/หน่วย/ร้าน ต่างกัน · ย้อนกลับได้จากปุ่มในแจ้งเตือน
 */
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { ParentSkuPicker, type ParentSkuPickerValue } from "@/components/pickers";
import { guessParentPrefix, hasAnyWarning, parentWarnings, type ParentCandidate } from "@/lib/count-item-edit";
import { postEdit, sendJson } from "./count-edit-api";

const ParentSkuCreateModal = dynamic(() => import("@/components/parent-sku-create-modal").then((m) => m.ParentSkuCreateModal), { ssr: false });

/** ลูกที่เลือก + รูปไว้ตั้งเป็นรูปหลักของแม่ */
export type ParentPick = ParentCandidate & { id: string; name: string; cover: string | null };

type Step = null | { mode: "create" | "existing" | "remove"; target?: ParentSkuPickerValue | null };

export function CountParentActions({ picks, locked, onDone }: {
  picks: ParentPick[]; locked: boolean; onDone: () => Promise<void> | void;
}) {
  const toast = useToast();
  const canCreate = usePermission("products.create");
  const canEdit = usePermission("products.edit");
  const [step, setStep] = useState<Step>(null);
  const [creating, setCreating] = useState(false);
  const [moveExisting, setMoveExisting] = useState(true);
  const [coverFrom, setCoverFrom] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const warn = useMemo(() => parentWarnings(picks, step?.target?.id ?? null), [picks, step]);
  const withParent = picks.filter((p) => p.parent_sku_id);
  const prefix = useMemo(() => guessParentPrefix(picks.filter((p) => p.kind === "sku").map((p) => p.code)), [picks]);

  const assign = async (parent: ParentSkuPickerValue | null, opts: { cover?: string | null } = {}) => {
    const list = parent ? picks.filter((p) => moveExisting || !p.parent_sku_id || p.parent_sku_id === parent.id) : picks.filter((p) => p.parent_sku_id);
    if (!list.length) { toast.info("ไม่มีรายการที่ต้องเปลี่ยน"); return; }
    setBusy(true);
    const done: { p: ParentPick; prev: string | null }[] = [];
    const errs: string[] = [];
    for (const p of list) {
      if ((p.parent_sku_id ?? null) === (parent?.id ?? null)) continue;
      const e = p.kind === "sku"
        ? (await sendJson(`/api/master-v2/skus/${p.id}`, "PATCH", { parent_sku_id: parent?.id ?? null })).error
        : await postEdit({ action: "set_new_item_parent", new_item_id: p.id, parent_sku_id: parent?.id ?? null }).then(() => null, (x) => (x instanceof Error ? x.message : "บันทึกไม่สำเร็จ"));
      if (e) errs.push(`${p.code}: ${e}`); else done.push({ p, prev: p.parent_sku_id });
    }
    if (parent && opts.cover) await sendJson(`/api/master-v2/parent-skus/${parent.id}`, "PATCH", { cover_image_r2_key: opts.cover });
    setBusy(false); setStep(null);
    await onDone();
    if (errs.length) toast.error(`บางรายการไม่สำเร็จ: ${errs.join(" · ")}`);
    if (done.length) {
      const msg = parent ? `ใส่ ${done.length} รายการเข้า ${parent.code} แล้ว` : `เอา ${done.length} รายการออกจาก Parent แล้ว`;
      toast.undo(msg, async () => {
        for (const d of done) {
          if (d.p.kind === "sku") await sendJson(`/api/master-v2/skus/${d.p.id}`, "PATCH", { parent_sku_id: d.prev });
          else await postEdit({ action: "set_new_item_parent", new_item_id: d.p.id, parent_sku_id: d.prev }).catch(() => null);
        }
        await onDone(); toast.success("คืน Parent เดิมแล้ว");
      }, { ms: 10000 });
    }
  };

  if (locked || !picks.length) return null;
  const btn = "h-8 rounded-lg border px-2.5 text-xs font-medium disabled:opacity-50";

  return (
    <>
      {canCreate && <button type="button" onClick={() => { setMoveExisting(true); setCoverFrom(picks.find((p) => p.cover)?.cover ?? ""); setStep({ mode: "create" }); }} className={`${btn} border-blue-300 bg-white text-blue-700 hover:bg-blue-50`}><Icon name="hierarchy-2" /> สร้าง Parent SKU</button>}
      {canEdit && <button type="button" onClick={() => { setMoveExisting(true); setStep({ mode: "existing", target: null }); }} className={`${btn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Icon name="link" /> ใส่เข้า Parent เดิม</button>}
      {canEdit && withParent.length > 0 && <button type="button" onClick={() => setStep({ mode: "remove" })} className={`${btn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Icon name="unlink" /> เอาออกจาก Parent ({withParent.length})</button>}

      {step && (
        <ERPModal open onClose={() => { if (!busy) setStep(null); }} size="md" closeOnBackdrop={!busy}
          title={step.mode === "create" ? `สร้าง Parent SKU จาก ${picks.length} รายการ` : step.mode === "existing" ? `ใส่ ${picks.length} รายการเข้า Parent เดิม` : `เอา ${withParent.length} รายการออกจาก Parent`}
          footer={
            <div className="flex w-full justify-end gap-2">
              <button type="button" onClick={() => setStep(null)} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ยกเลิก</button>
              {step.mode === "create" && <button type="button" onClick={() => { setStep(null); setCreating(true); }} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">ถัดไป: กรอกข้อมูลแม่</button>}
              {step.mode === "existing" && <button type="button" onClick={() => void assign(step.target ?? null)} disabled={busy || !step.target} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "กำลังบันทึก…" : "ยืนยัน"}</button>}
              {step.mode === "remove" && <button type="button" onClick={() => void assign(null)} disabled={busy} className="h-9 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700">{busy ? "กำลังบันทึก…" : "เอาออก"}</button>}
            </div>
          }>
          <div className="space-y-3 text-sm">
            {step.mode === "existing" && (
              <label className="block"><span className="text-xs text-slate-500">เลือก Parent SKU</span>
                <div className="mt-1"><ParentSkuPicker value={step.target ?? null} onChange={(v) => setStep({ mode: "existing", target: v })} disableCreate /></div></label>
            )}
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-100 p-2">
              {(step.mode === "remove" ? withParent : picks).map((p) => (
                <li key={p.key} className="flex items-center gap-2 text-[13px]">
                  <span className="font-mono text-xs text-slate-500">{p.code}</span>
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  {p.kind === "new" && <span className="rounded bg-blue-50 px-1.5 text-[11px] text-blue-700">สินค้าใหม่ · ผูกตอนได้ SKU</span>}
                  {p.parent_code && <span className="rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">แม่ {p.parent_code}</span>}
                </li>
              ))}
            </ul>
            {step.mode !== "remove" && hasAnyWarning(warn) && (
              <div className="space-y-1.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[13px] text-amber-800">
                {warn.mixedFamilies && <div><Icon name="alert-triangle" /> ประเภทต่างกัน: {warn.mixedFamilies.join(" · ")} — แน่ใจว่าเป็นรุ่นเดียวกัน?</div>}
                {warn.mixedUom && <div><Icon name="alert-triangle" /> หน่วยไม่เหมือนกัน</div>}
                {warn.mixedPartner && <div><Icon name="alert-triangle" /> ร้านที่ซื้อไม่เหมือนกัน</div>}
                {warn.hasParent.length > 0 && (
                  <div>
                    <div><Icon name="alert-triangle" /> {warn.hasParent.length} รายการมี Parent อยู่แล้ว ({[...new Set(warn.hasParent.map((p) => p.parent_code))].join(", ")})</div>
                    <div className="mt-1 flex flex-wrap gap-3">
                      <label className="flex items-center gap-1"><input type="radio" checked={moveExisting} onChange={() => setMoveExisting(true)} /> ย้ายมาแม่ใหม่ด้วย</label>
                      <label className="flex items-center gap-1"><input type="radio" checked={!moveExisting} onChange={() => setMoveExisting(false)} /> ข้ามตัวที่มีแม่แล้ว</label>
                    </div>
                  </div>
                )}
              </div>
            )}
            {step.mode === "create" && (
              <>
                {picks.some((p) => p.cover) && (
                  <label className="block"><span className="text-xs text-slate-500">รูปหลักของแม่</span>
                    <select value={coverFrom} onChange={(e) => setCoverFrom(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm">
                      <option value="">ไม่ตั้ง (ใส่ทีหลังที่หน้า Parent)</option>
                      {picks.filter((p) => p.cover).map((p) => <option key={p.key} value={p.cover as string}>ใช้รูปของ {p.code}</option>)}
                    </select></label>
                )}
                <p className="text-[12px] text-slate-500">กด &ldquo;ถัดไป&rdquo; = เปิดฟอร์มสร้าง Parent SKU ตัวเดียวกับหน้าสินค้า (รหัสแม่ · ชื่อ · ประเภท · รายละเอียด) · ร้านที่ซื้อ/หน่วย ยังอยู่ที่ลูกแต่ละตัว{prefix ? ` · เดารหัสจากลูก: ${prefix}` : ""}</p>
              </>
            )}
          </div>
        </ERPModal>
      )}

      {creating && (
        <ParentSkuCreateModal defaultCode={prefix || undefined}
          onClose={() => setCreating(false)}
          onCreated={(p) => { setCreating(false); void assign(p, { cover: coverFrom || null }); }} />
      )}
    </>
  );
}
