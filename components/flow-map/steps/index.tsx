"use client";

/**
 * ➡️ ป๊อป "เส้นทางงาน" — เปิดจากปุ่มในเมนูลัด แดชบอร์ดผลิต (/master/production-home)
 *   เจ้าของเลือก 2026-12-11: ปุ่มเมนูลัด + ป๊อปแคนวาสโทนอบอุ่น (ไม่มีแถบเลื่อน · กล่องวางเป็นทางคดเคี้ยว เส้นโค้งเบา ๆ · มือถือซิกแซกลงล่าง)
 *   + 1 ไม่มีหมวดบนหน้าแล้ว · 2 แท็บ "แจ้งเตือนทั้งหมด" · 3 ฟอร์มแจ้งเตือนแบบง่าย (มี "ตั้งค่าเพิ่ม" → ตัวแก้กฎเต็ม ./rules)
 *   · 4 ดูหน้าจริง · เปิดหน้า · ขอให้ทำ · เล่นทีละขั้น
 *   กดกล่อง = แผงข้างล่างแสดง โน้ต (ระบบโน้ตเดิม FlowInternalNotes) + แจ้งเตือน (ลิสต์ · เพิ่ม/แก้/ลบ ลงถังขยะ + ย้อนกลับ)
 *   ข้อมูล: กล่อง = lib/flow-map + lib/flow-steps · ตัวเลข = /api/flow-map/health · กฎ = /api/flow-map/steps
 *   ใช้ของกลาง: ERPModal · ScrollTabs · FlowInternalNotes · FlowRequestBox/useFlowBasket · FlowPagePreview · UserPicker · Icon · useT
 */
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { FLOW_NODES, FLOW_METRICS, type FlowMetricKey } from "@/lib/flow-map";
import { autoTrigger, AUTO_STATUS_META } from "@/lib/flow-automation";
import { LINE_SLOTS } from "@/lib/line-registry";
import { FLOW_STEP_IDS, FLOW_STEP_SHORT, LIVE_TRIGGERS, flowStepPlays, liveSteps, ruleProblems, isDocEventTrigger, type FlowRule } from "@/lib/flow-steps";
import { FlowInternalNotes, useFlowNotes } from "../notes";
import { FlowRequestBox, useFlowBasket } from "../request";
import { useFlowSteps, type FlowStepsApi } from "./use-flow-steps";
import { FlowStepRules } from "./rules";
import { AlertRulePopup } from "./alert-popup";
import { evSummary } from "@/lib/doc-events";
import { FlowInbox } from "./inbox";
import { stepLook, flowSpeed } from "./step-look";
import "./flow-anim.css";

