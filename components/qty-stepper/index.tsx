"use client";

/**
 * ช่องจำนวนแบบเรียบ (ของกลาง · จ่ายงานเหมา 2026-12-11)
 *   ตัวเลขเดียว + ปุ่ม − + · ป้ายเล็ก "×2" เมื่อคูณอยู่ · กดตัวเลข = ป๊อปเล็ก: พิมพ์เอง / ปุ่ม ×k ÷k / กลับเท่าเดิม
 *   ชุดปุ่มคูณของทีม (ui_config qty_multipliers) แก้ได้ในป๊อป (⚙) — ใช้ร่วมทุกหน้าที่ใช้ช่องนี้
 *   factor = ตัวคูณสะสม (หน้าคุมเอง · เริ่มจากค่าเริ่มต้นของงานได้) · ไม่ส่ง onFactor = ไม่มีปุ่มคูณ
 *   quick = ปุ่ม ×k (ทุกตัวในชุด) + ÷ ตัวแรก โชว์ติดช่องเลย กดได้ทันที + ⚙ ตั้งชุดปุ่ม (2026-12-11 เจ้าของขอ)
 *   ใช้เมื่อ: ช่องจำนวนชิ้นในตาราง/การ์ดที่อยากให้ดูเรียบ · ห้ามใช้เมื่อ: ช่องเงิน (MoneyInput) · ช่องจำนวนในฟอร์มยาวที่พิมพ์อย่างเดียว
 */
import { useEffect, useState } from "react";
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { QTY_MULT_KEY, DEFAULT_MULTS, applyMult, cleanMults, multLabel, parseMults } from "@/lib/qty-multiply";

let multCache: number[] | null = null;
let multLoad: Promise<number[]> | null = null;
const subs = new Set<(v: number[]) => void>();
const loadMults = () => (multLoad ??= apiFetch(`/api/ui-config?key=${QTY_MULT_KEY}`).then((r) => r.json()).then((j) => (multCache = cleanMults(j?.value))).catch(() => (multCache = DEFAULT_MULTS)));
function useMults(): [number[], (v: number[]) => Promise<void>] {
  const [m, setM] = useState<number[]>(multCache ?? DEFAULT_MULTS);
  useEffect(() => { subs.add(setM); void loadMults().then(setM); return () => { subs.delete(setM); }; }, []);
  const save = async (v: number[]) => {
    const r = await apiFetch("/api/ui-config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: QTY_MULT_KEY, value: v }) });
    if (!r.ok) throw new Error("save");
    multCache = v; subs.forEach((f) => f(v));
  };
  return [m, save];
}

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });

