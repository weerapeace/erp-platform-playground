"use client";

/**
 * นับสต๊อก (/inventory/count)
 *   เพิ่ม = เปิดรอบนับ · ลบ = "ยกเลิกรอบนับ" (ไม่ลบทิ้ง เปิดกลับได้)
 *   ในรอบ = นับหน้าเดียว (count-station.tsx · S1): ช่องเก็บ → สแกน → จำนวน → รูป → ข้อมูลขาย → บันทึกครั้งเดียว
 *   ลิงก์: ?id=<รอบ> หรือ ?count=<รอบ>&loc=<รหัสช่อง> (จากผังคลัง 3D · loc= ว่าง = "ยังไม่มีบนผัง")
 *   ตรวจผลต่างรวมต่อ SKU + ยืนยันปรับยอด = ตารางสรุปด้านล่าง (S5 จะทำหน้าตรวจเต็ม)
 */
import { LoadingState } from "@/components/state-views";
import { useState, useEffect, useCallback, useMemo } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { ConfirmDialog } from "@/components/modal";
import { WarehousePicker } from "@/components/pickers";
import type { WarehousePickerValue } from "@/components/pickers";
import { usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { CountSession, CountLine, CountNewItem, CountSkuSummary } from "@/app/api/inventory/count/route";
import { CountStation } from "./count-station";
import { normBin } from "./count-helpers";

const fmt = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });

