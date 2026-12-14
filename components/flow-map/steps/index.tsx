"use client";

/**
 * ➡️ ป๊อป "เส้นทางงาน" — เปิดจากปุ่มในเมนูลัด แดชบอร์ดผลิต (/master/production-home)
 *   เจ้าของเลือก 2026-12-11: ปุ่มเมนูลัด + ป๊อปแคนวาสโทนอบอุ่น (ไม่มีแถบเลื่อน · กล่องวางเป็นทางคดเคี้ยว เส้นโค้งเบา ๆ · มือถือซิกแซกลงล่าง)
 *   + 1 ไม่มีหมวดบนหน้าแล้ว · 2 แท็บ "แจ้งเตือนทั้งหมด" · 3 ฟอร์มแจ้งเตือนแบบง่าย (มี "ตั้งค่าเพิ่ม" → ตัวแก้กฎเต็ม ./rules)
 *   · 4 ดูหน้าจริง · เปิดหน้า · ขอให้ทำ · เล่นทีละขั้น
 *   กดกล่อง = เด้งป๊อปขั้นงาน ./step-popup (2026-12-13: คำอธิบาย · ดูหน้าจริง · โน้ต · การ์ดแจ้งเตือน/อัตโนมัติ · ‹ › ขั้นก่อน/ถัดไป) — เลิกแผงใต้ผัง + ฟอร์มแจ้งเตือนสั้น
 *   ข้อมูล: กล่อง = lib/flow-map + lib/flow-steps · ตัวเลข = /api/flow-map/health · กฎ = /api/flow-map/steps
 *   ใช้ของกลาง: ERPModal · ScrollTabs · FlowInternalNotes · FlowRequestBox/useFlowBasket · FlowPagePreview · UserPicker · Icon · useT
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";
import { apiFetch } from "@/lib/api";
import { FLOW_NODES, FLOW_METRICS, type FlowMetricKey } from "@/lib/flow-map";
import { autoTrigger, AUTO_STATUS_META } from "@/lib/flow-automation";
import { LINE_SLOTS } from "@/lib/line-registry";
import { FLOW_STEP_IDS, FLOW_STEP_SHORT, flowStepPlays, liveSteps, type FlowRule } from "@/lib/flow-steps";
import { useFlowNotes } from "../notes";
import { useFlowBasket } from "../request";
import { useFlowSteps, type FlowStepsApi } from "./use-flow-steps";
import { FlowStepPopup } from "./step-popup";
import { stepRules } from "@/lib/flow-step-about";
import { FlowInbox } from "./inbox";
import { stepLook, flowSpeed } from "./step-look";
import "./flow-anim.css";

const FlowPagePreview = dynamic(() => import("../page-preview").then((m) => m.FlowPagePreview), { ssr: false });
const BuiltinAlerts = dynamic(() => import("@/components/task-workflow/builtin-alerts").then((m) => m.BuiltinAlerts), { ssr: false });   // 🔔 แจ้งเตือน LINE ที่ระบบทำอยู่แล้ว (ผลิต · QC · จัดซื้อ …) — ทะเบียน lib/builtin-alerts
const FlowStepsCanvasView = dynamic(() => import("./canvas-view"), { ssr: false });   // 🎨 แบบแคนวาส (ของกลาง components/workflow-canvas · ข้อ 5)
type Health = Partial<Record<FlowMetricKey, number | null>>;
const PLAY_MS = 3200;
const fmt = (n: number) => n.toLocaleString("th-TH");

export function FlowStepsPopup({ onClose, inboxCount, onInboxCount }: { onClose: () => void; inboxCount?: number; onInboxCount?: (n: number) => void }) {
  const t = useT();
  const api = useFlowSteps();
  const notesApi = useFlowNotes();
  const basket = useFlowBasket();
  const [health, setHealth] = useState<Health | null>(null);
  const [healthErr, setHealthErr] = useState(false);
  const [tab, setTab] = useState<"steps" | "alerts" | "inbox">(inboxCount ? "inbox" : "steps");
  const [sel, setSel] = useState<string>(FLOW_STEP_IDS[0]);
  const [preview, setPreview] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);   // ป๊อปขั้นงานที่เปิดอยู่
  const plays = useMemo(() => flowStepPlays(), []);
  const [play, setPlay] = useState<number | null>(null);
  const live = useMemo(() => liveSteps(api.scene), [api.scene]);
  const [view, setView] = useUserPref<"path" | "canvas">("flow_steps_view", "path", (v) => (v === "path" || v === "canvas" ? v : null));

  // ตัวเลข: โหลดตอนเปิด + อัปเดตเองทุก 1 นาที (หยุดตอนแท็บซ่อน · กลับมาแล้วโหลดทันที)
  useEffect(() => {
    let off = false;
    const pull = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      apiFetch("/api/flow-map/health").then((r) => r.json()).then((j) => {
        if (off) return;
        if (j?.error) { setHealthErr(true); setHealth((h) => h ?? {}); return; }
        setHealthErr(false); setHealth((j?.data ?? {}) as Health);
      }).catch(() => { if (!off) { setHealthErr(true); setHealth((h) => h ?? {}); } });
    };
    pull();
    const iv = setInterval(pull, 60_000);
    const vis = () => { if (!document.hidden) pull(); };
    document.addEventListener("visibilitychange", vis);
    return () => { off = true; clearInterval(iv); document.removeEventListener("visibilitychange", vis); };
  }, []);

  // เล่นทีละขั้น: เลือกกล่องตามขั้น เดินเองทุก ~3 วิ · จบแล้วค้างที่ขั้นสุดท้าย
  useEffect(() => {
    if (play == null) return;
    setSel(plays[play].node);
    if (play >= plays.length - 1) return;
    const h = setTimeout(() => setPlay((p) => (p == null ? p : p + 1)), PLAY_MS);
    return () => clearTimeout(h);
  }, [play, plays]);

  const countOf = (id: string) => {
    const k = FLOW_NODES[id]?.metrics?.[0];
    const v = k ? health?.[k] : undefined;
    return { text: health == null ? "…" : typeof v === "number" ? fmt(v) : "—", n: typeof v === "number" ? v : null, bad: !!k && !!FLOW_METRICS[k].bad && typeof v === "number" && v > 0, label: k ? FLOW_METRICS[k].label : undefined };
  };
  const nameOf = (id: string) => { const s = FLOW_STEP_SHORT[id]; return s ? t(s.th, s.en) : FLOW_NODES[id]?.label ?? id; };
  const allAlerts = api.scene.rules.filter((r) => !r.deleted_at);
  const navTo = useCallback((id: string) => { setSel(id); setOpen(id); }, []);

  return (
    <>
      <ERPModal open onClose={onClose} title={t("เส้นทางงาน", "Work flow")} description={t("กดกล่องเพื่อเปิดรายละเอียดของขั้นนั้น", "Tap a step to open its details")} size="xl" storageKey="flow-steps-popup">
        <div className="flex items-center gap-2 border-b border-amber-100 mb-3">
          <ScrollTabs activeKey={tab} className="flex-1 min-w-0">
            {([["steps", t("ขั้นงาน", "Steps")], ["alerts", t(`แจ้งเตือนทั้งหมด (${allAlerts.length})`, `All alerts (${allAlerts.length})`)], ["inbox", inboxCount ? t(`รอยืนยัน (${inboxCount})`, `To confirm (${inboxCount})`) : t("รอยืนยัน", "To confirm")]] as const).map(([k, label]) => (
              <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
                className={`h-10 px-3 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-amber-500 text-amber-800 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
            ))}
          </ScrollTabs>
          <Link href="/master/automation" className="h-8 px-3 shrink-0 inline-flex items-center gap-1 text-[12.5px] rounded-full border border-amber-200 text-amber-800 hover:bg-amber-50">
            <Icon value="i:bolt" size={13} />{t("ระบบอัตโนมัติ", "Automation")}
          </Link>
          {tab === "steps" && (
            <div className="shrink-0 inline-flex rounded-full border border-amber-200 p-0.5 text-[12px]" role="group" aria-label={t("แบบผัง", "View")}>
              {([["path", "i:route", t("ทางคดเคี้ยว", "Path")], ["canvas", "i:map", t("แคนวาส", "Canvas")]] as const).map(([k, ic, label]) => (
                <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k} title={k === "canvas" ? t("ลากจัดกล่อง · ไอคอน · โน้ต · ซูม", "Drag boxes · icons · notes · zoom") : undefined}
                  className={`h-7 px-2.5 inline-flex items-center gap-1 rounded-full ${view === k ? "bg-amber-500 text-white" : "text-amber-800 hover:bg-amber-50"}`}><Icon value={ic} size={12} /><span className="hidden sm:inline">{label}</span></button>
              ))}
            </div>
          )}
          {tab === "steps" && (
            <button type="button" onClick={() => setPlay((p) => (p == null ? 0 : null))}
              className={`h-8 px-3 shrink-0 inline-flex items-center gap-1.5 text-[12.5px] rounded-full border ${play != null ? "border-amber-500 bg-amber-500 text-white" : "border-amber-200 text-amber-800 hover:bg-amber-50"}`}>
              <Icon value={play != null ? "i:x" : "i:player-play"} size={13} />{play != null ? t("หยุด", "Stop") : t("เล่นทีละขั้น", "Play")}
            </button>
          )}
        </div>

        {tab === "steps" ? (
          <>
            {view === "canvas"
              ? <FlowStepsCanvasView ids={FLOW_STEP_IDS} sel={sel} onPick={(id) => { setPlay(null); setSel(id); setOpen(id); }} countOf={countOf} nameOf={nameOf} rulesOf={(id) => { const r = stepRules(api.scene, id); return { a: r.alerts.length, c: r.chains.length }; }} />
              : <FlowCanvas ids={FLOW_STEP_IDS} sel={sel} onPick={(id) => { setPlay(null); setSel(id); setOpen(id); }} countOf={countOf} nameOf={nameOf} live={live} rulesOf={(id) => { const r = stepRules(api.scene, id); return { a: r.alerts.length, c: r.chains.length }; }} />}
            {play != null && (
              <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" aria-live="polite">
                <span className="tabular-nums text-amber-700">{t(`ขั้น ${play + 1}/${plays.length}`, `Step ${play + 1}/${plays.length}`)}</span> · <b className="font-medium">{plays[play].title}</b> — {plays[play].text}
              </div>
            )}
            {(healthErr || api.error) && <div className="mt-1.5 text-[11.5px] text-amber-700">{healthErr ? t("โหลดตัวเลขไม่สำเร็จ — ลองเปิดใหม่", "Couldn't load numbers — reopen to retry") : api.error}</div>}
          </>
        ) : tab === "alerts" ? (
          <AllAlerts api={api} onOpen={(step) => { setTab("steps"); setSel(step); setOpen(step); }} />
        ) : (
          <FlowInbox onCount={onInboxCount} />
        )}
      </ERPModal>
      {open && <FlowStepPopup id={open} onNavigate={navTo} onClose={() => setOpen(null)} api={api} notesApi={notesApi} basket={basket} health={health} count={countOf(open)} nameOf={nameOf} onPreview={setPreview} ruleLine={(r) => ruleLine(r, t)} chName={(k) => CH(t)[k]} />}
      {preview && <FlowPagePreview nodeId={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

/** แคนวาส: กล่องวางเป็นทางคดเคี้ยวเต็มความกว้าง (ไม่มีแถบเลื่อน) · จอแคบ = ซิกแซก 2 คอลัมน์ลงล่าง
 *  งานไหล (เจ้าของเลือก 2026-12-13 ข้อ 1,2,3,4,6): เส้นประไหล + จุดวิ่งตามทิศงาน เร็วตามปริมาณงานของขั้นปลายทาง (0 = นิ่งจาง)
 *  การ์ด: ไอคอนขยับ (ระบบกลาง) ในกล่องสีประจำขั้น + แถบสัดส่วนเทียบขั้นที่มากสุด · งานค้าง = วงแดงกะพริบ · ตัวเลขเด้งเมื่อเปลี่ยน
 *  ชี้การ์ด = เส้นเข้า-ออกสว่าง · ลดการเคลื่อนไหว = นิ่งหมด (CSS ./flow-anim.css + ไม่วาดจุดวิ่ง) */