const FlowPagePreview = dynamic(() => import("../page-preview").then((m) => m.FlowPagePreview), { ssr: false });
type Health = Partial<Record<FlowMetricKey, number | null>>;
const PLAY_MS = 3200;
const fmt = (n: number) => n.toLocaleString("th-TH");
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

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
  const plays = useMemo(() => flowStepPlays(), []);
  const [play, setPlay] = useState<number | null>(null);
  const live = useMemo(() => liveSteps(api.scene), [api.scene]);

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

  return (
    <>
      <ERPModal open onClose={onClose} title={t("เส้นทางงาน", "Work flow")} description={t("กดกล่องเพื่อดูโน้ตและแจ้งเตือนของขั้นนั้น", "Tap a step for its notes and alerts")} size="xl" storageKey="flow-steps-popup">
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
            <button type="button" onClick={() => setPlay((p) => (p == null ? 0 : null))}
              className={`h-8 px-3 shrink-0 inline-flex items-center gap-1.5 text-[12.5px] rounded-full border ${play != null ? "border-amber-500 bg-amber-500 text-white" : "border-amber-200 text-amber-800 hover:bg-amber-50"}`}>
              <Icon value={play != null ? "i:x" : "i:player-play"} size={13} />{play != null ? t("หยุด", "Stop") : t("เล่นทีละขั้น", "Play")}
            </button>
          )}
        </div>

        {tab === "steps" ? (
          <>
            <FlowCanvas ids={FLOW_STEP_IDS} sel={sel} onPick={(id) => { setPlay(null); setSel(id); }} countOf={countOf} nameOf={nameOf} live={live} />
            {play != null && (
              <div className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900" aria-live="polite">
                <span className="tabular-nums text-amber-700">{t(`ขั้น ${play + 1}/${plays.length}`, `Step ${play + 1}/${plays.length}`)}</span> · <b className="font-medium">{plays[play].title}</b> — {plays[play].text}
              </div>
            )}
            {(healthErr || api.error) && <div className="mt-1.5 text-[11.5px] text-amber-700">{healthErr ? t("โหลดตัวเลขไม่สำเร็จ — ลองเปิดใหม่", "Couldn't load numbers — reopen to retry") : api.error}</div>}
            <StepPanel key={sel} id={sel} api={api} notesApi={notesApi} basket={basket} health={health} onPreview={setPreview} count={countOf(sel)} />
          </>
        ) : tab === "alerts" ? (
          <AllAlerts api={api} onOpen={(step) => { setTab("steps"); setSel(step); }} />
        ) : (
          <FlowInbox onCount={onInboxCount} />
        )}
      </ERPModal>
      {preview && <FlowPagePreview nodeId={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

/** แคนวาส: กล่องวางเป็นทางคดเคี้ยวเต็มความกว้าง (ไม่มีแถบเลื่อน) · จอแคบ = ซิกแซก 2 คอลัมน์ลงล่าง
 *  งานไหล (เจ้าของเลือก 2026-12-13 ข้อ 1,2,3,4,6): เส้นประไหล + จุดวิ่งตามทิศงาน เร็วตามปริมาณงานของขั้นปลายทาง (0 = นิ่งจาง)
 *  การ์ด: ไอคอนขยับ (ระบบกลาง) ในกล่องสีประจำขั้น + แถบสัดส่วนเทียบขั้นที่มากสุด · งานค้าง = วงแดงกะพริบ · ตัวเลขเด้งเมื่อเปลี่ยน
 *  ชี้การ์ด = เส้นเข้า-ออกสว่าง · ลดการเคลื่อนไหว = นิ่งหมด (CSS ./flow-anim.css + ไม่วาดจุดวิ่ง) */
function FlowCanvas({ ids, sel, onPick, countOf, nameOf, live }: {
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
                {live.has(id) && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500" aria-label={t("มีแจ้งเตือนเปิดอยู่", "Has live alerts")} />}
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

/** แผงขั้นที่เลือก: โน้ต + แจ้งเตือน (ลิสต์) + ปุ่ม ดูหน้าจริง / เปิดหน้า / ขอให้ทำ */
function StepPanel({ id, api, notesApi, basket, health, onPreview, count }: {
  id: string; api: FlowStepsApi; notesApi: ReturnType<typeof useFlowNotes>; basket: ReturnType<typeof useFlowBasket>; health: Health | null; onPreview: (id: string) => void;
  count: { text: string; label?: string };
}) {
  const t = useT();
  const [ask, setAsk] = useState(false);
  const [full, setFull] = useState(false);
  const n = FLOW_NODES[id];
  const notes = notesApi.notes.filter((x) => x.attach?.kind === "n" && x.attach.id === id);
  const promptNotes = notesApi.notes.map((x) => ({ attach: x.attach, text: x.text, author: x.author }));
  if (!n) return null;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-[15px] font-semibold text-slate-800">{n.label}</h3>
        <span className="text-[12px] text-slate-500">{count.label ? `${count.label} ${count.text}` : n.sub}</span>
      </div>
      {full ? (
        <div className="mt-2 rounded-xl border border-amber-100 p-3">
          <div className="mb-2 flex items-center"><span className="flex-1 text-[13px] font-medium text-slate-700">{t("ตั้งค่ากฎแบบเต็ม", "Full rule settings")}</span>
            <button type="button" onClick={() => setFull(false)} className="h-7 px-2 text-[12px] rounded-lg border border-slate-200 hover:bg-slate-50">{t("กลับ", "Back")}</button></div>
          <FlowStepRules step={id} stepLabel={n.label} api={api} basket={basket} />
        </div>
      ) : (
        <div className="mt-2 grid gap-4 md:grid-cols-2">
          <section>
            <div className="text-[13px] font-medium text-slate-700 flex items-center gap-1.5"><Icon value="i:note" size={15} />{t("โน้ต", "Notes")}</div>
            <div className="[&>div:first-child]:mt-1 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0">
              <FlowInternalNotes notes={notes} api={notesApi} attach={{ kind: "n", id }} view="ov" />
            </div>
          </section>
          <StepAlerts step={id} stepLabel={n.label} api={api} onFull={() => setFull(true)} />
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {n.href && <button type="button" onClick={() => onPreview(id)} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-full bg-amber-500 text-white hover:bg-amber-600"><Icon value="i:eye" size={14} />{t("ดูหน้าจริง", "Live page")}</button>}
        {n.href && <Link href={n.href} className="h-9 px-3 inline-flex items-center gap-1 text-[12.5px] rounded-full border border-amber-200 text-amber-800 hover:bg-amber-50">{t("เปิดหน้า", "Open page")} <span aria-hidden="true">↗</span></Link>}
        <button type="button" onClick={() => setAsk((v) => !v)} aria-expanded={ask} className="h-9 px-3 inline-flex items-center gap-1.5 text-[12.5px] rounded-full border border-slate-200 text-slate-700 hover:bg-slate-50"><Icon value="i:message" size={14} />{t("ขอให้ทำ", "Request a change")}</button>
      </div>
      {ask && <FlowRequestBox kind="n" target={id} gaps={n.gaps ?? []} health={health} basket={basket} notes={promptNotes} />}
    </div>
  );
}

const CH = (t: (a: string, b: string) => string): Record<string, string> => ({ notify_app: t("กระดิ่ง", "Bell"), notify_line: "LINE", send_email: t("อีเมล", "Email"), create_task: t("สร้างงาน", "Task"), create_doc: t("สร้างเอกสาร", "Document"), notify_discord: "Discord", set_status: t("เปลี่ยนสถานะ", "Status"), assign: t("มอบหมาย", "Reassign") });
function ruleLine(r: FlowRule, t: (a: string, b: string) => string): string {
  const w = autoTrigger(r.auto.when?.key);
  const who = [...r.to.users.map((u) => u.name), ...(r.to.line ? [(LINE_SLOTS as Record<string, { label: string }>)[r.to.line]?.label ?? r.to.line] : []), ...r.to.emails].join(", ") || "—";
  const by = r.auto.acts.map((a) => CH(t)[a.key ?? ""]).filter(Boolean).join(", ");
  return `${t("เมื่อ", "When")} ${w ? t(w.th, w.en) : "—"} → ${t("แจ้ง", "notify")} ${who}${by ? ` · ${by}` : ""}`;
}

/** แจ้งเตือนของขั้น: ลิสต์ + ฟอร์มง่าย (เมื่อ / แจ้งใคร / ทางไหน) · แก้ละเอียด = ตั้งค่าเพิ่ม */
function StepAlerts({ step, stepLabel, api, onFull }: { step: string; stepLabel: string; api: FlowStepsApi; onFull: () => void }) {
  const t = useT();
  const triggers = Object.entries(LIVE_TRIGGERS).filter(([, v]) => v.step === step).map(([k]) => k);
  const list = api.scene.rules.filter((r) => r.step === step && !r.deleted_at);
  const [adding, setAdding] = useState(false);
  // ป๊อปตั้งค่าแจ้งเตือน: null = ปิด · "new" = กฎใหม่ · FlowRule = แก้กฎนี้
  const [pop, setPop] = useState<FlowRule | "new" | null>(null);
  const [when, setWhen] = useState(triggers[0] ?? "");
  const [users, setUsers] = useState<{ id: string; name: string; email?: string | null }[]>([]);
  const [line, setLine] = useState("");
  const [email, setEmail] = useState("");
  const [ch, setCh] = useState<Set<string>>(new Set(["notify_app"]));
  const [err, setErr] = useState<string | null>(null);
  const toggle = (k: string) => setCh((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const reset = () => { setAdding(false); setUsers([]); setLine(""); setEmail(""); setCh(new Set(["notify_app"])); setErr(null); };
  const save = async () => {
    if (!when) { setErr(t("ขั้นนี้ยังไม่มีเหตุการณ์ให้ตั้ง", "No trigger for this step yet")); return; }
    if (!ch.size) { setErr(t("เลือกช่องทางอย่างน้อย 1", "Pick at least one channel")); return; }
    const emails = email.split(/[,\s]+/).map((e) => e.trim()).filter(Boolean);
    const w = autoTrigger(when);
    const rule: FlowRule = {
      id: newId(), step, title: t(`${w?.th ?? ""} → แจ้ง`, `${w?.en ?? ""} → notify`),
      auto: { when: { key: when }, acts: [...ch].map((key) => ({ key })), status: "live" },
      to: { users, emails, ...(line ? { line } : {}) }, updated_at: new Date().toISOString(),
    };
    const probs = ruleProblems(rule, t);
    if (probs.length) { setErr(probs.join(" · ")); return; }
    const ok = await api.save({ ...api.scene, rules: [...api.scene.rules, rule] }, t("เพิ่มแจ้งเตือนแล้ว", "Alert added"));
    if (ok) reset();
  };
  const trash = (r: FlowRule) => api.save({ ...api.scene, rules: api.scene.rules.map((x) => (x.id === r.id ? { ...x, deleted_at: new Date().toISOString() } : x)) }, t("ย้ายแจ้งเตือนไปถังขยะแล้ว", "Alert moved to trash"));
  const chip = "inline-flex items-center gap-1 h-8 px-2.5 rounded-full border text-[12px] cursor-pointer";
  return (
    <section>
      <div className="flex items-center">
        <span className="flex-1 text-[13px] font-medium text-slate-700 flex items-center gap-1.5"><Icon value="i:bell" size={15} />{t("แจ้งเตือน", "Alerts")}</span>
        {api.canEdit && !adding && <button type="button" onClick={() => (triggers.length ? setAdding(true) : setPop("new"))} className="h-7 px-2.5 text-[12px] rounded-full border border-amber-200 text-amber-800 hover:bg-amber-50">{t("+ เพิ่มแจ้งเตือน", "+ Add alert")}</button>}
      </div>
      {pop && <AlertRulePopup open onClose={() => setPop(null)} step={step} api={api} rule={pop === "new" ? null : pop} />}
      {adding && (
        <div className="mt-2 rounded-xl bg-amber-50/60 border border-amber-100 p-3 space-y-2 text-[12.5px]">
          {triggers.length ? (
            <label className="flex items-center gap-2"><span className="w-10 text-slate-500">{t("เมื่อ", "When")}</span>
              <select value={when} onChange={(e) => setWhen(e.target.value)} className="flex-1 h-8 px-2 rounded-lg border border-slate-200 bg-white">
                {triggers.map((k) => { const w = autoTrigger(k); return <option key={k} value={k}>{w ? t(w.th, w.en) : k}</option>; })}
              </select></label>
          ) : <div className="text-amber-800">{t(`“${stepLabel}” ยังไม่มีเหตุการณ์ที่ต่อเข้าระบบ — ตอนนี้ตั้งได้ที่ ซื้อของ กับ รับของ`, `No live trigger for “${stepLabel}” yet — available on Purchasing and Receiving`)}</div>}
          <div className="flex flex-wrap items-center gap-1.5"><span className="w-10 text-slate-500">{t("ทาง", "Via")}</span>
            {(["notify_app", "notify_line", "send_email"] as const).map((k) => (
              <label key={k} className={`${chip} ${ch.has(k) ? "border-amber-400 bg-white text-amber-900" : "border-slate-200 bg-white text-slate-600"}`}>
                <input type="checkbox" className="sr-only" checked={ch.has(k)} onChange={() => toggle(k)} />{CH(t)[k]}
              </label>
            ))}
          </div>
          {(ch.has("notify_app") || ch.has("send_email")) && (
            <div className="flex items-start gap-2"><span className="w-10 pt-1.5 text-slate-500">{t("แจ้ง", "To")}</span>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap gap-1 mb-1">{users.map((u) => (
                  <span key={u.id} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-full bg-white border border-slate-200 text-[12px]">{u.name}
                    <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setUsers((x) => x.filter((y) => y.id !== u.id))} className="h-5 w-5 inline-flex items-center justify-center rounded-full hover:bg-slate-100"><Icon value="i:x" size={10} /></button></span>
                ))}</div>
                <UserPicker value={null} placeholder={t("＋ เพิ่มคนรับ…", "＋ Add recipient…")} exclude={users.map((u) => u.id)}
                  onChange={(u: UserPickerValue | null) => { if (u?.id && !users.some((x) => x.id === u.id)) setUsers((x) => [...x, { id: u.id, name: u.name, email: u.email ?? null }]); }} />
              </div></div>
          )}
          {ch.has("notify_line") && (
            <label className="flex items-center gap-2"><span className="w-10 text-slate-500">LINE</span>
              <select value={line} onChange={(e) => setLine(e.target.value)} className="flex-1 h-8 px-2 rounded-lg border border-slate-200 bg-white">
                <option value="">{t("— เลือกกลุ่ม —", "— pick a group —")}</option>
                {Object.values(LINE_SLOTS).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select></label>
          )}
          {ch.has("send_email") && (
            <label className="flex items-center gap-2"><span className="w-10 text-slate-500">{t("อีเมล", "Email")}</span>
              <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" className="flex-1 h-8 px-2 rounded-lg border border-slate-200 bg-white" /></label>
          )}
          {err && <div className="text-[12px] text-rose-600">{err}</div>}
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void save()} disabled={api.saving} className="h-8 px-3 rounded-full bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50">{api.saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
            <button type="button" onClick={reset} className="h-8 px-3 rounded-full border border-slate-200 bg-white hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => { reset(); setPop("new"); }} className="ml-auto text-[12px] text-amber-800 hover:underline">{t("ตั้งค่าเพิ่ม (ทุกแผนก · Discord · ทีวี) ›", "More settings (all depts · Discord · TV) ›")}</button>
          </div>
        </div>
      )}
      <div className="mt-1 space-y-1.5">
        {list.map((r) => {
          const meta = AUTO_STATUS_META[r.auto.status];
          return (
            <div key={r.id} className="flex items-start gap-2 rounded-xl bg-amber-50/50 px-3 py-2 text-[12.5px]">
              <Icon value="i:bell" size={14} className={r.auto.status === "live" ? "mt-0.5 text-emerald-600" : "mt-0.5 text-slate-400"} />
              <span className="flex-1 min-w-0 text-slate-700">{isDocEventTrigger(r.auto.when?.key) ? <>{r.title}<span className="block text-[11.5px] text-slate-500">{evSummary(r.ev, t)}</span></> : ruleLine(r, t)}</span>
              <span className={`shrink-0 px-1.5 rounded border text-[10.5px] ${meta.cls}`}>{t(meta.th, meta.en)}</span>
              {api.canEdit && <>
                <button type="button" onClick={() => (isDocEventTrigger(r.auto.when?.key) ? setPop(r) : onFull())} aria-label={t("แก้", "Edit")} className="shrink-0 text-slate-400 hover:text-slate-700"><Icon value="i:pencil" size={13} /></button>
                <button type="button" onClick={() => void trash(r)} aria-label={t("ลบ", "Delete")} className="shrink-0 text-slate-400 hover:text-rose-600"><Icon value="i:trash" size={13} /></button>
              </>}
            </div>
          );
        })}
        {!list.length && !adding && <div className="text-[12px] text-slate-400 py-1">{t("ยังไม่มีแจ้งเตือน", "No alerts yet")}</div>}
        {!api.canEdit && <div className="text-[11.5px] text-slate-400">{t("เพิ่ม/แก้แจ้งเตือนได้เฉพาะแอดมิน", "Only admins can add or edit alerts")}</div>}
        {api.canEdit && !adding && list.length > 0 && <button type="button" onClick={onFull} className="text-[12px] text-amber-800 hover:underline">{t("ตั้งค่าเพิ่ม (เงื่อนไข · สร้างงาน · ประวัติ) ›", "More settings (conditions · tasks · history) ›")}</button>}
      </div>
    </section>
  );
}

/** แท็บ "แจ้งเตือนทั้งหมด": ทุกขั้นในลิสต์เดียว · กดแถว = ไปขั้นนั้น */
function AllAlerts({ api, onOpen }: { api: FlowStepsApi; onOpen: (step: string) => void }) {
  const t = useT();
  const list = api.scene.rules.filter((r) => !r.deleted_at).sort((a, b) => FLOW_STEP_IDS.indexOf(a.step) - FLOW_STEP_IDS.indexOf(b.step));
  if (api.loading) return <div className="py-6 text-center text-slate-400 text-[13px]">{t("กำลังโหลด…", "Loading…")}</div>;
  if (!list.length) return <div className="py-6 text-center text-slate-500 text-[13px]">{t("ยังไม่มีแจ้งเตือน — กดกล่อง ซื้อของ หรือ รับของ แล้วกด “+ เพิ่มแจ้งเตือน”", "No alerts yet — open Purchasing or Receiving and add one")}</div>;
  return (
    <div className="space-y-1.5">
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
