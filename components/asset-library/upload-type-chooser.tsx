"use client";
/**
 * คลังไฟล์: ถามประเภทก่อนอัป — "รูปทั่วไป / Artwork / ไฟล์พิมพ์" (เจ้าของเลือก 2026-12-14)
 *
 * ปัญหาเดิม: ระบบเดาประเภทจากเมนูซ้ายที่เปิดอยู่แบบเงียบ ๆ (เปิด Artwork ค้าง → โยนรูปกระเป๋าแล้วกลายเป็น Artwork)
 * ตอนนี้: โยนไฟล์ลงหน้า → เด้งถามก่อนทุกครั้ง · ค่าเริ่มต้น = ประเภทที่เลือกครั้งล่าสุด (จำในเครื่อง)
 *         ยังไม่เคยเลือก = เดาจากเมนู · บอกชัดว่าค่าเริ่มต้นมาจากไหน · เปลี่ยนประเภททีหลังได้ (changeAssetKind)
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import type { ToastApi } from "@/components/toast";
import { type UploadKind, isUploadKind, uploadKindOptions } from "@/lib/asset-upload-kind";

export { type UploadKind, isUploadKind, uploadKindOptions };

const LAST_KEY = "asset-upload-kind";

/** ประเภทที่เลือกครั้งล่าสุดในเครื่องนี้ (ไม่มี = null) */
export function lastUploadKind(): UploadKind | null {
  try {
    const v = localStorage.getItem(LAST_KEY);
    return v === "upload" || v === "artwork" || v === "print" ? v : null;
  } catch { return null; }
}
function rememberUploadKind(k: UploadKind) { try { localStorage.setItem(LAST_KEY, k); } catch { /* โหมดส่วนตัว */ } }

/**
 * เปลี่ยนประเภทไฟล์ที่อัปแล้ว (ทีละไฟล์หรือหลายไฟล์) → แจ้งผลพร้อมปุ่ม "ย้อนกลับ" (เปลี่ยนกลับเป็นประเภทเดิมของแต่ละไฟล์)
 * ประวัติ "จากอะไรเป็นอะไร" จดที่ PATCH /api/assets/[id] (auditChangeMeta)
 */
