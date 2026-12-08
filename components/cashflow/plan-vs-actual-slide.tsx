"use client";

/**
 * สไลด์ 8 "แผน vs จริง" ของการ์ดกราฟหน้ากระแสเงินสด (ข้อเสนอ 4 · 2026-12-08)
 * แผน = ที่ระบบจดไว้ตอนต้นสัปดาห์ · จริง = ยอดที่ปิดไปจากรายการค้าง (จ่าย/รับแล้ว หรือยกเลิก)
 * ข้อมูล: GET /api/cashflow/plan-vs-actual (lib/cashflow-snapshot) · ตามตัวกรองบริษัทบนหัวหน้า
 */
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { THB } from "@/lib/cashflow";
import { formatDate } from "@/lib/date";
import type { PlanVsActualWeek } from "@/lib/cashflow-snapshot";

type Data = { weeks: PlanVsActualWeek[]; firstSnapDate: string | null; today: string };

const OUT = "#e11d48", IN = "#10b981", PLAN = "#cbd5e1";

export function PlanVsActualSlide({ company }: { company: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [kind, setKind] = useState<"out" | "in">("out");

  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    apiFetch(`/api/cashflow/plan-vs-actual?company=${encodeURIComponent(company)}&weeks=8`)
      .then((r) => r.json())
      .then((j) => { if (!alive) return; if (j?.error) setErr(j.error); else setData(j.data as Data); })
      .catch(() => { if (alive) setErr("โหลดแผน vs จริงไม่สำเร็จ กรุณาลองใหม่"); });
    return () => { alive = false; };
  }, [company]);

  if (err) return <p className="text-sm text-rose-600 text-center py-16">{err}</p>;
  if (!data) return <p className="text-sm text-slate-400 text-center py-16">กำลังโหลด…</p>;

  const weeks = data.weeks.filter((w) => w.planAsOf || w.actualIn !== null);
  const hasActual = weeks.some((w) => w.actualIn !== null);
  const pick = (w: PlanVsActualWeek) => kind === "out"
    ? { plan: w.plannedOut, real: w.actualOut } : { plan: w.plannedIn, real: w.actualIn };
  const max = Math.max(1, ...weeks.map((w) => { const v = pick(w); return Math.max(v.plan, v.real ?? 0); }));
  const color = kind === "out" ? OUT : IN;

  return (
    <>
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-700">แผน vs จริง รายสัปดาห์</h2>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs">
          {(["out", "in"] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)}
                    className={`px-2.5 py-1 rounded-md ${kind === k ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
              {k === "out" ? "เงินออก" : "เงินเข้า"}
            </button>
          ))}
        </div>
      </div>

      {!hasActual && (
        <div className="rounded-lg bg-blue-50 border border-blue-100 text-blue-800 text-xs px-3 py-2 mb-3">
          เริ่มจดแผนตั้งแต่ {data.firstSnapDate ? formatDate(data.firstSnapDate) : "วันนี้"} — ระบบจดทุกเช้า ยอด "จริง" จะเริ่มขึ้นตั้งแต่พรุ่งนี้
          และเทียบครบทั้งสัปดาห์ได้หลังผ่านไป 1 สัปดาห์
        </div>
      )}

      {weeks.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-10">ยังไม่มีแผนที่จดไว้</p>
      ) : (
        <div className="space-y-2">
          {weeks.map((w) => {
            const v = pick(w);
            const pct = v.real !== null && v.plan > 0 ? Math.round((v.real / v.plan) * 100) : null;
            return (
              <div key={w.weekStart} className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-slate-700 truncate">{formatDate(w.weekStart)}</p>
                  <p className="text-[11px] text-slate-400 truncate">{w.partial ? "สัปดาห์นี้ (ยังไม่จบ)" : `ถึง ${formatDate(w.weekEnd)}`}</p>
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-2.5 rounded" style={{ width: `${Math.max(1, (v.plan / max) * 70)}%`, background: PLAN }} />
                    <span className="text-[11px] text-slate-500 whitespace-nowrap tabular-nums">แผน {w.planAsOf ? THB(v.plan) : "—"}</span>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="h-2.5 rounded" style={{ width: `${v.real ? Math.max(1, (v.real / max) * 70) : 1}%`, background: v.real ? color : "#f1f5f9" }} />
                    <span className="text-[11px] font-semibold text-slate-800 whitespace-nowrap tabular-nums">
                      จริง {v.real === null ? "—" : THB(v.real)}{pct !== null && <span className="font-normal text-slate-500"> ({pct}%)</span>}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-slate-400 mt-3">
        แผน = ที่ระบบคาดไว้ตอนต้นสัปดาห์ (ไม่รวมยอดที่เลยกำหนดมาก่อน) · จริง = ยอดที่ปิดไปจากรายการค้าง ({kind === "out" ? "จ่ายแล้ว" : "รับแล้ว"} หรือยกเลิกเอกสาร)
        · รายจ่ายประจำ/ดอก OD ถือว่าจ่ายเมื่อเลยวัน · ไม่นับยอดประมาณการ
      </p>
    </>
  );
}
