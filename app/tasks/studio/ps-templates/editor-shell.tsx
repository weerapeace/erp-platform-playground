"use client";

/**
 * 🖥 โครงหน้าใหญ่ของตัวแก้เทมเพลต (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02) — ใช้ทั้งแบบแผ่นเดียวและอัลบั้ม
 *   จอคอม: แถบไอคอน + แผงซ้าย · ภาพตรงกลาง · แผงตั้งค่าขวา (ลากเส้นแบ่งปรับกว้าง · ซ่อนได้ · เต็มจอ)
 *   มือถือ: ภาพอยู่บน · แถบหมวด · แผงของหมวดนั้นหรือค่าของชิ้นที่เลือก
 *   ของกลาง: SplitHandle · useFillHeight (WorkStage) · FullscreenStage · BoardFullscreenButton
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BoardFullscreenButton } from "@/components/board-kit";
import { DarkToggle } from "@/components/erp-theme/dark-toggle";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { useFillHeight } from "@/components/work-stage";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUserPref } from "@/lib/use-user-pref";

export type EditorCat = { key: string; icon: string; label: string; body: ReactNode };
/** key เปลี่ยน = เลือกชิ้นใหม่ (มือถือเปิดแผงนี้ให้เอง) · "job" = ไม่ได้เลือกชิ้นไหน */
export type EditorRight = { key: string; title: string; body: ReactNode; onClear?: () => void };
const WIDE = "(min-width: 1024px)";
const TOOL = "flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-35";
const parsePanels = (v: unknown) => { const o = v as { l?: unknown; r?: unknown } | null; return o && typeof o.l === "boolean" && typeof o.r === "boolean" ? { l: o.l, r: o.r } : null; };

