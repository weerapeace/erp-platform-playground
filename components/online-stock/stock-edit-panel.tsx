"use client";
/**
 * ช่อง "แก้สต็อก" บนสุดของลิ้นชัก SKU (หน้าคลังสินค้าออนไลน์ · เจ้าของเลือกข้อเสนอ 1, 2, 3, 6 · 2026-12-18)
 *   แก้ได้ทุกคลังในที่เดียว (ออนไลน์ · สำเร็จ · Shopee) กรอกเฉพาะคลังที่จะแก้ · ตั้งยอดเป็น / เพิ่ม-ลด (ใส่ −5 = ลด 5)
 *   เหตุผลค่าเริ่ม "นับจริงแล้วไม่ตรง" (ไม่บังคับเลือก · ข้อ 6) · บันทึก = ชุดเดียว ลงประวัติ · แจ้งผลมุมจอมีปุ่มย้อนกลับ (ข้อ 3)
 *   ใช้ API ปรับสต๊อกเดิม /api/online-stock/adjust (preview ยอดเดิม → apply → undo ทั้งชุด) · สิทธิ์ stock.adjust · 2 ภาษา
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ADJUST_REASONS, ADJUST_REASON_LABEL, ADJUST_REASON_LABEL_EN, type AdjustReason } from "@/lib/stock-adjust";
import { editLine, type EditMode } from "@/lib/online-stock-entry";
import { WAREHOUSE_OPTIONS, postAdjust, notifyAdjustResult, type AdjustApplyResult } from "./adjust-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");

export function StockEditPanel({ skuId, code, pending, onSaved }: {
  skuId: string; code: string;
  /** ชิ้นที่จองให้ออเดอร์รอส่ง (โชว์ข้างคลังออนไลน์) */
  pending: number;
  /** บันทึก/ย้อนกลับแล้ว — ให้หน้าโหลดยอดใหม่ */
  onSaved: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState<EditMode>("set");
  const [reason, setReason] = useState<AdjustReason>("count");
  const [before, setBefore] = useState<Record<string, number> | null>(null);
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const loadBefore = useCallback(() => {
    setBefore(null);
    void postAdjust({ action: "preview", lines: WAREHOUSE_OPTIONS.map((w) => ({ sku_id: skuId, warehouse: w.code, mode: "add", qty: 1 })) })
      .then((j: { lines: { warehouse?: string | null; before: number }[] }) => setBefore(Object.fromEntries(WAREHOUSE_OPTIONS.map((w, i) => [w.code, j.lines[i]?.before ?? 0]))))
      .catch((e) => { setBefore({}); setErr(e instanceof Error ? e.message : t("โหลดยอดเดิมไม่ได้", "Couldn't load current stock")); });
  }, [skuId, t]);
  useEffect(() => { loadBefore(); setRaw({}); }, [loadBefore]);

  const lines = useMemo(() => WAREHOUSE_OPTIONS.map((w) => ({ w, b: before?.[w.code] ?? 0, res: editLine(mode, raw[w.code] ?? "", before?.[w.code] ?? 0) })), [before, raw, mode]);
  const ready = lines.filter((l) => l.res && !l.res.error && l.res.delta !== 0);
  const bad = lines.filter((l) => l.res?.error);

  const save = async () => {
    if (bad.length) { setErr(bad[0].res!.error); return; }
    if (!ready.length) { setErr(t("ยังไม่มีคลังที่เปลี่ยนยอด", "No warehouse changes yet")); return; }
    setBusy(true); setErr(null);
    try {
      const j = await postAdjust({ action: "apply", reason, note: null, source: "drawer", lines: ready.map((l) => ({ sku_id: skuId, warehouse: l.w.code, mode: l.res!.mode, qty: l.res!.qty })) }) as AdjustApplyResult;
      notifyAdjustResult(toast, t, j, () => { loadBefore(); onSaved(); });
      setRaw({}); loadBefore(); onSaved();
    } catch (e) { setErr(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-lg border border-blue-200 bg-blue-50/40 px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-xs font-semibold text-slate-700">{t("แก้สต็อก", "Edit stock")}</h3>
        <div className="ml-auto inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
          {(["set", "add"] as EditMode[]).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setRaw({}); setErr(null); }}
              className={`rounded-md px-2.5 py-1 ${mode === m ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}>
              {m === "set" ? t("ตั้งยอดเป็น", "Set to") : t("เพิ่ม / ลด", "Add / remove")}
            </button>
          ))}
        </div>
      </div>
      <table className="mt-1.5 w-full text-sm">
        <thead className="text-[11px] text-slate-500"><tr>
          <th className="py-1 text-left font-normal">{t("คลัง", "Warehouse")}</th>
          <th className="w-16 py-1 text-right font-normal">{t("ตอนนี้", "Now")}</th>
          <th className="w-28 py-1 text-right font-normal">{mode === "set" ? t("ยอดใหม่", "New qty") : t("+ / − ชิ้น", "+ / − pcs")}</th>
        </tr></thead>
        <tbody>{lines.map(({ w, b, res }) => (
          <tr key={w.code} className="border-t border-slate-200/70">
            <td className="py-1.5 pr-2 text-slate-700">{t(w.label, w.label_en)}{w.code === "WH-ONLINE" && pending > 0 && <span className="ml-1 text-[11px] text-slate-400">({t(`จอง ${n0(pending)}`, `${n0(pending)} reserved`)})</span>}</td>
            <td className="py-1.5 text-right tabular-nums text-slate-600">{before ? n0(b) : "…"}</td>
            <td className="py-1.5 text-right">
              <input type="number" inputMode="numeric" step={1} min={mode === "set" ? 0 : undefined} value={raw[w.code] ?? ""} disabled={!before || busy}
                onChange={(e) => { setRaw((p) => ({ ...p, [w.code]: e.target.value })); setErr(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
                placeholder="—" aria-label={t(`ยอดใหม่ ${w.label} ${code}`, `New qty ${w.label_en} ${code}`)}
                className={`h-8 w-24 rounded-md border bg-white px-2 text-right tabular-nums ${res?.error ? "border-rose-400" : "border-slate-300"}`} />
            </td>
          </tr>
        ))}</tbody>
      </table>
      {ready.length > 0 && (
        <div className="mt-1 text-xs text-slate-600">
          {ready.map((l) => `${t(l.w.label, l.w.label_en)} ${n0(l.b)} → ${n0(l.res!.after)} (${l.res!.delta > 0 ? "+" : ""}${n0(l.res!.delta)})`).join(" · ")}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)} aria-label={t("เหตุผล", "Reason")}
          className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs">
          {ADJUST_REASONS.map((r) => <option key={r} value={r}>{t("เหตุผล: ", "Reason: ")}{t(ADJUST_REASON_LABEL[r], ADJUST_REASON_LABEL_EN[r])}</option>)}
        </select>
        <button type="button" onClick={() => void save()} disabled={busy || !ready.length}
          className="h-8 rounded-md bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50">
          {busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}
        </button>
      </div>
      {err && <p className="mt-1 text-xs text-rose-600">{err}</p>}
      <p className="mt-1 text-[11px] text-slate-400">{t("ลงประวัติทุกครั้ง · ย้อนกลับได้จากแจ้งผลมุมจอ · ไม่ส่งอะไรขึ้นร้าน", "Always logged · undo from the corner notice · nothing is sent to shops")}</p>
    </section>
  );
}
