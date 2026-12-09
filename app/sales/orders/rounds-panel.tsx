"use client";
/**
 * 🚚 แผงรอบส่ง + โหมดเก็บเงิน ในใบสั่งขาย (รอบ 3 · เจ้าของเลือก 2026-12-09 · ข้อเสนอ 1-5)
 *   ใช้เฉพาะหน้า /sales/orders (โหมดอ่านใบ) · กติกา lib/so-delivery-rounds · API /api/so-orders/[id]/rounds
 *   แก้ไขได้ (จนกว่าจะส่ง/พิมพ์) · ลบ = เก็บไว้ก่อน + ย้อนกลับได้ · ส่งแล้วเปิดรอบกลับได้ · พิมพ์ใบส่งของต่อรอบ = ล็อก
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { DocPrintChip } from "@/components/doc-print-lock";
import type { DocLockState } from "@/lib/doc-print-lock";
import {
  COLLECT_MODES, PAY_STATUS, ROUND_STATUS, addDays, lineAllocation, orderShipState, roundAmount, roundLinesError, roundStatus, splitEvenly,
  type CollectMode, type OrderLine, type PayStatus, type Round, type RoundLine,
} from "@/lib/so-delivery-rounds";

type Data = { rounds: Round[]; deleted: { id: string; round_no: number; due_date: string | null; qty: number }[];
  collect_mode: CollectMode; payment_status: PayStatus; locks: Record<string, DocLockState> };

const TONE: Record<string, string> = {
  neutral: "bg-slate-100 text-slate-600", warning: "bg-amber-100 text-amber-800", success: "bg-emerald-100 text-emerald-800",
  danger: "bg-rose-100 text-rose-700", accent: "bg-blue-100 text-blue-700",
};
const n = (v: number) => v.toLocaleString("th-TH");
const money = (v: number) => "฿" + Math.round(v).toLocaleString("th-TH");
const dayText = (s: string | null) => (s ? new Date(s + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "ยังไม่ระบุวัน");
const todayIso = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
function dueTone(d: string | null): string {
  if (!d) return "text-slate-400";
  const diff = (new Date(d + "T00:00:00").getTime() - new Date(todayIso() + "T00:00:00").getTime()) / 86400000;
  return diff < 0 ? "text-rose-600 font-medium" : diff <= 3 ? "text-amber-700 font-medium" : "text-slate-500";
}
function dueHint(d: string | null): string {
  if (!d) return "";
  const diff = Math.round((new Date(d + "T00:00:00").getTime() - new Date(todayIso() + "T00:00:00").getTime()) / 86400000);
  return diff < 0 ? ` · เลย ${-diff} วัน` : diff === 0 ? " · วันนี้" : diff <= 7 ? ` · อีก ${diff} วัน` : "";
}

export function SoRoundsPanel({ orderId, orderNo, lines, canEdit, canShip, onChanged }: {
  orderId: string; orderNo: string | null;
  /** รายการของใบ (id = so_order_lines.id) + ขั้นงาน (0-4 · lib/so-order-stage) */
  lines: OrderLine[];
  canEdit: boolean; canShip: boolean;
  /** หลังส่งรอบ/เปลี่ยนกำหนดส่ง → โหลดใบใหม่ */
  onChanged?: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<null | { id: string | null; due_date: string; note: string; qty: Record<string, string> }>(null);
  const [split, setSplit] = useState<null | { n: string; start: string; gap: string }>(null);
  const [ship, setShip] = useState<null | { round: Round; invoice: boolean }>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/so-orders/${orderId}/rounds`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "โหลดรอบส่งไม่สำเร็จ");
      setData(j as Data);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดรอบส่งไม่สำเร็จ"); }
  }, [orderId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") void load(); };   // กลับจากแท็บพิมพ์ = ป้ายล็อกอัปเดต
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);

  const post = async (body: Record<string, unknown>, ok?: string): Promise<Record<string, unknown> | null> => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/so-orders/${orderId}/rounds`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error ?? "ทำรายการไม่สำเร็จ");
      if (ok) toast.success(ok);
      if (j.warning) toast.warning(String(j.warning));
      await load();
      return j as Record<string, unknown>;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return null; }
    finally { setBusy(false); }
  };

  const rounds = useMemo(() => data?.rounds ?? [], [data]);
  const alloc = useMemo(() => lineAllocation(lines, rounds), [lines, rounds]);
  const leftTotal = alloc.reduce((s, a) => s + a.left, 0);
  const plannedTotal = alloc.reduce((s, a) => s + a.planned, 0);
  const orderedTotal = alloc.reduce((s, a) => s + a.ordered, 0);
  const shipState = orderShipState(lines, rounds);
  const perRound = data?.collect_mode === "per_round";
  const lineById = useMemo(() => new Map(lines.map((l) => [l.id, l])), [lines]);
  const locked = (rid: string) => !!data?.locks?.[rid]?.locked;

  // ---- ตัวแก้รอบ ----
  const openEdit = (r: Round | null) => {
    const qty: Record<string, string> = {};
    if (r) for (const l of r.lines) qty[l.so_line_id] = String(l.qty);
    setEdit({ id: r?.id ?? null, due_date: r?.due_date ?? "", note: r?.note ?? "", qty });
  };
  const editAlloc = useMemo(() => (edit ? lineAllocation(lines, rounds, edit.id) : []), [edit, lines, rounds]);
  const editLines: RoundLine[] = edit ? Object.entries(edit.qty).map(([so_line_id, v]) => ({ so_line_id, qty: Number(v) || 0 })).filter((l) => l.qty > 0) : [];
  const editErr = edit ? roundLinesError(lines, rounds, edit.id, editLines) : null;
  const saveEdit = async () => {
    if (!edit || editErr) return;
    const j = await post({ action: "save_round", round: { id: edit.id, due_date: edit.due_date || null, note: edit.note, lines: editLines } }, edit.id ? "แก้รอบส่งแล้ว" : "เพิ่มรอบส่งแล้ว");
    if (j) { setEdit(null); onChanged?.(); }
  };

  // ---- ข้อเสนอ 3: แบ่งเท่า ๆ / ใส่ที่เหลือ ----
  const splitPreview = useMemo(() => (split ? splitEvenly(lines, rounds, Number(split.n) || 1, split.start || null, Number(split.gap) || 0) : []), [split, lines, rounds]);
  const doSplit = async () => {
    if (!splitPreview.length) return;
    const j = await post({ action: "add_rounds", rounds: splitPreview }, `เพิ่ม ${splitPreview.length} รอบแล้ว`);
    if (j) { setSplit(null); onChanged?.(); }
  };
  const addRemaining = async () => {
    const ls = alloc.filter((a) => a.left > 0).map((a) => ({ so_line_id: a.line.id, qty: a.left }));
    if (!ls.length) return;
    const last = [...rounds].map((r) => r.due_date).filter(Boolean).sort().pop() ?? null;
    if (await post({ action: "add_rounds", rounds: [{ due_date: last ? addDays(last, 7) : null, lines: ls }] }, "ใส่ที่เหลือเป็นรอบใหม่แล้ว")) onChanged?.();
  };

  const del = async (r: Round) => {
    if (!(await post({ action: "delete_round", round_id: r.id }))) return;
    onChanged?.();
    toast.undo(`ลบรอบ ${r.round_no} แล้ว`, async () => { if (await post({ action: "restore_round", round_id: r.id }, "กู้รอบคืนแล้ว")) onChanged?.(); });
  };
  const doShip = async () => {
    if (!ship) return;
    const j = await post({ action: "ship_round", round_id: ship.round.id, create_invoice: ship.invoice }, ship.invoice ? "ส่งรอบนี้แล้ว + ออกใบขาย" : "บันทึกว่าส่งรอบนี้แล้ว");
    if (j) {
      setShip(null); onChanged?.();
      if (j.so_number) toast.info(`ใบขาย ${String(j.so_number)}`);
    }
  };

  if (err) return <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{err} <button className="underline" onClick={() => void load()}>ลองใหม่</button></div>;
  if (!data) return <div className="mt-3 h-24 animate-pulse rounded-xl bg-slate-100" />;

  return (
    <section className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800"><Icon name="truck" /> รอบส่ง</span>
          {rounds.length > 0 && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] ${shipState === "full" ? TONE.success : shipState === "partial" ? TONE.warning : TONE.neutral}`}>
              {shipState === "full" ? "ส่งครบ" : shipState === "partial" ? "ส่งบางส่วน" : "ยังไม่ส่ง"}
            </span>
          )}
          {/* โหมดเก็บเงิน */}
          <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-[11px]" title="ตั้งได้ต่อใบสั่งขาย">
            {(Object.keys(COLLECT_MODES) as CollectMode[]).map((m) => (
              <button key={m} type="button" disabled={!canEdit || busy} title={COLLECT_MODES[m].hint}
                onClick={() => data.collect_mode !== m && void post({ action: "set_collect_mode", mode: m }, `เปลี่ยนเป็น${COLLECT_MODES[m].label}แล้ว`)}
                className={`px-2 py-1 ${data.collect_mode === m ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"} disabled:cursor-default`}>
                {COLLECT_MODES[m].label}
              </button>
            ))}
          </span>
          {!perRound && <PayChip value={data.payment_status} disabled={!canShip || busy} onChange={(v) => void post({ action: "set_payment", payment_status: v }, "อัปเดตสถานะชำระแล้ว")} />}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-1.5">
            {leftTotal > 0 && <button type="button" disabled={busy} onClick={() => setSplit({ n: "2", start: todayIso(), gap: "7" })}
              className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="grid-view" /> แบ่งเท่า ๆ</button>}
            {leftTotal > 0 && rounds.length > 0 && <button type="button" disabled={busy} onClick={() => void addRemaining()}
              className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50">ใส่ที่เหลือทั้งหมด</button>}
            <button type="button" disabled={busy || leftTotal <= 0} onClick={() => openEdit(null)} title={leftTotal <= 0 ? "ลงรอบครบทุกรายการแล้ว" : ""}
              className="h-8 rounded-lg border border-blue-200 px-2.5 text-xs text-blue-700 hover:bg-blue-50 disabled:opacity-40"><Icon name="add" /> เพิ่มรอบ</button>
          </div>
        )}
      </div>

      {rounds.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">ยังไม่แบ่งรอบ — ส่งครั้งเดียวทั้งใบตามเดิม · ถ้าลูกค้าให้ส่งหลายครั้ง กด “แบ่งเท่า ๆ” หรือ “เพิ่มรอบ”</p>
      ) : (
        <div className="mt-2 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(230px,1fr))]">
          {rounds.map((r) => {
            const st = roundStatus(r, lines);
            const isLocked = locked(r.id);
            const editable = canEdit && !r.shipped && !isLocked;
            return (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-800">รอบ {r.round_no}</span>
                  {canEdit && !r.shipped ? (
                    <select value={r.status_override ?? ""} disabled={busy} title="ค่าเริ่มต้น = คิดจากใบสั่งผลิต (ทุกรายการทำเสร็จ = พร้อมส่ง)"
                      onChange={(e) => void post({ action: "set_status", round_id: r.id, status: e.target.value || null }, "เปลี่ยนสถานะรอบแล้ว")}
                      className={`h-6 rounded-full border-0 px-2 text-[11px] ${TONE[ROUND_STATUS[st].tone]}`}>
                      <option value="">{ROUND_STATUS[st].label} (อัตโนมัติ)</option>
                      <option value="waiting">รอผลิต</option>
                      <option value="ready">พร้อมส่ง</option>
                    </select>
                  ) : <span className={`rounded-full px-2 py-0.5 text-[11px] ${TONE[ROUND_STATUS[st].tone]}`}>{ROUND_STATUS[st].label}</span>}
                </div>
                <div className={`mt-0.5 text-[11px] ${r.shipped ? "text-slate-500" : dueTone(r.due_date)}`}>
                  นัด {dayText(r.due_date)}{!r.shipped && dueHint(r.due_date)}{r.shipped && r.shipped_at ? ` · ส่งจริง ${dayText(r.shipped_at)}` : ""}
                </div>
                {r.note && <div className="mt-0.5 text-[11px] text-slate-500">{r.note}</div>}
                <table className="mt-1.5 w-full text-[12px]"><tbody>
                  {r.lines.map((l) => { const ol = lineById.get(l.so_line_id); return (
                    <tr key={l.so_line_id} className="border-t border-slate-100"><td className="py-0.5 pr-2 text-slate-700">{ol?.sku ?? ol?.product_name ?? "(รายการถูกลบ)"}</td><td className="py-0.5 text-right tabular-nums">{n(l.qty)}</td></tr>
                  ); })}
                </tbody></table>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap items-center gap-1">
                    {canShip && !r.shipped && <button type="button" disabled={busy} onClick={() => setShip({ round: r, invoice: true })}
                      className="h-7 rounded-lg border border-emerald-200 px-2 text-[11px] text-emerald-700 hover:bg-emerald-50"><Icon name="truck" /> ส่งรอบนี้</button>}
                    {canShip && r.shipped && <button type="button" disabled={busy} onClick={() => void post({ action: "reopen_round", round_id: r.id }, `เปิดรอบ ${r.round_no} กลับแล้ว`).then((j) => j && onChanged?.())}
                      className="h-7 rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50">เปิดรอบกลับ</button>}
                    <a href={`/print/so-round/${r.id}?so=${orderId}`} target="_blank" rel="noopener noreferrer" title="พิมพ์ใบส่งของรอบนี้ — พิมพ์แล้วรอบนี้ล็อก"
                      className="inline-flex h-7 items-center rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="print" /></a>
                    {editable && <button type="button" disabled={busy} onClick={() => openEdit(r)} aria-label="แก้รอบ"
                      className="h-7 rounded-lg border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="edit" /></button>}
                    {editable && <button type="button" disabled={busy} onClick={() => void del(r)} aria-label="ลบรอบ"
                      className="h-7 rounded-lg border border-rose-200 px-2 text-[11px] text-rose-600 hover:bg-rose-50"><Icon name="delete" /></button>}
                  </div>
                  <DocPrintChip state={data.locks?.[r.id]} />
                </div>
                {r.invoice_so_id && <div className="mt-1 text-[10px] text-blue-700">ออกใบขายแล้ว</div>}
                {perRound && (
                  <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px]">
                    <span className="tabular-nums text-slate-600">{money(roundAmount(r, lines))} <span className="text-slate-400">ก่อน VAT</span></span>
                    <PayChip value={r.payment_status} disabled={!canShip || busy} onChange={(v) => void post({ action: "set_payment", round_id: r.id, payment_status: v }, "อัปเดตสถานะชำระแล้ว")} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {rounds.length > 0 && (
        <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
          ยังไม่ได้ลงรอบ: <b className={leftTotal > 0 ? "font-medium text-amber-700" : "font-medium"}>{leftTotal > 0 ? `${n(leftTotal)} ชิ้น` : "ไม่มี"}</b>
          {" · "}รวมในรอบ {n(plannedTotal)} / สั่ง {n(orderedTotal)} <span className="text-slate-400">(ใส่เกินจำนวนสั่งไม่ได้)</span>
          {data.deleted.length > 0 && <button type="button" className="ml-2 underline" onClick={() => setShowDeleted((v) => !v)}>รอบที่ลบ ({data.deleted.length})</button>}
        </div>
      )}
      {showDeleted && data.deleted.length > 0 && (
        <div className="mt-1 space-y-1">
          {data.deleted.map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded-lg border border-dashed border-slate-200 px-2.5 py-1 text-[11px] text-slate-500">
              <span>รอบ {d.round_no} เดิม · นัด {dayText(d.due_date)} · {n(d.qty)} ชิ้น</span>
              {canEdit && <button type="button" disabled={busy} className="text-blue-700 underline" onClick={() => void post({ action: "restore_round", round_id: d.id }, "กู้รอบคืนแล้ว").then((j) => j && onChanged?.())}>กู้คืน</button>}
            </div>
          ))}
        </div>
      )}

      {/* ตัวแก้/เพิ่มรอบ */}
      <ERPModal open={!!edit} onClose={() => setEdit(null)} size="lg" title={edit?.id ? `แก้รอบส่ง · ${orderNo ?? ""}` : `เพิ่มรอบส่ง · ${orderNo ?? ""}`}
        footer={<>
          <button type="button" onClick={() => setEdit(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ยกเลิก</button>
          <button type="button" disabled={busy || !!editErr} onClick={() => void saveEdit()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm text-white hover:bg-blue-700 disabled:opacity-50">บันทึกรอบ</button>
        </>}>
        {edit && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-600">วันนัดส่ง<DateInput value={edit.due_date} onChange={(v) => setEdit({ ...edit, due_date: v })} className="mt-1 w-full" /></label>
              <label className="text-xs text-slate-600">โน้ตรอบนี้<input value={edit.note} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="ส่งสาขาบางนา" className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead><tr className="text-left text-[11px] text-slate-500"><th className="py-1">รายการ</th><th className="text-right">สั่ง</th><th className="text-right">รอบอื่น</th><th className="text-right">ใส่ได้อีก</th><th className="w-28 text-right">รอบนี้</th></tr></thead>
                <tbody>
                  {editAlloc.map((a) => {
                    const v = edit.qty[a.line.id] ?? "";
                    const over = (Number(v) || 0) > a.left + 1e-9;
                    return (
                      <tr key={a.line.id} className="border-t border-slate-100">
                        <td className="py-1 pr-2"><div className="text-slate-800">{a.line.sku ?? "-"}</div><div className="text-[11px] text-slate-500">{a.line.product_name}</div></td>
                        <td className="text-right tabular-nums">{n(a.ordered)}</td>
                        <td className="text-right tabular-nums text-slate-500">{n(a.planned)}</td>
                        <td className="text-right tabular-nums">{a.left > 0 ? <button type="button" className="text-blue-700 underline" onClick={() => setEdit({ ...edit, qty: { ...edit.qty, [a.line.id]: String(a.left) } })}>{n(a.left)}</button> : <span className="text-slate-400">0</span>}</td>
                        <td className="py-1 text-right">
                          <input type="number" min={0} step="any" inputMode="decimal" value={v} disabled={a.left <= 0 && !v}
                            onChange={(e) => setEdit({ ...edit, qty: { ...edit.qty, [a.line.id]: e.target.value } })}
                            className={`h-8 w-24 rounded-lg border px-2 text-right tabular-nums ${over ? "border-rose-400 bg-rose-50" : "border-slate-200"}`} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {editErr && editLines.length > 0 && <p className="text-xs text-rose-600">{editErr}</p>}
          </div>
        )}
      </ERPModal>

      {/* แบ่งเท่า ๆ */}
      <ERPModal open={!!split} onClose={() => setSplit(null)} size="md" title="แบ่งที่เหลือเป็นหลายรอบเท่า ๆ กัน"
        footer={<>
          <button type="button" onClick={() => setSplit(null)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ยกเลิก</button>
          <button type="button" disabled={busy || !splitPreview.length} onClick={() => void doSplit()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm text-white hover:bg-blue-700 disabled:opacity-50">เพิ่ม {splitPreview.length} รอบ</button>
        </>}>
        {split && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="text-xs text-slate-600">จำนวนรอบ<input type="number" min={1} max={20} value={split.n} onChange={(e) => setSplit({ ...split, n: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
              <label className="text-xs text-slate-600">รอบแรกส่ง<DateInput value={split.start} onChange={(v) => setSplit({ ...split, start: v })} className="mt-1 w-full" /></label>
              <label className="text-xs text-slate-600">ห่างกัน (วัน)<input type="number" min={0} value={split.gap} onChange={(e) => setSplit({ ...split, gap: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" /></label>
            </div>
            <div className="space-y-1">
              {splitPreview.map((p, i) => (
                <div key={i} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                  <b className="font-medium">รอบใหม่ {i + 1}</b> · นัด {dayText(p.due_date)} · {p.lines.map((l) => `${lineById.get(l.so_line_id)?.sku ?? "?"} ${n(l.qty)}`).join(" · ")}
                </div>
              ))}
              <p className="text-[11px] text-slate-500">แบ่งเฉพาะที่ยังไม่ได้ลงรอบ · เศษไปไว้รอบท้าย · แก้แต่ละรอบทีหลังได้</p>
            </div>
          </div>
        )}
      </ERPModal>

      {/* ยืนยันส่งรอบ */}
      <ConfirmDialog open={!!ship} onClose={() => setShip(null)} onConfirm={() => void doShip()} loading={busy}
        title={ship ? `ส่งรอบ ${ship.round.round_no} แล้ว?` : ""} confirmText="ยืนยันส่งรอบนี้"
        message={ship ? (
          <div className="space-y-2 text-sm">
            <p>{ship.round.lines.map((l) => `${lineById.get(l.so_line_id)?.sku ?? "?"} ${n(l.qty)}`).join(" · ")}</p>
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={ship.invoice} onChange={(e) => setShip({ ...ship, invoice: e.target.checked })} className="mt-1" />
              <span>ออกใบขายเฉพาะของในรอบนี้ให้เลย (ตัดสต็อก + ใบสั่งผลิตรู้ว่าส่งแล้ว) <span className="block text-[11px] text-slate-500">ไม่ติ๊ก = แค่บันทึกว่าส่งแล้ว (ออกใบขายเองทีหลัง)</span></span>
            </label>
            <p className="text-[11px] text-slate-500">เปิดรอบกลับได้ภายหลัง · ใบขายที่ออกไปแล้วต้องยกเลิกเองที่หน้าใบขาย</p>
          </div>
        ) : ""} />
    </section>
  );
}

function PayChip({ value, disabled, onChange }: { value: PayStatus; disabled: boolean; onChange: (v: PayStatus) => void }) {
  return (
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as PayStatus)} title="สถานะชำระ"
      className={`h-6 rounded-full border-0 px-2 text-[11px] ${TONE[PAY_STATUS[value].tone]} disabled:opacity-100`}>
      {(Object.keys(PAY_STATUS) as PayStatus[]).map((k) => <option key={k} value={k}>{PAY_STATUS[k].label}</option>)}
    </select>
  );
}