export function EditorShell({ title, badge, onBack, hist, cats, cat, onCat, right, stage, strip, foot }: {
  title: string; badge?: ReactNode; onBack: () => void; hist: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean } | null;
  cats: EditorCat[]; cat: string; onCat: (k: string) => void; right: EditorRight; stage: ReactNode; /** แถบขนาดใต้ภาพ */ strip?: ReactNode; foot: ReactNode;
}) {
  const t = useT(), mq = useMediaQuery(WIDE), [ready, setReady] = useState(false);
  // รอบแรก hook ตอบ "จอเล็ก" เสมอ → ถามจอเอง จะได้ไม่วาดแบบมือถือแวบหนึ่งก่อน
  const wide = ready || typeof window === "undefined" ? mq : window.matchMedia(WIDE).matches;
  useEffect(() => setReady(true), []);
  const root = useRef<HTMLDivElement>(null), h = useFillHeight(root, { min: 420, gap: 8 });
  const fs = useFullscreenStage("studio-editor-full", { phoneAlways: false });
  const [panels, setPanels] = useUserPref("studio-editor-panels", { l: true, r: true }, parsePanels);
  const L = useSplitWidth("studio-editor-left", { min: 240, max: 560, reserve: 620, side: "left", cssVar: "--left-w" });
  const R = useSplitWidth("studio-editor-right", { min: 260, max: 560, reserve: 600 });
  const grid = useCallback((el: HTMLDivElement | null) => { L.containerRef.current = el; R.containerRef.current = el; }, [L.containerRef, R.containerRef]);
  // มือถือ: แผงที่เปิดอยู่ = หมวด หรือค่าของชิ้นที่เลือก
  const [set, setSet] = useState(false), rk = right.key;
  useEffect(() => { setSet(rk !== "job"); }, [rk]);
  // เลือกชิ้นบนภาพ/ในรายการ = แผงตั้งค่าขวาเปิดเอง แม้เคยซ่อนไว้ · เลิกเลือกแล้วกลับไปซ่อนตามเดิม
  const [peek, setPeek] = useState(false), showR = panels.r || peek;
  useEffect(() => { setPeek(rk !== "job"); }, [rk]);
  const now = cats.find((c) => c.key === cat) ?? cats[0];
  const rightHead = <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2"><h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{right.title}</h3>
    {right.onClear && <button type="button" onClick={right.onClear} aria-label={t("เลิกเลือก", "Deselect")} title={t("เลิกเลือก (Esc)", "Deselect (Esc)")} className="p-1 text-slate-400 hover:text-slate-700"><Icon name="x" /></button>}</div>;
  const tab = (key: string, icon: string, label: string, on: boolean, go: () => void, phone: boolean) => (
    <button key={key} type="button" aria-pressed={on} onClick={go} className={`flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] ${phone ? "min-w-16 flex-1 px-2 py-1.5" : "h-14 w-14"} ${on ? "bg-violet-100 text-violet-800" : "text-slate-600 hover:bg-slate-100"}`}><span className="text-lg leading-none"><Icon value={icon} /></span>{label}</button>
  );
  const cols = `${panels.l ? "var(--left-w) 14px" : "0px 0px"} minmax(0,1fr) ${showR ? "14px var(--pv-w)" : "0px 0px"}`;

  return (
    <div ref={root} style={{ height: h ?? "calc(100dvh - 64px)" }}>
      <FullscreenStage fs={fs} className="h-full">
        <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center gap-1.5 border-b border-slate-200 px-2 py-1.5">
            <button type="button" onClick={onBack} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-sm text-slate-600 hover:bg-slate-100"><Icon name="arrow-left" /> {t("เทมเพลต", "Templates")}</button>
            <span className="min-w-0 truncate text-sm font-semibold text-slate-800">{title}</span>{wide && badge}
            <span className="ml-auto flex shrink-0 gap-1.5">
              {hist && <>
                <button type="button" className={TOOL} disabled={!hist.canUndo} onClick={hist.undo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon value="i:arrow-back-up" /></button>
                <button type="button" className={TOOL} disabled={!hist.canRedo} onClick={hist.redo} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon value="i:arrow-forward-up" /></button>
              </>}
              {wide && <>
                <button type="button" className={`${TOOL} ${panels.l ? "" : "text-slate-400"}`} aria-pressed={panels.l} onClick={() => setPanels({ ...panels, l: !panels.l })} title={panels.l ? t("ซ่อนแผงซ้าย", "Hide the left panel") : t("แสดงแผงซ้าย", "Show the left panel")} aria-label={t("แผงซ้าย", "Left panel")}><span className="-scale-x-100"><Icon value="i:layout-sidebar-right" /></span></button>
                <button type="button" className={`${TOOL} ${showR ? "" : "text-slate-400"}`} aria-pressed={showR} onClick={() => { setPeek(false); setPanels({ ...panels, r: !showR }); }} title={showR ? t("ซ่อนแผงขวา", "Hide the right panel") : t("แสดงแผงขวา", "Show the right panel")} aria-label={t("แผงขวา", "Right panel")}><Icon value="i:layout-sidebar-right" /></button>
              </>}
              <DarkToggle className={TOOL} />
              <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />
            </span>
          </div>
          {!wide && badge && <div className="flex border-b border-slate-200 px-2 py-1.5">{badge}</div>}

          {wide ? (
            <div className="flex min-h-0 flex-1">
              <nav aria-label={t("หมวดเครื่องมือ", "Tool groups")} className="flex w-16 shrink-0 flex-col items-center gap-1 overflow-y-auto border-r border-slate-200 py-2">
                {cats.map((c) => tab(c.key, c.icon, c.label, panels.l && c.key === now.key, () => { if (panels.l && c.key === now.key) { setPanels({ ...panels, l: false }); return; } onCat(c.key); if (!panels.l) setPanels({ ...panels, l: true }); }, false))}
              </nav>
              <div ref={grid} className="grid min-h-0 min-w-0 flex-1" style={{ ...L.style("300px"), ...R.style("300px"), gridTemplateColumns: cols, gridTemplateRows: "minmax(0,1fr)" }}>
                {panels.l ? <aside className="min-h-0 min-w-0 space-y-4 overflow-y-auto p-3">{now.body}</aside> : <span />}
                {panels.l ? <SplitHandle split={L} label={t("ปรับความกว้างแผงซ้าย", "Left panel width")} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize · double-click to reset")} /> : <span />}
                <main className="flex min-h-0 min-w-0 flex-col">{stage}{strip}</main>
                {showR ? <SplitHandle split={R} label={t("ปรับความกว้างแผงขวา", "Right panel width")} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize · double-click to reset")} /> : <span />}
                {showR ? <aside className="flex min-h-0 min-w-0 flex-col">{rightHead}<div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">{right.body}</div></aside> : <span />}
              </div>
            </div>
          ) : <>
            <div className="flex h-[42%] min-h-[220px] shrink-0 flex-col">{stage}</div>
            <div className="flex gap-1 overflow-x-auto border-y border-slate-200 p-1">
              {cats.map((c) => tab(c.key, c.icon, c.label, !set && c.key === now.key, () => { setSet(false); onCat(c.key); }, true))}
              {tab("right", "i:adjustments-horizontal", rk === "job" ? t("งาน", "Job") : t("ปรับชิ้นนี้", "Adjust"), set, () => setSet(true), true)}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{set ? <>{rightHead}<div className="space-y-4 p-3">{right.body}</div></> : <div className="space-y-4 p-3">{now.body}</div>}{strip}</div>
          </>}
          <div className="border-t border-slate-200 bg-white px-3 py-2">{foot}</div>
        </div>
      </FullscreenStage>
    </div>
  );
}
