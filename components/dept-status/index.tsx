"use client";

// ============================================================
// หน้าสถานะแผนก (ของกลาง · /status/<แผนก>) — "เช็คสถานะ…" ทุกแผนกใช้หน้าเดียวกัน
//   ข้อมูล = GET /api/dept-status/<แผนก> (ก้อนเดียวกับที่ Claude ได้จาก department_summary — lib/dept-status-server)
//   การ์ด 1 ใบ = 1 หน้าในเมนูแผนก: ตัวเลขต่อสถานะ + รายการ เลยกำหนดก่อน + ลิงก์เปิดหน้าเต็ม · หน้าที่ยังไม่มีตัวเลข = การ์ดลิงก์
//   เจ้าของเลือก 2026-12-06: ข้อ 2 คืบหน้าจากขั้นสถานะ · ข้อ 3 ตั้งกำหนดส่งหลายใบ (ย้อนกลับได้) · ข้อ 4 จัดกลุ่ม สถานะ/คน/แบรนด์ (จำค่า)
//   จอเล็ก: แถวเป็นการ์ดซ้อน (ชื่อ + กำหนด บรรทัดแรก · เลขที่/คน/สถานะ บรรทัดสอง)
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAuth, type Permission } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { DateInput } from "@/components/date-input";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { LoadingState, ErrorState, EmptyState } from "@/components/state-views";
import { DEPARTMENTS, bulkDueRequest, deptByKey, deptPagePath, dueText, groupRows, type DeptSummary, type GroupBy, type StatusCard, type StatusRow, type StatusTone } from "@/lib/dept-status";

const GROUP_KEY = "erp_dept_status_group";
const GROUP_LABEL: Record<GroupBy, string> = { status: "ตามสถานะ", owner: "ตามคน", brand: "ตามแบรนด์" };

const TONE_PILL: Record<StatusTone, string> = {
  neutral: "bg-slate-100 text-slate-700", info: "bg-blue-50 text-blue-700", warning: "bg-amber-50 text-amber-800",
  success: "bg-emerald-50 text-emerald-700", danger: "bg-red-50 text-red-700", muted: "bg-slate-50 text-slate-500",
};
const dueClass = (r: StatusRow) => r.daysOverdue === null ? "text-amber-700" : r.daysOverdue > 0 ? "text-red-600 font-medium" : r.daysOverdue >= -2 ? "text-amber-700" : "text-slate-600";
const fmtTime = (iso: string) => { try { return new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" }); } catch { return ""; } };
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ไม่เป็นไร */ } };

