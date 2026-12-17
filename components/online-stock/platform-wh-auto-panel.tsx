"use client";
/**
 * ส่วน "ตัดคลังแพลตฟอร์มอัตโนมัติ" ในแท็บคลัง Shopee (รอบ 2 · เจ้าของสั่ง 2026-12-17 "เริ่มรอบ 2")
 *   สถานะ เปิด/ปิด + วันเริ่มตัด · เปิด = ต้องติ๊กยืนยันว่ากรอกยอดตั้งต้นแล้ว → ระบบกวาดออเดอร์ตั้งแต่วันนั้นทันที
 *   ปิด = หยุดตัดใบใหม่ (ไม่ย้อนของที่ตัดไปแล้ว) · แจ้งผลมีปุ่มย้อน = เปิดกลับวันเดิม
 *   รายการตัด/คืนล่าสุด (ตารางกลาง) · ออเดอร์ที่จับคู่ SKU ไม่ได้ (ตัดไม่ได้ ต้องไปจับคู่ก่อน)
 *   ของกลาง: ERPModal · ConfirmDialog · DateInput · DataTable · useToast · ข้อมูล /api/online-stock/platform-wh?auto=1 · 2 ภาษา
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import type { SaleMoveRow, SaleSyncResult } from "@/lib/platform-warehouse-server";
import { platformWhPost } from "./platform-wh-shipment-modal";

const n0 = (n: number) => n.toLocaleString("th-TH");
type Auto = { from: string | null; moves: SaleMoveRow[]; unmatched: { order_no: string; sku_code: string | null; qty: number }[] };
type MoveRow = SaleMoveRow & { kind_text: string } & Record<string, unknown>;

/** เวลาไทย → ISO · "2026-12-17" + "14:30" */
const bkkIso = (d: string, tm: string) => new Date(`${d}T${/^\d{1,2}:\d{2}$/.test(tm) ? tm.padStart(5, "0") : "00:00"}:00+07:00`).toISOString();
const bkkParts = (iso: string) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? "";
  return { d: `${g("year")}-${g("month")}-${g("day")}`, tm: `${g("hour")}:${g("minute")}` };
};