export function QtyStepper({ value, onChange, factor = 1, onFactor, step = 1, min = 0, invalid = false, disabled = false, className = "", ariaLabel, quick = false }: {
  /** ปุ่มคูณ/หารติดช่อง (ไม่ต้องเปิดป๊อป) */
  quick?: boolean;
  value: number;
  onChange: (v: number) => void;
  /** ตัวคูณสะสม (ป้าย ×2) */
  factor?: number;
  /** เปลี่ยนตัวคูณ (ส่งมา = มีปุ่มคูณ/หารในป๊อป) */
  onFactor?: (f: number) => void;
  step?: number;
  min?: number;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [mults, saveMults] = useMults();
  const [draft, setDraft] = useState("");
  const [editSet, setEditSet] = useState<string | null>(null);
  const tag = multLabel(factor);
  const set = (v: number) => onChange(Math.max(min, Math.round(v * 10000) / 10000));
  const mult = (k: number) => { const r = applyMult(value, factor, k); set(r.value); onFactor?.(r.factor); };
  const saveSet = async (): Promise<void> => {
    const before = mults, next = parseMults(editSet ?? "");
    try { await saveMults(next); setEditSet(null); toast.undo(t("บันทึกชุดปุ่มคูณแล้ว", "Multiplier buttons saved"), () => saveMults(before)); }
    catch { toast.error(t("บันทึกชุดปุ่มคูณไม่สำเร็จ", "Couldn't save multiplier buttons")); }
  };
  const btn = "flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-40";
  const setEditor = (close?: () => void) => (
    <div className="space-y-1.5">
      <label className="block text-xs text-slate-500">{t("ปุ่มคูณ (คั่นด้วยจุลภาค · ใช้ทั้งทีม)", "Multiplier buttons (comma separated · team-wide)")}
        <input autoFocus value={editSet ?? ""} onChange={(e) => setEditSet(e.target.value)} className="mt-1 h-9 w-full rounded-md border border-slate-200 px-2 text-sm" placeholder="2, 4" />
      </label>
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={() => { setEditSet(null); close?.(); }} className="h-8 rounded-md border px-2 text-xs">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void saveSet().then(() => close?.())} className="h-8 rounded-md bg-slate-900 px-3 text-xs text-white">{t("บันทึก", "Save")}</button>
      </div>
    </div>
  );
  const chip = "h-7 rounded-md px-1.5 text-xs font-medium tabular-nums disabled:opacity-40";
  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
    <div className={`inline-flex h-9 items-center rounded-lg border bg-white ${invalid ? "border-rose-400" : "border-slate-200"}`}>
      <button type="button" className={btn} disabled={disabled || value <= min} onClick={() => set(value - step)} aria-label={t("ลด", "Decrease")}><Icon value="i:minus" size={14} /></button>
      <Popover align="left" panelClassName="w-60 rounded-xl border bg-white p-2 shadow-lg"
        trigger={(toggle) => (
          <button type="button" disabled={disabled} onClick={() => { setDraft(String(value)); setEditSet(null); toggle(); }} aria-label={ariaLabel ?? t("แก้จำนวน", "Edit quantity")}
            className="relative min-w-[3.5rem] flex-1 px-1 text-center text-sm font-semibold tabular-nums text-slate-800 hover:text-violet-700">
            {fmt(value)}
            {tag && <span className="absolute -right-1 -top-2 rounded-full bg-violet-600 px-1 text-[10px] font-semibold leading-4 text-white">{tag}</span>}
          </button>
        )}>
        {(close) => (
          <div className="space-y-2">
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const n = Number(draft); if (isFinite(n)) { set(n); close(); } }}>
              <input autoFocus inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value)} onFocus={(e) => e.target.select()}
                className="h-9 min-w-0 flex-1 rounded-md border border-slate-200 px-2 text-right text-sm tabular-nums" aria-label={t("พิมพ์จำนวน", "Type quantity")} />
              <button type="submit" className="h-9 rounded-md bg-slate-900 px-3 text-sm text-white">{t("ใช้", "Set")}</button>
            </form>
            {onFactor && (editSet == null ? (
              <>
                <div className="grid grid-cols-4 gap-1">
                  {mults.map((k) => <button key={`m${k}`} type="button" onClick={() => mult(k)} className="h-8 rounded-md border border-violet-200 text-sm font-medium text-violet-700 hover:bg-violet-50">×{fmt(k)}</button>)}
                  {mults.map((k) => <button key={`d${k}`} type="button" onClick={() => mult(1 / k)} className="h-8 rounded-md border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">÷{fmt(k)}</button>)}
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button type="button" disabled={factor === 1} onClick={() => mult(1 / (factor || 1))} className="rounded px-1.5 py-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40">{t("กลับเท่าเดิม", "Back to ×1")}</button>
                  <button type="button" onClick={() => setEditSet(mults.join(", "))} className="inline-flex items-center gap-1 rounded px-1.5 py-1 text-slate-500 hover:bg-slate-100" title={t("ตั้งชุดปุ่มคูณ (ใช้ทั้งทีม)", "Set multiplier buttons (team-wide)")}><Icon value="i:settings" size={13} />{t("ตั้งค่า", "Settings")}</button>
                </div>
              </>
            ) : setEditor())}
          </div>
        )}
      </Popover>
      <button type="button" className={btn} disabled={disabled} onClick={() => set(value + step)} aria-label={t("เพิ่ม", "Increase")}><Icon value="i:plus" size={14} /></button>
    </div>
    {quick && onFactor && (
      <div className="inline-flex items-center gap-0.5">
        {mults.map((k) => <button key={`q${k}`} type="button" disabled={disabled} onClick={() => mult(k)} className={`${chip} text-violet-700 hover:bg-violet-50`}>×{fmt(k)}</button>)}
        {mults[0] && <button type="button" disabled={disabled || value <= min} onClick={() => mult(1 / mults[0])} className={`${chip} text-slate-500 hover:bg-slate-100`}>÷{fmt(mults[0])}</button>}
        <Popover align="right" panelClassName="w-60 rounded-xl border bg-white p-2 shadow-lg"
          trigger={(toggle) => <button type="button" onClick={() => { setEditSet(mults.join(", ")); toggle(); }} title={t("ตั้งชุดปุ่มคูณ (ใช้ทั้งทีม)", "Set multiplier buttons (team-wide)")} aria-label={t("ตั้งชุดปุ่มคูณ", "Set multiplier buttons")} className="flex h-7 w-6 items-center justify-center rounded-md text-slate-300 hover:bg-slate-100 hover:text-slate-600"><Icon value="i:settings" size={12} /></button>}>
          {(close) => setEditor(close)}
        </Popover>
      </div>
    )}
    </div>
  );
}
