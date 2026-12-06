"use client";
/**
 * 🧭 คู่มือประจำหน้า + ทัวร์ครั้งแรก (ของกลาง) — เจ้าของเลือก 2026-12-03
 *   usePageGuide(pathname)  → { row, open(), start() } ใช้ทำปุ่ม "หน้านี้ใช้ยังไง" ที่ไหนก็ได้ (เชลล์ใส่ไว้ในแถบซ้ายแล้ว)
 *   <PageGuideLayer state={…} /> → การ์ดทัวร์ลอยมุมขวาล่าง (เปิดหน้าครั้งแรก/กดเริ่ม) + ป๊อปคู่มือเต็ม (GuideReader ตัวเดียวกับคู่มือกลาง)
 * เนื้อหา = erp_help_guides guide_key "page:<path>" (แก้ที่ /master/help-guides) · กติกา lib/page-guide · ข้อมูล /api/page-guides
 * ไม่มีคู่มือของหน้านั้น = ไม่โชว์อะไรเลย · ดูแล้วจำต่อคน (user_ui_prefs) · ทัวร์เด้งเอง = จดว่าดูแล้วทันที (โชว์ครั้งเดียว · 2026-12-06)
 *   หน้าที่มีพื้นที่ทำงานมุมขวาล่าง (เช่น ช่องตอบของ ListDetailLayout) ใส่ data-page-guide-avoid → การ์ดย้ายไปมุมซ้ายล่างบนจอกว้าง
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { cachedGetJson } from "@/lib/shell-cache";
import { useUserPref } from "@/lib/use-user-pref";
import { ERPModal } from "@/components/modal";
import { PAGE_TOURS_SEEN_KEY, markTourSeen, matchPageGuide, parseToursSeen, shouldShowTour, type PageGuideIndexRow, type ToursSeen } from "@/lib/page-guide";
import type { HelpGuide } from "@/app/api/help-guides/route";

// ตัวอ่านคู่มือ (ไฟล์ใหญ่) โหลดเมื่อกดเปิดเท่านั้น — เชลล์ไม่หนักขึ้น
const GuideReader = dynamic(() => import("@/components/help-guides").then((m) => m.GuideReader), { ssr: false, loading: () => <p className="py-8 text-center text-[13px] text-slate-400">กำลังโหลด…</p> });

export type PageGuideState = ReturnType<typeof usePageGuide>;

export function usePageGuide(pathname: string, enabled = true) {
  const [index, setIndex] = useState<PageGuideIndexRow[] | null>(null);
  const [seen, setSeen] = useUserPref<ToursSeen>(PAGE_TOURS_SEEN_KEY, {}, parseToursSeen);
  const [guide, setGuide] = useState<HelpGuide | null>(null);
  const [step, setStep] = useState<number | null>(null);   // ทัวร์: ขั้นที่โชว์อยู่ (null = ไม่โชว์)
  const [modal, setModal] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);   // กันเด้งซ้ำก่อนค่าที่จำไว้โหลดเสร็จ

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    cachedGetJson<{ data?: PageGuideIndexRow[] }>("/api/page-guides").then((j) => { if (alive) setIndex(Array.isArray(j.data) ? j.data : []); }).catch(() => { if (alive) setIndex([]); });
    return () => { alive = false; };
  }, [enabled]);

  const row = useMemo(() => (index ? matchPageGuide(pathname, index) : null), [index, pathname]);

  const load = useCallback(async (key: string): Promise<HelpGuide | null> => {
    if (guide?.guide_key === key) return guide;
    try {
      const j = (await (await apiFetch(`/api/page-guides?key=${encodeURIComponent(key)}`)).json()) as { data?: HelpGuide | null };
      const g = j.data && Array.isArray(j.data.steps) ? j.data : null;
      setGuide(g);
      return g;
    } catch { return null; }
  }, [guide]);

  // เปลี่ยนหน้า = ปิดทัวร์/ป๊อปของหน้าเก่า
  useEffect(() => { setStep(null); setModal(false); }, [pathname]);

  // เปิดหน้าครั้งแรก (หรือคู่มือถูกแก้) → เริ่มทัวร์เอง
  useEffect(() => {
    if (!row || dismissed === row.key || !shouldShowTour(row, seen)) return;
    let alive = true;
    const t = setTimeout(() => {
      void load(row.key).then((g) => {
        if (!alive || !g || !g.steps.length) return;
        setStep(0);
        setDismissed(row.key);
        setSeen(markTourSeen(seen, row, new Date().toISOString()));   // เด้งเองครั้งเดียว — ปิดหน้าไปก่อนกดข้ามก็ไม่เด้งซ้ำ (ดูซ้ำได้จากปุ่ม หน้านี้ใช้ยังไง)
      });
    }, 900);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row?.key, row?.updated_at, seen, dismissed]);

  const finish = useCallback(() => {
    setStep(null);
    if (row) { setDismissed(row.key); setSeen(markTourSeen(seen, row, new Date().toISOString())); }
  }, [row, seen, setSeen]);

  const start = useCallback(async () => {
    if (!row) return;
    const g = await load(row.key);
    if (g && g.steps.length) { setModal(false); setStep(0); }
  }, [row, load]);

  const open = useCallback(async () => {
    if (!row) return;
    setStep(null);
    setModal(true);
    await load(row.key);
  }, [row, load]);

  return { row, guide, step, setStep, modal, setModal, start, open, finish };
}

/** การ์ดทัวร์ + ป๊อปคู่มือเต็ม — วางครั้งเดียวในเชลล์ */
export function PageGuideLayer({ state, bottomOffset = false }: { state: PageGuideState; /** มีแถบล่างมือถือ → ยกการ์ดขึ้น */ bottomOffset?: boolean }) {
  const { row, guide, step, setStep, modal, setModal, finish, start } = state;
  const steps = guide?.steps ?? [];
  const cur = step != null ? steps[step] : null;
  // หน้าที่มีพื้นที่ทำงานมุมขวา (data-page-guide-avoid) → การ์ดไปมุมซ้ายบนจอกว้าง ไม่ทับช่องตอบ/ปุ่ม
  const [avoidRight, setAvoidRight] = useState(false);
  useEffect(() => {
    if (!cur) return;
    const check = () => setAvoidRight(window.innerWidth >= 1024 && !!document.querySelector("[data-page-guide-avoid]"));
    check();
    const t = setTimeout(check, 1500);   // หน้ายังโหลดข้อมูลอยู่ → เช็กซ้ำ
    return () => clearTimeout(t);
  }, [cur]);
  return (
    <>
      {cur && (
        <div role="dialog" aria-label="แนะนำหน้านี้" className={`fixed ${avoidRight ? "left-3 xl:left-[15rem]" : "right-3"} z-40 w-[min(340px,calc(100vw-24px))] rounded-2xl border border-indigo-200 bg-white p-4 shadow-xl ${bottomOffset ? "bottom-[8.5rem] xl:bottom-20" : "bottom-20"}`}>
          <div className="mb-1 flex items-center gap-2 text-[11px] text-indigo-600">
            <span>แนะนำหน้านี้ · ขั้น {step! + 1} / {steps.length}</span>
            <button type="button" onClick={finish} className="ml-auto rounded px-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="ปิดแนะนำ">✕</button>
          </div>
          <div className="text-sm font-semibold text-slate-900">{cur.title}</div>
          {cur.body && (cur.body.includes(" · ")
            ? <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[13px] leading-relaxed text-slate-600">{cur.body.split(" · ").map((t, i) => <li key={i}>{t}</li>)}</ul>
            : <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-slate-600">{cur.body}</p>)}
          <div className="mt-2 flex gap-1" aria-hidden>
            {steps.map((s, i) => <span key={s.id} className={`h-1 flex-1 rounded-full ${i <= step! ? "bg-indigo-500" : "bg-slate-200"}`} />)}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={finish} className="h-8 rounded-lg px-2 text-xs text-slate-500 hover:bg-slate-100">ข้าม</button>
            {/* กด "อ่านทั้งหมด" = นับว่าดูแล้วด้วย (เดิมจดเฉพาะ ข้าม/เข้าใจแล้ว → เปิดหน้าใหม่เด้งซ้ำ · สเปก 6 ธ.ค. 3.1) */}
            <button type="button" onClick={() => { finish(); setModal(true); }} className="h-8 rounded-lg px-2 text-xs text-indigo-600 hover:bg-indigo-50">อ่านทั้งหมด</button>
            {step! > 0 && <button type="button" onClick={() => setStep(step! - 1)} className="ml-auto h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">ก่อนหน้า</button>}
            <button type="button" onClick={() => (step! >= steps.length - 1 ? finish() : setStep(step! + 1))}
              className={`${step! > 0 ? "" : "ml-auto "}h-8 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-700`}>
              {step! >= steps.length - 1 ? "เข้าใจแล้ว" : "ถัดไป"}
            </button>
          </div>
        </div>
      )}
      {modal && row && (
        <ERPModal open onClose={() => setModal(false)} size="lg" storageKey="page-guide" title={`🧭 ${guide?.title ?? row.title}`}
          footer={
            <div className="flex w-full items-center justify-between gap-2">
              <button type="button" onClick={() => void start()} className="text-[12px] text-indigo-600 hover:underline">▶ ดูแบบทีละขั้น</button>
              <button type="button" onClick={() => setModal(false)} className="h-9 rounded-lg bg-slate-800 px-5 text-sm font-medium text-white hover:bg-slate-700">ปิด</button>
            </div>
          }>
          {guide ? <GuideReader guide={guide} /> : <p className="py-8 text-center text-[13px] text-slate-400">กำลังโหลด…</p>}
        </ERPModal>
      )}
    </>
  );
}