export function PlatformWhAutoPanel({ platform, pname, canEdit, onChanged }: { platform: string; pname: string; canEdit: boolean; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [auto, setAuto] = useState<Auto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showMoves, setShowMoves] = useState(false);
  const [d, setD] = useState(""); const [tm, setTm] = useState("00:00"); const [ack, setAck] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock/platform-wh?platform=${platform}&auto=1`);
      const j = await r.json(); if (!r.ok) throw new Error(j.error ?? t("โหลดไม่สำเร็จ", "Load failed"));
      setAuto(j as Auto);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Load failed")); }
    finally { setLoading(false); }
  }, [platform, t]);
  useEffect(() => { void load(); }, [load]);

  const fmt = (iso: string) => new Date(iso).toLocaleString(t("th-TH", "en-GB"), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Bangkok" });
  const summary = (r: SaleSyncResult | null) => r ? t(`ตรวจ ${n0(r.checked)} ใบ · ตัด ${n0(r.deducted)} ชิ้น · คืน ${n0(r.returned)} ชิ้น${r.unmatched ? ` · จับคู่ไม่ได้ ${n0(r.unmatched)} ชิ้น` : ""}`, `Checked ${n0(r.checked)} orders · deducted ${n0(r.deducted)} · returned ${n0(r.returned)}${r.unmatched ? ` · unmatched ${n0(r.unmatched)}` : ""}`) : "";

  const openEdit = () => {
    const p = auto?.from ? bkkParts(auto.from) : bkkParts(new Date().toISOString());
    setD(p.d); setTm(auto?.from ? p.tm : "00:00"); setAck(!!auto?.from); setEdit(true);
  };
  const setFrom = async (from: string | null, prev: string | null, withUndo: boolean) => {
    setBusy(true);
    try {
      const j = await platformWhPost({ action: "auto_set", platform, from }) as { result: SaleSyncResult | null };
      const msg = from ? t(`เปิดตัดคลัง ${pname} อัตโนมัติแล้ว · ${summary(j.result)}`, `Auto-deduct for ${pname} is on · ${summary(j.result)}`) : t(`ปิดตัดคลัง ${pname} อัตโนมัติแล้ว (ของที่ตัดไปแล้วไม่ย้อน)`, `Auto-deduct for ${pname} is off (past deductions stay)`);
      if (withUndo) toast.undo(msg, async () => { await platformWhPost({ action: "auto_set", platform, from: prev }); void load(); onChanged(); });
      else toast.success(msg);
      if (j.result?.errors.length) toast.warning(t(`มีบางรายการตัดไม่สำเร็จ ${j.result.errors.length} รายการ`, `${j.result.errors.length} lines failed`));
      setEdit(false); setConfirmOff(false); void load(); onChanged();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  const sweep = async () => {
    setBusy(true);
    try { const j = await platformWhPost({ action: "auto_sweep", platform }) as { result: SaleSyncResult }; toast.success(summary(j.result)); void load(); onChanged(); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ตรวจไม่สำเร็จ", "Check failed")); }
    finally { setBusy(false); }
  };

  const rows: MoveRow[] = useMemo(() => (auto?.moves ?? []).map((m) => ({ ...m, kind_text: m.type === "out" ? t("ตัด", "Deduct") : t("คืน", "Return") })), [auto, t]);
  const cols: ColumnDef<MoveRow>[] = useMemo(() => [
    { id: "created_at", accessorKey: "created_at", header: t("เวลา", "Time"), cell: ({ getValue }) => <span className="text-xs text-slate-500">{fmt(String(getValue()))}</span> },
    { id: "label", accessorKey: "label", header: t("ออเดอร์", "Order"), cell: ({ getValue }) => <span className="text-xs">{String(getValue() ?? "")}</span> },
    { id: "code", accessorKey: "code", header: "SKU", cell: ({ getValue }) => <span className="font-mono text-xs">{String(getValue())}</span> },
    { id: "kind_text", accessorKey: "kind_text", header: t("ตัด/คืน", "Type"), cell: ({ row: { original: m } }) => <span className={`text-xs font-medium ${m.type === "out" ? "text-rose-700" : "text-emerald-700"}`}>{m.kind_text}</span> },
    { id: "qty", accessorKey: "qty", header: t("จำนวน", "Qty"), meta: { summary: "sum" }, cell: ({ row: { original: m } }) => <span className="tabular-nums">{m.type === "out" ? "−" : "+"}{n0(m.qty)}</span> },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [t]);

  const on = !!auto?.from;
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${on ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon value={on ? "i:circle-check" : "i:player-pause"} className={on ? "text-emerald-600" : "text-slate-400"} />
        <div className="min-w-0 flex-1 text-sm">
          {loading && !auto ? <span className="text-slate-400">{t("กำลังโหลด…", "Loading…")}</span>
            : error ? <span className="text-rose-600">{error}</span>
            : on ? <><b>{t(`ตัดคลัง ${pname} อัตโนมัติ: เปิด`, `Auto-deduct ${pname} warehouse: on`)}</b> <span className="text-slate-600">· {t(`ออเดอร์ที่ ${pname} ส่งเอง สั่งตั้งแต่ ${fmt(auto!.from!)} · ยกเลิกแล้วคืนเข้าคลังให้เอง`, `orders ${pname} ships, placed from ${fmt(auto!.from!)} · cancelled orders are put back`)}</span></>
            : <><b>{t(`ตัดคลัง ${pname} อัตโนมัติ: ปิดอยู่`, `Auto-deduct ${pname} warehouse: off`)}</b> <span className="text-slate-600">· {t(`กรอกยอดตั้งต้นของคลัง ${pname} ก่อน แล้วค่อยเปิด`, `Enter the ${pname} opening stock first, then turn it on`)}</span></>}
        </div>
        {auto && auto.moves.length > 0 && <button type="button" onClick={() => setShowMoves((v) => !v)} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50">{showMoves ? t("ซ่อนรายการตัด", "Hide deductions") : t(`รายการตัดล่าสุด (${n0(auto.moves.length)})`, `Recent deductions (${n0(auto.moves.length)})`)}</button>}
        {canEdit && on && <button type="button" disabled={busy} onClick={() => void sweep()} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{t("ตรวจย้อนอีกรอบ", "Re-check")}</button>}
        {canEdit && auto && <button type="button" onClick={openEdit} className={`h-8 rounded-lg px-3 text-xs font-medium ${on ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>{on ? t("เปลี่ยนวันเริ่มตัด", "Change start") : t("เปิดตัดอัตโนมัติ", "Turn on")}</button>}
        {canEdit && on && <button type="button" onClick={() => setConfirmOff(true)} className="h-8 rounded-lg border border-rose-200 bg-white px-3 text-xs text-rose-700 hover:bg-rose-50">{t("ปิด", "Turn off")}</button>}
      </div>
      {on && auto!.unmatched.length > 0 && (
        <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t(`${n0(auto!.unmatched.length)} รายการในออเดอร์ที่ ${pname} ส่งเอง ตัดคลังไม่ได้ เพราะรหัสร้านไม่ตรงกับ SKU ในระบบ — แก้รหัสที่ร้านหรือจับคู่ที่แท็บจับคู่ แล้วกด "ตรวจย้อนอีกรอบ":`, `${n0(auto!.unmatched.length)} lines in ${pname}-shipped orders couldn't be deducted because the shop code doesn't match an ERP SKU — fix the code or match it, then press "Re-check":`)}{" "}
          {auto!.unmatched.slice(0, 8).map((u) => `${u.sku_code || t("(ไม่มีรหัส)", "(no code)")} ×${n0(u.qty)} #${u.order_no}`).join(" · ")}{auto!.unmatched.length > 8 ? " …" : ""}
        </div>
      )}
      {showMoves && (
        <div className="mt-2">
          <DataTable<MoveRow> data={rows} columns={cols} tableId={`platform-wh-sales-${platform}`} exportFilename={`platform-wh-sales-${platform}`} pageSize={20}
            searchPlaceholder={t("ค้นออเดอร์ / SKU", "Search order / SKU")} searchableKeys={["label", "code"]} emptyMessage={t("ยังไม่มีรายการตัด", "No deductions yet")}
            enableCards cardConfig={{ primary: "code", subtitle: "label", metrics: ["kind_text", "qty"] }} />
        </div>
      )}

      <ERPModal open={edit} onClose={() => !busy && setEdit(false)} size="md" title={on ? t("เปลี่ยนวันเริ่มตัด", "Change start time") : t(`เปิดตัดคลัง ${pname} อัตโนมัติ`, `Turn on auto-deduct for ${pname}`)}
        description={t(`ออเดอร์ที่ ${pname} แพ็คส่งเองจากคลังของมัน จะตัดคลัง ${pname} ในระบบให้ทุกครั้งที่ดึงออเดอร์ (ทุก ~15 นาที)`, `Orders ${pname} packs from its own warehouse are deducted from the ${pname} warehouse here on every order pull (~15 min)`)}
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEdit(false)} disabled={busy} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy || !d || !ack} onClick={() => void setFrom(bkkIso(d, tm), auto?.from ?? null, true)} className="h-9 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? t("กำลังตัด…", "Working…") : on ? t("บันทึก + ตรวจย้อน", "Save + re-check") : t("เปิด + ตัดย้อนตั้งแต่วันนั้น", "Turn on + deduct since then")}</button>
        </div>}>
        <div className="space-y-3 text-sm">
          <div>
            <div className="mb-1 text-xs font-medium text-slate-600">{t("ตัดออเดอร์ที่สั่งตั้งแต่ (เวลาไทย)", "Deduct orders placed from (Thai time)")}</div>
            <div className="flex flex-wrap gap-2">
              <DateInput value={d} onChange={setD} className="w-40" />
              <input value={tm} onChange={(e) => setTm(e.target.value)} placeholder="HH:MM" inputMode="numeric" className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-sm tabular-nums" aria-label={t("เวลา", "Time")} />
            </div>
            <p className="mt-1 text-xs text-slate-500">{t("ควรเป็นเวลาเดียวกับที่นับยอดตั้งต้น — ออเดอร์ก่อนหน้านั้นไม่ตัด · ย้ายวันไปข้างหน้าทีหลัง ใบที่ตัดไปแล้วไม่ย้อน", "Use the time you counted the opening stock — earlier orders aren't deducted · moving it later doesn't undo past deductions")}</p>
          </div>
          <label className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
            <span>{t(`กรอกยอดตั้งต้นของคลัง ${pname} แล้ว (ติ๊กสินค้าในตาราง → "ตั้งยอดคลัง ${pname}" หรือนำเข้าไฟล์ที่แท็บ ปรับ/นำเข้า ใส่คลัง WH-SHOPEE) — ถ้ายังไม่กรอก ยอดจะติดลบ`, `I've entered the ${pname} opening stock (tick products → "Set ${pname} stock", or import a file in the Adjust/Import tab with warehouse WH-SHOPEE) — otherwise stock goes negative`)}</span>
          </label>
        </div>
      </ERPModal>
      <ConfirmDialog open={confirmOff} onClose={() => setConfirmOff(false)} loading={busy} variant="danger" onConfirm={() => void setFrom(null, auto?.from ?? null, true)}
        title={t(`ปิดตัดคลัง ${pname} อัตโนมัติ?`, `Turn off auto-deduct for ${pname}?`)} confirmText={t("ปิด", "Turn off")}
        message={t("ออเดอร์ใหม่จะไม่ตัดคลังแล้ว · ของที่ตัดไปแล้วยังอยู่ (ไม่ย้อน) · ออเดอร์ที่ยกเลิกระหว่างปิดจะไม่คืนเข้าคลังจนกว่าจะเปิดใหม่ (เปิดแล้วระบบตรวจย้อนให้)", "New orders won't be deducted · past deductions stay · orders cancelled while off are put back when you turn it on again")} />
    </div>
  );
}