function FlowCanvas({ ids, sel, onPick, countOf, nameOf, live, rulesOf }: {
  rulesOf: (id: string) => { a: number; c: number };
  ids: string[]; sel: string; onPick: (id: string) => void; countOf: (id: string) => { text: string; n: number | null; bad: boolean; label?: string }; nameOf: (id: string) => string; live: Set<string>;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [still, setStill] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setStill(mq.matches); on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const narrow = w > 0 && w < 520;
  const BW = narrow ? 136 : 132, BH = 88;
  const per = narrow ? 2 : Math.max(3, Math.min(6, Math.floor((w - 40) / 168)));
  const rows = Math.ceil(ids.length / per);
  const gy = narrow ? 112 : 128;
  const padX = BW / 2 + 16;
  const pts = ids.map((_, i) => {
    if (narrow) return [i % 2 ? w * 0.72 : w * 0.28, 60 + i * gy] as const;
    const r = Math.floor(i / per), c = i % per, cc = r % 2 ? per - 1 - c : c;
    const gx = per > 1 ? (w - padX * 2) / (per - 1) : 0;
    return [padX + cc * gx, 64 + r * gy] as const;
  });
  const h = narrow ? 60 + (ids.length - 1) * gy + 60 : 64 + (rows - 1) * gy + 64;
  const paths = pts.slice(1).map(([x2, y2], i) => {
    const [x1, y1] = pts[i];
    if (Math.abs(y1 - y2) < 1) return `M${x1} ${y1} L${x2} ${y2}`;
    if (narrow) return `M${x1} ${y1} C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}`;
    const bend = x1 > w / 2 ? BW * 0.9 : -BW * 0.9;
    return `M${x1} ${y1} C${x1 + bend} ${y1} ${x2 + bend} ${y2} ${x2} ${y2}`;
  });
  const counts = ids.map((id) => countOf(id));
  const max = Math.max(0, ...counts.map((c) => c.n ?? 0));
  return (
    <div ref={ref} className="relative rounded-2xl bg-gradient-to-br from-amber-50/80 via-orange-50/40 to-white border border-amber-100 overflow-hidden" style={{ height: w ? h : 240 }}>
      {w > 0 && (
        <>
          <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
            {paths.map((d, i) => {
              const dur = flowSpeed(counts[i + 1]?.n, max);
              const lit = hover === i || hover === i + 1;
              return (
                <g key={i}>
                  <path d={d} fill="none" stroke="#f59e0b" strokeOpacity={lit ? 0.35 : 0.14} strokeWidth={lit ? 6 : 4} strokeLinecap="round" />
                  <path id={`fs-p-${i}`} d={d} fill="none" stroke={lit ? "#d97706" : "#f59e0b"} strokeOpacity={dur ? (lit ? 0.95 : 0.6) : lit ? 0.6 : 0.28}
                    strokeWidth={lit ? 2.5 : 2} strokeDasharray={dur ? "6 6" : "1 7"} strokeLinecap="round"
                    className={dur && !still ? "fs-flow" : undefined} style={dur ? ({ "--fs-dur": `${dur}s` } as CSSProperties) : undefined} />
                  {dur && !still && [0, 0.5].map((off) => (
                    <circle key={off} r={lit ? 4 : 3} fill="#f97316" opacity={0.85}>
                      <animateMotion dur={`${dur * 2.2}s`} begin={`${-off * dur * 2.2}s`} repeatCount="indefinite"><mpath href={`#fs-p-${i}`} /></animateMotion>
                    </circle>
                  ))}
                </g>
              );
            })}
          </svg>
          {ids.map((id, i) => {
            const c = counts[i], on = id === sel, lk = stepLook(id);
            const pct = max > 0 && c.n ? Math.max(4, Math.round((c.n / max) * 100)) : 0;
            return (
              <button key={id} type="button" onClick={() => onPick(id)} title={c.label ?? FLOW_NODES[id]?.sub}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover((x) => (x === i ? null : x))} onFocus={() => setHover(i)} onBlur={() => setHover((x) => (x === i ? null : x))}
                style={{ left: pts[i][0] - BW / 2, top: pts[i][1] - BH / 2, width: BW, height: BH }}
                className={`fs-card absolute rounded-2xl border bg-white/95 px-2.5 py-2 text-left shadow-sm ${c.bad ? "fs-alert" : ""} ${on ? "border-amber-500 ring-2 ring-amber-200" : c.bad ? "border-rose-200" : "border-amber-100 hover:border-amber-300"}`}>
                {(() => { const rc = rulesOf(id); return rc.a + rc.c > 0 && (
                  <span className="absolute -right-1.5 -top-2 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-white px-1.5 h-5 text-[10.5px] font-medium text-amber-800 shadow-sm"
                    title={t(`แจ้งเตือน ${rc.a} · อัตโนมัติ ${rc.c}`, `${rc.a} alerts · ${rc.c} automation`)} aria-label={t(`มีกฎ: แจ้งเตือน ${rc.a} อัตโนมัติ ${rc.c}`, `Rules: ${rc.a} alerts, ${rc.c} automation`)}>
                    {rc.a > 0 && <span className="inline-flex items-center gap-0.5"><Icon value="i:bell" size={10} className={live.has(id) ? "text-emerald-600" : undefined} />{rc.a}</span>}
                    {rc.c > 0 && <span className="inline-flex items-center gap-0.5"><Icon value="i:bolt" size={10} />{rc.c}</span>}
                  </span>); })()}
                <div className="flex items-center gap-1.5">
                  <span className="h-7 w-7 shrink-0 rounded-lg inline-flex items-center justify-center" style={{ background: lk.bg, color: lk.fg }}>
                    <Icon value={lk.icon} size={16} animate="hover" />
                  </span>
                  <span className={`text-[11.5px] leading-tight line-clamp-2 ${on ? "text-amber-900 font-medium" : "text-slate-600"}`}>{nameOf(id)}</span>
                </div>
                <div className={`mt-1 text-[19px] font-semibold tabular-nums leading-none ${c.bad ? "text-rose-600" : on ? "text-amber-900" : "text-slate-800"}`}>
                  <span key={c.text} className={health0(c.text) ? undefined : "fs-bump"}>{c.text}</span>
                </div>
                <div className="mt-1.5 h-1 rounded-full bg-slate-100 overflow-hidden" aria-hidden="true">
                  <div className="h-full rounded-full" style={{ width: `${pct}%`, background: c.bad ? "#f43f5e" : lk.fg, opacity: 0.55 }} />
                </div>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
/** ตัวเลขตอนยังโหลด/ไม่มีข้อมูล ไม่ต้องเด้ง */
const health0 = (s: string) => s === "…" || s === "—";

export const CH = (t: (a: string, b: string) => string): Record<string, string> => ({ notify_app: t("กระดิ่ง", "Bell"), notify_line: "LINE", send_email: t("อีเมล", "Email"), create_task: t("สร้างงาน", "Task"), create_doc: t("สร้างเอกสาร", "Document"), notify_discord: "Discord", set_status: t("เปลี่ยนสถานะ", "Status"), assign: t("มอบหมาย", "Reassign") });
export function ruleLine(r: FlowRule, t: (a: string, b: string) => string): string {
  const w = autoTrigger(r.auto.when?.key);
  const who = [...r.to.users.map((u) => u.name), ...(r.to.line ? [(LINE_SLOTS as Record<string, { label: string }>)[r.to.line]?.label ?? r.to.line] : []), ...r.to.emails].join(", ") || "—";
  const by = r.auto.acts.map((a) => CH(t)[a.key ?? ""]).filter(Boolean).join(", ");
  return `${t("เมื่อ", "When")} ${w ? t(w.th, w.en) : "—"} → ${t("แจ้ง", "notify")} ${who}${by ? ` · ${by}` : ""}`;
}

/** แท็บ "แจ้งเตือนทั้งหมด": ทุกขั้นในลิสต์เดียว · กดแถว = ไปขั้นนั้น */
function AllAlerts({ api, onOpen }: { api: FlowStepsApi; onOpen: (step: string) => void }) {
  const t = useT();
  const list = api.scene.rules.filter((r) => !r.deleted_at).sort((a, b) => FLOW_STEP_IDS.indexOf(a.step) - FLOW_STEP_IDS.indexOf(b.step));
  if (api.loading) return <div className="py-6 text-center text-slate-400 text-[13px]">{t("กำลังโหลด…", "Loading…")}</div>;
  return (
    <div className="space-y-1.5">
      <BuiltinAlerts flow="line" />
      <div className="pt-2 text-[12.5px] font-medium text-slate-700">{t("กฎที่ตั้งเอง", "Your rules")}</div>
      {!list.length && <div className="py-3 text-center text-slate-500 text-[13px]">{t("ยังไม่มีแจ้งเตือน — กดกล่อง ซื้อของ หรือ รับของ แล้วกด “+ เพิ่มแจ้งเตือน”", "No alerts yet — open Purchasing or Receiving and add one")}</div>}
      {list.map((r) => {
        const meta = AUTO_STATUS_META[r.auto.status], s = FLOW_STEP_SHORT[r.step];
        return (
          <button key={r.id} type="button" onClick={() => onOpen(r.step)} className="w-full flex items-start gap-2 rounded-xl bg-amber-50/50 hover:bg-amber-50 px-3 py-2 text-left text-[12.5px]">
            <span className="shrink-0 px-2 rounded-full bg-amber-100 text-amber-900 text-[11px] leading-5">{s ? t(s.th, s.en) : r.step}</span>
            <span className="flex-1 min-w-0 text-slate-700">{ruleLine(r, t)}</span>
            <span className={`shrink-0 px-1.5 rounded border text-[10.5px] ${meta.cls}`}>{t(meta.th, meta.en)}</span>
          </button>
        );
      })}
    </div>
  );
}
