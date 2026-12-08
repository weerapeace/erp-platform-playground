"use client";
/**
 * ที่มาของเงินเข้า-ออก (กระแสเงินสด › ตั้งค่า) — สเปกการเงินข้อ 3 · เจ้าของเลือกแบบ widget 2026-12-08
 * ทุกแหล่งในหน้าเดียว · ปุ่ม เข้า/ออก/ไม่นับ · ชื่อเป็นลิงก์ไปหน้าต้นทาง · ผิดทิศ = แถบเตือน ไม่นับจนกว่ายืนยัน
 * แหล่งใหม่เด้งขึ้นก่อน (ยังไม่เลือก = ไม่นับ) · เรียง 3 แบบ · กล่องสรุปพับ/กาง · ขอเพิ่มที่มาของเงิน (คัดลอก MD + เก็บในระบบ)
 *
 * ข้อมูล: โหลด GET /api/cashflow เอง (ช่วงเดียวกับหน้า) → meta.sources / meta.sourceRequests
 * กดเลือก = จดไว้ก่อน (ยังไม่มีผล) → ปุ่ม "บันทึก" มีหน้ายืนยันบอกทุกแถวที่เปลี่ยน → POST /api/cashflow/sources { action:"setMany" }
 *   (ชุดเดียวทั้งกลุ่ม · audit ครั้งเดียว · ย้อนกลับได้จากแจ้งผล) → onChanged() ให้หน้ากระแสเงินสดคำนวณใหม่ทันที · "ล้างที่เลือก" = ทิ้งที่จดไว้
 * ตัวคิดจริงอยู่ที่ lib/cashflow-sources (applySourceMap ใน loadCashflow) — หน้านี้แค่แสดง/เลือก
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { InfoHint } from "@/components/info-hint";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { THB, addDaysISO, todayISO } from "@/lib/cashflow";
import { formatDate } from "@/lib/date";
import {
  CHOICE_LABEL, SOURCE_STATE_LABEL, resolveSource, sortSourceRows, sourceRequestMarkdown,
  type SourceChoice, type SourceRequest, type SourceRow, type SourceSort,
} from "@/lib/cashflow-sources";
import type { CashflowApiData } from "@/lib/cashflow-server";

export type CashSourcesQuery = { rangeDays: number; customerDays: number; supplierDays: number; rmbRate: number | null };

const SORTS: { key: SourceSort; label: string }[] = [
  { key: "system", label: "ตามระบบ" },
  { key: "type", label: "ตามประเภท (เข้า/ออก)" },
  { key: "name", label: "ตามชื่อ" },
];
const SORT_STORE = "erp-cashflow-sources-sort";

/** สีปุ่ม "นับเป็น" ตอนเลือกอยู่ (ดีไซน์หน้าที่มาของเงิน) */
const CHOICE_STYLE: Record<SourceChoice, string> = {
  in: "bg-[#15803D] text-white border-[#15803D] font-semibold",
  out: "bg-[#BE123C] text-white border-[#BE123C] font-semibold",
  off: "bg-slate-700 text-white border-slate-700 font-semibold",
};
/** ป้ายทิศปกติข้างชื่อ */
const NORMAL_CHIP: Record<"in" | "out", string> = { in: "bg-emerald-50 text-emerald-700", out: "bg-rose-50 text-rose-700" };

/** ที่เลือกไว้แต่ยังไม่บันทึก — dir:null = กลับเป็นยังไม่เคยเลือก */
type Staged = { dir: SourceChoice | null; confirmed: boolean };
type ViewRow = SourceRow & { staged: boolean };

const sameEntry = (row: SourceRow, s: Staged) =>
  row.choice === s.dir && (s.dir === null || s.dir === "off" || !row.wrongDir || (row.state === "counted") === s.confirmed);

