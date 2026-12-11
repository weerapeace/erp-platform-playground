"use client";
/**
 * จ่ายงานเหมา — คิวของหัวหน้า (2026-12-11 เจ้าของเลือก ข้อ 2, 3)
 *   PwConfirmQueue: งานที่พนักงานจ่ายเอง (จุดจ่ายงาน / ใบจดงาน) สถานะ "รอหัวหน้ายืนยัน" → ยืนยัน / แก้ / ปัดตก ทีละหลายแถว
 *     เกินจำนวนที่สั่ง = แถวแดง · ยืนยันแล้ว = เป็นงานจ่ายปกติ (ยังไม่นับค่าแรงจนรับคืน) · ย้อนกลับได้ (action restore)
 *   PwRateQueue: แถวรอใส่ราคา (needs_rate) → ใส่ทีละหลายแถว (ช่วย: ราคามาตรฐาน / ราคาล่าสุด) · ยังไม่นับค่าแรงจนกว่ามีราคา
 *   StationManager: ผูกเครื่องจุดจ่ายงาน (/api/station/admin · สิทธิ์ production.piecework)
 * ติ๊กหลายแถว = ของกลาง components/select-mode
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { SaveButton } from "@/components/save-button";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { SeatPersonPicker } from "@/components/seat-map";
import { apiFetch } from "@/lib/api";
import { openPieceworkLabels } from "@/lib/piecework-labels";
import type { PwRow } from "@/app/api/mo/piecework/batch/route";
import { pwBtn as btn, pwFmt as fmt, pwPersonLabel, type PwPerson } from "./pw-ui";

type Edit = { total_qty?: number; rate?: number; assignee_id?: string | null; assignee_name?: string };
const post = (body: unknown) => apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (r) => {
  const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "x"); return j.data as { ok: number; fail: string[]; before: Record<string, unknown>[] };
});
const sourceLabel = (s: string | undefined, t: (a: string, b: string) => string) => (s === "station" ? t("จุดจ่ายงาน", "Station") : s === "paper" ? t("ใบจดงาน", "Paper slip") : t("แอดมิน", "Admin"));

export function PwConfirmQueue({ craftsmen, departments, canEdit, canSetup, onChanged }: {
  craftsmen: PwPerson[]; departments: { id: string; name: string }[]; canEdit: boolean; canSetup: boolean; onChanged: () => void;
}) {
  const t = useT(); const toast = useToast();
  const [rows, setRows] = useState<PwRow[] | null>(null);
  const [over, setOver] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [personFor, setPersonFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stations, setStations] = useState(false); const [cards, setCards] = useState(false);
  const load = useCallback(async () => {
    try { const j = await apiFetch("/api/mo/piecework/batch?queue=confirm").then((r) => r.json()); setRows((j.data ?? []) as PwRow[]); setOver(new Set(j.over ?? [])); setSel(new Set()); setEdits({}); }
    catch { setRows([]); toast.error(t("โหลดคิวไม่สำเร็จ", "Couldn't load the queue")); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);
  const order = useMemo(() => (rows ?? []).map((r) => r.id), [rows]);
  const sm = useSelectMode({ order, selected: sel, onChange: setSel, enabled: canEdit });
  const val = (r: PwRow) => ({ qty: edits[r.id]?.total_qty ?? r.total_qty, rate: edits[r.id]?.rate ?? (r.needs_rate ? undefined : r.rate), name: edits[r.id]?.assignee_name ?? r.assignee_name });
  const setEdit = (id: string, e: Edit) => { setEdits((p) => ({ ...p, [id]: { ...p[id], ...e } })); setSel((s) => new Set(s).add(id)); };

  const run = async (action: "confirm" | "reject") => {
    const ids = [...sel]; if (!ids.length) return;
    if (action === "reject" && !(await askConfirm({ title: t(`ปัดตก ${ids.length} รายการ?`, `Reject ${ids.length} rows?`), message: t("ยังกดย้อนกลับได้ทันทีหลังปัดตก", "You can undo right after"), variant: "danger", confirmText: t("ปัดตก", "Reject") }))) return;
    setBusy(true);
    try {
      const d = await post({ action, ids, edits: ids.filter((id) => edits[id]).map((id) => ({ id, ...edits[id] })) });
      toast.undo(action === "confirm" ? t(`ยืนยันแล้ว ${d.ok} รายการ`, `Confirmed ${d.ok}`) : t(`ปัดตกแล้ว ${d.ok} รายการ`, `Rejected ${d.ok}`), async () => { await post({ action: "restore", rows: d.before }); void load(); onChanged(); });
      if (d.fail.length) toast.error(d.fail[0]);
      void load(); onChanged();
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  if (rows === null) return <div className="py-10 text-center text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">{t("งานที่พนักงานจ่ายเอง — ยืนยันแล้วถึงเป็นงานจ่ายจริง (ยังไม่นับค่าแรงจนยืนยัน)", "Self-dispatched jobs — they become real dispatches once confirmed (no wages until then)")}</span>
        <div className="flex-1" />
        <a href="/print/piecework-slip" target="_blank" rel="noreferrer" className={`${btn} h-8 border-slate-200 bg-white text-slate-600 no-underline`}><Icon value="i:printer" size={14} /> {t("พิมพ์ใบจดงาน", "Print job slips")}</a>
        <button type="button" onClick={() => setCards(true)} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}><Icon value="i:id-badge-2" size={14} /> {t("พิมพ์บัตรพนักงาน", "Print staff cards")}</button>
        <a href="/master/piecework-jobs" className={`${btn} h-8 border-slate-200 bg-white text-slate-600 no-underline`}><Icon value="i:barcode" size={14} /> {t("บาร์โค้ดงาน / ชุดงาน", "Job / set barcodes")}</a>
        {canSetup && <button type="button" onClick={() => setStations(true)} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}><Icon value="i:device-tablet" size={14} /> {t("เครื่องจุดจ่ายงาน", "Dispatch stations")}</button>}
        <button type="button" onClick={() => void load()} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}><Icon name="refresh" /> {t("โหลดใหม่", "Reload")}</button>
      </div>
      {sm.mode && <SelectModeBar count={sel.size} total={order.length} onAll={sm.selectAll} onClear={sm.exit} />}
      {!rows.length ? <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">{t("ไม่มีงานรอยืนยัน", "Nothing waiting for confirmation")}</div> : (
        <div className="space-y-1.5">
          {rows.map((r) => { const v = val(r); const bad = over.has(r.id); const on = sel.has(r.id); return (
            <div key={r.id} {...sm.pressProps(r.id)} className={`flex flex-wrap items-center gap-2 rounded-xl border p-2 ${bad ? "border-rose-300 bg-rose-50/60" : on ? "border-violet-300 bg-violet-50/40" : "border-slate-200 bg-white"}`}>
              {canEdit && <input type="checkbox" checked={on} onChange={() => {}} onClick={(e) => { e.stopPropagation(); sm.pick(r.id, e); }} aria-label={t("เลือก", "Select")} className="h-4 w-4" />}
              <HoverImage url={r.image_url ?? null} size={36} />
              <div className="min-w-[9rem] flex-1">
                <div className="text-sm"><span className="font-semibold text-slate-800">{r.job_name}</span> <span className="font-mono text-[12px] text-slate-500">{r.product_sku ?? r.mo_no}</span></div>
                <div className="text-[11px] text-slate-400">{r.mo_no} · {sourceLabel(r.source, t)} · {r.created_at.slice(0, 16).replace("T", " ")}{bad && <span className="ml-1 font-medium text-rose-600">· {t("เกินจำนวนที่สั่ง", "Over the ordered amount")}</span>}</div>
              </div>
              <button type="button" disabled={!canEdit} onClick={() => setPersonFor(r.id)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm hover:border-violet-400">{v.name ?? "-"}</button>
              <label className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm">{t("ชิ้น", "pcs")}<input type="number" min={0} step="any" disabled={!canEdit} value={v.qty} onChange={(e) => setEdit(r.id, { total_qty: Math.max(0, Number(e.target.value) || 0) })} className="w-16 text-right tabular-nums focus:outline-none" /></label>
              <label className={`flex h-9 items-center gap-1 rounded-lg border px-2 text-sm ${v.rate == null ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}>฿<input type="number" min={0} step="any" disabled={!canEdit} value={v.rate ?? ""} placeholder={t("รอราคา", "No rate")} onChange={(e) => setEdit(r.id, { rate: Math.max(0, Number(e.target.value) || 0) })} className="w-16 bg-transparent text-right tabular-nums focus:outline-none" /></label>
              <span className="w-20 text-right text-sm font-semibold tabular-nums text-slate-700">{v.rate != null ? `฿${fmt(v.qty * v.rate)}` : "–"}</span>
            </div>); })}
        </div>
      )}
      {sel.size > 0 && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
          <span className="text-sm text-slate-600">{t(`เลือก ${sel.size} รายการ`, `${sel.size} selected`)}</span>
          <div className="flex-1" />
          <button type="button" disabled={busy} onClick={() => void run("reject")} className={`${btn} border-rose-200 bg-white text-rose-600 hover:bg-rose-50`}><Icon value="i:x" size={14} /> {t("ปัดตก", "Reject")}</button>
          <SaveButton onSave={() => run("confirm")} saving={busy} label={t("ยืนยันที่เลือก", "Confirm selected")} />
        </div>
      )}
      <SeatPersonPicker open={!!personFor} onClose={() => setPersonFor(null)} people={craftsmen} departments={departments} canArrange={canSetup} title={t("เปลี่ยนคนรับงาน", "Change person")}
        onPick={(p) => { if (personFor) setEdit(personFor, { assignee_id: p.id, assignee_name: p.name }); }} />
      {stations && <StationManager onClose={() => setStations(false)} />}
      {cards && <StaffCardPrint people={craftsmen} departments={departments} onClose={() => setCards(false)} />}
    </div>
  );
}

export function PwRateQueue({ canEdit, onChanged }: { canEdit: boolean; onChanged: () => void }) {
  const t = useT(); const toast = useToast();
  const [rows, setRows] = useState<PwRow[] | null>(null);
  const [std, setStd] = useState<Record<string, number>>({}); const [last, setLast] = useState<Record<string, number>>({});
  const [val, setVal] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { const j = await apiFetch("/api/mo/piecework/batch?queue=rate").then((r) => r.json()); setRows((j.data ?? []) as PwRow[]); setStd(j.std ?? {}); setLast(j.last ?? {}); setVal({}); }
    catch { setRows([]); toast.error(t("โหลดคิวไม่สำเร็จ", "Couldn't load the queue")); }
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);
  const fillAll = (kind: "std" | "last") => { const next = { ...val }; let n = 0;
    for (const r of rows ?? []) { const v = r.job_id ? (kind === "std" ? std[r.job_id] : last[r.job_id]) : undefined; if (v != null && v > 0 && !next[r.id]) { next[r.id] = String(v); n++; } }
    setVal(next); toast.info(t(`ใส่ให้ ${n} แถว — ตรวจแล้วกดบันทึก`, `Filled ${n} rows — check, then save`)); };
  const filled = (rows ?? []).filter((r) => val[r.id] !== undefined && val[r.id] !== "");
  const save = async () => {
    if (!filled.length) return;
    setBusy(true);
    try {
      const d = await post({ action: "set_rates", rows: filled.map((r) => ({ id: r.id, rate: Number(val[r.id]) || 0 })) });
      toast.undo(t(`ใส่ราคาแล้ว ${d.ok} รายการ`, `Rates set for ${d.ok}`), async () => { await post({ action: "restore", rows: d.before }); void load(); onChanged(); });
      void load(); onChanged();
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };
  if (rows === null) return <div className="py-10 text-center text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">{t("แถวที่ยังไม่มีราคา — ยังไม่นับเข้าสรุปค่าแรงจนกว่าใส่ราคา", "Rows without a rate — not counted in wages until a rate is set")}</span>
        <div className="flex-1" />
        <button type="button" disabled={!rows.length || !canEdit} onClick={() => fillAll("std")} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}>{t("ใส่ราคามาตรฐานทุกแถวที่ว่าง", "Fill blanks with standard rate")}</button>
        <button type="button" disabled={!rows.length || !canEdit} onClick={() => fillAll("last")} className={`${btn} h-8 border-slate-200 bg-white text-slate-600`}>{t("ใส่ราคาล่าสุดทุกแถวที่ว่าง", "Fill blanks with last rate")}</button>
      </div>
      {!rows.length ? <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">{t("ไม่มีงานรอใส่ราคา", "No rows waiting for a rate")}</div> : (
        <div className="space-y-1.5">{rows.map((r) => { const s = r.job_id ? std[r.job_id] : undefined, l = r.job_id ? last[r.job_id] : undefined; const v = Number(val[r.id]) || 0; return (
          <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
            <HoverImage url={r.image_url ?? null} size={36} />
            <div className="min-w-[9rem] flex-1"><div className="text-sm"><span className="font-semibold text-slate-800">{r.job_name}</span> <span className="font-mono text-[12px] text-slate-500">{r.product_sku ?? r.mo_no}</span></div>
              <div className="text-[11px] text-slate-400">{r.assignee_name ?? "-"} · {fmt(r.total_qty)} {t("ชิ้น", "pcs")} · {r.status === "done" ? t("รับคืนแล้ว", "Returned") : t("กำลังทำ", "In progress")}</div></div>
            {s != null && s > 0 && <button type="button" disabled={!canEdit} onClick={() => setVal((p) => ({ ...p, [r.id]: String(s) }))} className="h-8 rounded-md bg-violet-50 px-2 text-[12px] text-violet-700">{t("มาตรฐาน", "Standard")} ฿{fmt(s)}</button>}
            {l != null && l > 0 && <button type="button" disabled={!canEdit} onClick={() => setVal((p) => ({ ...p, [r.id]: String(l) }))} className="h-8 rounded-md bg-slate-100 px-2 text-[12px] text-slate-600">{t("ล่าสุด", "Last")} ฿{fmt(l)}</button>}
            <label className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-sm">฿<input type="number" min={0} step="any" disabled={!canEdit} value={val[r.id] ?? ""} onChange={(e) => setVal((p) => ({ ...p, [r.id]: e.target.value }))} className="w-16 text-right tabular-nums focus:outline-none" /></label>
            <span className="w-20 text-right text-sm font-semibold tabular-nums text-slate-700">{val[r.id] ? `฿${fmt(v * r.total_qty)}` : "–"}</span>
          </div>); })}</div>
      )}
      {filled.length > 0 && (
        <div className="sticky bottom-0 z-10 flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">
          <span className="text-sm text-slate-600">{t(`ใส่ราคาแล้ว ${filled.length} แถว`, `${filled.length} rows filled`)}</span><div className="flex-1" />
          <SaveButton onSave={save} saving={busy} disabled={!canEdit} label={t("บันทึกทั้งหมด", "Save all")} showKeys />
        </div>
      )}
    </div>
  );
}

type Station = { id: string; name: string; token_hint: string | null; last_seen_at: string | null; revoked_at: string | null };
/** พิมพ์บัตรพนักงานมีบาร์โค้ด (รหัสพนักงานเดิม) — รูป + ชื่อเล่น/ชื่อ · ไม่มีข้อมูลส่วนตัว (เงินเดือน/เลขบัตร) · ใช้หน้าพิมพ์ป้ายกลาง */
function StaffCardPrint({ people, departments, onClose }: { people: PwPerson[]; departments: { id: string; name: string }[]; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [dept, setDept] = useState("");
  const withCode = useMemo(() => people.filter((p) => p.code), [people]);
  const list = useMemo(() => withCode.filter((p) => !dept || p.department_id === dept), [withCode, dept]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(withCode.map((p) => p.id)));
  const allOn = list.length > 0 && list.every((p) => sel.has(p.id));
  const toggleAll = () => setSel((s) => { const n = new Set(s); for (const p of list) { if (allOn) n.delete(p.id); else n.add(p.id); } return n; });
  const print = () => {
    const ok = openPieceworkLabels(list.filter((p) => sel.has(p.id)).map((p) => ({ code: p.code!, name: pwPersonLabel(p), sub: p.nickname ? p.name : null, image: p.photo ?? null, icon: "i:user" })));
    if (!ok) toast.error(t("ยังไม่ได้เลือกใคร", "Nobody selected")); else onClose();
  };
  return (
    <ERPModal open onClose={onClose} size="md" title={t("พิมพ์บัตรพนักงาน", "Print staff cards")}
      description={t("บัตรมีรูป ชื่อ และบาร์โค้ดรหัสพนักงาน — ยิงที่จุดจ่ายงานแทนการแตะหน้า (ไม่มีข้อมูลส่วนตัวบนบัตร)", "Cards show photo, name and the staff-code barcode — scan at the station instead of tapping a face (no personal data)")}
      footer={<div className="flex w-full items-center gap-2"><span className="text-sm text-slate-500">{t(`เลือก ${list.filter((p) => sel.has(p.id)).length} คน`, `${list.filter((p) => sel.has(p.id)).length} selected`)}</span><div className="flex-1" />
        <button type="button" onClick={print} className={`${btn} border-violet-600 bg-violet-600 font-medium text-white hover:bg-violet-700`}><Icon name="print" /> {t("พิมพ์", "Print")}</button></div>}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <select value={dept} onChange={(e) => setDept(e.target.value)} className="h-9 rounded-lg border border-slate-200 px-2 text-sm"><option value="">{t("ทุกแผนก", "All departments")}</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <label className="inline-flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={allOn} onChange={toggleAll} /> {t("เลือกทั้งหมดที่เห็น", "Select all shown")}</label>
      </div>
      <div className="grid max-h-[55vh] grid-cols-2 gap-1.5 overflow-auto sm:grid-cols-3">{list.map((p) => (
        <label key={p.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-sm ${sel.has(p.id) ? "border-violet-300 bg-violet-50" : "border-slate-200"}`}>
          <input type="checkbox" checked={sel.has(p.id)} onChange={() => setSel((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })} />
          <span className="min-w-0"><span className="block truncate font-medium text-slate-800">{pwPersonLabel(p)}</span><span className="block font-mono text-[11px] text-slate-400">{p.code}</span></span>
        </label>))}
        {!list.length && <div className="col-span-full py-6 text-center text-sm text-slate-400">{t("ไม่มีพนักงานที่มีรหัส", "No staff with a code")}</div>}
      </div>
    </ERPModal>
  );
}

/** ผูกเครื่องจุดจ่ายงาน: สร้าง → ได้ลิงก์ครั้งเดียว (เปิดบนแท็บเล็ต/คอมกลางแล้วเครื่องจำเอง) · ยกเลิก/ออกลิงก์ใหม่/ลบ */
function StationManager({ onClose }: { onClose: () => void }) {
  const t = useT(); const toast = useToast();
  const [list, setList] = useState<Station[] | null>(null);
  const [name, setName] = useState(""); const [link, setLink] = useState<string | null>(null);
  const api = (method: string, body?: unknown, q = "") => apiFetch(`/api/station/admin${q}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "x"); return j.data; });
  const load = useCallback(() => { api("GET").then((d) => setList(d as Station[])).catch(() => setList([])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(load, [load]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); load(); } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("ไม่สำเร็จ", "Failed")); } };
  return (
    <ERPModal open onClose={onClose} size="md" title={t("เครื่องจุดจ่ายงาน", "Dispatch stations")} description={t("คอม/แท็บเล็ต/มือถือกลางที่เปิดค้างให้พนักงานจ่ายงานให้ตัวเอง — ลิงก์ทำได้แค่บันทึกงานรอยืนยัน ไม่เห็นราคา", "Shared devices where staff dispatch jobs to themselves — the link can only record jobs awaiting confirmation and never shows rates")}>
      <div className="space-y-3">
        <div className="flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("ชื่อเครื่อง เช่น แท็บเล็ตหน้าห้องเย็บ", "Device name, e.g. sewing-room tablet")} className="h-9 flex-1 rounded-lg border border-slate-200 px-2 text-sm" />
          <button type="button" disabled={!name.trim()} onClick={() => void api("POST", { name }).then((d) => { setLink((d as { url: string }).url); setName(""); load(); }).catch((e) => toast.error(e.message))} className={`${btn} border-violet-600 bg-violet-600 text-white`}><Icon value="i:plus" size={14} /> {t("เพิ่มเครื่อง", "Add")}</button>
        </div>
        {link && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-sm">
          <div className="font-medium text-emerald-800">{t("ลิงก์ของเครื่องนี้ (โชว์ครั้งเดียว) — เปิดบนเครื่องกลาง แล้วเครื่องจะจำเอง", "This device's link (shown once) — open it on the shared device; it remembers itself")}</div>
          <div className="mt-1 flex gap-1"><input readOnly value={link} className="h-8 flex-1 rounded border border-emerald-200 bg-white px-2 font-mono text-[12px]" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" onClick={() => { void navigator.clipboard?.writeText(link); toast.success(t("คัดลอกแล้ว", "Copied")); }} className="h-8 rounded border border-emerald-300 bg-white px-2 text-[12px]">{t("คัดลอก", "Copy")}</button></div>
        </div>}
        {list === null ? <div className="text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div> : !list.length ? <div className="text-sm text-slate-400">{t("ยังไม่มีเครื่อง", "No devices yet")}</div> : list.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm">
            <Icon value="i:device-tablet" size={16} />
            <span className="flex-1 font-medium">{s.name} <span className="text-[11px] font-normal text-slate-400">…{s.token_hint ?? ""} · {s.last_seen_at ? t(`ใช้ล่าสุด ${s.last_seen_at.slice(0, 16).replace("T", " ")}`, `last used ${s.last_seen_at.slice(0, 16).replace("T", " ")}`) : t("ยังไม่เคยเปิด", "never opened")}</span></span>
            {s.revoked_at ? <span className="rounded bg-rose-50 px-1.5 text-[11px] text-rose-600">{t("ยกเลิกแล้ว", "Revoked")}</span> : null}
            <button type="button" onClick={() => void api("POST", { id: s.id, rotate: true }).then((d) => { setLink((d as { url: string }).url); load(); }).catch((e) => toast.error(e.message))} className="h-8 rounded border border-slate-200 px-2 text-[12px]">{t("ออกลิงก์ใหม่", "New link")}</button>
            {s.revoked_at ? <button type="button" onClick={() => void act(() => api("PATCH", { id: s.id, restore: true }), t("เปิดใช้แล้ว", "Restored"))} className="h-8 rounded border border-slate-200 px-2 text-[12px]">{t("เปิดใช้คืน", "Restore")}</button>
              : <button type="button" onClick={() => void act(() => api("PATCH", { id: s.id, revoke: true }), t("ยกเลิกเครื่องแล้ว", "Revoked"))} className="h-8 rounded border border-amber-300 px-2 text-[12px] text-amber-700">{t("ยกเลิก", "Revoke")}</button>}
            <button type="button" onClick={async () => { if (await askConfirm({ title: t(`ลบ ${s.name}?`, `Delete ${s.name}?`), message: t("ลิงก์ของเครื่องนี้จะใช้ไม่ได้ทันที", "Its link stops working immediately"), variant: "danger", confirmText: t("ลบ", "Delete") })) void act(() => api("DELETE", undefined, `?id=${s.id}`), t("ลบแล้ว", "Deleted")); }} className="h-8 rounded border border-rose-200 px-2 text-[12px] text-rose-600">{t("ลบ", "Delete")}</button>
          </div>
        ))}
      </div>
    </ERPModal>
  );
}
void pwPersonLabel;
