"use client";
// ============================================================
// 🧭 แท็บ "แผน" ในกล่องข้างปฏิทินคอนเทนต์ (ข้างแท็บอัลบั้มรอลง) — เจ้าของเลือก 2026-12-14 ข้อ 3
//   บน  = แถบเป้ารายเดือน (นับแผน + ของจริง) กดแถบ = ดูรายการที่นับ
//   ล่าง = แผนที่ยังไม่ลงวัน ลากไปวางวันในปฏิทิน (มือถือ: กดช่องวัน → หยิบจากแผน) · กดชื่อ = แก้แผน
// ข้อมูล: useMonthTargets (./use-plan-targets) · แผน = แถวคอนเทนต์ plan_state 'plan' (lib/content-plan-cards)
// ============================================================
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import type { TargetRow } from "./use-plan-targets";

export type UndatedPlan = { id: string; title: string; meta: string | null; brandColor: string; proposal: boolean };

export function PlansTab({ targets, plans, onDragStart, onDragEnd, onOpenPlan, onOpenItem, onAdd, onSetupTargets }: {
  targets: TargetRow[];
  plans: UndatedPlan[];
  onDragStart: (id: string) => void; onDragEnd: () => void;
  onOpenPlan: (id: string) => void;
  /** กดรายการในแถบเป้า (แผน = ป๊อปแผน · ของจริง = ลิ้นชักโพสต์) */
  onOpenItem: (id: string, isPlan: boolean) => void;
  onAdd?: () => void;
  onSetupTargets?: () => void;
}) {
  const t = useT();
  const [openTarget, setOpenTarget] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-center gap-1 mb-1">
          <span className="text-[11px] font-semibold text-slate-500">{t("เป้าเดือนนี้ (แผน + ของจริง)", "This month's targets (plans + real)")}</span>
          {onSetupTargets && <button type="button" onClick={onSetupTargets} className="ml-auto text-[11px] text-violet-600 hover:underline">{t("ตั้งเป้า", "Set targets")}</button>}
        </div>
        {targets.length === 0 ? (
          <p className="text-[11px] text-slate-400 py-1">{t("ยังไม่ได้ตั้งเป้ารายเดือนของแบรนด์นี้", "No monthly targets set for this brand yet")}</p>
        ) : (
          <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-0.5">
            {targets.map((r) => {
              const pct = Math.min(100, Math.round((r.count / r.goal) * 100));
              const done = r.count >= r.goal; const open = openTarget === r.target.id;
              return (
                <div key={r.target.id}>
                  <button type="button" onClick={() => setOpenTarget(open ? null : r.target.id)} className="w-full text-left group" title={t("กดเพื่อดูรายการที่นับ", "Click to see what's counted")}>
                    <div className="flex items-center gap-1 text-[11px]">
                      <span className="truncate text-slate-600 group-hover:text-violet-700">{r.label}</span>
                      <span className={`ml-auto shrink-0 tabular-nums font-medium ${done ? "text-emerald-700" : "text-slate-700"}`}>{r.count}/{r.goal}</span>
                    </div>
                    <div className="mt-0.5 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full rounded-full ${done ? "bg-emerald-500" : "bg-violet-500"}`} style={{ width: `${pct}%` }} /></div>
                  </button>
                  {open && (
                    <div className="mt-1 rounded-md border border-slate-200 bg-white p-1 space-y-0.5">
                      {r.items.length === 0 ? <p className="text-[11px] text-slate-400 px-1">{t("ยังไม่มีรายการ", "Nothing yet")}</p> : r.items.map((c) => (
                        <button key={c.id} type="button" onClick={() => onOpenItem(c.id, c.plan_state === "plan")}
                          className={`w-full text-left text-[11px] truncate rounded px-1.5 py-0.5 border ${c.plan_state === "plan" ? "border-dashed border-violet-300 bg-violet-50 text-violet-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                          {(c.scheduled_at ?? "").slice(8, 10)}/{(c.scheduled_at ?? "").slice(5, 7)} · {c.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div>
        <div className="flex items-center gap-1 mb-1">
          <span className="text-[11px] font-semibold text-slate-500">{t("แผนยังไม่ลงวัน — ลากไปวางวัน", "Unscheduled plans — drag onto a day")}</span>
          {onAdd && <button type="button" onClick={onAdd} className="ml-auto text-[11px] text-violet-600 hover:underline">＋ {t("เพิ่ม", "Add")}</button>}
        </div>
        {plans.length === 0 ? (
          <div className="text-center text-xs text-slate-300 py-4">{t("ไม่มีแผนค้าง", "No unscheduled plans")}</div>
        ) : (
          <div className="space-y-1 max-h-[300px] overflow-y-auto pr-0.5">
            {plans.map((p) => (
              <div key={p.id} draggable onDragStart={() => onDragStart(p.id)} onDragEnd={onDragEnd}
                className={`rounded-lg border border-dashed px-1.5 py-1 flex items-center gap-1.5 cursor-grab ${p.proposal ? "border-pink-400 bg-pink-50" : "border-violet-400 bg-violet-50"}`}>
                <span className="text-slate-400 shrink-0" title={t("ลากเพื่อลงวัน", "Drag to a day")}>⠿</span>
                <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ background: p.brandColor }} />
                <button type="button" onClick={() => onOpenPlan(p.id)} className={`min-w-0 flex-1 text-left text-xs truncate hover:underline ${p.proposal ? "text-pink-800" : "text-violet-800"}`}>
                  {p.proposal && <Icon value="i:sparkles" size={10} className="mr-1" />}{p.title}
                  {p.meta && <span className="block text-[10px] text-slate-400 truncate">{p.meta}</span>}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