export async function changeAssetKind(items: { id: string; source: string; asset_type?: string }[], next: UploadKind, ctx: {
  toast: ToastApi; t: (th: string, en: string) => string; onDone: () => void | Promise<void>;
}): Promise<void> {
  const { toast, t } = ctx;
  const todo = items.filter((a) => isUploadKind(a.source) && a.source !== next && (next === "upload" || !a.asset_type || a.asset_type === "image"));
  const skipped = items.length - todo.length - items.filter((a) => a.source === next).length;
  if (!todo.length) { toast.info(skipped ? t("ไฟล์ที่เลือกเปลี่ยนประเภทนี้ไม่ได้", "These files can't take this type") : t("เป็นประเภทนี้อยู่แล้ว", "Already this type")); return; }
  const patch = async (id: string, source: string) => {
    const r = await apiFetch(`/api/assets/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || "");
  };
  const done: { id: string; prev: string }[] = [];
  let lastErr = "";
  for (const a of todo) { try { await patch(a.id, next); done.push({ id: a.id, prev: a.source }); } catch (e) { lastErr = e instanceof Error ? e.message : ""; } }
  await ctx.onDone();
  if (!done.length) { toast.error(lastErr || t("เปลี่ยนประเภทไม่สำเร็จ", "Couldn't change the type")); return; }
  const label = uploadKindOptions(t).find((o) => o.kind === next)?.label ?? next;
  const fail = todo.length - done.length;
  toast.undo(`${t("เปลี่ยนเป็น", "Changed to")} ${label} ${done.length} ${t("ไฟล์", "files")}${fail ? ` · ${t("ไม่สำเร็จ", "failed")} ${fail}` : ""}${skipped ? ` · ${t("ข้าม", "skipped")} ${skipped}` : ""}`, async () => {
    let bad = 0;
    for (const d of done) { try { await patch(d.id, d.prev); } catch { bad++; } }
    await ctx.onDone();
    if (bad) toast.error(`${t("ย้อนกลับไม่สำเร็จ", "Undo failed for")} ${bad} ${t("ไฟล์", "files")}`);
    else toast.success(t("เปลี่ยนกลับเป็นประเภทเดิมแล้ว", "Changed back to the original type"));
  });
}

export function UploadTypeChooser({ count, menuGuess, onPick, onClose, mode = "upload" }: {
  /** upload = โยนไฟล์แล้วถาม (จำที่เลือก) · change = เปลี่ยนประเภทไฟล์ที่อัปแล้ว (menuGuess = ประเภทปัจจุบัน) */
  mode?: "upload" | "change";
  /** จำนวนไฟล์ที่โยนมา */
  count: number;
  /** ประเภทที่เดาจากเมนูซ้าย (ใช้เมื่อยังไม่เคยเลือกในเครื่องนี้) */
  menuGuess: UploadKind;
  onPick: (k: UploadKind) => void;
  onClose: () => void;
}) {
  const t = useT();
  const changing = mode === "change";
  const last = changing ? null : lastUploadKind();
  const [kind, setKind] = useState<UploadKind>(last ?? menuGuess);
  const opts = uploadKindOptions(t);
  const cur = opts.find((o) => o.kind === kind)!;
  const initial = last ?? menuGuess;
  const why = changing ? (kind === initial ? t("ประเภทตอนนี้ · เลือกประเภทใหม่", "Current type · pick a new one") : t("เปลี่ยนแล้วกดย้อนกลับได้ในแจ้งผล", "You can undo from the notice afterwards"))
    : kind !== initial ? t("คุณเลือกเอง", "You picked this")
    : last ? t("ใช้ประเภทที่เลือกครั้งล่าสุด · กดเปลี่ยนได้", "Same as your last pick · tap to change")
    : t("เดาจากเมนูที่เปิดอยู่ · กดเปลี่ยนได้", "Guessed from the open menu · tap to change");
  const go = () => { if (!changing) rememberUploadKind(kind); onPick(kind); };

  return (
    <ERPModal open onClose={onClose} size="md"
      title={changing ? `${t("เปลี่ยนประเภท", "Change type of")} ${count} ${t("ไฟล์", count === 1 ? "file" : "files")}`
        : `${t("อัป", "Upload")} ${count} ${t("ไฟล์ — เก็บเป็นอะไร?", count === 1 ? "file — store it as?" : "files — store them as?")}`}
      footer={
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={go} className="h-9 px-4 text-sm font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">{changing ? t("เปลี่ยนประเภท", "Change type") : t("ถัดไป", "Next")}</button>
        </div>
      }>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup">
        {opts.map((o) => (
          <button key={o.kind} type="button" role="radio" aria-checked={kind === o.kind}
            onClick={() => setKind(o.kind)} onDoubleClick={() => { setKind(o.kind); if (!changing) rememberUploadKind(o.kind); onPick(o.kind); }}
            className={`flex sm:flex-col items-center sm:items-start gap-2.5 sm:gap-1.5 text-left rounded-xl border p-3 ${kind === o.kind ? "border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/60" : "border-slate-200 hover:border-slate-300 bg-white"}`}>
            <Icon name={o.icon} size={22} className={kind === o.kind ? "text-indigo-600" : "text-slate-500"} />
            <span>
              <span className="block text-sm font-medium text-slate-800">{o.label}</span>
              <span className="block text-[11px] text-slate-500">{o.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-[12px] text-slate-500 flex items-center gap-1"><Icon name="info-circle" size={14} />{why}</p>
      <div className="mt-2 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-[12px] text-slate-600">{cur.what}</div>
    </ERPModal>
  );
}