export function CashSourcesPanel({ canManage, query, onChanged }: {
  canManage: boolean;
  query: CashSourcesQuery;
  /** หลังบันทึก — ให้หน้ากระแสเงินสดโหลดใหม่ */
  onChanged: () => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [requests, setRequests] = useState<SourceRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [askSave, setAskSave] = useState(false);
  const [staged, setStaged] = useState<Record<string, Staged>>({});
  const [sort, setSort] = useState<SourceSort>(() => {
    try { const v = localStorage.getItem(SORT_STORE); return (v === "type" || v === "name") ? v : "system"; } catch { return "system"; }
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [openBox, setOpenBox] = useState<Record<string, boolean>>({});
  const [reqOpen, setReqOpen] = useState(false);

  const load = useCallback(() => {
    setLoading(true); setErr(null);
    const from = todayISO();
    const qs = new URLSearchParams({
      from, to: addDaysISO(from, query.rangeDays),
      customerDays: String(query.customerDays), supplierDays: String(query.supplierDays),
    });
    if (query.rmbRate && query.rmbRate > 0) qs.set("rmbRate", String(query.rmbRate));
    apiFetch(`/api/cashflow?${qs}`)
      .then((r) => r.json())
      .then((j) => {
        if (j?.error) { setErr(j.error); return; }
        const meta = (j.data as CashflowApiData).meta;
        setRows(meta.sources ?? []);
        setRequests(meta.sourceRequests ?? []);
      })
      .catch(() => setErr("โหลดที่มาของเงินไม่สำเร็จ ลองใหม่อีกครั้ง"))
      .finally(() => setLoading(false));
  }, [query.rangeDays, query.customerDays, query.supplierDays, query.rmbRate]);

  useEffect(() => { load(); }, [load]);

  const changeSort = (s: SourceSort) => { setSort(s); try { localStorage.setItem(SORT_STORE, s); } catch { /* ไม่มีที่เก็บ */ } };

  const post = useCallback(async (body: Record<string, unknown>) => {
    const res = await apiFetch("/api/cashflow/sources", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const j = await res.json().catch(() => ({ error: "บันทึกไม่สำเร็จ" }));
    if (!res.ok || j?.error) throw new Error(j?.error || "บันทึกไม่สำเร็จ");
    return j.data;
  }, []);

  /** กดเลือก = จดไว้ก่อน (ยังไม่บันทึก) · กดกลับเป็นค่าเดิม = ลบออกจากที่จดไว้ */
  const stage = (row: SourceRow, s: Staged) => {
    if (!canManage) { toast.warning("ต้องมีสิทธิ์จัดการกระแสเงินสดจึงจะเปลี่ยนได้"); return; }
    setStaged((cur) => {
      const next = { ...cur };
      if (sameEntry(row, s)) delete next[row.id]; else next[row.id] = s;
      return next;
    });
  };

  /** แถวที่โชว์ = ค่าจริง + ที่จดไว้ (คิดสถานะใหม่ด้วยกติกาเดียวกับเซิร์ฟเวอร์ resolveSource) */
  const view = useMemo<ViewRow[]>(() => rows.map((r) => {
    const s = staged[r.id];
    if (!s) return { ...r, staged: false };
    const res = resolveSource(r, s.dir === null ? undefined : { dir: s.dir, confirmed: s.confirmed });
    return { ...r, ...res, staged: true };
  }), [rows, staged]);
  // เรียงจากค่าที่บันทึกแล้ว — กดเลือกแล้วแถวไม่กระโดดหนี
  const sorted = useMemo(() => {
    const byId = new Map(view.map((r) => [r.id, r]));
    return sortSourceRows(rows, sort).map((r) => byId.get(r.id) ?? { ...r, staged: false });
  }, [rows, view, sort]);
  const changes = useMemo(() => view.filter((r) => r.staged), [view]);

  const choiceText = (r: Pick<SourceRow, "choice" | "state" | "wrongDir">) =>
    r.choice === null ? "ยังไม่เลือก" : `${CHOICE_LABEL[r.choice]}${r.wrongDir ? (r.state === "counted" ? " (ยืนยันผิดทิศ)" : " (ผิดทิศ · รอยืนยัน)") : ""}`;

  const save = async () => {
    const before = rows.filter((r) => staged[r.id]);
    const items = Object.entries(staged).map(([sourceId, s]) => ({ sourceId, dir: s.dir, confirmed: s.confirmed }));
    const undoItems = before.map((r) => ({ sourceId: r.id, dir: r.choice, confirmed: r.state === "counted" && r.wrongDir }));
    setSaving(true);
    try {
      await post({ action: "setMany", items });
      setAskSave(false); setStaged({});
      load(); onChanged();
      toast.undo(`บันทึกที่มาของเงินแล้ว ${items.length} รายการ`, async () => {
        try { await post({ action: "setMany", items: undoItems }); load(); onChanged(); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) {
      toast.error((e as Error).message);
    } finally { setSaving(false); }
  };

  const cancelRequest = async (r: SourceRequest) => {
    try {
      const d = await post({ action: "cancelRequest", id: r.id });
      setRequests(d.requests ?? []);
      toast.undo(`ยกเลิกคำขอ "${r.name}" แล้ว`, async () => {
        try { const d2 = await post({ action: "restoreRequest", id: r.id }); setRequests(d2.requests ?? []); }
        catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  const groups = useMemo(() => {
    const g: Record<"in" | "out" | "off", ViewRow[]> = { in: [], out: [], off: [] };
    for (const r of view) {
      if (r.effective === "in") g.in.push(r);
      else if (r.effective === "out") g.out.push(r);
      else g.off.push(r);
    }
    return g;
  }, [view]);
  const sumOf = (list: SourceRow[]) => list.reduce((s, r) => s + r.amount, 0);
  const totalIn = sumOf(groups.in), totalOut = sumOf(groups.out);
  const diff = totalIn - totalOut;
  const newCount = view.filter((r) => r.state === "unchosen" || r.state === "wrong_pending").length;
  const toDate = addDaysISO(todayISO(), query.rangeDays);

  return (
    <section>
      <p className="text-xs text-slate-500">กระแสเงินสด › ตั้งค่า</p>
      <div className="flex items-start gap-3 mt-1 flex-wrap">
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-center gap-2">
            <h3 className="text-2xl font-bold text-slate-900">ที่มาของเงินเข้า-ออก</h3>
            <InfoHint>
              เลือกว่าแต่ละแหล่งนับเป็นเงินเข้า เงินออก หรือไม่นับ · ใช้ชุดเดียวทั้งกลุ่ม ทุกเครื่องเห็นเหมือนกัน ·
              กดเลือกได้หลายแถวก่อน แล้วกด “บันทึก” ทีเดียว (ยังไม่บันทึก = ยังไม่มีผล) ·
              บันทึกแล้วการ์ดสรุป กราฟ ทุกแท็บ กระดานเงินสด และการเตือนเงินจะขาด คิดใหม่ทันที
            </InfoHint>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">รายการทั้งหมดในระบบมารวมอยู่ตรงนี้ เลือกว่าแต่ละอย่างเป็น เงินเข้า เงินออก หรือไม่นับ</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={() => setReqOpen(true)}
                  className="min-h-[40px] px-3.5 text-sm font-semibold text-[#1E3A5F] border border-[#1E3A5F]/40 bg-sky-50 rounded-lg hover:bg-sky-100 inline-flex items-center gap-1.5">
            <Icon name="plus" size={15} /> ขอเพิ่มที่มาของเงิน
          </button>
          <button type="button" onClick={() => setStaged({})} disabled={!changes.length || saving}
                  className="min-h-[40px] px-3.5 text-sm font-semibold text-slate-800 border border-slate-200 bg-white rounded-lg hover:bg-slate-50 disabled:opacity-50">
            ล้างที่เลือก
          </button>
          <button type="button" onClick={() => setAskSave(true)} disabled={!changes.length || saving || !canManage}
                  title={canManage ? undefined : "ต้องมีสิทธิ์จัดการกระแสเงินสด"}
                  className="min-h-[40px] px-4 text-sm font-semibold text-white bg-[#1E3A5F] rounded-lg hover:brightness-110 disabled:opacity-50">
            บันทึก{changes.length ? ` (${changes.length})` : ""}
          </button>
        </div>
      </div>

      {(newCount > 0 || changes.length > 0) && (
        <div className="mt-3 px-4 py-2.5 rounded-xl border border-orange-200 bg-orange-50 text-sm text-orange-900">
          {newCount > 0 && <>ยังไม่ได้เลือก {newCount} รายการ (แถบสีส้ม) · รายการใหม่ในระบบจะเด้งมาตรงนี้ก่อนเสมอ ยังไม่เลือกจะยังไม่นับในกระแสเงินสด</>}
          {newCount > 0 && changes.length > 0 && " · "}
          {changes.length > 0 && <b>แก้ไว้ {changes.length} รายการ ยังไม่บันทึก — กด “บันทึก” ด้านบน</b>}
        </div>
      )}

      {err && (
        <div className="mt-3 px-3 py-2 text-sm rounded-lg bg-rose-50 text-rose-700 flex items-center gap-2">
          <Icon name="alert-triangle" size={15} /> <span className="flex-1">{err}</span>
          <button type="button" onClick={load} className="text-xs underline min-h-[32px]">ลองใหม่</button>
        </div>
      )}

      <div className="grid gap-4 mt-3 lg:grid-cols-[minmax(0,1fr)_400px]">
        {/* ---- รายการแหล่ง ---- */}
        <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
          <div className="flex items-center gap-1.5 px-3 py-2.5 border-b border-slate-100 flex-wrap">
            <span className="text-xs text-slate-500 mr-1">เรียงตาม</span>
            {SORTS.map((s) => (
              <button key={s.key} type="button" onClick={() => changeSort(s.key)}
                      className={`min-h-[32px] px-3 text-xs rounded-full border ${sort === s.key ? "bg-slate-900 text-white border-slate-900 font-semibold" : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"}`}>
                {s.label}
              </button>
            ))}
            {loading && <span className="text-xs text-slate-400 ml-1">กำลังคำนวณ…</span>}
          </div>
          <div className="hidden sm:flex items-center gap-3 px-3 py-2 border-b border-slate-100 text-xs text-slate-500">
            <span className="flex-1">รายการในระบบ</span>
            <span className="w-32 text-right">ยอด (ต้องรับ/จ่าย)</span>
            <span className="w-[13.5rem] text-center">นับเป็น</span>
          </div>
          {!rows.length && loading && <div className="px-3 py-6 text-sm text-slate-400 text-center">กำลังโหลด…</div>}
          {sorted.map((r) => (
            <SourceRowView key={r.id} row={r} canManage={canManage} busy={saving}
                           expanded={!!expanded[r.id]} onToggleExpand={() => setExpanded((x) => ({ ...x, [r.id]: !x[r.id] }))}
                           onPick={(dir) => stage(r, { dir, confirmed: false })}
                           onConfirm={() => r.choice && r.choice !== "off" && stage(r, { dir: r.choice, confirmed: true })}
                           onRevert={() => stage(r, { dir: r.normal, confirmed: false })} />
          ))}
          {requests.map((q) => (
            <div key={q.id} className="flex items-center gap-3 px-3 py-2.5 border-t border-slate-100">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm text-slate-800">{q.name}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">รอคนทำระบบ</span>
                </div>
                <p className="text-xs text-slate-500 truncate">
                  ขอเป็นเงิน{CHOICE_LABEL[q.dir]} · ไม่นับในยอด{q.note ? ` · ${q.note}` : ""}{q.by ? ` · ${q.by}` : ""}
                </p>
              </div>
              <button type="button" title="คัดลอกคำขอ (MD)" aria-label="คัดลอกคำขอ"
                      onClick={() => copyText(sourceRequestMarkdown(q, q.by), toast)}
                      className="min-h-[36px] px-2.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
                <Icon value="i:copy" />
              </button>
              <button type="button" onClick={() => cancelRequest(q)}
                      className="min-h-[36px] px-2.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap">
                ยกเลิกคำขอ
              </button>
            </div>
          ))}
        </div>

        {/* ---- สรุป (คิดจากที่เลือกไว้ รวมที่ยังไม่บันทึก) ---- */}
        <div className="grid gap-3 content-start">
          <SummaryBox title="เงินเข้า" list={groups.in} total={THB(totalIn)} tone="text-[#15803D]" bar="border-t-[#15803D]"
                      open={!!openBox.in} onToggle={() => setOpenBox((x) => ({ ...x, in: !x.in }))} />
          <SummaryBox title="เงินออก" list={groups.out} total={THB(totalOut)} tone="text-[#BE123C]" bar="border-t-[#BE123C]"
                      open={!!openBox.out} onToggle={() => setOpenBox((x) => ({ ...x, out: !x.out }))} />
          <SummaryBox title="ไม่นับในกระแสเงินสด" list={groups.off} total={`${groups.off.length} รายการ`} tone="text-slate-700" bar="border-t-slate-400" small
                      open={!!openBox.off} onToggle={() => setOpenBox((x) => ({ ...x, off: !x.off }))} showState />
          <div className="rounded-2xl bg-slate-900 text-white px-4 py-4 flex items-center justify-between gap-3">
            <span className="text-sm">ส่วนต่าง (เข้า − ออก)</span>
            <span className="text-2xl font-bold tabular-nums">{diff > 0 ? "+" : ""}{THB(diff)}</span>
          </div>
          <p className="text-[11px] text-slate-500">
            ยอดจากหน้ากระแสเงินสดจริง (ต้องรับ/ต้องจ่ายถึงปลายช่วง {formatDate(toDate)}) · ไม่รวมเงินในบัญชีตั้งต้น
            {changes.length > 0 && " · ตัวเลขนี้รวมที่เลือกไว้แต่ยังไม่บันทึกแล้ว"}
          </p>
        </div>
      </div>

      <ConfirmDialog open={askSave} onClose={() => setAskSave(false)} onConfirm={save} loading={saving} confirmText="บันทึก"
        title={`บันทึกที่มาของเงิน ${changes.length} รายการ?`}
        message={
          <div className="space-y-1.5 text-sm">
            <p className="text-slate-600">ใช้ชุดเดียวทั้งกลุ่ม — การ์ดสรุป กราฟ กระดาน และการเตือนเงินจะขาด คิดใหม่ทันที · บันทึกแล้วกด “ย้อนกลับ” ได้</p>
            <ul className="space-y-1">
              {changes.map((r) => {
                const before = rows.find((x) => x.id === r.id);
                return (
                  <li key={r.id} className="flex gap-2 flex-wrap">
                    <span className="font-medium text-slate-800">{r.label}</span>
                    <span className="text-slate-500">{before ? choiceText(before) : "—"} → <b className="text-slate-800">{choiceText(r)}</b></span>
                  </li>
                );
              })}
            </ul>
          </div>
        } />

      <RequestModal open={reqOpen} onClose={() => setReqOpen(false)}
                    onSubmit={async (v) => {
                      const d = await post({ action: "request", ...v });
                      setRequests(d.requests ?? []);
                      await copyText(sourceRequestMarkdown(v, d.request?.by), toast, "คัดลอกคำขอแล้ว — วางส่งคนทำระบบได้เลย · รายการขึ้นท้ายลิสต์เป็น \"รอคนทำระบบ\"");
                    }} />
    </section>
  );
}

function SourceRowView({ row, busy, canManage, expanded, onToggleExpand, onPick, onConfirm, onRevert }: {
  row: ViewRow; busy: boolean; canManage: boolean; expanded: boolean;
  onToggleExpand: () => void; onPick: (d: SourceChoice) => void; onConfirm: () => void; onRevert: () => void;
}) {
  const active: SourceChoice | null = row.choice ?? (row.state === "counted" ? row.effective : null);
  const showWarn = row.wrongDir && row.choice && row.choice !== "off";
  const unchosen = row.state === "unchosen";
  const amountText = row.waiting && !row.count ? "ยังไม่มียอด"
    : row.count === 0 && row.amount === 0 ? "฿0" : THB(row.amount);
  const dot = row.effective === "in" ? "bg-[#15803D]" : row.effective === "out" ? "bg-[#BE123C]" : "bg-slate-300";
  const amountTone = row.waiting && !row.count ? "text-slate-400 font-normal" : row.effective === "in" ? "text-[#15803D]" : row.effective === "out" ? "text-[#BE123C]" : "text-slate-500";
  return (
    <div className={`border-t border-slate-100 first:border-t-0 ${unchosen ? "bg-orange-50/70 border-l-4 border-l-orange-400" : ""}`}>
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 px-3 py-3">
        <div className="flex-1 min-w-0 basis-full sm:basis-auto">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
            <a href={row.href} target="_blank" rel="noreferrer" className="text-[15px] font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-700 inline-flex items-center gap-1">
              {row.label}<Icon name="external-link" size={12} className="text-slate-500" />
            </a>
            <span className={`text-[11px] px-2 py-0.5 rounded-full ${NORMAL_CHIP[row.normal]}`}>เงิน{CHOICE_LABEL[row.normal]}</span>
            {unchosen && <span className="text-[11px] px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">ใหม่ · ยังไม่เลือก = ไม่นับ</span>}
            {row.waiting && <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">รอข้อมูล</span>}
            {row.staged && <span className="text-[11px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">แก้แล้ว · ยังไม่บันทึก</span>}
          </div>
          <div className="flex items-start gap-2">
            <p className={`text-xs text-slate-500 flex-1 min-w-0 ${expanded ? "" : "truncate"}`}>
              {row.count > 0 && `${row.count} ใบ · `}{row.note}
              {row.members?.length ? ` · ร้านในก้อน: ${row.members.join(" · ")}` : ""}
              {row.monthly ? ` · ≈ ${THB(row.monthly)}/เดือน` : ""}
              {expanded && row.updatedAt ? ` · เปลี่ยนล่าสุด ${new Date(row.updatedAt).toLocaleString("th-TH")}${row.updatedBy ? ` โดย ${row.updatedBy}` : ""}` : ""}
            </p>
            <button type="button" onClick={onToggleExpand} className="text-xs font-semibold text-slate-700 hover:underline shrink-0">{expanded ? "ย่อ" : "ดูต่อ"}</button>
          </div>
        </div>
        <div className={`text-base font-bold tabular-nums whitespace-nowrap sm:w-32 sm:text-right ${amountTone}`}>{amountText}</div>
        <div className="grid grid-cols-3 gap-1.5 w-full sm:w-[13.5rem]">
          {(["in", "out", "off"] as SourceChoice[]).map((d) => (
            <button key={d} type="button" disabled={busy || !canManage} onClick={() => active !== d && onPick(d)}
                    aria-pressed={active === d} title={canManage ? undefined : "ต้องมีสิทธิ์จัดการกระแสเงินสด"}
                    className={`min-h-[40px] px-2 text-sm rounded-lg border transition-colors disabled:cursor-not-allowed ${active === d ? CHOICE_STYLE[d] : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"}`}>
              {d === "off" ? "ไม่นับ" : `เงิน${CHOICE_LABEL[d]}`}
            </button>
          ))}
        </div>
      </div>
      {showWarn && (
        <div className="mx-3 mb-3 px-3 py-2 rounded-lg bg-amber-50 text-amber-800 text-xs flex items-center gap-2 flex-wrap">
          <Icon name="alert-triangle" size={14} />
          <span className="flex-1 min-w-[180px]">
            {row.state === "wrong_pending"
              ? `ปกติ "${row.label}" เป็นเงิน${CHOICE_LABEL[row.normal]} — เลือกเป็นเงิน${CHOICE_LABEL[row.choice as SourceChoice]} ยังไม่นับจนกว่าจะยืนยัน`
              : `ยืนยันแล้ว: นับเป็นเงิน${CHOICE_LABEL[row.choice as SourceChoice]} (ปกติเป็นเงิน${CHOICE_LABEL[row.normal]})`}
          </span>
          <button type="button" disabled={busy || !canManage} onClick={onRevert}
                  className="min-h-[36px] px-2.5 border border-amber-300 bg-white rounded-lg hover:bg-amber-100">เปลี่ยนกลับ</button>
          {row.state === "wrong_pending" && (
            <button type="button" disabled={busy || !canManage} onClick={onConfirm}
                    className="min-h-[36px] px-2.5 border border-amber-500 bg-amber-500 text-white rounded-lg hover:bg-amber-600">ยืนยัน</button>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryBox({ title, list, total, tone, bar, open, onToggle, showState, small }: {
  title: string; list: SourceRow[]; total: string; tone: string; bar: string; open: boolean; onToggle: () => void; showState?: boolean; small?: boolean;
}) {
  return (
    <div className={`rounded-2xl border border-slate-200 border-t-4 ${bar} bg-white px-4 py-3.5`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-base ${small ? "text-slate-700" : `font-semibold ${tone}`}`}>{title}</span>
        <span className={`${small ? "text-sm text-slate-700" : `text-2xl font-bold ${tone}`} tabular-nums`}>{total}</span>
      </div>
      <button type="button" onClick={onToggle} aria-expanded={open} className="mt-1 min-h-[32px] text-xs font-semibold text-[#1E3A5F] inline-flex items-center gap-1">
        {list.length ? `ดู ${list.length} รายการ` : "ดูรายการ"} <Icon name={open ? "chevron-up" : "chevron-down"} size={13} />
      </button>
      {open && (
        <div className="mt-1 space-y-0.5">
          {list.length === 0 && <div className="text-[11px] text-slate-400">ไม่มี</div>}
          {list.map((r) => (
            <div key={r.id} className="flex gap-2 text-xs text-slate-600">
              <span className="flex-1 min-w-0 truncate">{r.label}</span>
              <span className="whitespace-nowrap tabular-nums">{showState ? SOURCE_STATE_LABEL[r.state] : THB(r.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function RequestModal({ open, onClose, onSubmit }: {
  open: boolean; onClose: () => void;
  onSubmit: (v: { name: string; dir: "in" | "out"; note: string }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [dir, setDir] = useState<"in" | "out">("in");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setName(""); setDir("in"); setNote(""); setErr(null); } }, [open]);

  const submit = async () => {
    if (!name.trim()) { setErr("ใส่ชื่อที่มาของเงินก่อน"); return; }
    setSaving(true); setErr(null);
    try { await onSubmit({ name: name.trim(), dir, note: note.trim() }); onClose(); }
    catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title="ขอเพิ่มที่มาของเงิน" size="sm" storageKey="cashflow-source-request"
              description="ระบบยังไม่มีแหล่งนี้ — ส่งคำขอให้คนทำระบบ (คำขอขึ้นท้ายลิสต์เป็น &quot;รอคนทำระบบ&quot; ไม่นับในยอด)"
              hasUnsavedChanges={!!(name.trim() || note.trim())}
              footer={
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={onClose} className="h-9 px-4 text-sm border border-slate-200 rounded-lg hover:bg-slate-50">ยกเลิก</button>
                  <button type="button" onClick={submit} disabled={saving}
                          className="h-9 px-4 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5">
                    <Icon value="i:copy" /> {saving ? "กำลังบันทึก…" : "คัดลอกคำขอ (MD)"}
                  </button>
                </div>
              }>
      <div className="space-y-3">
        <div>
          <label className="text-xs text-slate-500">ชื่อที่มาของเงิน *</label>
          <input value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} placeholder="ค่าขนส่ง Flash รายเดือน"
                 className="w-full h-9 px-2.5 text-sm border border-slate-200 rounded-lg mt-1" />
        </div>
        <div>
          <label className="text-xs text-slate-500">นับเป็น</label>
          <div className="flex gap-1.5 mt-1">
            {(["in", "out"] as const).map((d) => (
              <button key={d} type="button" onClick={() => setDir(d)}
                      className={`h-8 px-3 text-xs rounded-full border ${dir === d ? CHOICE_STYLE[d] : "bg-white text-slate-500 border-slate-200"}`}>
                เงิน{CHOICE_LABEL[d]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="text-xs text-slate-500">หมายเหตุ</label>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="ดูยอดได้จากหน้าไหน จ่าย/รับรอบไหน"
                    className="w-full px-2.5 py-2 text-sm border border-slate-200 rounded-lg mt-1" />
        </div>
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

async function copyText(text: string, toast: ReturnType<typeof useToast>, okMsg = "คัดลอกคำขอ (MD) แล้ว") {
  try { await navigator.clipboard.writeText(text); toast.success(okMsg); }
  catch { toast.warning("คัดลอกอัตโนมัติไม่ได้ — คำขอบันทึกไว้แล้ว กดปุ่มคัดลอกที่แถวคำขออีกครั้ง"); }
}
