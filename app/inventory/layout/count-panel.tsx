"use client";

/**
 * คลัง 3D × นับสต๊อก (S2 · 2026-12-07 · เจ้าของเลือกข้อเสนอ 1-4)
 *   - เลือกรอบนับ → ช่องชั้นวางในภาพ 3D ระบายสี: เทา = ยังไม่นับ · ฟ้า = กำลังนับ · เขียว = นับแล้ว · ส้ม = ต่างจากระบบมาก (+ คำอธิบายสี)
 *     สี/เกณฑ์ "ต่างมาก" เดียวกับป๊อปเลือกช่องในหน้านับ (components/warehouse-bin-picker · binCountStatus · จำเกณฑ์ต่อคน) — 2026-12-07
 *   - แถบ "นับแล้ว x / y ช่อง" ของชั้นที่ดูอยู่ (ข้อ 1) · ติ๊ก "โชว์เฉพาะช่องที่ยังไม่นับ" = ช่องที่นับแล้วจาง (ข้อ 4)
 *   - เลือกช่อง → เห็นผลนับในช่องนั้น (ข้อ 2) + ปุ่ม "นับช่องนี้" เปิดหน้านับที่ช่องนั้น
 *     ไม่มีรอบที่เปิดอยู่ของโซนนี้ = ไปหน้านับเพื่อเปิดรอบเอง ไม่สร้างรอบจากผัง (ข้อ 3)
 * แผงนี้อ่านอย่างเดียว (GET /api/inventory/count) ไม่แก้ข้อมูล · ของในช่องบนผังอัปเดตตอนหัวหน้าอนุมัติ (S5) ไม่ใช่ที่นี่
 * ลิงก์/แปลงรหัสช่องอยู่ lib/warehouse-layout (countBinHref · layoutBinHref · findBinByCode · binCountStatus)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { COUNT_TINT, COUNT_TINT_LABEL } from "@/components/warehouse-3d";
import { CountLegend, DiffRuleField } from "@/components/warehouse-bin-picker";
import { useCountDiffRule } from "@/components/warehouse-bin-picker/shared";
import { binBusyBy, binCountStatus, countBinHref, holderBinCode, type WhBinCountStatus, type WhCountLineLite, type WhHolder } from "@/lib/warehouse-layout";

type CountSessionLite = { id: string; count_no: string | null; warehouse_id: string | null; warehouse_code: string | null; warehouse_name: string | null; status: string; created_at: string; is_trial?: boolean | null };
type CountLineRow = WhCountLineLite & { id: string; product_name: string | null; counted_by?: string | null; counted_at?: string | null };

const PICK_KEY = "erp.wh3d.countRound";
const STATUS_TH: Record<string, string> = { counting: "กำลังนับ", applied: "ปรับยอดแล้ว", cancelled: "ยกเลิก" };

/** สถานะระบายสีรอบนับ (อยู่ที่หน้า เพราะภาพ 3D ต้องใช้ด้วย) */
export function useCountOverlay() {
  const [sessions, setSessions] = useState<CountSessionLite[] | null>(null);
  const [countId, setCountIdState] = useState<string | null>(null);
  const [lines, setLines] = useState<CountLineRow[]>([]);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ครั้งแรก: ?count=<id> จากลิงก์ (layoutBinHref) ก่อน แล้วค่อยรอบที่เลือกไว้ในเครื่องนี้
  useEffect(() => {
    let id: string | null = null;
    try { id = new URLSearchParams(window.location.search).get("count") || window.localStorage.getItem(PICK_KEY); } catch { /* ไม่เป็นไร */ }
    if (id) setCountIdState(id);
  }, []);
  const setCountId = useCallback((id: string | null) => {
    setCountIdState(id);
    try { if (id) window.localStorage.setItem(PICK_KEY, id); else window.localStorage.removeItem(PICK_KEY); } catch { /* ไม่เป็นไร */ }
  }, []);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiFetch("/api/inventory/count");
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "โหลดรอบนับไม่ได้");
      setSessions((json.sessions ?? []) as CountSessionLite[]);
    } catch (e) { setSessions([]); setError(e instanceof Error ? e.message : "โหลดรอบนับไม่ได้"); }
  }, []);
  useEffect(() => { void loadSessions(); }, [loadSessions]);

  const loadLines = useCallback(async (id: string) => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch(`/api/inventory/count?id=${encodeURIComponent(id)}`);
      const json = await res.json().catch(() => ({}));
      if (res.status === 404) { setLines([]); setCountId(null); return; }
      if (!res.ok) throw new Error(json.error || "โหลดผลนับไม่ได้");
      setLines((json.lines ?? []) as CountLineRow[]);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดผลนับไม่ได้"); }
    finally { setLoading(false); }
  }, [setCountId]);
  useEffect(() => { if (countId) void loadLines(countId); else setLines([]); }, [countId, loadLines]);

  const [rule, setRule] = useCountDiffRule();
  // "กำลังนับ" หมดเวลาเอง → คำนวณใหม่ทุกนาที
  const [tick, setTick] = useState(0);
  useEffect(() => { if (!countId) return; const t = window.setInterval(() => setTick((n) => n + 1), 60_000); return () => window.clearInterval(t); }, [countId]);
  const status = useMemo<Map<string, WhBinCountStatus>>(() => (countId ? binCountStatus(lines, { rule }) : new Map()), [countId, lines, rule, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const busyBy = useMemo(() => (countId ? binBusyBy(lines) : new Map<string, { by: string; at: string }>()), [countId, lines, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => { void loadSessions(); if (countId) void loadLines(countId); }, [countId, loadLines, loadSessions]);

  return { sessions, countId, setCountId, lines, status, busyBy, rule, setRule, pendingOnly, setPendingOnly, loading, error, reload, active: !!countId };
}
export type CountOverlay = ReturnType<typeof useCountOverlay>;

const short = (who?: string | null) => (who ? who.split("@")[0] : "");
const fmtQty = (n: number | null) => (n == null ? "–" : Number(n).toLocaleString("th-TH", { maximumFractionDigits: 3 }));

/** แผง "นับสต๊อก" ในแผงขวาของผัง (ระดับชั้นอาคาร) */
export function CountCard({ overlay, prefix, totalBins, countedBins, holder, level, bin }: {
  overlay: CountOverlay;
  /** prefix รหัสช่องของชั้นนี้ เช่น "A-2F-" */
  prefix: string;
  /** ช่องทั้งหมดของชั้น / ช่องที่นับแล้ว (ชั้นวาง + ตู้) */
  totalBins: number; countedBins: number;
  /** ช่องที่เลือกอยู่ (ไม่มี = ยังไม่ได้เลือกช่อง) */
  holder: WhHolder | null; level?: number; bin?: number;
}) {
  const { sessions, countId, setCountId, lines, status, busyBy, rule, setRule, pendingOnly, setPendingOnly, loading, error, reload } = overlay;
  const counting = (sessions ?? []).filter((s) => s.status === "counting");
  const others = (sessions ?? []).filter((s) => s.status !== "counting").slice(0, 10);
  const picked = (sessions ?? []).find((s) => s.id === countId) ?? null;
  const label = (s: CountSessionLite) => `${s.count_no ?? s.id.slice(0, 8)} · ${s.warehouse_code ?? "?"}${s.status !== "counting" ? ` (${STATUS_TH[s.status] ?? s.status})` : ""}${s.is_trial ? ` · ${tr("ทดลอง", "trial")}` : ""}`;
  const pct = totalBins ? Math.round((countedBins / totalBins) * 100) : 0;

  const code = holder && level && bin ? holderBinCode(prefix, holder, level, bin) : null;
  const binLines = code ? lines.filter((l) => (l.location_code ?? "").toUpperCase() === code.toUpperCase()) : [];
  const binStatus = code ? status.get(code.toUpperCase()) : undefined;
  const binBusy = code ? busyBy.get(code.toUpperCase()) : undefined;
  // รอบที่จะใช้นับช่องนี้: รอบที่เลือกไว้ (ถ้ายังนับอยู่และโซนตรง) → รอบที่เปิดอยู่ของโซนนี้ → ไม่มี = ไปเปิดรอบที่หน้านับ
  const target = holder
    ? (picked && picked.status === "counting" && (!holder.warehouse_id || picked.warehouse_id === holder.warehouse_id) ? picked : null)
      ?? counting.find((s) => !s.is_trial && holder.warehouse_id && s.warehouse_id === holder.warehouse_id) ?? null   // รอบทดลองต้องเลือกเอง ไม่หยิบให้อัตโนมัติ
    : null;

  return (
    <div className="mb-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center gap-2">
        <Icon name="clipboard-check" className="text-slate-500" />
        <span className="text-sm font-medium text-slate-800">นับสต๊อก</span>
        <span className="flex-1" />
        {countId && <button type="button" onClick={reload} title="โหลดผลนับล่าสุด" aria-label="โหลดผลนับล่าสุด" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="refresh" className={loading ? "animate-spin" : ""} /></button>}
      </div>
      <label className="mb-2 block text-xs text-slate-500">
        ระบายสีช่องตามรอบนับ
        <select value={countId ?? ""} onChange={(e) => setCountId(e.target.value || null)} className="mt-1 h-8 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800">
          <option value="">ไม่ระบาย</option>
          {counting.length > 0 && <optgroup label="กำลังนับ">{counting.map((s) => <option key={s.id} value={s.id}>{label(s)}</option>)}</optgroup>}
          {others.length > 0 && <optgroup label="รอบก่อนหน้า">{others.map((s) => <option key={s.id} value={s.id}>{label(s)}</option>)}</optgroup>}
          {countId && !picked && sessions && <option value={countId}>รอบที่เลือกไว้</option>}
        </select>
      </label>
      {sessions && sessions.length === 0 && !error && <p className="mb-2 text-xs text-slate-500">ยังไม่มีรอบนับ — เปิดรอบได้ที่หน้า <Link href="/inventory/count" className="text-blue-700 underline">นับสต๊อก</Link></p>}
      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}

      {countId && (
        <>
          <CountLegend className="mb-1.5" />
          <div className="mb-1.5"><DiffRuleField rule={rule} onChange={setRule} /></div>
          <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
            <span>นับแล้ว {countedBins.toLocaleString("th-TH")} / {totalBins.toLocaleString("th-TH")} ช่อง (ชั้นนี้)</span><span>{pct}%</span>
          </div>
          <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: COUNT_TINT.ok }} /></div>
          <label className="mb-1 flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={pendingOnly} onChange={(e) => setPendingOnly(e.target.checked)} />
            โชว์เฉพาะช่องที่ยังไม่นับ (ช่องที่นับแล้วจาง)
          </label>
          <p className="text-[11px] text-slate-400">ภาพ 3D ระบายสีเฉพาะชั้นวาง · ตู้/ชั้นเลื่อน ดูผลนับได้ในแผงนี้เมื่อเลือกช่อง</p>
        </>
      )}

      {code && holder ? (
        <div className="mt-3 border-t border-slate-100 pt-3">
          <div className="text-xs text-slate-500">ช่องที่เลือก</div>
          <div className="mb-2 flex items-center gap-2">
            <span className="font-mono text-base font-medium text-slate-900">{code}</span>
            {countId && <span className="inline-block h-3 w-3 rounded-sm border border-black/10" title={COUNT_TINT_LABEL[binStatus ?? "no"]} style={{ background: COUNT_TINT[binStatus ?? "no"] }} />}
            {countId && binBusy && <span className="text-xs text-blue-700">กำลังนับ · {binBusy.by}</span>}
          </div>
          {countId && (binLines.length ? (
            <div className="mb-2 divide-y divide-slate-100 rounded-lg border border-slate-100">
              {binLines.map((l) => (
                <div key={l.id} className="flex min-w-0 items-center gap-2 px-2 py-1.5 text-xs">
                  <span className="shrink-0 font-mono text-slate-500">{l.product_sku ?? "-"}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-800" title={l.product_name ?? ""}>{l.product_name ?? ""}</span>
                  <span className="shrink-0 font-medium text-slate-900">{fmtQty(l.counted_qty)}</span>
                  {l.counted_by && <span className="shrink-0 text-slate-400">{short(l.counted_by)}</span>}
                </div>
              ))}
            </div>
          ) : <p className="mb-2 text-xs text-slate-500">{loading ? "กำลังโหลดผลนับ…" : "ยังไม่มีผลนับในช่องนี้"}</p>)}
          <Link href={countBinHref(code, target?.id ?? null, holder.warehouse_id)}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700">
            <Icon name="clipboard-check" />นับช่องนี้
          </Link>
          <p className="mt-1 text-[11px] text-slate-400">
            {target ? `ใช้รอบ ${target.count_no ?? ""} (${target.warehouse_code ?? ""})` : "โซนนี้ยังไม่มีรอบที่เปิดอยู่ — กดแล้วไปหน้านับเพื่อเปิดรอบ"}
          </p>
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">แตะช่องบนชั้นวาง (หรือเลือกช่องในแผงของในชั้นวาง) เพื่อนับช่องนั้น</p>
      )}
    </div>
  );
}
