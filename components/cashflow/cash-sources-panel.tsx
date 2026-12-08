"use client";
/**
 * ที่มาของเงินเข้า-ออก (กระแสเงินสด › ตั้งค่า) — สเปกการเงินข้อ 3 · เจ้าของเลือกแบบ widget 2026-12-08
 * ทุกแหล่งในหน้าเดียว · ปุ่ม เข้า/ออก/ไม่นับ · ชื่อเป็นลิงก์ไปหน้าต้นทาง · ผิดทิศ = แถบเตือน ไม่นับจนกว่ายืนยัน
 * แหล่งใหม่เด้งขึ้นก่อน (ยังไม่เลือก = ไม่นับ) · เรียง 3 แบบ · กล่องสรุปพับ/กาง · ขอเพิ่มที่มาของเงิน (คัดลอก MD + เก็บในระบบ)
 *
 * ข้อมูล: โหลด GET /api/cashflow เอง (ช่วงเดียวกับหน้า) → meta.sources / meta.sourceRequests
 * บันทึก: POST /api/cashflow/sources (ชุดเดียวทั้งกลุ่ม · audit) → onChanged() ให้หน้ากระแสเงินสดคำนวณใหม่ทันที
 * ตัวคิดจริงอยู่ที่ lib/cashflow-sources (applySourceMap ใน loadCashflow) — หน้านี้แค่แสดง/เลือก
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { InfoHint } from "@/components/info-hint";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { THB, addDaysISO, todayISO } from "@/lib/cashflow";
import {
  CHOICE_LABEL, SOURCE_STATE_LABEL, sortSourceRows, sourceRequestMarkdown,
  type SourceChoice, type SourceRequest, type SourceRow, type SourceSort,
} from "@/lib/cashflow-sources";
import type { CashflowApiData } from "@/lib/cashflow-server";

export type CashSourcesQuery = { rangeDays: number; customerDays: number; supplierDays: number; rmbRate: number | null };

const SORTS: { key: SourceSort; label: string }[] = [
  { key: "system", label: "ตามระบบ" },
  { key: "type", label: "ตามประเภท" },
  { key: "name", label: "ตามชื่อ" },
];
const SORT_STORE = "erp-cashflow-sources-sort";

const CHOICE_STYLE: Record<SourceChoice, string> = {
  in: "bg-emerald-50 text-emerald-700 border-emerald-300",
  out: "bg-rose-50 text-rose-700 border-rose-300",
  off: "bg-slate-100 text-slate-700 border-slate-300",
};

export function CashSourcesPanel({ canManage, query, onChanged }: {
  canManage: boolean;
  query: CashSourcesQuery;
  /** หลังเปลี่ยน — ให้หน้ากระแสเงินสดโหลดใหม่ */
  onChanged: () => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [requests, setRequests] = useState<SourceRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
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

  /** ตั้งค่าแหล่ง — prev = ค่าก่อนหน้า (ไว้ย้อนกลับ) */
  const setChoice = async (row: SourceRow, dir: SourceChoice | null, confirmed = false, opts: { silent?: boolean } = {}) => {
    if (!canManage) { toast.warning("ต้องมีสิทธิ์จัดการกระแสเงินสดจึงจะเปลี่ยนได้"); return; }
    const prevDir = row.choice;
    const prevConfirmed = row.state === "counted" && row.wrongDir;
    setBusy(row.id);
    try {
      await post({ action: "set", sourceId: row.id, dir, confirmed });
      load(); onChanged();
      if (!opts.silent) {
        const msg = dir === null ? `"${row.label}" กลับเป็นยังไม่เลือก`
          : confirmed ? `ยืนยันแล้ว: "${row.label}" นับเป็นเงิน${CHOICE_LABEL[dir]}`
            : `"${row.label}" → ${CHOICE_LABEL[dir]}`;
        toast.undo(msg, async () => {
          try {
            await post({ action: "set", sourceId: row.id, dir: prevDir, confirmed: prevConfirmed });
            load(); onChanged();
          } catch (e) { toast.error((e as Error).message); }
        });
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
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

  const sorted = useMemo(() => sortSourceRows(rows, sort), [rows, sort]);

  const groups = useMemo(() => {
    const g: Record<"in" | "out" | "off", SourceRow[]> = { in: [], out: [], off: [] };
    for (const r of rows) {
      if (r.effective === "in") g.in.push(r);
      else if (r.effective === "out") g.out.push(r);
      else g.off.push(r);
    }
    return g;
  }, [rows]);
  const sumOf = (list: SourceRow[]) => list.reduce((s, r) => s + r.amount, 0);
  const totalIn = sumOf(groups.in), totalOut = sumOf(groups.out);
  const newCount = rows.filter((r) => r.state === "unchosen" || r.state === "wrong_pending").length;

  return (
    <section>
      <div className="flex items-start gap-2 mb-1 flex-wrap">
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-center gap-2">
            <h3 className="font-semibold text-slate-800">ที่มาของเงินเข้า-ออก</h3>
            <InfoHint>
              เลือกว่าแต่ละแหล่งนับเป็นเงินเข้า เงินออก หรือไม่นับ · ใช้ชุดเดียวทั้งกลุ่ม ทุกเครื่องเห็นเหมือนกัน ·
              เปลี่ยนแล้วการ์ดสรุป กราฟ ทุกแท็บ กระดานเงินสด และการเตือนเงินจะขาด คิดใหม่ทันที ·
              ยอดในหน้านี้ = ยอดในช่วง {query.rangeDays} วันข้างหน้าที่เลือกไว้ (รวมของค้างก่อนวันนี้)
            </InfoHint>
            {newCount > 0 && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">รอเลือก {newCount}</span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">ชื่อแหล่งกดไปหน้าต้นทางได้ · แหล่งใหม่ที่ยังไม่เลือก = ยังไม่นับ</p>
        </div>
        <button type="button" onClick={() => setReqOpen(true)}
                className="h-9 px-3 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5">
          <Icon value="i:plus" /> ขอเพิ่มที่มาของเงิน
        </button>
      </div>

      <div className="flex items-center gap-1.5 mt-2 mb-2 flex-wrap">
        <span className="text-xs text-slate-500">เรียง:</span>
        {SORTS.map((s) => (
          <button key={s.key} type="button" onClick={() => changeSort(s.key)}
                  className={`h-7 px-3 text-xs rounded-full border ${sort === s.key ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
            {s.label}
          </button>
        ))}
        {loading && <span className="text-xs text-slate-400 ml-1">กำลังคำนวณ…</span>}
      </div>

      {err && (
        <div className="mb-2 px-3 py-2 text-sm rounded-lg bg-rose-50 text-rose-700 flex items-center gap-2">
          <Icon value="i:alert-triangle" /> <span className="flex-1">{err}</span>
          <button type="button" onClick={load} className="text-xs underline">ลองใหม่</button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        {/* ---- รายการแหล่ง ---- */}
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          {!rows.length && loading && <div className="px-3 py-6 text-sm text-slate-400 text-center">กำลังโหลด…</div>}
          {sorted.map((r) => (
            <SourceRowView key={r.id} row={r} busy={busy === r.id} canManage={canManage}
                           expanded={!!expanded[r.id]} onToggleExpand={() => setExpanded((x) => ({ ...x, [r.id]: !x[r.id] }))}
                           onPick={(dir) => setChoice(r, dir)}
                           onConfirm={() => r.choice && r.choice !== "off" && setChoice(r, r.choice, true)}
                           onRevert={() => setChoice(r, r.normal)} />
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
              <button type="button" title="คัดลอกคำขอ (MD)"
                      onClick={() => copyText(sourceRequestMarkdown(q, q.by), toast)}
                      className="h-8 px-2 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
                <Icon value="i:copy" />
              </button>
              <button type="button" onClick={() => cancelRequest(q)}
                      className="h-8 px-2.5 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap">
                ยกเลิกคำขอ
              </button>
            </div>
          ))}
        </div>

        {/* ---- สรุป (พับ/กาง · เริ่มพับ) ---- */}
        <div className="grid gap-2 content-start">
          <SummaryBox title="เงินเข้า" list={groups.in} total={THB(totalIn)} tone="text-emerald-700"
                      open={!!openBox.in} onToggle={() => setOpenBox((x) => ({ ...x, in: !x.in }))} />
          <SummaryBox title="เงินออก" list={groups.out} total={THB(totalOut)} tone="text-rose-700"
                      open={!!openBox.out} onToggle={() => setOpenBox((x) => ({ ...x, out: !x.out }))} />
          <SummaryBox title="ไม่นับ / ยังไม่เลือก" list={groups.off} total={`${groups.off.length} แหล่ง`} tone="text-slate-600"
                      open={!!openBox.off} onToggle={() => setOpenBox((x) => ({ ...x, off: !x.off }))} showState />
          <div className="rounded-lg bg-slate-50 px-3 py-2.5">
            <div className="text-xs text-slate-500">ส่วนต่าง (เข้า − ออก)</div>
            <div className={`text-lg font-semibold ${totalIn - totalOut < 0 ? "text-rose-700" : "text-slate-800"}`}>{THB(totalIn - totalOut)}</div>
            <div className="text-[11px] text-slate-400">ไม่รวมเงินในบัญชีตั้งต้น</div>
          </div>
        </div>
      </div>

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
  row: SourceRow; busy: boolean; canManage: boolean; expanded: boolean;
  onToggleExpand: () => void; onPick: (d: SourceChoice) => void; onConfirm: () => void; onRevert: () => void;
}) {
  const active: SourceChoice | null = row.choice ?? (row.state === "counted" ? row.effective : null);
  const showWarn = row.wrongDir && row.choice && row.choice !== "off";
  const amountText = row.waiting && !row.count ? "ยังไม่มียอด"
    : row.count === 0 && row.amount === 0 ? "฿0" : THB(row.amount);
  return (
    <div className="border-t border-slate-100 first:border-t-0">
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5">
        <div className="flex-1 min-w-0 basis-full sm:basis-auto">
          <div className="flex items-center gap-1.5 flex-wrap">
            <a href={row.href} target="_blank" rel="noreferrer" className="text-sm text-blue-700 hover:underline">{row.label}</a>
            <Icon value="i:external-link" className="text-slate-400 text-xs" />
            {row.state === "unchosen" && <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">ใหม่ · ยังไม่เลือก = ไม่นับ</span>}
            {row.waiting && <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">รอข้อมูล</span>}
          </div>
          <p className={`text-xs text-slate-500 ${expanded ? "" : "truncate"}`}>
            {row.note}
            {row.members?.length ? ` · ร้านในก้อน: ${row.members.join(" · ")}` : ""}
            {expanded && row.updatedAt ? ` · เปลี่ยนล่าสุด ${new Date(row.updatedAt).toLocaleString("th-TH")}${row.updatedBy ? ` โดย ${row.updatedBy}` : ""}` : ""}
          </p>
          <button type="button" onClick={onToggleExpand} className="text-[11px] text-blue-600 hover:underline">{expanded ? "ย่อ" : "ดูต่อ"}</button>
        </div>
        <div className={`text-sm whitespace-nowrap text-right ${row.waiting && !row.count ? "text-slate-400" : "text-slate-800"}`}>
          {amountText}
          {row.count > 0 && <span className="text-[11px] text-slate-400"> · {row.count} รายการ</span>}
          {row.monthly ? <div className="text-[11px] text-slate-400">≈ {THB(row.monthly)}/เดือน</div> : null}
        </div>
        <div className="flex gap-1 whitespace-nowrap">
          {(["in", "out", "off"] as SourceChoice[]).map((d) => (
            <button key={d} type="button" disabled={busy || !canManage} onClick={() => active !== d && onPick(d)}
                    title={canManage ? undefined : "ต้องมีสิทธิ์จัดการกระแสเงินสด"}
                    className={`h-7 px-2.5 text-xs rounded-full border transition-colors disabled:cursor-not-allowed ${active === d ? CHOICE_STYLE[d] : "bg-white text-slate-500 border-slate-200 hover:bg-slate-50"} ${busy ? "opacity-60" : ""}`}>
              {CHOICE_LABEL[d]}
            </button>
          ))}
        </div>
      </div>
      {showWarn && (
        <div className="mx-3 mb-2.5 px-3 py-2 rounded-lg bg-amber-50 text-amber-800 text-xs flex items-center gap-2 flex-wrap">
          <Icon value="i:alert-triangle" />
          <span className="flex-1 min-w-[180px]">
            {row.state === "wrong_pending"
              ? `ปกติ "${row.label}" เป็นเงิน${CHOICE_LABEL[row.normal]} — เลือกเป็นเงิน${CHOICE_LABEL[row.choice as SourceChoice]} ยังไม่นับจนกว่าจะยืนยัน`
              : `ยืนยันแล้ว: นับเป็นเงิน${CHOICE_LABEL[row.choice as SourceChoice]} (ปกติเป็นเงิน${CHOICE_LABEL[row.normal]})`}
          </span>
          <button type="button" disabled={busy || !canManage} onClick={onRevert}
                  className="h-7 px-2.5 border border-amber-300 bg-white rounded-lg hover:bg-amber-100">เปลี่ยนกลับ</button>
          {row.state === "wrong_pending" && (
            <button type="button" disabled={busy || !canManage} onClick={onConfirm}
                    className="h-7 px-2.5 border border-amber-500 bg-amber-500 text-white rounded-lg hover:bg-amber-600">ยืนยัน</button>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryBox({ title, list, total, tone, open, onToggle, showState }: {
  title: string; list: SourceRow[]; total: string; tone: string; open: boolean; onToggle: () => void; showState?: boolean;
}) {
  return (
    <div className="rounded-lg bg-slate-50 px-3 py-2.5">
      <button type="button" onClick={onToggle} className="w-full flex items-center text-left">
        <span className="flex-1 text-xs text-slate-500">{title} ({list.length})</span>
        <Icon value={open ? "i:chevron-up" : "i:chevron-down"} className="text-slate-400" />
      </button>
      <div className={`text-lg font-semibold ${tone}`}>{total}</div>
      {open && (
        <div className="mt-1 space-y-0.5">
          {list.length === 0 && <div className="text-[11px] text-slate-400">ไม่มี</div>}
          {list.map((r) => (
            <div key={r.id} className="flex gap-2 text-[11px] text-slate-600">
              <span className="flex-1 min-w-0 truncate">{r.label}</span>
              <span className="whitespace-nowrap">{showState ? SOURCE_STATE_LABEL[r.state] : THB(r.amount)}</span>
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
