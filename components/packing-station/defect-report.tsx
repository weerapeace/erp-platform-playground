"use client";

/**
 * 🧯 แจ้งของเสียในสถานีแพ็ค (สเปก 7 ธ.ค. · กติกา lib/packing-defect · API /api/packing/defects)
 *   DefectReportPanel = แผงแจ้งของเสีย (ฝังในหน้าแพ็ค ไม่ใช่ป๊อป — เครื่องยิงยังยิงเข้าได้ตลอด)
 *       ยิงล้วนได้: การ์ด "ของเสีย" → ยิงสินค้า → การ์ดรหัส D01… → การ์ด "บันทึก"
 *       หรือกด: เลือกสินค้าจากออเดอร์ / พิมพ์รหัส · จำนวน · เจอที่ไหน · รหัส · รูป (กล้องโต๊ะ/แนบ) · หมายเหตุ
 *   OrderDefectBlock  = ออเดอร์มีของเสียค้าง → ต้องเลือก "ส่งชิ้นใหม่แทน" หรือ "แจ้งลูกค้า (รอของ)" ก่อนจบ
 *   useDefectCodes    = รหัสของเสีย (รายการเดียวกับ QC) + ตั้งค่า + สิทธิ์
 */
import { useCallback, useEffect, useState } from "react";
import { packFetch, usePackTrial } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { ImageAttachKeys, uploadResizedImage } from "@/components/image-attach";
import { DEFECT_FOUND_AT, DEFECT_ORDER_ACTIONS, defectCodeEn, type DefectCase, type DefectFoundAt, type DefectOrderAction } from "@/lib/packing-defect";

export type DefectCodeOpt = { id: string; code: string; name: string };
export type DefectDraft = { sku: string; qty: number; code: string | null; found_at: DefectFoundAt; images: string[]; note: string };
export type DefectItemOpt = { sku: string; name: string; image_key: string | null };
export const newDefectDraft = (found_at: DefectFoundAt, sku = ""): DefectDraft => ({ sku, qty: 1, code: null, found_at, images: [], note: "" });

let codesCache: { codes: DefectCodeOpt[]; discount: boolean; canDecide: boolean; canManage: boolean } | null = null;
export function useDefectCodes(enabled = true) {
  const [data, setData] = useState(codesCache);
  const reload = useCallback(async () => {
    try {
      const r = await packFetch("/api/packing/defects?codes=1");
      const j = await r.json();
      if (r.ok) { codesCache = { codes: j.codes ?? [], discount: j.config?.discount !== false, canDecide: !!j.can_decide, canManage: !!j.can_manage }; setData(codesCache); }
    } catch { /* ใช้ค่าเดิม */ }
  }, []);
  useEffect(() => { if (enabled && !codesCache) void reload(); }, [enabled, reload]);
  return { codes: data?.codes ?? [], discount: data?.discount ?? true, canDecide: data?.canDecide ?? false, canManage: data?.canManage ?? false, reload };
}

