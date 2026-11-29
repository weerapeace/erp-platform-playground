"use client";
/**
 * BackgroundTasksHost — กล่องสถานะงานเบื้องหลังมุมขวาล่าง (ของกลาง)
 *   mount ครั้งเดียวใน layout · โชว์ทุกงานที่เรียกผ่าน runBackgroundTask()
 *   ขั้นที่กำลังทำ (step) + เวลาที่ผ่านไป (showElapsed) · เตือนก่อนปิดแท็บถ้ายังมีงานวิ่งอยู่ (ปิดแท็บ = งานหยุด)
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { subscribeBgTasks, getBgTasks, dismissBgTask, hasRunningBgTasks, type BgTask } from "@/lib/background-tasks";
import { Icon } from "@/components/icon";

export function BackgroundTasksHost() {
  const tasks = useSyncExternalStore(subscribeBgTasks, getBgTasks, getBgTasks);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const running = tasks.some((t) => t.status === "running");
  // เตือนก่อนปิด/รีโหลดแท็บระหว่างมีงานวิ่ง (เปลี่ยนหน้าในระบบไม่โดน — งานยังวิ่งต่อ)
  useEffect(() => {
    if (!running) return;
    const h = (e: BeforeUnloadEvent) => { if (hasRunningBgTasks()) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [running]);
  // นาฬิกาเวลาที่ผ่านไป (เฉพาะตอนมีงานที่ขอโชว์เวลา)
  const [, setTick] = useState(0);
  const ticking = tasks.some((t) => t.status === "running" && t.showElapsed);
  useEffect(() => {
    if (!ticking) return;
    const iv = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(iv);
  }, [ticking]);
  if (!mounted || tasks.length === 0) return null;

  return createPortal(
    <div className="fixed bottom-4 right-4 z-[600] flex flex-col gap-2 w-72 max-w-[calc(100vw-2rem)]">
      {tasks.map((t) => <BgCard key={t.id} t={t} />)}
    </div>,
    document.body,
  );
}

function BgCard({ t }: { t: BgTask }) {
  const pct = t.total > 0 ? Math.min(100, Math.round((t.done / t.total) * 100)) : (t.status === "running" ? 0 : 100);
  const textTone = t.status === "error" ? "text-rose-600" : t.status === "success" ? "text-emerald-600" : "text-indigo-600";
  const bar = t.status === "error" ? "bg-rose-500" : t.status === "success" ? "bg-emerald-500" : "bg-indigo-500";
  const icon = t.status === "error" ? "i:alert-triangle" : t.status === "success" ? "i:circle-check" : (t.icon ?? "i:hourglass");
  const sec = Math.max(0, Math.round((Date.now() - (t.startedAt || Date.now())) / 1000));
  const elapsed = t.showElapsed ? ` · ${sec < 60 ? `${sec} วิ` : `${Math.floor(sec / 60)} นาที ${sec % 60} วิ`}` : "";
  const runningText = t.step
    ? `${t.total > 0 && !t.unit ? `ขั้น ${Math.min(t.done, t.total)}/${t.total} ` : ""}${t.step}…${elapsed}`
    : (t.total > 0 ? `กำลังทำ ${t.done}/${t.total}${t.unit ? ` ${t.unit}` : ""}…` : "กำลังทำ…") + elapsed;
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-lg p-3 animate-[fadeIn_.2s_ease]">
      <div className="flex items-start gap-2">
        <Icon value={icon} className={`shrink-0 text-base ${textTone} ${t.status === "running" ? "animate-pulse" : ""}`} />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-medium text-slate-700 truncate">{t.label}</p>
          <p className={`text-[11px] ${textTone} ${t.status === "running" ? "truncate" : "line-clamp-3"}`}>
            {t.status === "running" ? runningText : (t.message ?? (t.status === "success" ? "เสร็จแล้ว" : "ผิดพลาด"))}
          </p>
        </div>
        {t.status !== "running" && (
          <button onClick={() => dismissBgTask(t.id)} className="text-slate-400 hover:text-slate-600 shrink-0 text-xs" title="ปิด" aria-label="ปิด"><Icon value="i:x" /></button>
        )}
      </div>
      {t.status !== "running" && t.action && (
        <button onClick={() => { t.action!.run(); dismissBgTask(t.id); }} className="mt-2 h-7 px-2.5 rounded-lg border border-slate-200 text-[12px] font-medium text-indigo-700 hover:bg-indigo-50">{t.action.label}</button>
      )}
      <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full ${bar} transition-all duration-500`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
