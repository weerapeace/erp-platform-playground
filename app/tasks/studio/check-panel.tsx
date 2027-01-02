"use client";

/**
 * 🎨 Creative Studio รอบ 6 — ตรวจก่อนส่ง + จัดใหม่หลายขนาด (เจ้าของเลือก 2026-12-04 ข้อ 1–6)
 *   useChecks   = โหลดข้อมูลตรวจ (โลโก้แบรนด์ · ราคาปัจจุบัน · ทะเบียนฟอนต์ · ใบงานที่ผูก) ครั้งเดียว แล้วตรวจสดในหน้า
 *   CheckStrip  = แถบผลตรวจเหนือผืนผ้าใบ (PC กางรายการ · มือถือ เปิดแผ่นล่าง) + ปุ่ม "แก้ให้"
 *   CheckGate   = ตอนกด PNG/JPG/Photoshop/ส่งตรวจ: ข้อต้องแก้ = ไปต่อไม่ได้ · ข้อเตือน = ข้ามได้ ใส่เหตุผล (ลงประวัติ)
 *   ResizeModal = ข้อ 6: เลือกแบบจัดต่อขนาด (บน-ล่าง / ซ้าย-ขวา / ย่อตามเดิม) ดูตัวอย่างก่อนกดใช้
 *   กติกาตรวจ = lib/creative-studio-check · จัดใหม่ = adaptDoc ใน lib/creative-studio-drafts
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { BottomSheet, ERPModal } from "@/components/modal";
import { ERPTextarea } from "@/components/form";
import { CardPreview } from "@/components/card-designer/preview";
import { apiFetch } from "@/lib/api";
import type { CardDoc } from "@/lib/gift-card-design";
import type { StudioSize } from "@/lib/creative-studio";
import { LAYOUT_MODES, adaptDoc, autoLayoutMode, type LayoutMode } from "@/lib/creative-studio-drafts";
import { checkSummary, type CheckItem } from "@/lib/creative-studio-check";
import type { CheckContextResponse } from "@/lib/creative-studio-review-server";
import { studioWrite } from "./use-studio";
import { studioSizeLabel } from "@/lib/creative-studio";

const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-40";
const LEVEL = {
  ok: { icon: "circle-check", cls: "text-emerald-600" },
  warn: { icon: "alert-circle", cls: "text-amber-600" },
  block: { icon: "alert-triangle", cls: "text-rose-600" },
} as const;

export type ExportAction = "png" | "jpg" | "photoshop" | "review";
export const ACTION_TH: Record<ExportAction, string> = { png: "บันทึก PNG", jpg: "บันทึก JPG", photoshop: "ส่ง Photoshop", review: "ส่งตรวจ" };
const ACTION_EN: Record<ExportAction, string> = { png: "Save PNG", jpg: "Save JPG", photoshop: "Send to Photoshop", review: "Send for review" };
const actionLabel = (a: ExportAction) => tr(ACTION_TH[a], ACTION_EN[a]);

/** ข้อมูลตรวจของโปรเจกต์ + แบบร่างที่เปิด (โหลดใหม่เมื่อเปลี่ยนเวอร์ชัน) */
export function useChecks(projectId: string, draftId: string | null) {
  const [data, setData] = useState<CheckContextResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/studio/${projectId}/checks${draftId ? `?draft=${draftId}` : ""}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || tr("โหลดข้อมูลตรวจไม่สำเร็จ", "Couldn't load check data"));
      setData(j.data); setError(null);
    } catch (e) { setError((e as Error).message); }
  }, [projectId, draftId]);
  useEffect(() => { void reload(); }, [reload]);
  return { data, error, reload, loading: !data && !error };
}

function CheckRow({ item, onFix, busy }: { item: CheckItem; onFix: (i: CheckItem) => void; busy: boolean }) {
  const lv = LEVEL[item.level];
  return (
    <div className="flex items-start gap-2 border-b border-slate-100 py-1.5 text-[13px] last:border-0">
      <Icon name={lv.icon} className={`mt-0.5 shrink-0 ${lv.cls}`} />
      <div className="min-w-0 flex-1">
        <div className="text-slate-700">{item.label}</div>
        {item.level !== "ok" && item.detail && <div className="text-[11px] text-slate-400">{item.detail}</div>}
      </div>
      {item.level !== "ok" && item.fix && item.fixLabel && (
        <button type="button" disabled={busy} onClick={() => onFix(item)} className="shrink-0 rounded-full border border-violet-300 bg-violet-50 px-2 py-0.5 text-[12px] text-violet-700 hover:bg-violet-100 disabled:opacity-40">{item.fixLabel}</button>
      )}
    </div>
  );
}