export function DefectReportPanel({ draft, onChange, codes, items, orderNo, saving, onSave, onCancel, snap }: {
  draft: DefectDraft; onChange: (d: DefectDraft) => void; codes: DefectCodeOpt[]; items: DefectItemOpt[]; orderNo: string | null;
  saving: boolean; onSave: () => void; onCancel: () => void; snap?: () => Promise<Blob | null>;
}) {
  const t = useT();
  const { lang } = useLang();
  const trial = usePackTrial().on;
  const [snapping, setSnapping] = useState(false);
  const set = (p: Partial<DefectDraft>) => onChange({ ...draft, ...p });
  const takePhoto = async () => {
    if (!snap) return;
    setSnapping(true);
    try {
      const b = await snap();
      if (!b) return;
      const up = await uploadResizedImage(new File([b], `defect-${Date.now()}.jpg`, { type: "image/jpeg" }), { folder: "packing-defects", max: 1600 });
      onChange({ ...draft, images: [...draft.images, up.r2_key].slice(0, 12) });
    } catch { /* ปุ่มยังกดซ้ำได้ */ } finally { setSnapping(false); }
  };
  const cur = codes.find((c) => c.code === draft.code);
  const step = !draft.sku ? 1 : !draft.code ? 2 : 3;
  return (
    <div className="rounded-xl border-2 border-orange-400 bg-orange-50 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-lg font-bold text-orange-900"><Icon name="warning" /> {t("แจ้งของเสีย", "Report a defect")}{orderNo ? <span className="text-sm font-normal text-orange-800"> · {orderNo}</span> : null}</p>
        <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs text-orange-800">
          {step === 1 ? t("ขั้น 1: ยิง/เลือกสินค้าที่เสีย", "Step 1: scan / pick the defective item") : step === 2 ? t("ขั้น 2: ยิงการ์ดรหัส D… หรือกดเลือก", "Step 2: scan a D-code card or pick one") : t("ขั้น 3: ยิงการ์ด \"บันทึก\" หรือกดบันทึก", "Step 3: scan the \"Save\" card or press Save")}
        </span>
      </div>

      {/* สินค้า */}
      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-orange-900">{t("สินค้าที่เสีย", "Defective item")}</p>
        {items.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {items.map((it) => (
              <button key={it.sku} type="button" onClick={() => set({ sku: it.sku })}
                className={`rounded-lg border px-2.5 py-1.5 text-left text-sm ${draft.sku === it.sku ? "border-orange-600 bg-orange-600 text-white" : "border-orange-200 bg-white text-slate-800 hover:border-orange-400"}`}>
                <span className="font-mono text-xs">{it.sku}</span> <span className="text-xs opacity-80">{it.name}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <input value={draft.sku} onChange={(e) => set({ sku: e.target.value.trim() })} placeholder={t("ยิงบาร์โค้ด หรือพิมพ์รหัสสินค้า", "Scan or type the product code")}
            className="min-w-0 flex-1 rounded-lg border border-orange-200 bg-white px-3 py-2 font-mono text-sm" />
          <div className="flex items-center rounded-lg border border-orange-200 bg-white">
            <button type="button" onClick={() => set({ qty: Math.max(1, draft.qty - 1) })} className="px-2.5 py-2 text-lg leading-none text-slate-600" aria-label={t("ลด", "Less")}>−</button>
            <span className="w-8 text-center text-sm font-semibold tabular-nums">{draft.qty}</span>
            <button type="button" onClick={() => set({ qty: Math.min(999, draft.qty + 1) })} className="px-2.5 py-2 text-lg leading-none text-slate-600" aria-label={t("เพิ่ม", "More")}>+</button>
          </div>
        </div>
      </div>

      {/* เจอที่ไหน */}
      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-orange-900">{t("เจอที่ไหน", "Found where")}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {DEFECT_FOUND_AT.map((f) => (
            <button key={f.key} type="button" onClick={() => set({ found_at: f.key })}
              className={`rounded-lg border py-1.5 text-sm ${draft.found_at === f.key ? "border-orange-600 bg-orange-600 font-semibold text-white" : "border-orange-200 bg-white text-slate-700"}`}>{lang === "en" ? f.en : f.label}</button>
          ))}
        </div>
      </div>

      {/* รหัส */}
      <div className="mt-3">
        <p className="mb-1 text-xs font-medium text-orange-900">{t("รหัสของเสีย (ใช้ชุดเดียวกับ QC)", "Defect code (same list as QC)")}</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {codes.map((c) => (
            <button key={c.code} type="button" onClick={() => set({ code: c.code })} title={c.name}
              className={`truncate rounded-lg border px-2 py-1.5 text-left text-sm ${draft.code === c.code ? "border-orange-600 bg-orange-600 text-white" : "border-orange-200 bg-white text-slate-700"}`}>
              <b className="font-mono">{c.code}</b> {lang === "en" ? defectCodeEn(c.code) : c.name}
            </button>
          ))}
          {!codes.length && <p className="col-span-full text-xs text-orange-800">{t("กำลังโหลดรหัส…", "Loading codes…")}</p>}
        </div>
        {cur && <p className="mt-1 text-xs text-orange-800">{t("เลือก", "Picked")}: <b>{cur.code}</b> {cur.name}</p>}
      </div>

      {/* รูป + หมายเหตุ */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <p className="text-xs font-medium text-orange-900">{t("รูปของเสีย", "Photos")}</p>
            {snap && !trial && (
              <button type="button" onClick={() => void takePhoto()} disabled={snapping} className="ml-auto inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-white px-2 py-1 text-xs text-orange-900 disabled:opacity-50">
                <Icon name="camera" /> {snapping ? t("กำลังถ่าย…", "Taking…") : t("ถ่ายจากกล้องโต๊ะ", "Snap station camera")}
              </button>
            )}
          </div>
          {/* 🧪 โหมดทดลอง: ไม่อัปโหลดรูปขึ้นที่เก็บจริง */}
          {trial ? <p className="rounded-lg bg-violet-50 px-2 py-1.5 text-xs text-violet-800">{t("โหมดทดลอง — ไม่แนบรูป (ไม่อัปโหลดขึ้นระบบ)", "Trial mode — no photos (nothing is uploaded)")}</p>
            : <ImageAttachKeys value={draft.images} onChange={(images) => set({ images })} folder="packing-defects" library={false} />}
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-orange-900">{t("หมายเหตุ", "Note")}</p>
          <textarea value={draft.note} onChange={(e) => set({ note: e.target.value })} rows={3} placeholder={t("เช่น ขีดข่วนตรงหัวเข็มขัด", "e.g. scratch on the buckle")}
            className="w-full rounded-lg border border-orange-200 bg-white px-3 py-2 text-sm" />
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onSave} disabled={saving} className="flex-1 rounded-xl bg-orange-600 py-3 text-base font-bold text-white disabled:opacity-50">
          {saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกของเสีย", "Save defect")} <span className="hidden text-xs font-normal sm:inline">{t("(การ์ด \"บันทึก\")", "(\"Save\" card)")}</span>
        </button>
        <button type="button" onClick={onCancel} className="rounded-xl border border-orange-300 bg-white px-4 text-sm text-orange-900">{t("ยกเลิก", "Cancel")}</button>
      </div>
    </div>
  );
}

/** ออเดอร์มีของเสียที่ยังไม่เลือกทางไปต่อ → บล็อกการจบ */
export function OrderDefectBlock({ cases, busy, onAction }: { cases: DefectCase[]; busy: boolean; onAction: (c: DefectCase, a: DefectOrderAction) => void }) {
  const t = useT();
  const { lang } = useLang();
  if (!cases.length) return null;
  return (
    <div className="rounded-xl border-2 border-red-500 bg-red-50 p-3 sm:p-4">
      <p className="flex items-center gap-1.5 text-base font-bold text-red-800"><Icon name="lock" /> {t("มีของเสีย — เลือกทางไปต่อก่อนจบออเดอร์", "Defect found — choose what to do before finishing")}</p>
      {cases.map((c) => (
        <div key={c.id} className="mt-2 rounded-lg bg-white p-2.5">
          <p className="text-sm text-slate-800"><b className="font-mono">{c.case_no ?? ""}</b> · <span className="font-mono">{c.sku}</span> ×{c.qty} · {c.defect_code} {c.topic}</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {DEFECT_ORDER_ACTIONS.map((a) => (
              <button key={a.key} type="button" disabled={busy} onClick={() => onAction(c, a.key)}
                className={`rounded-lg px-3 py-2.5 text-sm font-semibold disabled:opacity-50 ${a.key === "replace" ? "bg-emerald-600 text-white" : "bg-amber-500 text-white"}`}>
                {lang === "en" ? a.en : a.label}
                <span className="block text-[11px] font-normal opacity-90">{a.key === "replace" ? t("หยิบชิ้นใหม่มาแพ็คต่อ", "Grab a new piece and keep packing") : t("เข้ารายการรอของ · ปิดออเดอร์นี้ไว้ก่อน", "Goes to the wait list · closes this order for now")}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
