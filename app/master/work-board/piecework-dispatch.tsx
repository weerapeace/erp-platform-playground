"use client";

/**
 * หน้าต่าง "จ่ายงานเหมา" (บอร์ดจ่ายงาน) — เจ้าของขอ 2026-11-01
 *   แท็บจ่าย: เลือกใบงาน (สินค้า) ก่อน (ตัวเลือกใบงานกลาง MoMultiPickerModal) → ตารางงานเหมาต่อใบ · 1 แถว = งาน 1 อย่าง × คน 1 คน (งานเดียวแบ่งหลายคนได้)
 *     ทุกใบมี "แถวร่าง" รอเสมอ — เลือกงาน/คนในแถวร่าง = กลายเป็นแถวจริง แล้วแถวร่างใหม่โผล่ต่อท้าย (ไม่ต้องกด "+ งานเหมา")
 *     งานเหมาใน BOM ขึ้นให้เอง · "สถานะงานนี้" นับที่จ่ายไปแล้วด้วย (กันจ่ายซ้ำ) · บันทึกกลับใบงาน + BOM (ไม่เก็บชื่อคนใน BOM)
 *   แท็บรับงานคืน: งานเหมาที่ยังค้างแยกตามคน → ใส่ชิ้นที่รับคืน → เสร็จ (เข้าสรุปค่าแรงรายเดือน) · รับไม่ครบ = ที่เหลือให้คนเดิมทำต่อ / ไม่ทำแล้ว
 *   พิมพ์ใบจ่ายงานเหมา = /print/piecework (1 คน = 1 แผ่น)
 *   asPage = แสดงเป็นหน้าเต็ม (เมนู ผลิต → จ่ายงานเหมา · /master/piecework-dispatch) แทนป๊อป — ตัวเดียวกัน
 * รอบ 3 (2026-12-11 เจ้าของเลือกจาก widget · ห้ามทำเป็นทีละขั้น): ช่องสแกนบนสุด (ScanInput กลาง เคอร์เซอร์รอ) → การ์ดต่อใบ
 *   ช่องงาน = ป๊อปไอคอนใหญ่ขยับได้ (pw-job-picker) + ตั้งค่างาน · ช่องคน = ห้องแผนก/โต๊ะ (components/seat-map)
 *   ช่องจำนวนแบบเรียบ (components/qty-stepper ×/÷) · ราคา: มาตรฐาน + ประวัติ 10 ครั้ง (ไม่ตรงมาตรฐาน = ส้ม) · ปุ่มบันทึกทั้งหมด (SaveButton · Ctrl+S)
 * กติกา: lib/piecework-dispatch.ts · API: /api/mo/piecework/batch
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { MoMultiPickerModal } from "@/components/mo-picker";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { ScanInput } from "@/components/scan-input";
import { QtyStepper } from "@/components/qty-stepper";
import { SaveButton } from "@/components/save-button";
import { Popover } from "@/components/popover";
import { SeatPersonPicker, PersonAvatar } from "@/components/seat-map";
import { parseScanned } from "@/lib/scan-code";
import type { PwBomJob } from "./pw-job-picker";
import { ScrollTabs } from "@/components/scroll-tabs";
import { PW_FALLBACK_ICON, PwRateBadge } from "./pw-ui";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { bkkDate } from "@/lib/mo-sales-match";
import { pwDupLines, pwJobKey, pwJobStates, pwPersonTotals, pwRestLine, pwValidate, type PwLine } from "@/lib/piecework-dispatch";
import { pwClassifyScan } from "@/lib/piecework-scan";
import type { PwJob, PwJobSet, PwMoInfo, PwRateHit, PwRow } from "@/app/api/mo/piecework/batch/route";

// แต่ละแท็บ + ป๊อปเลือกงาน โหลดตอนกดใช้ (หน้าเปิดเร็ว) — ห้าม import แบบปกติ ไม่งั้นติดมาตั้งแต่เปิดหน้า
const PwColorSplit = dynamic(() => import("./pw-color-split").then((m) => m.PwColorSplit), { ssr: false, loading: () => <LoadingState rows={5} /> });
const PwConfirmQueue = dynamic(() => import("./pw-review-queues").then((m) => m.PwConfirmQueue), { ssr: false, loading: () => <LoadingState rows={5} /> });
const PwRateQueue = dynamic(() => import("./pw-review-queues").then((m) => m.PwRateQueue), { ssr: false, loading: () => <LoadingState rows={5} /> });
const PwBundles = dynamic(() => import("./pw-bundles").then((m) => m.PwBundles), { ssr: false, loading: () => <LoadingState rows={5} /> });
const PwJobPicker = dynamic(() => import("./pw-job-picker").then((m) => m.PwJobPicker), { ssr: false });

type Person = { id: string; name: string; nickname?: string | null; code?: string | null; department_id?: string | null; photo?: string | null };
/** factor = ตัวคูณที่โชว์บนช่องจำนวน (ป้าย ×2) — ใช้บนจอเท่านั้น ไม่ส่งไปบันทึก */
type Line = PwLine & { wo_id: string | null; factor?: number };

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const today = () => bkkDate(new Date().toISOString());
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-50";
const num = "h-8 w-full rounded-md border border-slate-200 px-2 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-violet-400";
/** แท็บ: ตารางการ์ด · แจกตามสี · รายโต๊ะ · รับคืน · รอยืนยัน · รอราคา (2026-12-11 จ่ายงานเหมา 3 แบบ) */
export type PwTab = "send" | "color" | "desk" | "bundles" | "recv" | "confirm" | "rate";
const tabBtn = (on: boolean) => `inline-flex h-8 items-center gap-1 rounded-full border px-3 text-sm ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

export function PieceworkDispatch({ open, onClose, moNos, craftsmen, departments, canEdit, onDone, startTab = "send", asPage = false }: {
  open: boolean;
  onClose: () => void;
  /** ใบที่ติ๊กมาจากบอร์ด (เปิดมาพร้อมใบเหล่านี้) */
  moNos: string[];
  craftsmen: Person[];
  departments: { id: string; name: string }[];
  canEdit: boolean;
  onDone?: () => void;
  startTab?: PwTab;
  /** แสดงเป็นหน้าเต็ม (ไม่ใช่ป๊อป) */
  asPage?: boolean;
}) {
  const toast = useToast();
  const t = useT();
  const canSetupJobs = usePermission("production.piecework");
  const [jobFor, setJobFor] = useState<{ moNo: string; key: string | null } | null>(null);
  const [personFor, setPersonFor] = useState<{ moNo: string; key: string | null } | null>(null);
  const [busyCounts, setBusyCounts] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState<string | null>(null);
  // รอบ 4: "ตารางการ์ด" + "แจกตามสี" รวมเป็นแท็บเดียว "จ่ายงาน" (สลับ ทีละใบ / ตามสี) · "รายโต๊ะ" เอาออก (โค้ด pw-desk-board เก็บไว้)
  const normTab = (k: PwTab): PwTab => (k === "color" || k === "desk" ? "send" : k);
  const [tab, setTab] = useState<PwTab>(normTab(startTab));
  const [sendMode, setSendModeState] = useState<"one" | "color">(() => {
    if (startTab === "color") return "color";
    try { return localStorage.getItem("erp-pw-send-mode") === "color" ? "color" : "one"; } catch { return "one"; }
  });
  const setSendMode = (m: "one" | "color") => { setSendModeState(m); try { localStorage.setItem("erp-pw-send-mode", m); } catch { /* ignore */ } };
  const [qCounts, setQCounts] = useState<{ confirm: number; rate: number }>({ confirm: 0, rate: 0 });
  const loadCounts = useCallback(() => { apiFetch("/api/mo/piecework/batch?queue_counts=1").then((r) => r.json()).then((j) => { if (j?.data) setQCounts(j.data); }).catch(() => {}); }, []);
  useEffect(() => { if (open) loadCounts(); }, [open, tab, loadCounts]);
  // ── แท็บจ่าย
  const [picked, setPicked] = useState<string[]>([]);
  const [info, setInfo] = useState<Record<string, PwMoInfo>>({});
  const [jobs, setJobs] = useState<PwJob[]>([]);
  const [jobSets, setJobSets] = useState<PwJobSet[]>([]);
  const [lastMo, setLastMo] = useState<string | null>(null);   // ใบล่าสุดที่สแกน — ยิงบาร์โค้ดงาน/บัตรพนักงานต่อ = ลงใบนี้
  const [pendingKeys, setPendingKeys] = useState<string[]>([]); // แถวที่ยิงงานแล้ว รอยิงบัตรพนักงาน
  const [lines, setLines] = useState<Line[]>([]);
  const [date, setDate] = useState(today());
  const [saveBom, setSaveBom] = useState(true);
  const [family, setFamily] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [batchId, setBatchId] = useState(newId());
  const [result, setResult] = useState<{ batch_id: string; count: number; bom_updated: number } | null>(null);
  const [showErr, setShowErr] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  // ── แท็บรับคืน
  const [openRows, setOpenRows] = useState<PwRow[] | null>(null);
  const [recvSel, setRecvSel] = useState<Set<string>>(new Set());
  const [recvQty, setRecvQty] = useState<Record<string, string>>({});
  const [recvRest, setRecvRest] = useState<"keep" | "drop">("keep");
  const [recvQ, setRecvQ] = useState("");

  // เปิดใหม่ = เริ่มชุดใหม่จากใบที่ติ๊กมา
  useEffect(() => {
    if (!open) return;
    setTab(normTab(startTab)); if (startTab === "color") setSendModeState("color"); setPicked([...new Set(moNos)]); setLines([]); setInfo({}); setResult(null); setShowErr(false);
    setDate(today()); setBatchId(newId()); setOpenRows(null); setRecvSel(new Set()); setRecvQty({});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const deskName = useCallback((id?: string | null) => (id ? departments.find((d) => d.id === id)?.name ?? null : null), [departments]);
  const personLabel = (p: Person) => p.nickname?.trim() || p.name;
  void deskName;
  // งานค้างต่อคน (จุดสีในห้องแผนก) — โหลดตอนเปิดป๊อปเลือกคน
  useEffect(() => {
    if (!personFor) return;
    apiFetch("/api/mo/piecework/batch?open_counts=1").then((r) => r.json()).then((j) => { if (j?.data) setBusyCounts(j.data); }).catch(() => {});
  }, [personFor]);
  const reloadJobs = useCallback(() => {
    apiFetch("/api/mo/piecework/batch?mo_nos=").then((r) => r.json()).then((j) => { if (Array.isArray(j?.jobs)) setJobs(j.jobs); if (Array.isArray(j?.sets)) setJobSets(j.sets); }).catch(() => {});
  }, []);
  useEffect(() => { if (open && !jobs.length) reloadJobs(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // ยิง/สแกนใบสั่งผลิต → เพิ่มการ์ด · ซ้ำ = เลื่อนไปการ์ดเดิม
  const onScanMo = useCallback((raw: string) => {
    const p = parseScanned(raw);
    const code = p.kind === "mo" && !p.byId ? p.code.toUpperCase() : /^MO-/i.test(raw.trim()) ? raw.trim().toUpperCase() : null;
    if (!code) { toast.error(p.kind !== "unknown" && p.kind !== "mo" ? t("รหัสนี้ไม่ใช่ใบสั่งผลิต", "That code isn't a production order") : p.byId ? t("ใบรุ่นเก่า — ใช้ \"เลือกจากรายการ\" แทน", "Old-style code — use \"Pick from list\" instead") : t("อ่านเลขใบสั่งผลิตไม่ออก", "Couldn't read a production order number")); return; }
    setPicked((ps) => (ps.includes(code) ? ps : [...ps, code]));
    setLastMo(code); setPendingKeys([]);
    setFlash(code);
    setTimeout(() => document.getElementById(`pw-card-${code}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
    setTimeout(() => setFlash((f) => (f === code ? null : f)), 1800);
  }, [toast, t]);

  // โหลดข้อมูลใบที่เพิ่งเลือก → ตั้งต้นแถวจากงานเหมาใน BOM (เฉพาะที่ยังจ่ายไม่ครบ)
  useEffect(() => {
    if (!open || tab !== "send") return;
    const need = picked.filter((m) => !info[m]);
    if (!need.length && jobs.length) return;
    let cancel = false;
    setLoading(true);
    apiFetch(`/api/mo/piecework/batch?mo_nos=${encodeURIComponent(need.join(","))}`).then((r) => r.json()).then((j) => {
      if (cancel) return;
      if (j.error) { toast.error(j.error); return; }
      setJobs((j.jobs ?? []) as PwJob[]);
      const got = (j.data ?? []) as PwMoInfo[];
      setInfo((cur) => ({ ...cur, ...Object.fromEntries(got.map((m) => [m.mo_no, m])) }));
      const seed: Line[] = [];
      for (const m of got) {
        const wo = m.wos.length === 1 ? m.wos[0].id : null;
        for (const t of m.tmpl) {
          const st = pwJobStates(m.qty, [{ key: "x", mo_no: m.mo_no, job_id: t.job_id, job_name: t.job_name, rate: t.rate, qty_per: t.qty_per, qty: 0, assignee_id: null, assignee_name: "" }], m.existing)[0];
          if (st && st.left > 0) seed.push({ key: newId(), mo_no: m.mo_no, job_id: t.job_id, job_name: t.job_name, rate: t.rate, qty_per: t.qty_per, qty: st.left, assignee_id: null, assignee_name: "", from_bom: true, wo_id: wo, factor: t.qty_per || 1 });
        }
      }
      if (seed.length) setLines((ls) => [...ls, ...seed]);
    }).catch(() => { if (!cancel) toast.error("โหลดข้อมูลใบงานไม่สำเร็จ"); }).finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [open, tab, picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const removeLine = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));
  const removeMo = (moNo: string) => { setPicked((ps) => ps.filter((m) => m !== moNo)); setLines((ls) => ls.filter((l) => l.mo_no !== moNo)); };
  const jobLeft = (moNo: string, jobId: string | null, name: string) => {
    const m = info[moNo]; if (!m) return 0;
    return pwJobStates(m.qty, lines.filter((l) => l.mo_no === moNo), m.existing).find((s) => s.key === pwJobKey(jobId, name))?.left ?? 0;
  };
  // ค่าของแถวเมื่อเลือกงาน: ราคา/ชิ้นต่อใบจาก BOM (ไม่มี = ราคาตั้งต้น + ตัวคูณเริ่มต้นของงาน) · จำนวน = ส่วนที่ยังไม่จ่าย
  const jobFields = (l: Line, jobId: string, all: Line[]): Partial<Line> | null => {
    const j = jobs.find((x) => x.id === jobId) ?? (jobId.startsWith("new:") ? { id: jobId, name: jobId.slice(4), default_rate: l.rate, is_detail: false } : null); if (!j) return null;
    const t = info[l.mo_no]?.tmpl.find((x) => x.job_id === j.id || x.job_name === j.name);
    const qtyPer = t?.qty_per ?? (j.default_multiplier || 1);
    const m = info[l.mo_no];
    const jk = pwJobKey(j.id.startsWith("new:") ? null : j.id, j.name);
    const others = all.filter((x) => x.key !== l.key && x.mo_no === l.mo_no && pwJobKey(x.job_id, x.job_name) === jk).reduce((a, x) => a + x.qty, 0);
    const before = m ? pwJobStates(m.qty, [], m.existing).find((s) => s.key === jk)?.before ?? 0 : 0;
    return { job_id: j.id.startsWith("new:") ? null : j.id, job_name: j.name, rate: t && t.rate > 0 ? t.rate : 0, from_bom: !!(t && t.rate > 0), qty_per: qtyPer, factor: qtyPer, qty: Math.max(0, (m?.qty ?? 0) * qtyPer - before - others) };
  };
  const setJob = (l: Line, jobId: string) => { const p = jobFields(l, jobId, lines); if (p) patch(l.key, p); };
  const addTmpJob = (nm: string) => setJobs((js) => (js.some((x) => x.name === nm) ? js : [...js, { id: `new:${nm}`, name: nm, default_rate: 0, is_detail: false }]));
  const createJob = (l: Line, name: string) => { const nm = name.trim(); if (!nm) return; addTmpJob(nm); patch(l.key, { job_id: null, job_name: nm }); };
  // แถวร่าง (ท้ายทุกใบ): เลือกงาน / พิมพ์งานใหม่ / เลือกคน = เพิ่มเป็นแถวจริง → แถวร่างใหม่โผล่เอง
  const draftBase = (moNo: string): Line => { const m = info[moNo]; return { key: newId(), mo_no: moNo, job_id: null, job_name: "", rate: 0, qty_per: 1, qty: 0, assignee_id: null, assignee_name: "", wo_id: m && m.wos.length === 1 ? m.wos[0].id : null }; };
  const draftJob = (moNo: string, jobId: string) => { const b = draftBase(moNo), p = jobFields(b, jobId, lines); if (p) setLines((ls) => [...ls, { ...b, ...p }]); };
  const draftCreate = (moNo: string, name: string) => {
    const nm = name.trim(); if (!nm) return; addTmpJob(nm);
    const m = info[moNo]; if (!m) return;
    const b = { ...draftBase(moNo), job_name: nm };
    const st = pwJobStates(m.qty, [...lines.filter((l) => l.mo_no === moNo), b], m.existing).find((s) => s.key === pwJobKey(null, nm));
    setLines((ls) => [...ls, { ...b, qty: Math.max(0, st?.left ?? m.qty) }]);   // งานใหม่ = ทั้งใบ (1 ชิ้น/ใบ) หักที่จ่ายไปแล้ว
  };
  const draftPerson = (moNo: string, id: string) => { const p = craftsmen.find((x) => x.id === id); if (p) setLines((ls) => [...ls, { ...draftBase(moNo), assignee_id: p.id, assignee_name: personLabel(p) }]); };
  const setPerson = (l: Line, id: string) => { const p = craftsmen.find((x) => x.id === id); if (p) patch(l.key, { assignee_id: p.id, assignee_name: personLabel(p) }); };
  // ช่องสแกนเดียว (รอบ 4): ใบสั่งผลิต · บาร์โค้ดงาน PJ- · ชุดงาน PJS- · บัตรพนักงาน — ยิงงานแล้วยิงบัตร = เติมคนให้แถวนั้น
  const onScan = (raw: string) => {
    const hit = pwClassifyScan(raw, { jobs, sets: jobSets, people: craftsmen });
    if (hit.kind === "mo" || hit.kind === "unknown") { onScanMo(raw); return; }
    if (hit.kind === "bundle") { toast.info(t("ป้ายชุดงานใช้ที่จุดจ่ายงาน (/station) — ดูชุดได้ที่แท็บ ชุดพร้อมเบิก", "Bundle labels are for the dispatch station — see the Ready bundles tab")); setTab("bundles"); return; }
    const moNo = lastMo && picked.includes(lastMo) ? lastMo : picked[picked.length - 1];
    if (!moNo || !info[moNo]) { toast.error(t("สแกนใบสั่งผลิตก่อน แล้วค่อยยิงงาน/บัตรพนักงาน", "Scan a production order first, then the job or staff card")); return; }
    if (hit.kind === "job" || hit.kind === "set") {
      const ids = hit.kind === "job" ? [hit.id] : (jobSets.find((x) => x.id === hit.id)?.job_ids ?? []).filter((id) => jobs.some((j) => j.id === id));
      const keys: string[] = []; let next = [...lines];
      for (const id of ids) {
        const j = jobs.find((x) => x.id === id)!;
        const free = next.find((l) => l.mo_no === moNo && !l.assignee_name && pwJobKey(l.job_id, l.job_name) === pwJobKey(j.id, j.name) && !keys.includes(l.key));
        if (free) { keys.push(free.key); continue; }
        const b = draftBase(moNo), p = jobFields(b, id, next); if (!p) continue;
        const nl = { ...b, ...p }; next = [...next, nl]; keys.push(nl.key);
      }
      setLines(next); setPendingKeys(keys); setFlash(moNo); setTimeout(() => setFlash((x) => (x === moNo ? null : x)), 1200);
      toast.success(t(`เพิ่มงาน ${ids.length} ขั้น — ยิงบัตรพนักงานต่อ`, `Added ${ids.length} step(s) — now scan the staff card`));
      return;
    }
    const p = craftsmen.find((x) => x.id === hit.id); if (!p) return;
    const targets = pendingKeys.filter((k) => lines.some((l) => l.key === k));
    if (targets.length) { setLines((ls) => ls.map((l) => (targets.includes(l.key) ? { ...l, assignee_id: p.id, assignee_name: personLabel(p) } : l))); setPendingKeys([]); }
    else draftPerson(moNo, p.id);
    toast.success(t(`ใส่ชื่อ ${personLabel(p)} แล้ว`, `Set ${personLabel(p)}`));
  };
  const setQtyPer = (moNo: string, jobKey: string, v: number) => setLines((ls) => ls.map((l) => (l.mo_no === moNo && pwJobKey(l.job_id, l.job_name) === jobKey ? { ...l, qty_per: v } : l)));
  const split = (l: Line) => setLines((ls) => [...ls, { ...pwRestLine(l, jobLeft(l.mo_no, l.job_id, l.job_name), newId()), wo_id: l.wo_id }]);
  // ใส่ทุกใบตามใบแรก: งาน + คน + ชิ้นต่อใบ ของใบแรก → ใบอื่นที่ยังว่าง (ต่องาน = ชิ้นต่อใบ × จำนวนสั่งของใบนั้น · แบ่งคนตามสัดส่วนเดิม)
  const copyFirst = () => {
    const first = picked.find((m) => lines.some((l) => l.mo_no === m)); if (!first) { toast.error("ใส่งานเหมาในใบแรกก่อน"); return; }
    const src = lines.filter((l) => l.mo_no === first);
    const jobSum = new Map<string, number>();
    for (const l of src) { const k = pwJobKey(l.job_id, l.job_name); jobSum.set(k, (jobSum.get(k) ?? 0) + l.qty); }
    const add: Line[] = [];
    for (const moNo of picked) {
      if (moNo === first || lines.some((l) => l.mo_no === moNo)) continue;
      const m = info[moNo]; if (!m) continue;
      const before = new Map(pwJobStates(m.qty, [], m.existing).map((s) => [s.key, s.before]));   // จ่ายไปแล้วก่อนหน้า = หักออก
      for (const l of src) {
        const k = pwJobKey(l.job_id, l.job_name), sum = jobSum.get(k) ?? 0;
        const share = sum > 0 ? l.qty / sum : 1;
        const need = Math.max(0, l.qty_per * m.qty - (before.get(k) ?? 0));
        add.push({ ...l, key: newId(), mo_no: moNo, qty: Math.round(share * need * 100) / 100, from_bom: false, wo_id: m.wos.length === 1 ? m.wos[0].id : null });
      }
    }
    if (!add.length) { toast.error("ทุกใบมีงานเหมาแล้ว"); return; }
    setLines((ls) => [...ls, ...add]);
  };

  const issues = useMemo(() => pwValidate(lines), [lines]);
  const dups = useMemo(() => new Set(pwDupLines(lines)), [lines]);
  const totals = useMemo(() => pwPersonTotals(lines), [lines]);
  const money = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);   // ทุกแถว (รวมที่ยังไม่เลือกคน) = ตรงกับยอดในส่วนสรุป
  const over = useMemo(() => picked.flatMap((moNo) => {
    const m = info[moNo]; if (!m) return [];
    return pwJobStates(m.qty, lines.filter((l) => l.mo_no === moNo), m.existing).filter((s) => s.left < -0.001 && s.now > 0).map((s) => `${m.product_sku ?? moNo} · ${s.job_name} เกิน ${fmt(-s.left)} ชิ้น`);
  }), [picked, info, lines]);

  const save = async () => {
    setShowErr(true);
    if (!lines.length) { toast.error("ยังไม่มีงานเหมาให้จ่าย"); return; }
    if (issues.length) { toast.error(issues[0].msg); return; }
    if (dups.size) { toast.error("มีแถวซ้ำ (งานเดียวกัน คนเดียวกัน) — รวมเป็นแถวเดียว"); return; }
    if (over.length && !(await askConfirm({ title: "จ่ายเกินจำนวนที่ต้องทำ", confirmText: "จ่ายต่อ",
      message: <div className="space-y-1 text-sm">{over.map((o) => <div key={o}>• {o}</div>)}<div className="pt-1 text-slate-500">รวมที่จ่ายไปแล้วด้วย — ถ้าตั้งใจ (เช่น ทำซ้ำ/ซ่อม) กดจ่ายต่อได้</div></div> }))) return;
    setBusy(true);
    try {
      const body = { batch_id: batchId, date, save_bom: saveBom, bom_scope: family ? "parent" : "sku",
        lines: lines.map((l) => ({ ...l, needs_rate: !(Number(l.rate) > 0) })) };
      const r = await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "จ่ายงานเหมาไม่สำเร็จ");
      setResult({ batch_id: j.data.batch_id, count: j.data.count, bom_updated: j.data.bom_updated });
      toast.success(`จ่ายงานเหมาแล้ว ${j.data.count} รายการ${j.data.bom_updated ? ` · เข้า BOM ${j.data.bom_updated} สูตร` : ""}`);
      onDone?.();
    } catch (e) { toast.error(e instanceof Error ? e.message : "จ่ายงานเหมาไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  const resetBatch = () => { setResult(null); setPicked([]); setLines([]); setInfo({}); setBatchId(newId()); setShowErr(false); };

  // ── แท็บรับคืน
  const loadOpen = useCallback(async () => {
    setOpenRows(null);
    try {
      const j = await apiFetch("/api/mo/piecework/batch?open=1").then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setOpenRows((j.data ?? []) as PwRow[]); setRecvSel(new Set()); setRecvQty({});
    } catch (e) { toast.error(e instanceof Error ? e.message : "โหลดงานค้างไม่สำเร็จ"); setOpenRows([]); }
  }, [toast]);
  useEffect(() => { if (open && tab === "recv" && openRows === null) void loadOpen(); }, [open, tab, openRows, loadOpen]);
  const recvGroups = useMemo(() => {
    const s = recvQ.trim().toLowerCase();
    const rows = (openRows ?? []).filter((r) => !s || `${r.assignee_name ?? ""} ${r.product_sku ?? ""} ${r.mo_no} ${r.job_name}`.toLowerCase().includes(s));
    const m = new Map<string, PwRow[]>();
    for (const r of rows) { const k = r.assignee_name ?? "—"; m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "th"));
  }, [openRows, recvQ]);
  const qtyOf = (r: PwRow) => { const v = recvQty[r.id]; return v === undefined || v === "" ? r.total_qty : Math.max(0, Number(v) || 0); };
  const recvChosen = (openRows ?? []).filter((r) => recvSel.has(r.id));
  const recvShort = recvChosen.filter((r) => qtyOf(r) < r.total_qty);
  const toggleRecv = (ids: string[], on: boolean) => setRecvSel((s) => { const n = new Set(s); for (const id of ids) { if (on) n.add(id); else n.delete(id); } return n; });
  const markDone = async () => {
    if (!recvChosen.length) return;
    setBusy(true);
    try {
      const items = recvChosen.map((r) => ({ id: r.id, qty: Math.min(qtyOf(r), r.total_qty), rest: recvRest }));
      const r = await apiFetch("/api/mo/piecework/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "done", items }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกรับคืนไม่สำเร็จ");
      toast.success(`รับคืนแล้ว ${j.data.done} รายการ${j.data.split ? ` · ที่เหลือยังค้าง ${j.data.split} รายการ` : ""}`);
      if (j.data.fail?.length) toast.error(j.data.fail[0]);
      onDone?.(); await loadOpen();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกรับคืนไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const footer = (tab === "send" && sendMode === "color") || tab === "bundles" || tab === "confirm" || tab === "rate" ? undefined : tab === "send" ? (result ? undefined : (
    <div className="flex flex-wrap items-center gap-2">
      {lines.some((l) => !l.assignee_name) && <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-700">ยังไม่เลือกคน {lines.filter((l) => !l.assignee_name).length} แถว</span>}
      <div className="flex-1" />
      <span className="text-sm text-slate-500">{totals.length} คน · {lines.length} รายการ · รวม</span>
      <span className="bg-gradient-to-r from-violet-600 to-fuchsia-500 bg-clip-text text-2xl font-extrabold tabular-nums text-transparent">฿{fmt(money)}</span>
      <SaveButton onSave={save} saving={busy} disabled={!canEdit || !lines.length} label={t("บันทึกทั้งหมด", "Save all")} savingLabel={t("กำลังจ่าย…", "Dispatching…")}
        title={!canEdit ? t("ไม่มีสิทธิ์จ่ายงาน", "No permission to dispatch") : ""} showKeys />
    </div>
  )) : (
    <div className="flex flex-wrap items-center gap-2">
      {recvShort.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-amber-700">รับไม่ครบ {recvShort.length} รายการ — ที่เหลือ:</span>
          <label className="inline-flex items-center gap-1"><input type="radio" checked={recvRest === "keep"} onChange={() => setRecvRest("keep")} /> ยังให้คนเดิมทำต่อ</label>
          <label className="inline-flex items-center gap-1"><input type="radio" checked={recvRest === "drop"} onChange={() => setRecvRest("drop")} /> ไม่ทำแล้ว</label>
        </div>
      )}
      <div className="flex-1" />
      <span className="text-sm text-slate-600">เลือก {recvChosen.length} รายการ · ฿{fmt(recvChosen.reduce((a, r) => a + qtyOf(r) * r.rate, 0))}</span>
      <button type="button" disabled={busy || !canEdit || !recvChosen.length} onClick={() => void markDone()}
        className={`${btn} border-emerald-600 bg-emerald-600 font-medium text-white hover:bg-emerald-700`}>
        <Icon name="done" /> {busy ? "กำลังบันทึก…" : "รับคืน / เสร็จ"}
      </button>
    </div>
  );

  const description = tab === "send" && sendMode === "color" ? t("เลือกงาน 1 อย่าง + ใบสั่งผลิตหลายสีของรุ่นเดียวกัน แล้วแจกจำนวนให้แต่ละคน (คละสีได้)", "Pick one job and the model's orders (one per colour), then split quantities per person")
    : tab === "bundles" ? t("แบ่งงานเป็นชุด พิมพ์ป้าย QR แปะกองงาน — พนักงานสแกนป้ายที่จุดจ่ายงานแล้วแตะบัตร = เบิกเลย", "Split work into bundles with QR labels — staff scan a label at the station and tap their card to claim")
    : tab === "confirm" ? t("งานที่พนักงานจ่ายเองจากจุดจ่ายงาน/ใบจดงาน — ยืนยัน แก้ หรือปัดตก", "Jobs staff dispatched themselves — confirm, edit or reject")
    : tab === "rate" ? t("งานที่ยังไม่มีราคา — ใส่ราคาแล้วถึงนับค่าแรง", "Jobs without a rate — wages count once a rate is set")
    : tab === "send" ? "เลือกใบงานก่อน แล้วใส่งานเหมา + คนรับ — 1 แถว = งาน 1 อย่าง × คน 1 คน (งานเดียวแบ่งหลายคนได้)" : "งานเหมาที่ยังไม่รับคืน แยกตามคน — ใส่ชิ้นที่รับคืนแล้วกดเสร็จ (เข้าสรุปค่าแรงรายเดือน)";
  const body = (
      <div className="space-y-3">
        <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as PwTab)} ariaLabel={t("แบบจ่ายงานเหมา", "Dispatch modes")} items={[
          { key: "send", label: t("จ่ายงาน", "Dispatch") },
          { key: "bundles", label: t("ชุดพร้อมเบิก", "Ready bundles"), icon: "i:qrcode" },
          { key: "recv", label: t("รับงานคืน", "Receive back"), count: openRows?.length },
          { key: "confirm", label: t("รอยืนยัน", "To confirm"), count: qCounts.confirm || undefined },
          { key: "rate", label: t("รอใส่ราคา", "Awaiting rate"), count: qCounts.rate || undefined },
        ]} />
        {tab === "send" && !result && (
          <ScrollTabs activeKey={sendMode} onChange={(k) => setSendMode(k === "color" ? "color" : "one")} ariaLabel={t("วิธีจ่าย", "How to dispatch")} items={[
            { key: "one", label: t("ทีละใบ", "One order at a time"), icon: "i:layout-list" },
            { key: "color", label: t("ตามสี", "Split by colour"), icon: "i:palette" },
          ]} />
        )}

        {tab === "send" && sendMode === "color" ? <PwColorSplit craftsmen={craftsmen} departments={departments} jobs={jobs} canEdit={canEdit} canSetupJobs={canSetupJobs} onJobsChanged={reloadJobs} onDone={() => { onDone?.(); loadCounts(); }} />
        : tab === "bundles" ? <PwBundles canEdit={canEdit} jobs={jobs} />
        : tab === "confirm" ? <PwConfirmQueue craftsmen={craftsmen} departments={departments} canEdit={canEdit} canSetup={canSetupJobs} onChanged={() => { loadCounts(); setOpenRows(null); onDone?.(); }} />
        : tab === "rate" ? <PwRateQueue canEdit={canEdit} onChanged={loadCounts} />
        : tab === "send" ? (result ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-6 text-center">
            <div className="text-lg font-semibold text-emerald-800">จ่ายงานเหมาแล้ว {result.count} รายการ</div>
            <div className="mt-1 text-sm text-emerald-700">{result.bom_updated ? `บันทึกเข้า BOM ${result.bom_updated} สูตร · ` : ""}ดูได้ในแท็บ &ldquo;งานเหมา&rdquo; ของใบงาน และแท็บ &ldquo;รับงานคืน&rdquo;</div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <a href={`/print/piecework?batch=${encodeURIComponent(result.batch_id)}`} target="_blank" rel="noreferrer" className={`${btn} border-blue-600 bg-blue-600 font-medium text-white no-underline hover:bg-blue-700`}><Icon name="print" /> พิมพ์ใบจ่ายงานเหมา</a>
              <button type="button" onClick={resetBatch} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}><Icon name="add" /> จ่ายชุดใหม่</button>
              {!asPage && <button type="button" onClick={onClose} className={`${btn} border-slate-200 bg-white text-slate-700 hover:bg-slate-50`}>ปิด</button>}
            </div>
          </div>
        ) : (
          <>
            {/* ① สแกน / เลือกใบงาน — เคอร์เซอร์รอในช่องยิง (ScanInput กลาง) */}
            <div className="rounded-xl border border-violet-200 bg-violet-50/40 p-2.5">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-[16rem] flex-1">
                  <ScanInput compact onScan={onScan} placeholder={t("ยิงใบสั่งผลิต → บาร์โค้ดงาน → บัตรพนักงาน (หรือพิมพ์เลข MO แล้ว Enter)", "Scan the order → job barcode → staff card (or type the MO number, then Enter)")} paused={pickOpen || !!jobFor || !!personFor} />
                </div>
                <button type="button" onClick={() => setPickOpen(true)} className={`${btn} border-violet-300 bg-white text-violet-700 hover:bg-violet-50`}><Icon value="i:list-check" size={15} /> {t("เลือกจากรายการ", "Pick from list")}</button>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <label className="inline-flex items-center gap-1.5 text-slate-600">{t("วันที่จ่าย", "Date")} <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8 rounded-md border border-slate-200 px-2 text-sm" /></label>
                <button type="button" onClick={copyFirst} disabled={picked.length < 2} className={`${btn} h-8 border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}><Icon name="list" /> {t("ใส่ทุกใบตามใบแรก", "Copy first order to all")}</button>
                <span className="text-[12px] text-slate-400">{t("เฉพาะใบที่ยังไม่เข้า QC · ติ๊กจากบอร์ดมาได้", "Only orders not yet in QC · or tick them on the board")}</span>
              </div>
              <MoMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} exclude={picked}
                onConfirm={(rs) => setPicked((ps) => [...ps, ...rs.map((r) => r.mo_no).filter((n) => !ps.includes(n))])} />
            </div>

            {!picked.length ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">
                {t("ยิงใบสั่งผลิตที่ช่องด้านบน หรือกด \"เลือกจากรายการ\"", "Scan a production order above, or press \"Pick from list\"")}
              </div>
            ) : (
              <div className="space-y-3">
                {picked.map((moNo) => {
                  const m = info[moNo];
                  const ls = lines.filter((l) => l.mo_no === moNo);
                  const states = m ? pwJobStates(m.qty, ls, m.existing) : [];
                  const firstOfJob = new Set<string>(); const seen = new Set<string>();
                  for (const l of ls) { const k = pwJobKey(l.job_id, l.job_name); if (!seen.has(k)) { seen.add(k); firstOfJob.add(l.key); } }
                  const where = m ? (m.wos.length ? m.wos.map((w) => [w.department_name, w.assignee_name].filter(Boolean).join(" · ")).join(", ") : m.in_qc ? t("เข้า QC ครบแล้ว", "All in QC") : t("รอจ่าย", "Waiting")) : "";
                  const doneBefore = (m?.existing ?? []).filter((e) => !ls.some((l) => pwJobKey(l.job_id, l.job_name) === pwJobKey(e.job_id, e.job_name)));
                  const cardMoney = ls.reduce((a, l) => a + l.qty * l.rate, 0);
                  return (
                    <section key={moNo} id={`pw-card-${moNo}`} className={`rounded-2xl border bg-white transition-shadow ${flash === moNo ? "border-violet-500 shadow-[0_0_0_3px_rgba(139,92,246,.25)]" : "border-slate-200"}`}>
                      <header className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 px-3 py-2">
                        <HoverImage url={m?.image_url ?? null} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-mono text-sm font-semibold text-slate-800">{m?.product_sku ?? moNo}</span>
                            {m?.product_name && <span className="truncate text-sm text-slate-600">{m.product_name}</span>}
                          </div>
                          <div className="text-[12px] text-slate-500">{moNo}{m ? ` · ${t(`สั่ง ${fmt(m.qty)} ชิ้น`, `${fmt(m.qty)} ordered`)} · ${where}` : ""}</div>
                        </div>
                        {m?.in_qc && <span className="rounded bg-rose-50 px-1.5 text-[11px] text-rose-600">{t("ส่งเข้า QC ครบแล้ว — จ่ายไม่ได้", "All in QC — can't dispatch")}</span>}
                        <span className="text-lg font-bold tabular-nums text-violet-700">฿{fmt(cardMoney)}</span>
                        <button type="button" onClick={() => removeMo(moNo)} title={t("เอาใบนี้ออก", "Remove this order")} className="h-8 w-8 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="cancel" /></button>
                      </header>
                      {doneBefore.length > 0 && <div className="flex flex-wrap gap-1 px-3 pt-2">{doneBefore.map((e) => <span key={e.id} className="rounded bg-slate-50 px-1.5 text-[11px] text-slate-500 ring-1 ring-slate-200">{t("จ่ายแล้ว", "Paid")} {e.job_name} {fmt(e.total_qty)} · {e.assignee_name ?? "-"}{e.status === "done" ? ` · ${t("เสร็จ", "done")}` : ""}</span>)}</div>}
                      {!m ? <div className="px-3 py-3 text-[12px] text-slate-400">{loading ? t("กำลังโหลด…", "Loading…") : t("ไม่พบใบนี้ — ตรวจเลขใบอีกครั้ง หรือเอาออก", "Order not found — check the number or remove it")}</div> : (
                        <div className="divide-y divide-slate-100 px-2 py-1">
                          <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_9.5rem_7.5rem_5.5rem_2rem] gap-2 px-1 py-1 text-[11px] text-slate-400 md:grid">
                            <span>{t("งาน", "Job")}</span><span>{t("คนรับ", "Person")}</span><span>{t("ชิ้น", "Pieces")}</span><span>{t("฿/ชิ้น", "฿/piece")}</span><span className="text-right">{t("เงิน", "Amount")}</span><span />
                          </div>
                          {ls.map((l) => {
                            const k = pwJobKey(l.job_id, l.job_name), st = states.find((s) => s.key === k);
                            const bad = showErr && issues.some((i) => i.key === l.key), dup = dups.has(l.key);
                            const job = l.job_id ? jobs.find((j) => j.id === l.job_id) : undefined;
                            const person = l.assignee_id ? craftsmen.find((p) => p.id === l.assignee_id) : undefined;
                            return (
                              <div key={l.key} className={`py-1.5 ${dup ? "bg-rose-50/60" : ""}`}>
                                <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_auto_7.5rem_5.5rem_2rem] md:items-center">
                                  <button type="button" onClick={() => setJobFor({ moNo, key: l.key })} className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-slate-200 px-2 text-left hover:border-violet-400">
                                    <Icon value={job?.icon || PW_FALLBACK_ICON} size={24} animate="hoverloop" />
                                    <span className="truncate text-sm font-medium text-slate-800">{job ? t(job.name, job.name_en || job.name) : l.job_name || t("เลือกงาน", "Pick job")}</span>
                                  </button>
                                  <button type="button" onClick={() => setPersonFor({ moNo, key: l.key })} className={`flex min-h-10 min-w-0 items-center gap-2 rounded-lg border px-2 text-left hover:border-violet-400 ${bad && !l.assignee_name ? "border-rose-400" : "border-slate-200"}`}>
                                    {person ? <PersonAvatar p={person} size={26} /> : <Icon value="i:user" size={18} />}
                                    <span className={`truncate text-sm ${l.assignee_name ? "font-medium text-slate-800" : "text-slate-400"}`}>{l.assignee_name || t("เลือกคน", "Pick person")}</span>
                                  </button>
                                  <div className="col-span-2 flex flex-wrap items-center gap-2 md:contents">
                                    <QtyStepper quick value={l.qty} onChange={(v) => patch(l.key, { qty: v })} factor={l.factor ?? 1} onFactor={(f) => patch(l.key, { factor: f })} invalid={bad && !(l.qty > 0)} ariaLabel={t("จำนวนชิ้น", "Pieces")} />
                                    <div className="flex flex-col items-start gap-0.5">
                                      <RateCell line={l} job={job} onChange={(v) => patch(l.key, { rate: v })} />
                                      <PwRateBadge rate={l.rate} fromBom={l.from_bom} />
                                    </div>
                                    <span className="ml-auto text-right text-sm font-semibold tabular-nums text-slate-700 md:ml-0">฿{fmt(l.qty * l.rate)}</span>
                                    <button type="button" onClick={() => removeLine(l.key)} aria-label={t("ลบแถว", "Delete row")} className="h-8 w-8 shrink-0 rounded text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" /></button>
                                  </div>
                                </div>
                                {(firstOfJob.has(l.key) && st) ? (
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5 px-1 text-[12px]">
                                    {st.left === 0 ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{t(`ครบ ${fmt(st.before + st.now)}/${fmt(st.need)}`, `Complete ${fmt(st.before + st.now)}/${fmt(st.need)}`)}</span>
                                      : st.left > 0 ? <><span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">{t(`จ่าย ${fmt(st.before + st.now)}/${fmt(st.need)} · เหลือ ${fmt(st.left)}`, `Paid ${fmt(st.before + st.now)}/${fmt(st.need)} · ${fmt(st.left)} left`)}</span>
                                        <button type="button" onClick={() => split(l)} className="rounded border border-slate-200 px-1.5 py-0.5 text-slate-600 hover:bg-slate-50">{t("+ คนอื่น", "+ Another person")}</button></>
                                      : <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-600">{t(`เกิน ${fmt(-st.left)}`, `${fmt(-st.left)} over`)}</span>}
                                    {st.before > 0 && <span className="text-slate-400" title={st.beforeWho.map((w) => `${w.name} ${fmt(w.qty)}`).join(", ")}>{t(`(จ่ายก่อนหน้า ${fmt(st.before)})`, `(paid before ${fmt(st.before)})`)}</span>}
                                    <label className="inline-flex items-center gap-1 text-slate-500" title={t("ชิ้นต่อสินค้า 1 ใบ — ใช้คิดว่าต้องจ่ายทั้งหมดกี่ชิ้น และบันทึกเข้า BOM", "Pieces per product — used for the total and saved to the BOM")}>
                                      ×<input type="number" min={0} step="any" value={l.qty_per} onChange={(e) => setQtyPer(moNo, k, Math.max(0, Number(e.target.value) || 0))} className="h-6 w-12 rounded border border-slate-200 px-1 text-right" />{t("/ใบ", "/pc")}
                                    </label>
                                    {l.from_bom && <span className="rounded px-1 text-slate-400 ring-1 ring-slate-200">{t("จาก BOM", "From BOM")}</span>}
                                  </div>
                                ) : dup ? <div className="mt-1 px-1 text-[12px] text-rose-600">{t("ซ้ำกับแถวบน — รวมเป็นแถวเดียว", "Same as a row above — merge them")}</div> : null}
                              </div>
                            );
                          })}
                          {!m.in_qc && (
                            <div className="grid grid-cols-2 gap-2 py-1.5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_1fr] md:items-center">
                              <button type="button" onClick={() => setJobFor({ moNo, key: null })} className="flex min-h-10 items-center gap-2 rounded-lg border border-dashed border-violet-300 px-2 text-sm text-violet-700 hover:bg-violet-50"><Icon value="i:plus" size={16} />{t("เลือกงานเหมา", "Pick a job")}</button>
                              <button type="button" onClick={() => setPersonFor({ moNo, key: null })} className="flex min-h-10 items-center gap-2 rounded-lg border border-dashed border-slate-300 px-2 text-sm text-slate-500 hover:bg-slate-50"><Icon value="i:user" size={16} />{t("เลือกคน", "Pick person")}</button>
                              <span className="col-span-2 text-[12px] text-slate-400 md:col-span-1">{ls.length ? t("แถวร่าง — เลือกงานเพื่อเพิ่มอีกแถว (แบ่งคน = เลือกงานเดิมซ้ำ)", "Draft row — pick a job to add a row (split = pick the same job again)") : t("แถวร่าง — เลือกงานแล้วจำนวนที่เหลือจะใส่ให้เอง", "Draft row — pick a job and the remaining quantity fills in")}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
            {jobFor && (() => {
              const m = info[jobFor.moNo];
              const ls = lines.filter((l) => l.mo_no === jobFor.moNo);
              const states = m ? pwJobStates(m.qty, ls, m.existing) : [];
              const bomJobs: PwBomJob[] = (m?.tmpl ?? []).map((tp) => { const st = states.find((s) => s.key === pwJobKey(tp.job_id, tp.job_name)); return { job_id: tp.job_id, job_name: tp.job_name, need: tp.qty_per * (m?.qty ?? 0), paid: (st?.before ?? 0) + (st?.now ?? 0) }; });
              return <PwJobPicker open onClose={() => setJobFor(null)} jobs={jobs} bomJobs={bomJobs} canSetup={canSetupJobs} onJobsChanged={reloadJobs}
                onCreate={(nm) => { if (jobFor.key) { const l = lines.find((x) => x.key === jobFor.key); if (l) createJob(l, nm); } else draftCreate(jobFor.moNo, nm); }}
                onPick={(id) => { if (jobFor.key) { const l = lines.find((x) => x.key === jobFor.key); if (l) setJob(l, id); } else draftJob(jobFor.moNo, id); }} />;
            })()}
            <SeatPersonPicker open={!!personFor} onClose={() => setPersonFor(null)} people={craftsmen} departments={departments} busyCounts={busyCounts}
              canArrange={canSetupJobs} title={t("เลือกคนรับงาน", "Pick who gets the job")}
              onPick={(p) => { if (!personFor) return; if (personFor.key) { const l = lines.find((x) => x.key === personFor.key); if (l) setPerson(l, p.id); } else draftPerson(personFor.moNo, p.id); }} />

            {picked.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600">
                <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={saveBom} onChange={(e) => setSaveBom(e.target.checked)} /> บันทึกเข้า BOM ด้วย <span className="text-[12px] text-slate-400">(งาน + ชิ้นต่อใบ + ราคา · ไม่เก็บชื่อคน)</span></label>
                <label className={`inline-flex items-center gap-1.5 ${saveBom ? "" : "opacity-50"}`}><input type="checkbox" checked={family} disabled={!saveBom} onChange={(e) => setFamily(e.target.checked)} /> ใส่ให้ทุกสีของรุ่นเดียวกัน (Parent SKU)</label>
              </div>
            )}
            {showErr && issues.length > 0 && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">{issues.slice(0, 4).map((i) => <div key={i.key}>• {i.msg}</div>)}{issues.length > 4 && <div>…อีก {issues.length - 4} แถว</div>}</div>}
            {lines.length > 0 && <PwSummary lines={lines} skuOf={(moNo) => info[moNo]?.product_sku ?? moNo} />}
          </>
        )) : (
          openRows === null ? <div className="py-10 text-center text-slate-400">กำลังโหลดงานเหมาที่ยังค้าง…</div>
          : !openRows.length ? <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400">ไม่มีงานเหมาค้าง — จ่ายงานเหมาจากแท็บแรก</div>
          : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <input value={recvQ} onChange={(e) => setRecvQ(e.target.value)} placeholder="ค้นชื่อคน / รหัสสินค้า / เลขใบ / งาน" className="h-8 w-72 rounded-md border border-slate-200 px-2 text-sm" />
                <button type="button" onClick={() => void loadOpen()} className={`${btn} h-8 border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}><Icon name="refresh" /> โหลดใหม่</button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[760px] border-collapse text-sm">
                  <thead><tr className="bg-slate-50 text-left text-[12px] text-slate-500">
                    <th style={{ width: 32 }} /><th className="px-2 py-2 font-medium">สินค้า · ใบสั่งผลิต</th><th className="px-2 py-2 font-medium">งานเหมา</th>
                    <th className="px-2 py-2 text-right font-medium" style={{ width: 70 }}>จ่าย</th><th className="px-2 py-2 text-right font-medium" style={{ width: 90 }}>รับคืน</th>
                    <th className="px-2 py-2 text-right font-medium" style={{ width: 84 }}>เงิน</th><th className="px-2 py-2 font-medium" style={{ width: 90 }}>วันที่จ่าย</th>
                  </tr></thead>
                  <tbody>
                    {recvGroups.map(([name, rows]) => {
                      const allOn = rows.every((r) => recvSel.has(r.id));
                      return [
                        <tr key={`g-${name}`} className="border-t border-slate-200 bg-slate-50/70">
                          <td className="px-2 py-2 text-center"><input type="checkbox" checked={allOn} onChange={(e) => toggleRecv(rows.map((r) => r.id), e.target.checked)} aria-label={`เลือกทั้งหมดของ ${name}`} /></td>
                          <td colSpan={6} className="px-2 py-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-slate-800">{name}</span>
                              <span className="text-[12px] text-slate-500">{rows.length} รายการ · ฿{fmt(rows.reduce((a, r) => a + r.total_qty * r.rate, 0))}</span>
                              <div className="flex-1" />
                              <a href={`/print/piecework?ids=${rows.map((r) => r.id).join(",")}`} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-600 no-underline hover:bg-slate-50"><Icon name="print" /> พิมพ์งานค้างของคนนี้</a>
                            </div>
                          </td>
                        </tr>,
                        ...rows.map((r) => (
                          <tr key={r.id} className="border-t border-slate-100">
                            <td className="px-2 py-1.5 text-center"><input type="checkbox" checked={recvSel.has(r.id)} onChange={(e) => toggleRecv([r.id], e.target.checked)} /></td>
                            <td className="px-2 py-1.5"><div className="flex items-center gap-2"><HoverImage url={r.image_url ?? null} size={30} /><div className="min-w-0"><div className="font-mono text-[12px] font-semibold text-slate-800">{r.product_sku ?? "-"}</div><div className="text-[11px] text-slate-400">{r.mo_no}</div></div></div></td>
                            <td className="px-2 py-1.5 text-slate-700">{r.job_name}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums">{fmt(r.total_qty)}</td>
                            <td className="px-2 py-1.5"><input type="number" min={0} max={r.total_qty} step="any" value={recvQty[r.id] ?? String(r.total_qty)}
                              onChange={(e) => { setRecvQty((q) => ({ ...q, [r.id]: e.target.value })); toggleRecv([r.id], true); }} className={`${num} ${qtyOf(r) < r.total_qty ? "border-amber-400" : ""}`} /></td>
                            <td className="px-2 py-1.5 text-right font-semibold tabular-nums text-slate-700">฿{fmt(qtyOf(r) * r.rate)}</td>
                            <td className="px-2 py-1.5 text-[12px] text-slate-500">{r.dispatched_at ?? r.created_at.slice(0, 10)}</td>
                          </tr>
                        )),
                      ];
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )
        )}
      </div>
  );
  if (asPage) return (
    <div className="mx-auto max-w-[1600px] p-4">
      <div className="mb-3">
        <h1 className="inline-flex items-center gap-2 text-xl font-bold text-slate-800"><Icon name="thread" /> จ่ายงานเหมา</h1>
        <p className="mt-0.5 text-xs text-slate-500">{description}</p>
      </div>
      {body}
      {footer && <div className="sticky bottom-0 z-10 mt-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur">{footer}</div>}
    </div>
  );
  return (
    <ERPModal open={open} onClose={() => { if (!busy) onClose(); }} size="xl" storageKey="wb-piecework-dispatch" title="จ่ายงานเหมา" description={description} footer={footer}>
      {body}
    </ERPModal>
  );
}

// สีประจำคน (วนตามลำดับ) — การ์ดสรุปแยกคนให้แยกด้วยตาง่าย
const TONES = [
  { ring: "border-violet-200", bg: "bg-violet-50/70", dot: "bg-violet-600", text: "text-violet-700", grad: "from-violet-600 to-fuchsia-500" },
  { ring: "border-emerald-200", bg: "bg-emerald-50/70", dot: "bg-emerald-600", text: "text-emerald-700", grad: "from-emerald-600 to-teal-500" },
  { ring: "border-sky-200", bg: "bg-sky-50/70", dot: "bg-sky-600", text: "text-sky-700", grad: "from-sky-600 to-indigo-500" },
  { ring: "border-amber-200", bg: "bg-amber-50/70", dot: "bg-amber-500", text: "text-amber-700", grad: "from-amber-500 to-orange-500" },
  { ring: "border-rose-200", bg: "bg-rose-50/70", dot: "bg-rose-500", text: "text-rose-700", grad: "from-rose-500 to-pink-500" },
  { ring: "border-teal-200", bg: "bg-teal-50/70", dot: "bg-teal-600", text: "text-teal-700", grad: "from-teal-600 to-cyan-500" },
];

/** สรุปรายการก่อนจ่าย: ยอดรวมใหญ่ + การ์ดต่อคน (งาน · ชิ้น · ราคา · เงิน) */
function PwSummary({ lines, skuOf }: { lines: PwLine[]; skuOf: (moNo: string) => string }) {
  const people = pwPersonTotals(lines);
  const none = lines.filter((l) => !l.assignee_name.trim());
  const total = lines.reduce((a, l) => a + l.qty * l.rate, 0);
  const qty = lines.reduce((a, l) => a + l.qty, 0);
  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-violet-50/60 p-4">
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-1">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">สรุปรายการจ่ายงานเหมา</div>
          <div className="bg-gradient-to-r from-violet-600 to-fuchsia-500 bg-clip-text text-4xl font-extrabold tabular-nums text-transparent">฿{fmt(total)}</div>
        </div>
        <div className="flex flex-wrap gap-1.5 pb-1 text-[13px]">
          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 font-semibold text-violet-700">{people.length} คน</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">{lines.length} รายการ</span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-700">{fmt(qty)} ชิ้น</span>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {people.map((p, i) => {
          const t = TONES[i % TONES.length];
          const mine = lines.filter((l) => l.assignee_name.trim() === p.name);
          return (
            <div key={p.name} className={`rounded-xl border ${t.ring} ${t.bg} p-3`}>
              <div className="mb-2 flex items-center gap-2">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.dot} text-sm font-bold text-white`}>{p.name.slice(0, 1)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-base font-bold text-slate-800">{p.name}</div>
                  <div className="text-[12px] text-slate-500">{p.rows} รายการ · {fmt(p.qty)} ชิ้น</div>
                </div>
                <div className={`bg-gradient-to-r ${t.grad} bg-clip-text text-2xl font-extrabold tabular-nums text-transparent`}>฿{fmt(p.money)}</div>
              </div>
              <ul className="space-y-1">
                {mine.map((l) => (
                  <li key={l.key} className="flex items-baseline gap-2 rounded-lg bg-white/80 px-2 py-1 text-[13px]">
                    <span className="font-mono text-[12px] font-semibold text-slate-700">{skuOf(l.mo_no)}</span>
                    <span className={`font-semibold ${t.text}`}>{l.job_name || "—"}</span>
                    <span className="ml-auto whitespace-nowrap tabular-nums text-slate-500">{fmt(l.qty)} × ฿{fmt(l.rate)}</span>
                    <span className="whitespace-nowrap font-bold tabular-nums text-slate-800">฿{fmt(l.qty * l.rate)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {none.length > 0 && (
          <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50/70 p-3">
            <div className="text-base font-bold text-amber-800">ยังไม่เลือกคน {none.length} รายการ</div>
            <div className="text-[12px] text-amber-700">{none.map((l) => `${skuOf(l.mo_no)} · ${l.job_name || "—"}`).join(" · ")}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** ช่องราคา: พิมพ์เอง · ปุ่มประวัติ = มาตรฐาน + 10 ครั้งล่าสุดของงานนี้ (กดใช้ได้) · ไม่ตรงมาตรฐาน = สีส้ม */
function RateCell({ line, job, onChange }: { line: Line; job?: PwJob; onChange: (v: number) => void }) {
  const t = useT();
  const [hits, setHits] = useState<PwRateHit[] | null>(null);
  const std = job?.default_rate;
  const off = std != null && Math.abs((Number(line.rate) || 0) - std) > 0.0001;
  const load = () => {
    if (!job || job.id.startsWith("new:")) { setHits([]); return; }
    setHits(null);
    apiFetch(`/api/mo/piecework/batch?rates=${job.id}`).then((r) => r.json()).then((j) => setHits((j?.data ?? []) as PwRateHit[])).catch(() => setHits([]));
  };
  return (
    <div className={`flex h-9 w-[7.5rem] shrink-0 items-center rounded-lg border ${off ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`} title={off ? t(`ไม่ตรงราคามาตรฐาน (฿${fmt(std ?? 0)})`, `Differs from the standard rate (฿${fmt(std ?? 0)})`) : undefined}>
      <span className="pl-2 text-xs text-slate-400">฿</span>
      <input type="number" min={0} step="any" value={line.rate} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} aria-label={t("ราคาต่อชิ้น", "Rate per piece")}
        className={`h-full min-w-0 flex-1 bg-transparent px-1 text-right text-sm tabular-nums focus:outline-none ${off ? "font-semibold text-amber-700" : ""}`} />
      <Popover align="right" panelClassName="w-72 rounded-xl border bg-white p-2 shadow-lg"
        trigger={(toggle) => <button type="button" onClick={() => { load(); toggle(); }} aria-label={t("ประวัติราคา", "Rate history")} className="flex h-full w-7 items-center justify-center rounded-r-lg text-slate-400 hover:bg-slate-100 hover:text-violet-700"><Icon value="i:history" size={14} /></button>}>
        {(close) => (
          <div className="space-y-1 text-sm">
            {std != null && (
              <button type="button" onClick={() => { onChange(std); close(); }} className="flex w-full items-center justify-between rounded-lg bg-violet-50 px-2 py-1.5 text-left hover:bg-violet-100">
                <span className="font-medium text-violet-800">{t("ราคามาตรฐาน", "Standard rate")}</span><span className="font-semibold tabular-nums text-violet-800">฿{fmt(std)}</span>
              </button>
            )}
            <div className="px-1 pt-1 text-[11px] text-slate-400">{t("จ่ายจริง 10 ครั้งล่าสุด", "Last 10 dispatches")}</div>
            {hits === null ? <div className="px-2 py-3 text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
              : !hits.length ? <div className="px-2 py-3 text-xs text-slate-400">{t("ยังไม่เคยจ่ายงานนี้ — ใช้ราคามาตรฐานไปก่อน", "Never dispatched yet — use the standard rate for now")}</div>
              : hits.map((h) => (
                <button key={h.id} type="button" onClick={() => { onChange(h.rate); close(); }} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left hover:bg-slate-50">
                  <span className="min-w-0 flex-1"><span className="block truncate font-mono text-xs text-slate-700">{h.product_sku ?? h.mo_no}</span><span className="block truncate text-[11px] text-slate-400">{h.assignee_name ?? "-"} · {h.date}</span></span>
                  <span className={`font-semibold tabular-nums ${std != null && Math.abs(h.rate - std) > 0.0001 ? "text-amber-700" : "text-slate-700"}`}>฿{fmt(h.rate)}</span>
                </button>
              ))}
          </div>
        )}
      </Popover>
    </div>
  );
}