/** แถบผลตรวจเหนือผืนผ้าใบ */
export function CheckStrip({ items, onFix, phone, loading, error, canFix, soft = false }: { items: CheckItem[]; onFix: (i: CheckItem) => void; phone: boolean; loading: boolean; error: string | null; canFix: boolean;
  /** ยังเป็นร่าง = ข้อที่ต้องแก้แสดงสีเหลือง (ยังทำอยู่ ไม่ใช่พัง) · แดงเมื่อส่งตรวจแล้ว/ถูกส่งกลับ (ติชม UX 2026-12-05) */
  soft?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const s = checkSummary(items);
  const tone = s.block.length && !soft ? "border-rose-200 bg-rose-50 text-rose-700" : s.block.length || s.warn.length ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-700";
  const head = loading ? t("กำลังเตรียมตัวตรวจ…", "Preparing checks…") : error ? t(`ตรวจไม่ได้: ${error}`, `Can't check: ${error}`)
    : s.block.length ? (soft ? t(`เหลือ ${s.block.length} ข้อก่อนส่ง`, `${s.block.length} left before sending`) : t(`ต้องแก้ ${s.block.length} ข้อก่อนส่ง`, `${s.block.length} must be fixed before sending`)) : s.warn.length ? t(`เตือน ${s.warn.length} ข้อ`, `${s.warn.length} warning${s.warn.length > 1 ? "s" : ""}`) : t("ผ่านครบ พร้อมส่ง", "All passed, ready to send");
  const list = <div>{items.map((i) => <CheckRow key={i.key} item={i} onFix={(x) => { onFix(x); if (phone && x.fix?.kind === "focus") setOpen(false); }} busy={!canFix && i.fix?.kind !== "focus"} />)}</div>;
  return (
    <div className={`rounded-lg border ${tone}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px]">
        <Icon name="shield-check" />
        <span className="font-medium">{t("ตรวจก่อนส่ง", "Pre-send check")}</span>
        <span>{head}</span>
        {!loading && !error && <span className="ml-auto text-[12px] opacity-80">{s.ok}/{s.total} {t("ผ่าน", "passed")}</span>}
        <Icon name={open ? "chevron-up" : "chevron-down"} className={loading || error ? "ml-auto" : ""} />
      </button>
      {!phone && open && <div className="border-t border-black/5 bg-white px-3 py-1">{list}</div>}
      {phone && <BottomSheet open={open} onClose={() => setOpen(false)} title={t("ตรวจก่อนส่ง", "Pre-send check")} subtitle={t(`${s.ok}/${s.total} ผ่าน`, `${s.ok}/${s.total} passed`)}>{list}</BottomSheet>}
    </div>
  );
}

/** ป๊อปตรวจตอนกดส่งออก/ส่งตรวจ */
export function CheckGate({ open, action, items, onFix, onClose, onProceed, draftId, canFix }: {
  open: boolean; action: ExportAction; items: CheckItem[]; onFix: (i: CheckItem) => void; onClose: () => void;
  /** ผ่าน หรือข้ามข้อเตือนแล้ว (บันทึกเหตุผลเรียบร้อย) */
  onProceed: () => void; draftId: string; canFix: boolean;
}) {
  const t = useT();
  const s = checkSummary(items);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(""); setErr(null); } }, [open]);
  // แก้จนผ่านครบ → ไปต่อเองเลย ไม่ต้องกดซ้ำ
  useEffect(() => { if (open && !s.block.length && !s.warn.length) onProceed(); }, [open, s.block.length, s.warn.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const skip = async () => {
    if (!reason.trim()) { setErr(t("ใส่เหตุผลที่ข้ามก่อน", "Enter a reason for skipping first")); return; }
    setBusy(true);
    try {
      await studioWrite(`/api/studio/drafts/${draftId}/checks`, "POST", { action, reason: reason.trim(), skipped: s.warn.map((w) => ({ key: w.key, label: w.label })) });
      onProceed();
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title={t(`ตรวจก่อน${ACTION_TH[action]}`, `Check before: ${actionLabel(action)}`)} size="md"
      description={s.block.length ? t("มีข้อที่ต้องแก้ก่อน — กด \"แก้ให้\" หรือแก้บนผืนผ้าใบ แล้วกดใหม่", "Some items must be fixed first — use the fix buttons or fix on the canvas, then try again") : t("มีข้อเตือน — แก้ก่อน หรือข้ามโดยใส่เหตุผล (ลงประวัติ)", "There are warnings — fix them, or skip with a reason (logged)")}
      footer={<div className="flex w-full items-center justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{s.block.length ? t("กลับไปแก้", "Back to fix") : t("ยกเลิก", "Cancel")}</button>
        {!s.block.length && <button type="button" disabled={busy} className="inline-flex h-8 items-center gap-1 rounded-lg bg-amber-500 px-3 text-[13px] font-medium text-white hover:bg-amber-600 disabled:opacity-50" onClick={() => void skip()}>{busy ? t("กำลังบันทึก…", "Saving…") : t(`ข้ามแล้ว${ACTION_TH[action]}`, `Skip & ${actionLabel(action)}`)}</button>}
      </div>}>
      <div className="space-y-3">
        <div>{items.filter((i) => i.level !== "ok").map((i) => <CheckRow key={i.key} item={i} onFix={(x) => { onFix(x); if (x.fix?.kind === "focus") onClose(); }} busy={!canFix && i.fix?.kind !== "focus"} />)}</div>
        {!s.block.length && (
          <label className="block text-[13px] text-slate-600">{t("เหตุผลที่ข้าม", "Reason for skipping")}
            <ERPTextarea rows={2} value={reason} maxLength={500} placeholder={t("เช่น ราคาโปร 12.12 ตั้งใจลดพิเศษ", "e.g. 12.12 promo price, intentional discount")} onChange={(e) => { setReason(e.target.value); setErr(null); }} />
            {err && <span className="text-[12px] text-rose-600">{err}</span>}
          </label>
        )}
      </div>
    </ERPModal>
  );
}

/** ข้อ 6: จัดขนาดอื่นจากขนาดนี้ — เลือกแบบจัดต่อขนาด ดูตัวอย่างจริงก่อนกดใช้ */
export function ResizeModal({ open, onClose, src, from, targets, onApply }: {
  open: boolean; onClose: () => void; src: CardDoc; from: StudioSize; targets: StudioSize[];
  onApply: (docs: Record<string, CardDoc>, modes: Record<string, LayoutMode>) => void;
}) {
  const tt = useT();
  const [modes, setModes] = useState<Record<string, Exclude<LayoutMode, "auto">>>({});
  const [skip, setSkip] = useState<Record<string, boolean>>({});
  useEffect(() => { if (open) { setModes(Object.fromEntries(targets.map((t) => [t.key, autoLayoutMode(src, t)]))); setSkip({}); } }, [open, src, targets]);
  const previews = useMemo(() => {
    const out: Record<string, Record<string, CardDoc>> = {};
    if (!open) return out;
    for (const t of targets) out[t.key] = Object.fromEntries(LAYOUT_MODES.map((m) => [m.key, adaptDoc(src, t, m.key)]));
    return out;
  }, [open, src, targets]);
  const picked = targets.filter((t) => !skip[t.key]);
  return (
    <ERPModal open={open} onClose={onClose} title={tt(`จัดขนาดอื่นจาก "${from.label}"`, `Resize from "${studioSizeLabel(from)}"`)} size="xl" defaultExpanded
      description={tt("เลือกแบบจัดของแต่ละขนาด (ระบบเลือกแบบที่เหมาะไว้ให้แล้ว) · รูปไม่ยืด · ข้อความหลบส่วนที่แอปบัง (แถบแดง) · กดใช้แล้วยังไม่บันทึก ย้อนได้", "Pick a layout for each size (best fit pre-selected) · images aren't stretched · text avoids app overlays (red) · applying doesn't save yet, undo available")}
      footer={<div className="flex w-full items-center justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{tt("ยกเลิก", "Cancel")}</button>
        <button type="button" disabled={!picked.length} className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-40"
          onClick={() => onApply(Object.fromEntries(picked.map((t) => [t.key, previews[t.key][modes[t.key]]])), Object.fromEntries(picked.map((t) => [t.key, modes[t.key]])))}>
          {tt(`ใช้กับ ${picked.length} ขนาด`, `Apply to ${picked.length} sizes`)}
        </button>
      </div>}>
      <div className="space-y-4">
        {targets.map((t) => (
          <div key={t.key} className={`rounded-xl border p-3 ${skip[t.key] ? "border-slate-200 opacity-50" : "border-slate-200"}`}>
            <div className="mb-2 flex items-center gap-2 text-[13px]">
              <input type="checkbox" checked={!skip[t.key]} onChange={(e) => setSkip((s) => ({ ...s, [t.key]: !e.target.checked }))} aria-label={tt(`จัด ${t.label}`, `Lay out ${studioSizeLabel(t)}`)} />
              <span className="font-medium text-slate-700">{studioSizeLabel(t)}</span><span className="text-slate-400">{t.w}×{t.h}</span>
              {t.safe && <span className="rounded bg-rose-50 px-1.5 text-[11px] text-rose-600">{tt("มีส่วนที่แอปบัง", "Has app overlay")}</span>}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {LAYOUT_MODES.map((m) => {
                const on = modes[t.key] === m.key, auto = autoLayoutMode(src, t) === m.key;
                return (
                  <button key={m.key} type="button" disabled={!!skip[t.key]} onClick={() => setModes((s) => ({ ...s, [t.key]: m.key }))}
                    className={`rounded-lg border-2 p-2 text-left ${on ? "border-violet-500 bg-violet-50" : "border-transparent bg-slate-50 hover:border-slate-300"}`}>
                    <div className="flex h-40 items-center justify-center rounded bg-slate-200/60 p-1">
                      {previews[t.key]?.[m.key] && <CardPreview doc={previews[t.key][m.key]} maxHeight={150} safeArea={t.safe ?? null} />}
                    </div>
                    <div className="mt-1 text-[12px] font-medium text-slate-700">{tt(m.th, m.en)}{auto ? <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] text-violet-700">{tt("แนะนำ", "Recommended")}</span> : null}</div>
                    <div className="text-[11px] text-slate-400">{tt(m.hint, m.hint_en)}</div>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </ERPModal>
  );
}