export function DeptStatusPage({ dept: key }: { dept: string }) {
  const dept = deptByKey(key);
  const sp = useSearchParams();
  const [data, setData] = useState<DeptSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<GroupBy>("status");
  const [overdueOnly, setOverdueOnly] = useState(false);

  // ค่าจัดกลุ่ม: ลิงก์จาก Claude (?group=) ชนะ → ค่าที่จำไว้
  useEffect(() => {
    const q = sp.get("group") as GroupBy | null;
    const saved = lsGet(GROUP_KEY) as GroupBy | null;
    const g = q && GROUP_LABEL[q] ? q : saved && GROUP_LABEL[saved] ? saved : "status";
    setGroup(g);
    setOverdueOnly(sp.get("overdue") === "1");
  }, [sp]);

  const load = useCallback(async () => {
    if (!dept) return;
    setLoading(true); setError(null);
    try {
      const res = await apiFetch(`/api/dept-status/${dept.key}`, { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j?.error || "โหลดข้อมูลไม่สำเร็จ");
      setData(j.data as DeptSummary);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, [dept]);
  useEffect(() => { void load(); }, [load]);

  if (!dept) return <EmptyState title="ไม่พบแผนกนี้" hint="เลือกแผนกจากรายการ" action={{ label: "ดูทุกแผนก", onClick: () => { window.location.href = "/status"; } }} />;
  if (dept.page) return <EmptyState title={dept.label} hint="แผนกนี้ใช้หน้าทำงานของตัวเอง" action={{ label: "เปิดหน้า", onClick: () => { window.location.href = deptPagePath(dept); } }} />;

  const pickGroup = (g: GroupBy) => { setGroup(g); lsSet(GROUP_KEY, g); };
  const dataCards = data?.cards.filter((c) => c.hasData) ?? [];
  const linkCards = data?.cards.filter((c) => !c.hasData) ?? [];

  return (
    <div className="mx-auto max-w-screen-2xl p-3 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900 flex items-center gap-2"><Icon value={dept.icon} /> สถานะแผนก{dept.label}</h1>
          <p className="text-xs text-slate-500">
            สรุปทุกหน้าในเมนู{dept.label} · เลยกำหนดขึ้นก่อน{data ? ` · อัปเดต ${fmtTime(data.generatedAt)}` : ""}
            {" · "}<Link href="/status" className="text-blue-600 hover:underline">แผนกอื่น</Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="จัดกลุ่ม">
            {(Object.keys(GROUP_LABEL) as GroupBy[]).map((g) => (
              <button key={g} type="button" onClick={() => pickGroup(g)} aria-pressed={group === g}
                className={`px-2.5 py-1 text-xs rounded-md ${group === g ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}>{GROUP_LABEL[g]}</button>
            ))}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} /> เฉพาะเลยกำหนด</label>
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50" aria-label="โหลดใหม่"><Icon name="refresh" /> โหลดใหม่</button>
        </div>
      </div>

      {loading && !data ? <LoadingState variant="cards" rows={3} /> : error && !data ? <ErrorState hint={error} onRetry={() => void load()} /> : data && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Metric label="งานที่ยังเปิด" n={data.totals.open} />
            <Metric label="เลยกำหนด" n={data.totals.overdue} tone={data.totals.overdue ? "danger" : undefined} />
            <Metric label="ไม่มีกำหนดส่ง" n={data.totals.noDue} tone={data.totals.noDue ? "warning" : undefined} />
            <Metric label="หน้าที่มีตัวเลข" n={data.totals.withData} suffix={`/ ${data.totals.cards}`} />
          </div>

          {dataCards.map((c) => <DataCard key={c.key} card={c} group={group} overdueOnly={overdueOnly} onChanged={load} />)}

          {dataCards.length === 0 && <EmptyState title="ยังไม่มีตัวเลขของแผนกนี้" hint="ตอนนี้เป็นลิงก์ไปแต่ละหน้าก่อน — ตัวเลขจะเพิ่มทีละหน้า" />}

          {linkCards.length > 0 && (
            <div>
              <div className="text-xs font-medium text-slate-500 mb-1.5">หน้าอื่นในเมนู{dept.label} (ยังไม่มีตัวเลข — กดเปิดดูได้)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {linkCards.map((c) => (
                  <Link key={c.key} href={c.href} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 hover:border-blue-300 hover:bg-blue-50/40">
                    <div className="text-sm font-medium text-slate-800 flex items-center justify-between gap-2">{c.label}<Icon name="external-link" className="text-slate-400" /></div>
                    <div className="text-[11px] text-slate-500 truncate">{c.note || c.section || "เปิดหน้า"}</div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Metric({ label, n, tone, suffix }: { label: string; n: number; tone?: "danger" | "warning"; suffix?: string }) {
  const box = tone === "danger" ? "bg-red-50 border-red-100" : tone === "warning" ? "bg-amber-50 border-amber-100" : "bg-white border-slate-200";
  const num = tone === "danger" ? "text-red-600" : tone === "warning" ? "text-amber-700" : "text-slate-900";
  return (
    <div className={`rounded-xl border px-3 py-2 ${box}`}>
      <div className={`text-xl font-semibold ${num}`}>{n.toLocaleString()}{suffix && <span className="ml-1 text-xs font-normal text-slate-500">{suffix}</span>}</div>
      <div className="text-xs text-slate-600">{label}</div>
    </div>
  );
}

function DataCard({ card, group, overdueOnly, onChanged }: { card: StatusCard; group: GroupBy; overdueOnly: boolean; onChanged: () => Promise<void> | void }) {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = !!card.bulkDue && can((card.bulkDue.perm ?? "products.edit") as Permission);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [noDueOnly, setNoDueOnly] = useState(false);
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);

  const rows = useMemo(() => card.rows.filter((r) => (!overdueOnly || (r.daysOverdue ?? 0) > 0) && (!noDueOnly || r.daysOverdue === null)), [card.rows, overdueOnly, noDueOnly]);
  const groups = useMemo(() => groupRows(rows, group), [rows, group]);
  const order = useMemo(() => groups.flatMap((g) => g.rows.map((r) => r.id)), [groups]);
  const sm = useSelectMode({ order, selected, onChange: setSelected, enabled: canEdit });

  const startSetDue = () => {
    setNoDueOnly(true);
    setSelected(new Set(card.rows.filter((r) => r.daysOverdue === null).map((r) => r.id)));
  };

  // ตั้งกำหนดส่งหลายใบ (ข้อ 3) — ใช้ทางแก้เดิมของใบงาน (PATCH = ลงประวัติ audit เอง) · ปุ่มย้อนกลับคืนค่าเดิมทีละใบ
  const applyDue = async () => {
    if (!card.bulkDue || !date || !selected.size) return;
    const picked = card.rows.filter((r) => selected.has(r.id));
    setSaving(true);
    const done: { id: string; old: string | null }[] = [];
    let failed = 0;
    for (const r of picked) {
      try {
        const q = bulkDueRequest(card.bulkDue, r.id, date);
        const res = await apiFetch(q.url, { ...q.init, headers: { "Content-Type": "application/json" } });
        if (res.ok) done.push({ id: r.id, old: r.editDue !== undefined ? r.editDue : r.due }); else failed++;
      } catch { failed++; }
    }
    setSaving(false);
    setSelected(new Set()); setDate(""); setNoDueOnly(false);
    await onChanged();
    if (failed) toast.error(`ตั้งกำหนดส่งไม่สำเร็จ ${failed} ใบ (สำเร็จ ${done.length})`);
    if (done.length) toast.undo(`ตั้งกำหนดส่ง ${done.length} ใบแล้ว`, async () => {
      for (const d of done) {
        const q = bulkDueRequest(card.bulkDue!, d.id, d.old);
        await apiFetch(q.url, { ...q.init, headers: { "Content-Type": "application/json" } }).catch(() => null);
      }
      await onChanged();
      toast.success("ย้อนกลับกำหนดส่งแล้ว");
    }, { ms: 15_000 });
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900">{card.label}</h2>
          <div className="mt-1 flex flex-wrap gap-1">
            {card.counts.map((c) => <span key={c.key} className={`rounded-md px-1.5 py-0.5 text-[11px] ${TONE_PILL[c.tone]}`}>{c.label} {c.n}</span>)}
          </div>
        </div>
        <Link href={card.href} className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline shrink-0">เปิดหน้าเต็ม <Icon name="external-link" /></Link>
      </div>

      {card.error && <p className="mt-2 text-xs text-red-600">{card.error}</p>}

      {card.noDue > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>{card.noDue} ใบยังไม่มีกำหนดส่ง — เลยไม่รู้ว่างานไหนเลยกำหนด</span>
          {canEdit && <button type="button" onClick={startSetDue} className="rounded-md border border-amber-300 bg-white px-2 py-1 font-medium hover:bg-amber-100">ตั้งกำหนดส่ง</button>}
        </div>
      )}

      {sm.mode && (
        <div className="mt-2 space-y-2">
          <SelectModeBar count={selected.size} total={order.length} onAll={sm.selectAll} onClear={() => { sm.exit(); setNoDueOnly(false); }} unit="ใบ" />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-600">ตั้งกำหนดส่ง {selected.size} ใบเป็น</span>
            <DateInput value={date} onChange={setDate} className="w-40" />
            <button type="button" disabled={!date || saving} onClick={() => void applyDue()}
              className="rounded-md bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : "บันทึก"}</button>
            {!date && <span className="text-slate-400">เลือกวันก่อน</span>}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">{overdueOnly ? "ไม่มีงานเลยกำหนด" : "ไม่มีงานค้าง"}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {groups.map((g) => (
            <div key={g.key}>
              {(group !== "status" || groups.length > 1) && (
                <div className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-600">
                  {g.label} <span className="text-slate-400 font-normal">{g.rows.length}</span>
                  {g.rows.some((r) => (r.daysOverdue ?? 0) > 0) && <span className="text-red-600 font-normal">เลยกำหนด {g.rows.filter((r) => (r.daysOverdue ?? 0) > 0).length}</span>}
                </div>
              )}
              <div className="hidden md:grid grid-cols-[28px_96px_minmax(0,1fr)_120px_150px_100px_90px] gap-2 border-b border-slate-100 pb-1 text-[11px] text-slate-500">
                <span /><span>เลขที่</span><span>งาน</span><span>{card.ownerKind === "creator" ? "ผู้สร้าง" : "คนทำ"}</span><span>สถานะ</span><span>กำหนด</span><span>คืบหน้า</span>
              </div>
              {g.rows.map((r) => <Row key={r.id} r={r} canSelect={canEdit} checked={selected.has(r.id)} onPick={(e) => sm.pick(r.id, e)} mode={sm.mode} pressProps={sm.pressProps(r.id)} />)}
            </div>
          ))}
        </div>
      )}
      {card.note && <p className="mt-2 text-[11px] text-slate-400">{card.note}</p>}
    </section>
  );
}

function Row({ r, canSelect, checked, onPick, mode, pressProps }: {
  r: StatusRow; canSelect: boolean; checked: boolean; mode: boolean;
  onPick: (e: { shiftKey?: boolean }) => void; pressProps: Record<string, unknown>;
}) {
  const box = canSelect ? (
    <input type="checkbox" checked={checked} onClick={(e) => { e.stopPropagation(); onPick(e); }} onChange={() => { /* คุมที่ onClick */ }} aria-label={`เลือก ${r.code ?? r.title}`} />
  ) : <span />;
  const onRow = (e: React.MouseEvent) => { if (mode) { e.preventDefault(); onPick(e); } };
  const bar = r.progress === null ? <span className="text-[11px] text-slate-400">—</span> : (
    <div className="flex items-center gap-1.5"><div className="h-1.5 flex-1 rounded bg-slate-100 overflow-hidden"><div className="h-full bg-blue-500" style={{ width: `${r.progress}%` }} /></div><span className="text-[10px] text-slate-500 w-7 text-right">{r.progress}%</span></div>
  );
  return (
    <>
      {/* จอคอม/แท็บเล็ต */}
      <Link href={r.href} onClick={onRow} {...pressProps} className={`hidden md:grid grid-cols-[28px_96px_minmax(0,1fr)_120px_150px_100px_90px] gap-2 items-center border-b border-slate-50 py-1.5 text-xs hover:bg-slate-50 ${checked ? "bg-blue-50/60" : ""}`}>
        {box}
        <span className="text-slate-500 truncate">{r.code ?? "—"}</span>
        <span className="text-slate-900 truncate">{r.title}{r.brand && <span className="ml-1.5 text-[10px] text-slate-400">{r.brand}</span>}</span>
        <span className={`truncate ${r.owner ? "text-slate-700" : "text-slate-400"}`}>{r.owner ?? "ยังไม่ระบุ"}</span>
        <span><span className={`rounded-md px-1.5 py-0.5 text-[11px] ${TONE_PILL[r.tone]}`}>{r.status}</span></span>
        <span className={dueClass(r)}>{dueText(r)}</span>
        {bar}
      </Link>
      {/* มือถือ */}
      <Link href={r.href} onClick={onRow} {...pressProps} className={`md:hidden flex gap-2 border-b border-slate-100 py-2 ${checked ? "bg-blue-50/60" : ""}`}>
        {canSelect && <span className="pt-0.5">{box}</span>}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm text-slate-900 leading-snug">{r.title}</span>
            <span className={`shrink-0 text-xs ${dueClass(r)}`}>{dueText(r)}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 truncate">{[r.code, r.owner ?? "ยังไม่ระบุ", r.status].filter(Boolean).join(" · ")}</div>
          {r.progress !== null && <div className="mt-1">{bar}</div>}
        </div>
      </Link>
    </>
  );
}

/** /status — รวมทุกแผนก (กดเข้าแต่ละแผนก) */
export function DeptStatusIndex() {
  return (
    <div className="mx-auto max-w-screen-lg p-3 sm:p-5 space-y-3">
      <h1 className="text-lg sm:text-xl font-semibold text-slate-900">สถานะแผนก</h1>
      <p className="text-xs text-slate-500">พูดกับ Claude ว่า &ldquo;เช็คสถานะแผนก…&rdquo; หน้าแผนกนั้นจะเปิดขึ้นบนแท็บ ERP ที่เปิดไว้ · หรือกดเลือกเองด้านล่าง</p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {DEPARTMENTS.map((d) => (
          <Link key={d.key} href={deptPagePath(d)} className="rounded-xl border border-slate-200 bg-white px-3 py-3 hover:border-blue-300 hover:bg-blue-50/40">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800"><Icon value={d.icon} /> {d.label}</div>
            <div className="text-[11px] text-slate-500">{d.page ? "เปิดหน้าทำงานของทีม" : "ดูสถานะทุกหน้าในเมนู"}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
