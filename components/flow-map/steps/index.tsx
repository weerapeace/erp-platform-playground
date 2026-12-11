"use client";

/**
 * ➡️ "เส้นทางงาน" แบบเรียบ — แถวกล่องต่อกันด้วยลูกศร (จอคอม) / รายการเรียงลง (มือถือ) · ใส่ในแดชบอร์ดผลิต (/master/production-home)
 *   เจ้าของเลือก 2026-12-11 แบบ A + 1 ตัวเลขสด · 2 กดกล่อง = ป๊อป · 3 เป็นหมวดพับ/ย้ายได้ · 6 ป๊อป 3 แท็บ (อธิบาย · โน้ต · อัตโนมัติ)
 *   · 7 จุดเขียว = มีกฎใช้งานอยู่ · 8 ดูหน้าจริง · 9 ขอให้ทำ (ตะกร้าเดิม) · 10 เล่นทีละขั้น
 *   ข้อมูล: กล่อง/คำอธิบาย = lib/flow-map (ทะเบียนเดิม) · ตัวเลข = /api/flow-map/health · กฎ = /api/flow-map/steps (lib/flow-steps)
 *   ใช้ของกลาง: ERPModal (ป๊อป) · FlowInternalNotes · FlowRequestBox/useFlowBasket · FlowPagePreview · Icon · useT
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { FLOW_NODES, FLOW_METRICS, type FlowMetricKey } from "@/lib/flow-map";
import { FLOW_STEP_IDS, FLOW_STEP_SHORT, flowStepPlays, liveSteps } from "@/lib/flow-steps";
import { useFlowNotes } from "../notes";
import { useFlowBasket } from "../request";
import { useFlowSteps } from "./use-flow-steps";
import { FlowStepModal } from "./step-modal";

const FlowPagePreview = dynamic(() => import("../page-preview").then((m) => m.FlowPagePreview), { ssr: false });
type Health = Partial<Record<FlowMetricKey, number | null>>;
const PLAY_MS = 4000;
const fmt = (n: number) => n.toLocaleString("th-TH");

export function FlowStepsStrip() {
  const t = useT();
  const api = useFlowSteps();
  const notesApi = useFlowNotes();
  const basket = useFlowBasket();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const plays = useMemo(() => flowStepPlays(), []);
  const [play, setPlay] = useState<number | null>(null);
  const [auto, setAuto] = useState(true);
  const live = useMemo(() => liveSteps(api.scene), [api.scene]);

  useEffect(() => {
    let off = false;
    apiFetch("/api/flow-map/health").then((r) => r.json()).then((j) => {
      if (off) return;
      if (j?.error) { setHealthErr(true); setHealth({}); return; }
      setHealth((j?.data ?? {}) as Health);
    }).catch(() => { if (!off) { setHealthErr(true); setHealth({}); } });
    return () => { off = true; };
  }, []);

  // เล่นทีละขั้น: เดินเองทุก 4 วิ (หยุดได้) · จบขั้นสุดท้าย = ค้างไว้
  useEffect(() => {
    if (play == null || !auto) return;
    if (play >= plays.length - 1) { setAuto(false); return; }
    const h = setTimeout(() => setPlay((p) => (p == null ? p : p + 1)), PLAY_MS);
    return () => clearTimeout(h);
  }, [play, auto, plays.length]);

  const countOf = (id: string): { v: number | null; label: string | null; bad: boolean } => {
    const k = FLOW_NODES[id]?.metrics?.[0];
    if (!k) return { v: null, label: null, bad: false };
    const v = health?.[k];
    return { v: typeof v === "number" ? v : null, label: FLOW_METRICS[k].label, bad: !!FLOW_METRICS[k].bad && typeof v === "number" && v > 0 };
  };
  const nameOf = (id: string) => { const s = FLOW_STEP_SHORT[id]; return s ? t(s.th, s.en) : FLOW_NODES[id]?.label ?? id; };
  const cur = play != null ? plays[play] : null;
  const numText = (id: string) => { const c = countOf(id); return health == null ? "…" : c.v == null ? "—" : fmt(c.v); };

  return (
    <div className="text-[13px]">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[12px] text-slate-500">{t("กดกล่องเพื่อดูรายละเอียด · โน้ต · กฎอัตโนมัติ", "Tap a step for details, notes and automation")}</span>
        <span className="inline-flex items-center gap-1 text-[11.5px] text-slate-500"><span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />{t("มีกฎอัตโนมัติ", "Has automation")}</span>
        <button type="button" onClick={() => { if (play == null) { setPlay(0); setAuto(true); } else setPlay(null); }}
          className={`ml-auto h-8 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-lg border ${play != null ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
          <Icon value={play != null ? "i:x" : "i:player-play"} size={14} />{play != null ? t("หยุดเล่น", "Stop") : t("เล่นทีละขั้น", "Play step by step")}
        </button>
      </div>

      {/* จอคอม / แท็บเล็ต: แถวเดียว เลื่อนข้างได้ */}
      <div className="hidden sm:flex items-stretch gap-1.5 overflow-x-auto pb-1">
        {FLOW_STEP_IDS.map((id, i) => {
          const c = countOf(id), on = cur?.node === id;
          return (
            <div key={id} className="flex items-stretch gap-1.5 shrink-0">
              {i > 0 && <span className="self-center text-slate-300" aria-hidden="true">→</span>}
              <button type="button" onClick={() => setOpenId(id)} title={c.label ?? FLOW_NODES[id]?.sub}
                className={`relative min-w-[92px] rounded-lg border px-2.5 py-1.5 text-center transition ${on ? "border-indigo-600 ring-2 ring-indigo-200 bg-indigo-50" : c.bad ? "border-red-200 bg-white hover:border-red-300" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}>
                {live.has(id) && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" aria-label={t("มีกฎอัตโนมัติ", "Has automation")} />}
                <div className="text-[12px] text-slate-600 whitespace-nowrap">{nameOf(id)}</div>
                <div className={`text-[17px] font-semibold tabular-nums leading-tight ${c.bad ? "text-red-600" : "text-slate-800"}`}>{numText(id)}</div>
              </button>
            </div>
          );
        })}
      </div>

      {/* มือถือ: เรียงลงเป็นรายการ */}
      <div className="sm:hidden divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {FLOW_STEP_IDS.map((id, i) => {
          const c = countOf(id), on = cur?.node === id;
          return (
            <button key={id} type="button" onClick={() => setOpenId(id)}
              className={`w-full flex items-center gap-2 px-3 py-2.5 text-left ${on ? "bg-indigo-50" : ""}`}>
              <span className="w-5 text-[11px] text-slate-400 tabular-nums">{i + 1}</span>
              <span className="flex-1 text-slate-700">{nameOf(id)}{live.has(id) && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" aria-label={t("มีกฎอัตโนมัติ", "Has automation")} />}</span>
              <span className={`font-semibold tabular-nums ${c.bad ? "text-red-600" : "text-slate-800"}`}>{numText(id)}</span>
              <Icon value="i:chevron-right" size={14} className="text-slate-300" />
            </button>
          );
        })}
      </div>

      {cur && (
        <div className="mt-2 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2" aria-live="polite">
          <div className="flex items-center gap-2">
            <span className="text-[11.5px] text-indigo-700 tabular-nums">{t(`ขั้น ${play! + 1}/${plays.length}`, `Step ${play! + 1}/${plays.length}`)}</span>
            <span className="font-medium text-slate-800">{cur.title}</span>
            <div className="ml-auto flex gap-1">
              <button type="button" onClick={() => { setAuto(false); setPlay((p) => Math.max(0, (p ?? 0) - 1)); }} disabled={play === 0} aria-label={t("ขั้นก่อน", "Previous")} className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white disabled:opacity-40"><Icon value="i:arrow-left" size={13} /></button>
              <button type="button" onClick={() => setAuto((a) => !a)} className="h-7 px-2 text-[12px] rounded-md border border-slate-200 bg-white">{auto ? t("พัก", "Pause") : t("เล่นต่อ", "Resume")}</button>
              <button type="button" onClick={() => { setAuto(false); setPlay((p) => Math.min(plays.length - 1, (p ?? 0) + 1)); }} disabled={play === plays.length - 1} aria-label={t("ขั้นถัดไป", "Next")} className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white disabled:opacity-40"><Icon value="i:chevron-right" size={13} /></button>
            </div>
          </div>
          <div className="mt-0.5 text-[12.5px] text-slate-600">{cur.text}</div>
        </div>
      )}

      {(healthErr || api.error) && <div className="mt-1.5 text-[11.5px] text-amber-700">{healthErr ? t("โหลดตัวเลขไม่สำเร็จ — ลองโหลดหน้าใหม่", "Couldn't load numbers — try reloading") : api.error}</div>}

      {openId && <FlowStepModal id={openId} onClose={() => setOpenId(null)} api={api} health={health} notesApi={notesApi} basket={basket}
        onPick={setOpenId} onPreview={(id) => { setOpenId(null); setPreview(id); }} />}
      {preview && <FlowPagePreview nodeId={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}