const STATUS: Record<string, { label: string; cls: string }> = {
  counting: { label: "กำลังนับ", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  applied:  { label: "ปรับแล้ว", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled:{ label: "ยกเลิก",  cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

type Active = { session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[] };

export default function CountPage() {
  const canView = usePermission("stock.view");
  const canAdjust = usePermission("stock.adjust");
  const toast = useToast();

  const [sessions, setSessions] = useState<CountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openWh, setOpenWh] = useState<WarehousePickerValue | null>(null);
  const [opening, setOpening] = useState(false);

  const [active, setActive] = useState<Active | null>(null);
  /** ช่องจากลิงก์ ?loc= · undefined = ไม่ได้ส่งมา · null = "ยังไม่มีบนผัง" */
  const [linkLoc, setLinkLoc] = useState<string | null | undefined>(undefined);
  const [confirmApply, setConfirmApply] = useState(false);
  const [applying, setApplying] = useState(false);
  const [addingNeeded, setAddingNeeded] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<CountSession | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count");
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      setSessions(j.sessions as CountSession[]);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) loadSessions(); }, [canView, loadSessions]);

  const openSession = useCallback(async (id: string) => {
    const res = await apiFetch(`/api/inventory/count?id=${encodeURIComponent(id)}&with_sku=1`);
    const j = await res.json();
    if (j.error) { setError(j.error); return; }
    setActive({ session: j.session, lines: j.lines, newItems: j.new_items ?? [], skus: j.skus ?? [] });
  }, []);
  const reload = useCallback(async () => { if (active) await openSession(active.session.id); }, [active, openSession]);

  // ลิงก์ ?id= / ?count= (+ &loc=) → เปิดรอบนั้นทันที (ผังคลัง 3D · ซิงก์สต๊อก "ใช้เป็นยอดตั้งต้น")
  //   ไม่มีรอบเปิดของโซนนั้น → ผังส่ง ?wh=<คลัง>&loc= มา: มีรอบกำลังนับของคลังนั้น = เปิดเลย · ไม่มี = ชวนเปิดรอบ
  const [linkWh, setLinkWh] = useState<string | null>(null);
  useEffect(() => {
    if (!canView) return;
    const q = new URLSearchParams(window.location.search);
    const id = q.get("count") || q.get("id");
    if (q.has("loc")) setLinkLoc(normBin(q.get("loc")));
    if (id) void openSession(id);
    else if (q.get("wh")) setLinkWh(q.get("wh"));
  }, [canView, openSession]);
  useEffect(() => {
    if (!linkWh || loading) return;
    const s = sessions.find((x) => x.status === "counting" && x.warehouse_id === linkWh);
    if (s) { setLinkWh(null); void openSession(s.id); }
  }, [linkWh, loading, sessions, openSession]);

  const openNew = async (warehouseCode?: string, warehouseId?: string) => {
    if (!openWh && !warehouseCode && !warehouseId) { setError("เลือกคลังก่อน"); return; }
    setOpening(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(warehouseCode ? { action: "open", warehouse_code: warehouseCode } : { action: "open", warehouse_id: warehouseId ?? openWh!.id }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success("เปิดรอบนับแล้ว — ถ่ายยอดปัจจุบันเรียบร้อย");
      await loadSessions();
      await openSession(j.id);
    } catch (e) { setError(e instanceof Error ? e.message : "เปิดรอบไม่สำเร็จ"); }
    finally { setOpening(false); }
  };

  // สรุปต่อ SKU (รวมทุกช่อง) — ใช้ตรวจก่อนปรับยอด
  const perSku = useMemo(() => {
    if (!active) return [];
    const m = new Map<string, { key: string; sku: string; name: string; system: number; counted: number | null; bins: number }>();
    for (const l of active.lines) {
      const key = l.product_id ?? `new:${l.new_item_id}`;
      const cur = m.get(key) ?? { key, sku: l.product_sku ?? "—", name: l.product_name ?? "", system: Number(l.system_qty ?? 0), counted: null, bins: 0 };
      if (l.counted_qty != null) { cur.counted = (cur.counted ?? 0) + Number(l.counted_qty); cur.bins += 1; }
      m.set(key, cur);
    }
    return [...m.values()].sort((a, b) => a.sku.localeCompare(b.sku));
  }, [active]);
  const diffCount = perSku.filter((r) => !r.key.startsWith("new:") && r.counted != null && r.counted !== r.system).length;

  const applyCount = async () => {
    if (!active) return;
    setApplying(true);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "apply", count_id: active.session.id }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(`ปรับสต๊อกแล้ว ${j.adjusted} รายการ`);
      setConfirmApply(false);
      await loadSessions(); await openSession(active.session.id);
    } catch (e) { setError(e instanceof Error ? e.message : "ปรับไม่สำเร็จ"); }
    finally { setApplying(false); }
  };

  const setSessionStatus = async (s: CountSession, action: "cancel" | "reopen") => {
    setStatusBusy(true); setError(null);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, count_id: s.id }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      toast.success(action === "cancel" ? `ยกเลิกรอบนับ ${s.count_no ?? ""} แล้ว` : `เปิดรอบนับ ${s.count_no ?? ""} กลับมานับต่อแล้ว`);
      setCancelTarget(null);
      await loadSessions();
      if (active?.session.id === s.id) await openSession(s.id);
    } catch (e) { setError(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); setCancelTarget(null); }
    finally { setStatusBusy(false); }
  };

  // เฟส 0: เติมวัตถุดิบที่ใบสั่งผลิตต้องใช้เข้ารอบนับทีเดียว
  const addNeeded = async () => {
    if (!active || addingNeeded) return;
    setAddingNeeded(true);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "add_needed", count_id: active.session.id }) });
      const j = await res.json();
      if (j.error) { setError(j.error); return; }
      if (j.added > 0) { await reload(); toast.success(`เพิ่ม ${j.added} รายการเข้ารอบนับแล้ว`); }
      else toast.info(j.skipped > 0 ? "อยู่ในรอบนับครบแล้ว" : "ไม่มีวัตถุดิบที่ต้องเติม");
    } catch { setError("เติมรายการไม่สำเร็จ"); }
    finally { setAddingNeeded(false); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  const isLocked = !!active && active.session.status !== "counting";
  const isCancelled = active?.session.status === "cancelled";
  const counting = sessions.filter((s) => s.status === "counting");

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-800 sm:text-2xl">นับสต๊อก</h1>
            <p className="mt-0.5 hidden text-sm text-slate-500 sm:block">นับจบที่ชั้นในหน้าเดียว: ช่องเก็บ → สแกน → จำนวน → รูป → ข้อมูลขาย → บันทึกครั้งเดียว</p>
          </div>
          <a href="/inventory" className="inline-flex h-9 shrink-0 items-center rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">รายการสต๊อก</a>
        </div>

        {error && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        {!active ? (
          <>
            {linkWh && !loading && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                <span className="min-w-0 flex-1">มาจากผังคลัง: ช่อง <b className="font-mono">{linkLoc ?? "ยังไม่มีบนผัง"}</b> — คลังนี้ยังไม่มีรอบที่กำลังนับ</span>
                <button onClick={() => { const w = linkWh; setLinkWh(null); void openNew(undefined, w); }} disabled={opening}
                  className="h-9 rounded-lg bg-blue-600 px-3 font-medium text-white hover:bg-blue-700 disabled:opacity-50">{opening ? "กำลังเปิด…" : "เปิดรอบนับคลังนี้"}</button>
              </div>
            )}
            <div className="mb-5 rounded-xl border border-slate-200 bg-white p-4">
              <div className="mb-2 text-sm font-medium text-slate-700">เปิดรอบนับใหม่</div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-full sm:w-64">
                  <span className="text-xs text-slate-500">เลือกคลังที่จะนับ</span>
                  <div className="mt-1"><WarehousePicker value={openWh} onChange={setOpenWh} /></div>
                </div>
                <button onClick={() => void openNew()} disabled={opening || !openWh}
                  className="h-10 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
                  {opening ? "กำลังเปิด…" : "เปิดรอบนับ"}
                </button>
                <button onClick={() => void openNew("WH-ONLINE")} disabled={opening}
                  className="h-10 rounded-lg border border-blue-300 bg-blue-50 px-3 text-sm font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50">
                  ＋ รอบนับคลังออนไลน์ (WH-ONLINE)
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">ระบบจะถ่ายยอดปัจจุบันของคลังไว้เป็นยอดอ้างอิง แล้วเดินนับทีละช่อง</p>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              {loading ? <LoadingState rows={3} /> : sessions.length === 0 ? (
                <div className="px-3 py-10 text-center text-sm text-slate-400">ยังไม่มีรอบนับ — เปิดรอบใหม่ด้านบน</div>
              ) : (
                <ul className="divide-y divide-slate-50">
                  {sessions.map((s) => {
                    const st = STATUS[s.status] ?? STATUS.counting;
                    return (
                      <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                        <span className="font-mono text-xs">{s.count_no}</span>
                        <span className="min-w-0 flex-1 truncate">{s.warehouse_name ?? s.warehouse_code ?? "—"} <span className="text-xs text-slate-400">{s.created_at?.slice(0, 10)}</span></span>
                        <span className={`rounded border px-2 py-0.5 text-[11px] ${st.cls}`}>{st.label}</span>
                        {s.status === "counting" && (
                          <button onClick={() => setCancelTarget(s)} disabled={statusBusy} className="rounded-md border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50">ยกเลิกรอบ</button>
                        )}
                        {s.status === "cancelled" && (
                          <button onClick={() => void setSessionStatus(s, "reopen")} disabled={statusBusy} className="rounded-md border border-amber-300 px-2.5 py-1 text-xs text-amber-700 hover:bg-amber-50 disabled:opacity-50">เปิดกลับ</button>
                        )}
                        <button onClick={() => void openSession(s.id)} className="rounded-md border border-blue-200 px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-50">
                          {s.status === "counting" ? "นับต่อ" : "ดู"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            {/* หัวรอบนับ: สลับรอบได้ทันที */}
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <button onClick={() => { setActive(null); void loadSessions(); }} className="text-sm text-slate-500 hover:text-slate-700">← รอบทั้งหมด</button>
              <select value={active.session.id} onChange={(e) => void openSession(e.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-sm sm:flex-none">
                {[active.session, ...counting.filter((s) => s.id !== active.session.id)].map((s) => (
                  <option key={s.id} value={s.id}>{s.count_no} · {s.warehouse_name ?? s.warehouse_code ?? "—"}</option>
                ))}
              </select>
              <span className={`rounded border px-2 py-0.5 text-[11px] ${(STATUS[active.session.status] ?? STATUS.counting).cls}`}>{(STATUS[active.session.status] ?? STATUS.counting).label}</span>
              <span className="flex-1" />
              {!isLocked && (
                <button onClick={() => setCancelTarget(active.session)} disabled={statusBusy} className="h-9 rounded-lg border border-red-200 px-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50">ยกเลิกรอบ</button>
              )}
              {isCancelled && (
                <button onClick={() => void setSessionStatus(active.session, "reopen")} disabled={statusBusy} className="h-9 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-medium text-amber-700 hover:bg-amber-100 disabled:opacity-50">เปิดกลับมานับต่อ</button>
              )}
            </div>

            <CountStation key={active.session.id} session={active.session} lines={active.lines} newItems={active.newItems} skus={active.skus}
              reload={reload} initialLoc={linkLoc} />

            {/* สรุปต่อ SKU + ยืนยันปรับยอด (หน้าตรวจเต็ม = S5) */}
            <div className="mt-3 rounded-xl border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center gap-2 px-3 py-2">
                <button onClick={() => setShowSummary((v) => !v)} className="text-sm font-medium text-slate-700">
                  {showSummary ? "▾" : "▸"} สรุปทั้งรอบต่อ SKU ({perSku.length}) · ต่างจากระบบ {diffCount}
                </button>
                <span className="flex-1" />
                {!isLocked && (
                  <button onClick={() => void addNeeded()} disabled={addingNeeded} title="เติมวัตถุดิบทุกตัวที่ใบสั่งผลิตต้องใช้ เข้ารอบนับนี้ทีเดียว — กดซ้ำได้ ไม่เพิ่มซ้ำ"
                    className="h-9 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50">
                    {addingNeeded ? "กำลังเติม…" : "＋ เติมวัตถุดิบที่ใบสั่งผลิตใช้"}
                  </button>
                )}
                {!isLocked && canAdjust && (
                  <button onClick={() => setConfirmApply(true)} disabled={diffCount === 0}
                    className="h-9 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40">
                    ยืนยันปรับตามนับ {diffCount > 0 && `(${diffCount})`}
                  </button>
                )}
              </div>
              {showSummary && (
                <div className="overflow-x-auto border-t border-slate-100">
                  <table className="w-full text-sm">
                    <thead><tr className="bg-slate-50/50 text-[11px] text-slate-400">
                      <th className="px-3 py-2 text-left font-medium">SKU</th>
                      <th className="px-3 py-2 text-left font-medium">สินค้า</th>
                      <th className="px-3 py-2 text-right font-medium">ยอดระบบ</th>
                      <th className="px-3 py-2 text-right font-medium">นับรวม (ช่อง)</th>
                      <th className="px-3 py-2 text-right font-medium">ผลต่าง</th>
                    </tr></thead>
                    <tbody>
                      {perSku.map((r) => {
                        const d = r.counted == null ? null : r.counted - r.system;
                        const isNew = r.key.startsWith("new:");
                        return (
                          <tr key={r.key} className="border-t border-slate-50">
                            <td className="px-3 py-1.5 font-mono text-[11px] text-slate-500">{r.sku}</td>
                            <td className="px-3 py-1.5">{r.name}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-slate-600">{isNew ? "—" : fmt(r.system)}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{r.counted == null ? <span className="text-slate-300">ยังไม่นับ</span> : <>{fmt(r.counted)} <span className="text-[11px] text-slate-400">({r.bins})</span></>}</td>
                            <td className={`px-3 py-1.5 text-right font-mono text-xs tabular-nums ${d == null || isNew ? "text-slate-300" : d === 0 ? "text-slate-400" : d > 0 ? "text-emerald-600" : "text-red-600"}`}>
                              {d == null || isNew ? "—" : d > 0 ? `+${fmt(d)}` : fmt(d)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <p className="px-3 py-2 text-[11px] text-slate-400">สินค้าใหม่ที่ยังไม่มี SKU ไม่ถูกปรับยอด จนกว่าจะเชื่อมกับ SKU จริง · ตัวที่ยังไม่นับไม่ถูกปรับ</p>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog open={confirmApply} onClose={() => setConfirmApply(false)} onConfirm={applyCount} loading={applying}
        title="ยืนยันปรับสต๊อกตามที่นับ?"
        message={`ระบบจะรวมยอดทุกช่องต่อ SKU แล้วปรับให้ตรง เฉพาะ ${diffCount} รายการที่ต่างจากระบบ · สร้างประวัติการปรับ (ย้อนกลับได้ด้วยการปรับใหม่)`}
        confirmText="ยืนยันปรับ" variant="default" />

      <ConfirmDialog open={cancelTarget !== null} onClose={() => { if (!statusBusy) setCancelTarget(null); }} loading={statusBusy}
        onConfirm={() => { if (cancelTarget) void setSessionStatus(cancelTarget, "cancel"); }}
        title="ยกเลิกรอบนับนี้?"
        message={`รอบนับ ${cancelTarget?.count_no ?? ""} · คลัง ${cancelTarget?.warehouse_name ?? cancelTarget?.warehouse_code ?? "—"} จะถูกยกเลิก — ไม่กระทบยอดสต๊อก จำนวนที่นับไว้ยังเก็บอยู่ และเปิดกลับมานับต่อได้ภายหลัง`}
        confirmText="ยกเลิกรอบนับ" cancelText="ไม่ยกเลิก" variant="danger" />
    </PlaygroundShell>
  );
}
