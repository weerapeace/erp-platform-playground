"use client";

/**
 * กระดานเงินสด (Cash Board)
 * URL: /cashflow/board
 *
 * เส้นเวลาแนวนอน 1 เส้น = ทุกอย่างที่เกี่ยวกับเงิน
 *  - 1 คอลัมน์ = 1 วัน · วันที่มีรายการกว้าง วันว่างหุบ (ขยายเองตอนลาก)
 *  - การ์ด = 1 ใบเอกสาร · ลากไปวันอื่น = ลองเลื่อนวันจ่าย/วันรับเงิน
 *  - เลือกหลายใบแล้วลากทีเดียวได้ · รวมการ์ดของร้านเดียวกันได้
 *  - แปะโน้ตบนวันได้ (เรื่องที่ไม่ใช่ตัวเลข เช่น "คุยกับร้านแล้ว เลื่อนได้")
 *  - เส้นน้ำเงิน = เงินคงเหลือ · ช่องแดง = วันที่เงินติดลบ
 *  - กด "ยืนยัน" ถึงจะเขียนวันใหม่ลงเอกสารจริง
 *  - เลือกดูทีละบริษัทได้ (ไอ.เอส.จี. / หลุยส์ / ยังไม่ระบุ) — แต่ละบริษัทมีเงินในบัญชีและเส้นเงินคงเหลือของตัวเอง
 *    ลากการ์ด = เลื่อนวันเท่านั้น ไม่เปลี่ยนบริษัท
 *
 *  - มี 5 มุมมอง (จำต่อเครื่อง): รายสัปดาห์ (ค่าเริ่มต้น) · รายวัน (ไฟล์นี้) · สมุดบัญชี · กราฟ · ปฏิทิน → components/cashflow/board-views
 *    การ์ดใช้ร่วมกันที่ components/cashflow/board-card
 *  - เงินกันขั้นต่ำ = ค่าตั้งกลาง lib/cashflow-settings (ใช้ร่วมกับหน้า /cashflow + แจ้งเตือน) ต่ำกว่า = เหลือง
 *  - ตัวกรองด่วน (เข้า/ออก/ประเภท) กรองแค่การ์ด — ยอดคงเหลือคิดจากทุกรายการเสมอ
 *  - ลองเลื่อนแล้วย้อนกลับทีละขั้นได้ (ปุ่มแถบล่าง / Ctrl+Z)
 *
 * ใช้ข้อมูลชุดเดียวกับหน้า /cashflow (API /api/cashflow) และสูตรจาก lib/cashflow.ts
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { InfoHint } from "@/components/info-hint";
import { Icon } from "@/components/icon";
import { CardPrefsModal, CardPrefsProvider, useCardPrefs, type CardPrefSample, type CardPrefType } from "@/components/card-prefs";
import { useViewPref } from "@/lib/use-view-pref";
import { DateInput } from "@/components/date-input";
import { usePermission, AccessDenied, useAuth } from "@/components/auth";
import { CompanyFilterChips, CompanySelect, CompanyTag, useCompanyFilter } from "@/components/company-filter";
import { UnassignedNotice } from "@/components/cashflow/unassigned-notice";
import { apiFetch } from "@/lib/api";
import { formatDate } from "@/lib/date";
import {
  CASHFLOW_CERTAINTY, CASHFLOW_SOURCE, MOVABLE_SOURCES, THB,
  addDaysISO, buildDailySeries, endOfMonthISO, filterEventsByCompany, formatDayMonthTH, monthLabelTH,
  openingForCompany, parseISO, summarizeByCompany, summarizeDays, toISO, todayISO, unassignedBySource,
  companyEditHint, isCompanyAssignable,
  type CashflowEvent, type CashflowSource,
} from "@/lib/cashflow";
import { COMPANY_ALL, COMPANY_NONE, companyLabel, type CompanyRef } from "@/lib/company-filter";
import type { CashflowApiData } from "@/app/api/cashflow/route";
import type { PlanResult } from "@/app/api/cashflow/plan/route";
import type { BoardNote } from "@/app/api/cashflow/notes/route";
import type { AssignResult } from "@/app/api/cashflow/assign-company/route";
import { MoneyInput } from "@/components/money-input";
import { useToast } from "@/components/toast";
import { DEFAULT_CASHFLOW_SETTINGS, type CashflowSettings } from "@/lib/cashflow-settings";
import { Card, GroupCard, TONE_TEXT, balanceTone, shortTHB, type BoardCard } from "@/components/cashflow/board-card";
import {
  BoardViewSwitcher, CalendarView, ChartView, LedgerView, WeekView, useBoardView, type BoardViewProps,
} from "@/components/cashflow/board-views";

/** ตัวกรองด่วน — กรองแค่การ์ดที่โชว์ · เส้น/ยอดคงเหลือยังคิดจากทุกรายการเสมอ (ไม่งั้นตัวเลขหลอก) */
type DirFilter = "all" | "in" | "out";

const RANGES = [
  { days: 45,  label: "6 สัปดาห์" },
  { days: 90,  label: "3 เดือน" },
  { days: 180, label: "6 เดือน" },
];
/** ประเภทการ์ดหลักที่ตั้งหน้าตาได้เสมอ (สีตั้งต้นตามดีไซน์) — ประเภทอื่นโผล่เมื่อมีรายการในช่วง */
const CARD_TYPE_MAIN = ["purchase_order", "loan", "billing_note", "payroll", "od_interest"];
const CARD_TYPE_LABEL: Record<string, string> = { purchase_order: "จัดซื้อ", loan: "เงินกู้", billing_note: "ใบวางบิล", payroll: "เงินเดือน", od_interest: "ดอกเบี้ย OD" };
const CARD_TYPE_COLOR: Record<string, string> = { purchase_order: "#BE123C", loan: "#7C3AED", billing_note: "#0E9F6E", payroll: "#1E40AF", od_interest: "#C2410C" };
const TH_DOW = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/** สีโน้ต — ชื่อสีเก็บใน DB, คลาสอยู่ที่นี่ที่เดียว */
const NOTE_COLORS: Record<string, { chip: string; card: string; label: string }> = {
  yellow: { chip: "bg-amber-300",   card: "bg-amber-50 border-amber-300 text-amber-900",     label: "เหลือง" },
  blue:   { chip: "bg-sky-300",     card: "bg-sky-50 border-sky-300 text-sky-900",           label: "ฟ้า" },
  pink:   { chip: "bg-pink-300",    card: "bg-pink-50 border-pink-300 text-pink-900",        label: "ชมพู" },
  green:  { chip: "bg-emerald-300", card: "bg-emerald-50 border-emerald-300 text-emerald-900", label: "เขียว" },
};


export default function CashBoardPage() {
  const canView = usePermission("cashflow.view");
  const canManage = usePermission("cashflow.manage");
  const { permsReady } = useAuth();

  const [rangeDays, setRangeDays] = useState(90);
  const [data, setData] = useState<CashflowApiData | null>(null);
  const [notes, setNotes] = useState<BoardNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  /** วันใหม่ที่ยังไม่ได้ยืนยัน — key = id ของ event */
  const [pending, setPending] = useState<Record<string, string>>({});
  /** ชุด pending ก่อนหน้าแต่ละขั้น — ปุ่ม "ย้อนกลับ" / Ctrl+Z */
  const [history, setHistory] = useState<Record<string, string>[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groupByParty, setGroupByParty] = useState(false);
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [dragIds, setDragIds] = useState<string[] | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [noteEdit, setNoteEdit] = useState<Partial<BoardNote> & { note_date: string } | null>(null);
  /** การ์ดที่กดเปิดดูรายละเอียดอยู่ (เก็บแค่ id — เนื้อหาอ่านสด ๆ จะได้อัปเดตตามตอนเลื่อนวัน) */
  const [detailId, setDetailId] = useState<string | null>(null);
  const toast = useToast();

  // ---- มุมมอง (จำต่อคน) + ตัวกรองด่วน ----
  const [view, setView] = useBoardView();
  // หัวกระดานพับได้ (จำต่อผู้ใช้ · /api/user-prefs) + หน้าตาการ์ดของฉัน (ของกลาง card-prefs · ตาราง card_prefs)
  const { view: headerView, setView: setHeaderView, saveDefault: saveHeaderDefault } = useViewPref("cashflow_board_header", ["open", "closed"] as const, "open");
  const cardPrefs = useCardPrefs("cashflow_board");
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [dirFilter, setDirFilter] = useState<DirFilter>("all");
  const [srcFilter, setSrcFilter] = useState<CashflowSource | "all">("all");

  // ---- เงินกันขั้นต่ำ (ค่าตั้งกลางร่วมกับหน้า /cashflow + แจ้งเตือน) ----
  const [cfSettings, setCfSettings] = useState<CashflowSettings>(DEFAULT_CASHFLOW_SETTINGS);
  const [bufferEdit, setBufferEdit] = useState<number | null>(null);
  useEffect(() => {
    if (!canView) return;
    apiFetch("/api/cashflow/settings").then((r) => r.json())
      .then((j) => { if (j?.data) setCfSettings(j.data as CashflowSettings); })
      .catch(() => { /* ใช้ค่าตั้งต้น */ });
  }, [canView]);
  const buffer = cfSettings.safetyBuffer;

  const saveBuffer = async (value: number, opts?: { silent?: boolean }) => {
    const before = cfSettings;
    setSaving(true);
    try {
      const res = await apiFetch("/api/cashflow/settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ safetyBuffer: Math.max(0, value) }),
      });
      const j = await res.json();
      if (j?.error) { toast.error(j.error); return; }
      setCfSettings(j.data as CashflowSettings);
      setBufferEdit(null);
      if (!opts?.silent) {
        toast.undo(`ตั้งเงินกันขั้นต่ำเป็น ${THB(value)} แล้ว`, () => saveBuffer(before.safetyBuffer, { silent: true }));
      }
    } catch { toast.error("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    finally { setSaving(false); }
  };

  const from = todayISO();
  const to = addDaysISO(from, rangeDays);

  /** true = โหลดใหม่โดยเก็บการ์ดที่ลองลากไว้ (ยังไม่ยืนยัน) — ใช้หลังตั้งบริษัท/แปะโน้ต */
  const keepPendingRef = useRef(false);
  const load = useCallback(() => {
    setLoading(true); setError(null);
    Promise.all([
      apiFetch(`/api/cashflow?from=${from}&to=${to}&incomeBasis=both`).then((r) => r.json()),
      apiFetch(`/api/cashflow/notes?from=${from}&to=${to}`).then((r) => r.json()),
    ])
      .then(([cf, nt]) => {
        if (cf?.error) setError(cf.error);
        else {
          setData(cf.data as CashflowApiData);
          if (!keepPendingRef.current) { setPending({}); setHistory([]); setSelected(new Set()); }
        }
        keepPendingRef.current = false;
        if (!nt?.error) setNotes((nt.data ?? []) as BoardNote[]);
      })
      .catch(() => setError("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่"))
      .finally(() => setLoading(false));
  }, [from, to]);

  useEffect(() => { if (canView) load(); }, [canView, load]);

  // ---- แยกบริษัท — ทะเบียนบริษัทมากับข้อมูลกระแสเงินสด (จำที่เลือกไว้ร่วมกับหน้าตาราง /cashflow) ----
  const companies: CompanyRef[] = useMemo(() => data?.meta.companies ?? [], [data]);
  const [companyFilter, setCompanyFilterRaw] = useCompanyFilter("erp-cashflow-company", companies);
  const setCompanyFilter = (f: string) => { setSelected(new Set()); setCompanyFilterRaw(f); };
  const accounts = useMemo(() => data?.meta.openingAccounts ?? [], [data]);

  /** ทุกบริษัท + วันที่ลองเลื่อนไว้ — ใช้ทำสรุปแยกบริษัท */
  const allEvents: CashflowEvent[] = useMemo(
    () => (data?.events ?? []).map((e) => (pending[e.id] ? { ...e, date: pending[e.id] } : e)),
    [data, pending],
  );
  /** เฉพาะบริษัทที่เลือกดูอยู่ — ทุกอย่างบนกระดานคิดจากชุดนี้ */
  const events = useMemo(() => filterEventsByCompany(allEvents, companyFilter), [allEvents, companyFilter]);

  const opening = useMemo(() => openingForCompany(accounts, companyFilter), [accounts, companyFilter]);
  const series = useMemo(() => buildDailySeries(events, opening, from, to), [events, opening, from, to]);
  const baseSeries = useMemo(
    () => buildDailySeries(filterEventsByCompany(data?.events ?? [], companyFilter), opening, from, to),
    [data, companyFilter, opening, from, to],
  );
  const stats = useMemo(() => summarizeDays(series.days, series.startBalance), [series]);
  const baseStats = useMemo(() => summarizeDays(baseSeries.days, baseSeries.startBalance), [baseSeries]);
  const companySummaries = useMemo(
    () => summarizeByCompany(allEvents, accounts, companies, from, to),
    [allEvents, accounts, companies, from, to],
  );
  const unassigned = useMemo(() => unassignedBySource(allEvents, to), [allEvents, to]);
  const unassignedCount = unassigned.reduce((s, u) => s + u.count, 0);
  const filterName = companyFilter === COMPANY_ALL ? "ทั้งกลุ่ม" : companyLabel(companies, companyFilter === COMPANY_NONE ? null : companyFilter, "full");

  const days = useMemo(() => {
    const out: string[] = [];
    for (const d = parseISO(from); d <= parseISO(to); d.setUTCDate(d.getUTCDate() + 1)) out.push(toISO(d));
    return out;
  }, [from, to]);

  const byDay = useMemo(() => {
    const m = new Map<string, CashflowEvent[]>();
    for (const e of events) {
      if (e.date < from || e.date > to) continue;
      if (dirFilter !== "all" && e.direction !== dirFilter) continue;
      if (srcFilter !== "all" && e.source !== srcFilter) continue;
      const list = m.get(e.date) ?? [];
      list.push(e);
      m.set(e.date, list);
    }
    for (const list of m.values()) list.sort((a, b) => b.amount - a.amount);
    return m;
  }, [events, from, to, dirFilter, srcFilter]);

  /** แหล่งที่มีจริงในช่วงนี้ — ใช้ทำปุ่มกรองประเภท (ไม่โชว์ประเภทที่ไม่มีรายการ) */
  const sourcesInRange = useMemo(() => {
    const m = new Map<CashflowSource, number>();
    for (const e of events) {
      if (e.date < from || e.date > to) continue;
      const k = e.source as CashflowSource;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [events, from, to]);
  const filtering = dirFilter !== "all" || srcFilter !== "all";

  /** วัน (ที่มีรายการ) ที่เงินยังไม่ติดลบ แต่ต่ำกว่าเงินกันขั้นต่ำ — นับแบบเดียวกับ "วันที่เงินติดลบ" */
  const lowDays = useMemo(() => {
    let count = 0, first: string | null = null;
    for (const d of series.days) {
      if (d.balance >= 0 && d.balance < buffer) { count += 1; if (!first) first = d.date; }
    }
    return { count, first };
  }, [series, buffer]);

  /** แปลงรายการของแต่ละวันเป็นการ์ด — รวมกองตามร้านถ้าเปิดโหมดรวม */
  const cardsByDay = useMemo(() => {
    const m = new Map<string, BoardCard[]>();
    for (const [day, list] of byDay) {
      if (!groupByParty) {
        m.set(day, list.map((ev) => ({ kind: "single" as const, key: ev.id, ev })));
        continue;
      }
      const buckets = new Map<string, CashflowEvent[]>();
      for (const ev of list) {
        const k = `${ev.direction}|${ev.companyId ?? ""}|${ev.party}`;
        buckets.set(k, [...(buckets.get(k) ?? []), ev]);
      }
      const cards: BoardCard[] = [];
      for (const [k, evs] of buckets) {
        if (evs.length === 1) { cards.push({ kind: "single", key: evs[0].id, ev: evs[0] }); continue; }
        cards.push({
          kind: "group", key: `${day}|${k}`, party: evs[0].party, events: evs,
          total: evs.reduce((s, e) => s + e.amount, 0),
          direction: evs[0].direction,
          movable: evs.every((e) => e.movable),
          companyId: evs[0].companyId ?? null,
        });
      }
      cards.sort((a, b) => (b.kind === "group" ? b.total : b.ev.amount) - (a.kind === "group" ? a.total : a.ev.amount));
      m.set(day, cards);
    }
    return m;
  }, [byDay, groupByParty]);

  const balanceByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of series.days) m.set(d.date, d.balance);
    return m;
  }, [series]);

  const levelByDay = useMemo(() => {
    const out: { date: string; bal: number }[] = [];
    let run = series.startBalance;
    for (const day of days) {
      if (balanceByDay.has(day)) run = balanceByDay.get(day)!;
      out.push({ date: day, bal: run });
    }
    return out;
  }, [days, balanceByDay, series.startBalance]);

  const notesByDay = useMemo(() => {
    const m = new Map<string, BoardNote[]>();
    for (const n of notes) {
      if (n.company_id && companyFilter !== COMPANY_ALL && n.company_id !== companyFilter) continue;
      m.set(n.note_date, [...(m.get(n.note_date) ?? []), n]);
    }
    return m;
  }, [notes, companyFilter]);

  const movedEvents = useMemo(
    () => (data?.events ?? []).filter((e) => pending[e.id] && pending[e.id] !== e.date),
    [data, pending],
  );

  const detailEvent = useMemo(
    () => (detailId ? events.find((e) => e.id === detailId) ?? null : null),
    [detailId, events],
  );

  // ---- หัวกระดาน: กราฟเล็กเงินเหลือน้อยสุด (ต่ำสุดรายสัปดาห์) · แถบเตือน · ประเภทการ์ดให้ตั้งหน้าตา ----
  const rangeLabel = RANGES.find((r) => r.days === rangeDays)?.label ?? `${rangeDays} วัน`;
  const lowSpark = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < levelByDay.length; i += 7) out.push(Math.min(...levelByDay.slice(i, i + 7).map((x) => x.bal)));
    return out;
  }, [levelByDay]);
  const noOpening = companyFilter === COMPANY_ALL ? accounts.length === 0
    : companyFilter !== COMPANY_NONE && !accounts.some((a) => a.company_id === companyFilter);
  /** บริษัทที่เงินไม่พอ (แย่สุดก่อน) — โชว์เฉพาะตอนดูทั้งกลุ่ม */
  const shortCompany = companyFilter === COMPANY_ALL
    ? companySummaries.filter((r) => r.company && r.red > 0).sort((a, b) => a.low - b.low)[0] ?? null
    : null;
  const cardTypes = useMemo<CardPrefType[]>(() => {
    const keys = new Set<string>(CARD_TYPE_MAIN);
    for (const [src] of sourcesInRange) keys.add(src);
    return [...keys].map((k) => ({ key: k, label: CARD_TYPE_LABEL[k] ?? CASHFLOW_SOURCE[k as CashflowSource]?.label ?? k, color: CARD_TYPE_COLOR[k] ?? CASHFLOW_SOURCE[k as CashflowSource]?.color ?? "#64748b" }));
  }, [sourcesInRange]);
  /** ตัวอย่างสดในป๊อปตั้งค่าการ์ด = การ์ดจริง 1 ใบต่อประเภท (ใบใหญ่สุด) */
  const cardSamples = useMemo<CardPrefSample[]>(() => {
    const out: CardPrefSample[] = [];
    for (const t of cardTypes) {
      const ev = events.filter((e) => e.source === t.key && e.date >= from && e.date <= to).sort((a, b) => b.amount - a.amount)[0];
      if (ev) out.push({ typeKey: t.key, title: ev.party, amount: THB(ev.amount), direction: ev.direction, date: formatDayMonthTH(ev.date) });
    }
    return out.slice(0, 6);
  }, [cardTypes, events, from, to]);

  // ---- ประวัติการลอง (ย้อนกลับทีละขั้น / Ctrl+Z) — ยังไม่ได้บันทึกอะไรลงเอกสาร ----
  const changePending = (next: Record<string, string>) => {
    setHistory((h) => [...h.slice(-49), pending]);
    setPending(next);
  };
  const undoStep = useCallback(() => {
    setHistory((h) => {
      if (!h.length) return h;
      setPending(h[h.length - 1]);
      return h.slice(0, -1);
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // e.code กันแป้นพิมพ์ภาษาไทย (กด Ctrl+Z ตอนเป็นภาษาไทย e.key ไม่ใช่ "z")
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z" || e.code === "KeyZ")) {
        e.preventDefault(); undoStep();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoStep]);

  /** ย้ายใบเดียวไปวันที่กำหนด (ใช้จากป๊อปรายละเอียด — ไม่ต้องลาก · ทางหลักบนมือถือ) */
  const moveOne = (id: string, day: string) => {
    const src = (data?.events ?? []).find((e) => e.id === id);
    if (!src?.movable) return;
    const next = { ...pending };
    if (day === src.date) delete next[id];
    else next[id] = day;
    changePending(next);
  };

  // ---- เลือก / ลาก ----
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const selectDay = (day: string) => {
    const ids = (byDay.get(day) ?? []).filter((e) => e.movable).map((e) => e.id);
    setSelected((prev) => {
      const next = new Set(prev);
      const allIn = ids.every((id) => next.has(id));
      for (const id of ids) { if (allIn) next.delete(id); else next.add(id); }
      return next;
    });
  };

  const startDrag = (ids: string[]) => {
    // ลากใบที่อยู่ในชุดที่เลือกไว้ = ลากทั้งชุด · ลากใบนอกชุด = ลากเฉพาะใบนั้น
    const inSelection = ids.some((id) => selected.has(id));
    const all = inSelection ? [...new Set([...ids, ...selected])] : ids;
    setDragIds(all.filter((id) => events.find((e) => e.id === id)?.movable));
  };

  const drop = (day: string) => {
    setOverDay(null);
    const ids = dragIds;
    setDragIds(null);
    if (!ids?.length) return;
    const next = { ...pending };
    for (const id of ids) {
      const src = (data?.events ?? []).find((e) => e.id === id);
      if (!src?.movable) continue;
      if (day === src.date) delete next[id];
      else next[id] = day;
    }
    changePending(next);
  };

  const confirmMoves = async () => {
    setSaving(true); setError(null); setSaveMsg(null);
    try {
      const res = await apiFetch("/api/cashflow/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moves: movedEvents.map((e) => ({ source: e.source, docId: e.docId, date: pending[e.id] })),
        }),
      });
      const j = await res.json();
      if (j?.error) { setError(j.error); return; }
      const r = j.data as PlanResult;
      setSaveMsg(`บันทึกวันใหม่แล้ว ${r.moved} ใบ${r.failed.length ? ` · ไม่สำเร็จ ${r.failed.length} ใบ` : ""}`);
      setConfirmOpen(false);
      load();
    } catch { setError("บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  // ---- ตั้งบริษัทให้การ์ด (เขียนลงเอกสารต้นทางทันที — ไม่ต้องรอยืนยันเหมือนเลื่อนวัน) ----
  const assignCompany = async (ev: CashflowEvent, companyId: string | null) => {
    if (!companyId || !ev.docId || companyId === ev.companyId) return;
    setSaving(true); setError(null); setSaveMsg(null);
    try {
      const res = await apiFetch("/api/cashflow/assign-company", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: [{ source: ev.source, docId: ev.docId }], company_id: companyId }),
      });
      const j = await res.json();
      if (j?.error) { setError(j.error); return; }
      const r = j.data as AssignResult;
      if (r.failed.length) { setError(r.failed[0].reason); return; }
      setSaveMsg(`ตั้ง ${ev.ref} เป็นของ ${companyLabel(companies, companyId, "full")} แล้ว`);
      keepPendingRef.current = true;
      load();
    } catch { setError("ตั้งบริษัทไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  // ---- โน้ต ----
  const saveNote = async () => {
    if (!noteEdit) return;
    const body = (noteEdit.body ?? "").trim();
    if (!body) return;
    setSaving(true); setError(null);
    try {
      const res = await apiFetch("/api/cashflow/notes", {
        method: noteEdit.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: noteEdit.id, note_date: noteEdit.note_date, body, color: noteEdit.color ?? "yellow",
          company_id: noteEdit.company_id ?? null,
        }),
      });
      const j = await res.json();
      if (j?.error) { setError(j.error); return; }
      setNoteEdit(null);
      keepPendingRef.current = true;
      load();
    } catch { setError("บันทึกโน้ตไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const deleteNote = async () => {
    if (!noteEdit?.id) return;
    setSaving(true);
    try {
      const res = await apiFetch(`/api/cashflow/notes?id=${noteEdit.id}`, { method: "DELETE" });
      const j = await res.json();
      if (j?.error) { setError(j.error); return; }
      setNoteEdit(null);
      load();
    } catch { setError("ลอกโน้ตไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  if (permsReady && !canView) {
    return <PlaygroundShell><AccessDenied message="กระดานเงินสดเปิดให้เฉพาะผู้ที่มีสิทธิ์ดูข้อมูลการเงิน" /></PlaygroundShell>;
  }

  return (
    <PlaygroundShell>
      <CardPrefsProvider prefs={cardPrefs.prefs} types={cardTypes}>
      {/* ---------- หัวกระดาน (พับได้ · จำต่อผู้ใช้) ---------- */}
      <div className="px-3 sm:px-4 md:px-6 pt-4">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm px-4 sm:px-5 py-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-11 h-11 shrink-0 rounded-xl bg-orange-50 text-[#C2410C] inline-flex items-center justify-center"><Icon name="magnet" size={22} /></span>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-slate-900 leading-tight">กระดานเงินสด</h1>
                <p className="text-slate-500 text-sm">ลากการ์ดไปวันอื่น เพื่อลองดูว่าเงินจะพอไหม แล้วค่อยกดยืนยัน</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={() => { const v = headerView === "open" ? "closed" : "open"; setHeaderView(v); void saveHeaderDefault(v); }}
                      aria-expanded={headerView === "open"} title={headerView === "open" ? "พับหัวให้เหลือแถวเดียว (จำไว้ให้คุณ)" : "กางหัว"}
                      className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800">
                {headerView === "open" ? "พับหัว" : "กางหัว"} <Icon name={headerView === "open" ? "chevron-up" : "chevron-down"} size={15} />
              </button>
              <button type="button" onClick={load} disabled={loading}
                      className="min-h-[40px] px-3.5 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">
                {loading ? "กำลังโหลด…" : "โหลดใหม่"}
              </button>
            </div>
          </div>

          {headerView === "open" && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 mt-4">
              <BoardTile label="เงินเข้า" value={THB(stats.in)} tone="text-[#15803D]" bg="bg-emerald-50"
                         sub={`ในช่วง ${rangeLabel}ข้างหน้า`} />
              <BoardTile label="เงินออก" value={THB(stats.out)} tone="text-[#BE123C]" bg="bg-rose-50"
                         sub={stats.out > stats.in ? `ออกมากกว่าเข้า ${THB(stats.out - stats.in)}` : `เข้ามากกว่าออก ${THB(stats.in - stats.out)}`} />
              <BoardTile label="เงินเหลือน้อยสุด" value={THB(stats.low)} tone={stats.low < 0 ? "text-red-600" : "text-slate-900"} bg="bg-[#F3F1EC]"
                         sub={stats.lowDay ? `วันที่ ${formatDayMonthTH(stats.lowDay)}` : ""}
                         chart={<Sparkline points={lowSpark} buffer={buffer} />} />
              <BoardTile label="วันที่เงินติดลบ" value={`${stats.red} วัน`} tone={stats.red ? "text-red-600" : "text-[#15803D]"} bg={stats.red ? "bg-red-50" : "bg-emerald-50"}
                         sub={`${stats.redFirst ? `เริ่มติดลบ ${formatDayMonthTH(stats.redFirst)}` : "เงินพอตลอดช่วง"} (${filterName})${buffer > 0 && lowDays.count ? ` · ต่ำกว่าเงินกัน ${lowDays.count} วัน` : ""}`} />
            </div>
          )}

          {/* ช่วง + บริษัท | เงินกันขั้นต่ำ · ตั้งค่า · มุมมองตาราง */}
          <div className={`flex items-center gap-x-2 gap-y-2 flex-wrap ${headerView === "open" ? "mt-4 pt-4 border-t border-slate-100" : "mt-3"}`}>
            <span className="text-xs text-slate-500">ดูล่วงหน้า</span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              {RANGES.map((r) => (
                <button key={r.days} type="button" onClick={() => setRangeDays(r.days)}
                        className={`min-h-[36px] px-3 text-sm rounded-lg transition-colors ${rangeDays === r.days ? "bg-slate-900 text-white font-semibold" : "text-slate-700 hover:bg-white"}`}>
                  {r.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 tabular-nums">{formatDate(from)} – {formatDate(to)}</span>
            {companies.length > 0 && (<>
              <span className="text-xs text-slate-500 sm:ml-2">บริษัท</span>
              <CompanyFilterChips companies={companies} value={companyFilter} onChange={setCompanyFilter} unassignedCount={unassignedCount} />
            </>)}
            <span className="flex-1" />
            <button type="button" onClick={() => canManage ? setBufferEdit(buffer) : undefined}
                    title={canManage ? "ตั้งเงินที่ต้องเหลือในบัญชีอย่างน้อย (ใช้ร่วมกับการแจ้งเตือนเงินจะขาด)" : "ต้องมีสิทธิ์ตั้งค่ากระแสเงินสดถึงจะแก้ได้"}
                    className={`min-h-[36px] px-3 text-sm rounded-full bg-amber-100 text-amber-900 inline-flex items-center gap-1 ${canManage ? "hover:bg-amber-200" : "cursor-default"}`}>
              เงินกันขั้นต่ำ <b className="tabular-nums">{THB(buffer)}</b>{canManage && <Icon name="pencil" size={12} />}
            </button>
            <button type="button" onClick={() => setPrefsOpen(true)} title="ตั้งหน้าตาการ์ด (ของฉัน)"
                    className="min-h-[36px] px-3.5 text-sm font-semibold rounded-full border border-slate-200 text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1.5">
              <Icon name="settings" size={14} /> ตั้งค่า
            </button>
            <Link href="/cashflow" className="min-h-[36px] px-3.5 text-sm font-semibold rounded-full border border-slate-200 text-slate-800 hover:bg-slate-50 inline-flex items-center">
              มุมมองตาราง
            </Link>
          </div>

          {headerView === "open" && (<>
            {/* มุมมอง (แท็บขีดเส้นใต้) + วิธีอ่านกระดาน */}
            <div className="mt-3 flex items-end gap-2">
              <div className="min-w-0 flex-1"><BoardViewSwitcher value={view} onChange={setView} /></div>
              <InfoHint>
                <span className="block font-semibold mb-1">อ่านกระดาน</span>
                เส้นสีซ้ายการ์ด = ประเภท · ป้ายกุญแจ = เลื่อนวันไม่ได้ (งวดผ่อน / เงินเดือน / รายการประจำ) · ช่องแดง = เงินติดลบวันนั้น · ช่องเหลือง = ต่ำกว่าเงินกันขั้นต่ำ · โน้ตแปะวัน = กด ＋ ที่หัวคอลัมน์
                <span className="block font-semibold mt-2 mb-1">ใช้ยังไง</span>
                กดการ์ด = ดูรายละเอียดและเลื่อนวัน · ติ๊กมุมการ์ด (หรือ “เลือกทั้งวัน”) เพื่อเลือกหลายใบแล้วลากทีเดียว · ดูว่าวันติดลบลดลงไหม แล้วค่อยกดยืนยันที่แถบล่าง · เงินตั้งต้น{companyFilter !== COMPANY_ALL && ` (${filterName})`} {THB(opening)}
              </InfoHint>
            </div>
            <span className="text-[11px] text-slate-400 md:hidden block mt-1">บนมือถือ: กดการ์ด → เลือกวันใหม่ (แทนการลาก)</span>
            {/* ตัวกรองด่วน — กรองแค่การ์ด */}
            <div className="mt-3 flex items-center gap-1.5 flex-wrap text-sm">
              {([["all", "ทั้งหมด"], ["in", "เงินเข้า"], ["out", "เงินออก"]] as const).map(([k, label]) => (
                <button key={k} type="button" onClick={() => setDirFilter(k)}
                        className={`min-h-[36px] px-3.5 text-sm rounded-full border transition-colors ${
                          dirFilter === k ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  {label}
                </button>
              ))}
              {sourcesInRange.map(([src, n]) => (
                <button key={src} type="button" onClick={() => setSrcFilter(srcFilter === src ? "all" : src)}
                        className={`min-h-[36px] px-3.5 text-sm rounded-full border transition-colors inline-flex items-center gap-1.5 ${
                          srcFilter === src ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  {CASHFLOW_SOURCE[src].label}
                  <span className={`text-xs px-1.5 rounded-full tabular-nums ${srcFilter === src ? "bg-white/20" : "bg-slate-100 text-slate-600"}`}>{n}</span>
                </button>
              ))}
              {view !== "ledger" && (
                <button type="button" onClick={() => setGroupByParty((v) => !v)} aria-pressed={groupByParty}
                        className={`min-h-[36px] px-3.5 text-sm rounded-full border transition-colors inline-flex items-center gap-1.5 ${
                          groupByParty ? "bg-slate-900 border-slate-900 text-white" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
                  <Icon name="stack-2" size={14} /> รวมการ์ดร้านเดียวกัน
                </button>
              )}
              {filtering && (
                <button type="button" onClick={() => { setDirFilter("all"); setSrcFilter("all"); }} className="min-h-[36px] px-2 text-xs text-blue-700 underline">ล้างตัวกรอง</button>
              )}
              {selected.size > 0 && (
                <span className="flex items-center gap-2 text-sm">
                  <span className="px-2.5 min-h-[36px] inline-flex items-center rounded-full bg-blue-50 border border-blue-300 text-blue-700">
                    เลือกไว้ {selected.size} ใบ — ลากใบไหนก็ได้ ทั้งชุดจะย้ายตาม
                  </span>
                  <button type="button" onClick={() => setSelected(new Set())} className="min-h-[36px] px-3 text-sm text-slate-600 border border-slate-200 rounded-full hover:bg-slate-50">ล้างที่เลือก</button>
                </span>
              )}
            </div>
            {filtering && (
              <p className="mt-1.5 text-[11px] text-slate-500">กำลังกรองการ์ดอยู่ — ยอดคงเหลือ/กราฟยังคิดจากทุกรายการ (ไม่งั้นตัวเลขจะหลอก)</p>
            )}
          </>)}
        </div>

        {/* แถบเตือน: ยังไม่กรอกเงินในบัญชี · บริษัทที่เงินไม่พอ */}
        {data && (noOpening || shortCompany) && (
          <div className={`grid gap-3 mt-3 ${noOpening && shortCompany ? "md:grid-cols-2" : ""}`}>
            {noOpening && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-amber-900 text-sm">ยังไม่ได้กรอกเงินในบัญชี{companyFilter !== COMPANY_ALL ? `ของ ${filterName}` : ""}</p>
                  <p className="text-xs text-amber-800/90">กราฟเริ่มนับจาก ฿0 ตัวเลขคงเหลือเลยยังเชื่อไม่ได้</p>
                </div>
                <Link href="/cashflow" onClick={() => { try { localStorage.setItem("erp-cashflow-tab", "settings"); } catch { /* โหมดส่วนตัว */ } }}
                      className="min-h-[40px] px-4 inline-flex items-center text-sm font-semibold text-white bg-[#1E3A5F] rounded-lg hover:brightness-110">กรอกยอดเงิน</Link>
              </div>
            )}
            {shortCompany && (
              <button type="button" onClick={() => setCompanyFilter(shortCompany.key)}
                      className="text-left rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3 hover:bg-red-100/60">
                <p className="font-semibold text-red-700 text-sm">{shortCompany.company?.name} เงินไม่พอ {shortCompany.red} วัน</p>
                <p className="text-xs text-red-700/90">
                  เหลือน้อยสุด {THB(shortCompany.low)}
                  {companySummaries.filter((r) => r.company && r.key !== shortCompany.key && r.red === 0).map((r) => ` (${companyLabel(companies, r.key, "short")} เหลือ ${THB(r.low)} ยังปกติ)`).join("")}
                </p>
              </button>
            )}
          </div>
        )}
        {companySummaries.length > 1 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-700 min-h-[32px] inline-flex items-center">ดูแยกบริษัท</summary>
            <div className="mt-1 max-w-md"><CompanySummaryList rows={companySummaries} companies={companies} value={companyFilter} onPick={setCompanyFilter} /></div>
          </details>
        )}
      </div>

      <div className="min-h-[70vh] mt-3">
        <div className="min-w-0">
          {error && (
            <div className="m-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-600 flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5"><Icon name="alert-triangle" size={15} />{error}</span>
              <button onClick={load} className="h-8 px-3 text-white bg-red-600 rounded-lg">ลองใหม่</button>
            </div>
          )}
          {saveMsg && <div className="m-4 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-2.5 text-sm text-emerald-700 flex items-center gap-1.5"><Icon name="circle-check" size={15} />{saveMsg}</div>}
          {data && companyFilter !== COMPANY_ALL && unassignedCount > 0 && (
            <UnassignedNotice rows={unassigned} viewingNone={companyFilter === COMPANY_NONE}
                              onShowNone={() => setCompanyFilter(COMPANY_NONE)} className="mx-4 mt-4" />
          )}
          {loading && !data && <div className="text-center text-slate-400 py-24">กำลังจัดของขึ้นกระดาน…</div>}

          {data && view !== "day" && (() => {
            const vp: BoardViewProps = {
              days, today: from, cardsByDay, byDay, levelByDay, startBalance: series.startBalance, buffer,
              dragIds, overDay, pending, selected, openGroups, companies, showCompany: companyFilter === COMPANY_ALL,
              originalDate: (id) => data.events.find((e) => e.id === id)?.date ?? "",
              onDragStart: startDrag, onDragEnd: () => { setDragIds(null); setOverDay(null); },
              onOver: setOverDay, onDrop: drop, onToggleSelect: toggleSelect, onOpenDetail: setDetailId,
              onToggleGroup: (k) => setOpenGroups((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; }),
            };
            return view === "week" ? <WeekView {...vp} />
              : view === "ledger" ? <LedgerView {...vp} />
              : view === "chart" ? <ChartView {...vp} />
              : <CalendarView {...vp} />;
          })()}

          {data && view === "day" && (
            <Board
              buffer={buffer}
              days={days} cardsByDay={cardsByDay} notesByDay={notesByDay} byDay={byDay}
              levelByDay={levelByDay} balanceByDay={balanceByDay} today={from}
              dragIds={dragIds} overDay={overDay} pending={pending} selected={selected}
              openGroups={openGroups} canManage={canManage}
              companies={companies} showCompany={companyFilter === COMPANY_ALL}
              originalDate={(id) => data.events.find((e) => e.id === id)?.date ?? ""}
              onDragStart={startDrag} onDragEnd={() => { setDragIds(null); setOverDay(null); }}
              onOver={setOverDay} onDrop={drop} onToggleSelect={toggleSelect} onSelectDay={selectDay}
              onOpenDetail={setDetailId}
              onToggleGroup={(k) => setOpenGroups((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
              onAddNote={(day) => setNoteEdit({
                note_date: day, body: "", color: "yellow",
                // แปะตอนดูบริษัทไหน = โน้ตของบริษัทนั้น · ดูทั้งกลุ่ม = โน้ตรวม
                company_id: companyFilter !== COMPANY_ALL && companyFilter !== COMPANY_NONE ? companyFilter : null,
              })}
              onEditNote={(n) => setNoteEdit({ ...n })}
            />
          )}

          {/* ---- แถบล่าง: ของที่ลองเลื่อนไว้ (ยังไม่บันทึก) — ย้อนกลับทีละขั้น / คืนทั้งหมด / ยืนยัน ---- */}
          {(movedEvents.length > 0 || history.length > 0) && (
            <div className="sticky bottom-0 z-40 border-t border-blue-200 bg-blue-50/95 backdrop-blur px-3 md:px-4 py-2.5 flex items-center gap-2 flex-wrap">
              <span className="text-sm text-blue-800 mr-auto">
                ลองเลื่อนไว้ <b>{movedEvents.length}</b> ใบ · ยังไม่บันทึก
                <span className="hidden sm:inline text-blue-600"> · วันติดลบ {baseStats.red} → {stats.red}
                  {buffer > 0 && <> · ต่ำสุด {shortTHB(stats.low)}</>}</span>
              </span>
              <button type="button" onClick={undoStep} disabled={!history.length} title="ย้อนกลับ 1 ขั้น (Ctrl+Z)"
                      className="h-8 px-3 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40">
                ↶ ย้อนกลับ
              </button>
              {movedEvents.length > 0 && (
                <button type="button" onClick={() => changePending({})}
                        className="h-8 px-3 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                  คืนค่าทั้งหมด
                </button>
              )}
              {canManage && movedEvents.length > 0 && (
                <button type="button" onClick={() => setConfirmOpen(true)}
                        className="h-8 px-3 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
                  ยืนยัน {movedEvents.length} ใบ
                </button>
              )}
              {!canManage && movedEvents.length > 0 && (
                <span className="w-full text-[11px] text-blue-500">ลองดูได้ แต่ต้องมีสิทธิ์ตั้งค่ากระแสเงินสดถึงจะบันทึกวันใหม่ได้</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ---- ป๊อปตั้งเงินกันขั้นต่ำ (ค่ากลาง ใช้ร่วมกับหน้า /cashflow + แจ้งเตือน) ---- */}
      <ERPModal
        open={bufferEdit !== null}
        onClose={() => setBufferEdit(null)}
        title="เงินกันขั้นต่ำ"
        description="เงินที่ต้องเหลือในบัญชีอย่างน้อย — วันไหนต่ำกว่านี้กระดานจะเป็นสีเหลือง"
        size="sm"
        footer={
          <div className="flex justify-end gap-2 w-full">
            <button onClick={() => setBufferEdit(null)}
                    className="h-9 px-4 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">ยกเลิก</button>
            <button onClick={() => bufferEdit !== null && saveBuffer(bufferEdit)} disabled={saving || bufferEdit === buffer}
                    className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
              {saving ? "กำลังบันทึก…" : "บันทึก"}
            </button>
          </div>
        }
      >
        {bufferEdit !== null && (
          <div className="space-y-2">
            <MoneyInput value={bufferEdit} onChange={(v) => setBufferEdit(Math.max(0, Number(v || 0)))} />
            <p className="text-xs text-slate-500">
              ค่านี้ใช้ร่วมกันทั้งระบบ — กราฟหน้ากระแสเงินสด และแจ้งเตือน "เงินจะขาด" ทุกเช้าก็ใช้ค่าเดียวกัน · 0 = เตือนเมื่อติดลบเท่านั้น
            </p>
          </div>
        )}
      </ERPModal>

      {/* ---- ป๊อปยืนยันเลื่อนวัน ---- */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={confirmMoves}
        loading={saving}
        title={`ยืนยันเลื่อนวัน ${movedEvents.length} ใบ?`}
        message={
          <div className="space-y-2">
            <p>ระบบจะเขียนวันใหม่ลงเอกสารจริง — หน้าอื่นที่ใช้วันครบกำหนดจะเห็นค่าใหม่ตามไปด้วย</p>
            <div className="max-h-52 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100 text-sm">
              {movedEvents.map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span className="min-w-0 truncate">
                    <span className="text-slate-400 mr-1.5">{CASHFLOW_SOURCE[e.source].icon}</span>{e.ref}
                  </span>
                  <span className="whitespace-nowrap text-xs">
                    <span className="text-slate-400 line-through">{formatDayMonthTH(e.date)}</span>
                    <span className="mx-1.5 text-slate-400">→</span>
                    <span className="font-medium text-blue-700">{formatDayMonthTH(pending[e.id])}</span>
                  </span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500">ทุกใบจะถูกบันทึกลงประวัติว่าใครเลื่อนจากวันไหนไปวันไหน</p>
          </div>
        }
        confirmText="ยืนยันเลื่อนวัน"
      />

      {/* ---- ป๊อปรายละเอียดการ์ด ---- */}
      <CardDetailModal
        ev={detailEvent}
        originalDate={detailEvent ? (data?.events.find((e) => e.id === detailEvent.id)?.date ?? null) : null}
        selected={detailEvent ? selected.has(detailEvent.id) : false}
        companies={companies}
        canManage={canManage}
        saving={saving}
        onAssignCompany={assignCompany}
        onClose={() => setDetailId(null)}
        onMove={moveOne}
        onToggleSelect={toggleSelect}
      />

      {/* ---- ป๊อปโน้ต ---- */}
      <ERPModal
        open={!!noteEdit}
        onClose={() => setNoteEdit(null)}
        title={noteEdit?.id ? "แก้โน้ต" : "แปะโน้ตบนวันนี้"}
        description={noteEdit ? formatDate(noteEdit.note_date) : ""}
        size="sm"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            {noteEdit?.id
              ? <button onClick={deleteNote} disabled={saving}
                        className="h-9 px-3 text-sm text-red-600 border border-red-200 rounded-lg hover:bg-red-50">
                  ลอกโน้ตออก
                </button>
              : <span />}
            <div className="flex gap-2">
              <button onClick={() => setNoteEdit(null)}
                      className="h-9 px-4 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">
                ยกเลิก
              </button>
              <button onClick={saveNote} disabled={saving || !(noteEdit?.body ?? "").trim()}
                      className="h-9 px-4 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {saving ? "กำลังบันทึก…" : "บันทึก"}
              </button>
            </div>
          </div>
        }
      >
        {noteEdit && (
          <div className="space-y-3">
            <textarea
              value={noteEdit.body ?? ""}
              onChange={(e) => setNoteEdit({ ...noteEdit, body: e.target.value.slice(0, 500) })}
              rows={4} autoFocus
              placeholder="เช่น คุยกับร้านแล้ว เลื่อนได้อีก 2 อาทิตย์ / รอเช็คเคลียร์"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg outline-none focus:border-blue-400 resize-y"
            />
            {companies.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">ของบริษัท</span>
                <CompanySelect companies={companies} value={noteEdit.company_id ?? null}
                               onChange={(id) => setNoteEdit({ ...noteEdit, company_id: id })} className="flex-1 !h-8" />
              </div>
            )}
            {companies.length > 0 && !noteEdit.company_id && (
              <p className="text-[11px] text-slate-400 -mt-1">ไม่ระบุบริษัท = โน้ตโชว์ทุกมุมมอง</p>
            )}
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">สี</span>
              {Object.entries(NOTE_COLORS).map(([key, c]) => (
                <button key={key} onClick={() => setNoteEdit({ ...noteEdit, color: key })}
                        title={c.label}
                        className={`w-6 h-6 rounded-full ${c.chip} ${noteEdit.color === key ? "ring-2 ring-offset-1 ring-slate-500" : ""}`} />
              ))}
            </div>
          </div>
        )}
      </ERPModal>

      <CardPrefsModal open={prefsOpen} onClose={() => setPrefsOpen(false)} types={cardTypes} prefs={cardPrefs.prefs} onSave={cardPrefs.save}
        samples={cardSamples} title="ตั้งค่าการ์ด · กระดานเงินสด" />
      </CardPrefsProvider>
    </PlaygroundShell>
  );
}

// ============================================================
// ชิ้นส่วนย่อย
// ============================================================

/**
 * สรุปแยกบริษัท — แต่ละบริษัทมีเส้นเงินคงเหลือของตัวเอง
 * รวมทั้งกลุ่มเงินอาจพอ แต่บริษัทเล็กอาจขาดอยู่คนเดียว · กดแถวเพื่อสลับไปดูบริษัทนั้น
 */
function CompanySummaryList({ rows, companies, value, onPick }: {
  rows: ReturnType<typeof summarizeByCompany>;
  companies: CompanyRef[];
  value: string;
  onPick: (key: string) => void;
}) {
  return (
    <div className="space-y-1.5 border-t border-slate-100 pt-3">
      <p className="text-[11px] tracking-wider uppercase text-slate-400 flex items-center gap-1">
        แยกบริษัท
        <InfoHint>แต่ละบริษัทคิดจากเงินในบัญชีของตัวเอง + รายการของตัวเอง · กดแถวเพื่อดูกระดานของบริษัทนั้น</InfoHint>
      </p>
      {rows.map((r) => {
        const on = value === r.key;
        if (!r.company) {
          return (
            <button key={r.key} type="button" onClick={() => onPick(r.key)}
                    className={`w-full text-left rounded-lg border p-2 text-xs transition-colors ${
                      on ? "border-amber-400 bg-amber-50" : "border-amber-200 bg-amber-50/50 hover:bg-amber-50"}`}>
              <div className="flex items-center justify-between gap-2">
                <CompanyTag companies={companies} companyId={null} />
                <span className="text-amber-800">{r.count} รายการ</span>
              </div>
              <p className="mt-1 text-amber-800/80">
                ไม่ถูกนับตอนดูทีละบริษัท{r.out > 0 && <> · ออก <b className="tabular-nums">{THB(r.out)}</b></>}
                {r.in > 0 && <> · เข้า <b className="tabular-nums">{THB(r.in)}</b></>}
              </p>
            </button>
          );
        }
        return (
          <button key={r.key} type="button" onClick={() => onPick(r.key)}
                  className={`w-full text-left rounded-lg border p-2 text-xs transition-colors ${
                    on ? "border-slate-800 ring-1 ring-slate-800 bg-white" : r.red ? "border-red-200 bg-red-50/60 hover:bg-red-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 min-w-0">
                <CompanyTag companies={companies} companyId={r.key} />
                <span className="truncate text-slate-700">{r.company.name}</span>
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-2 text-[11px]">
              <span className="text-slate-500">เหลือน้อยสุด</span>
              <span className={`text-right tabular-nums font-semibold ${r.low < 0 ? "text-red-600" : "text-slate-800"}`}>{THB(r.low)}</span>
              <span className="text-slate-500">วันติดลบ</span>
              <span className={`text-right tabular-nums ${r.red ? "text-red-600 font-semibold" : "text-emerald-600"}`}>{r.red} วัน</span>
            </div>
            {r.accountCount === 0 && (
              <p className="mt-1 text-[10.5px] text-amber-700 flex items-center gap-1"><Icon name="alert-triangle" size={11} />ยังไม่กรอกเงินในบัญชี — เริ่มจาก ฿0</p>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** ช่องสรุปบนหัวกระดาน (พื้นสีตามความหมาย) */
function BoardTile({ label, value, sub, tone, bg, chart }: { label: string; value: string; sub?: string; tone: string; bg: string; chart?: React.ReactNode }) {
  return (
    <div className={`rounded-2xl ${bg} px-3.5 sm:px-4 py-3 min-w-0`}>
      <p className={`text-xs font-semibold ${tone}`}>{label}</p>
      <div className="flex items-end justify-between gap-2">
        <p className={`text-[22px] sm:text-[28px] leading-tight font-bold tabular-nums truncate ${tone}`}>{value}</p>
        {chart && <span className="hidden sm:block shrink-0">{chart}</span>}
      </div>
      {sub && <p className="text-[11px] text-slate-600 mt-0.5">{sub}</p>}
    </div>
  );
}

/** กราฟเส้นเล็ก (เงินคงเหลือต่ำสุดรายสัปดาห์) — ไม่มีแกน แค่ให้เห็นทิศทาง · ต่ำกว่าศูนย์ = เส้นแดง */
function Sparkline({ points, buffer, w = 72, h = 26 }: { points: number[]; buffer: number; w?: number; h?: number }) {
  if (points.length < 2) return null;
  const min = Math.min(...points, 0), max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((v, i) => `${((i / (points.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  const color = points.some((v) => v < 0) ? "#DC2626" : points.some((v) => v < buffer) ? "#B45309" : "#1E3A5F";
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={xy} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/**
 * รายละเอียดการ์ด — กดที่การ์ดแล้วเปิดอันนี้
 * บอกครบว่าเงินก้อนนี้คืออะไร ทำไมถึงตกวันนี้ และเลื่อนได้ไหม (เลื่อนจากในนี้ได้เลย ไม่ต้องลาก)
 */
function CardDetailModal({ ev, originalDate, selected, companies, canManage, saving, onAssignCompany, onClose, onMove, onToggleSelect }: {
  ev: CashflowEvent | null;
  originalDate: string | null;
  selected: boolean;
  companies: CompanyRef[];
  canManage: boolean;
  saving: boolean;
  onAssignCompany: (ev: CashflowEvent, companyId: string | null) => void;
  onClose: () => void;
  onMove: (id: string, day: string) => void;
  onToggleSelect: (id: string) => void;
}) {
  const meta = ev ? CASHFLOW_SOURCE[ev.source as CashflowSource] : null;
  const cert = ev ? CASHFLOW_CERTAINTY[ev.certainty] : null;
  const moveCfg = ev ? MOVABLE_SOURCES[ev.source as CashflowSource] : undefined;
  const moved = !!(ev && originalDate && originalDate !== ev.date);

  return (
    <ERPModal
      open={!!ev}
      onClose={onClose}
      title={ev ? `${meta?.icon ?? ""} ${ev.ref}` : ""}
      description={ev?.party}
      size="md"
      storageKey="cashflow-card-detail"
      footer={
        <div className="flex items-center justify-between gap-2 w-full flex-wrap">
          {ev?.href
            ? <a href={ev.href} target="_blank" rel="noreferrer"
                 className="h-9 px-3.5 inline-flex items-center text-sm text-blue-700 border border-blue-200 bg-blue-50 rounded-lg hover:bg-blue-100">
                เปิดเอกสารต้นทาง ↗
              </a>
            : <span />}
          <button onClick={onClose}
                  className="h-9 px-4 text-sm text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">
            ปิด
          </button>
        </div>
      }
    >
      {ev && (
        <div className="space-y-4">
          {/* ---- ยอดเงิน ---- */}
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs text-slate-500">{ev.direction === "in" ? "เงินเข้า" : "เงินออก"}</p>
              <p className={`text-3xl font-bold tabular-nums ${ev.direction === "in" ? "text-emerald-600" : "text-rose-600"}`}>
                {ev.direction === "in" ? "+" : "−"}{THB(ev.amount)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="text-[11px] px-2 py-0.5 rounded-full"
                    style={{ color: meta?.color, background: `${meta?.color}18` }}>
                {meta?.icon} {meta?.label}
              </span>
              {cert && <span className={`text-[11px] px-2 py-0.5 rounded-full ${cert.badge}`} title={cert.hint}>{cert.label}</span>}
            </div>
          </div>

          {/* ---- วันที่ ---- */}
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 text-sm">
            {companies.length > 0 && (
              <Row label="บริษัท">
                {canManage && isCompanyAssignable(ev.source) ? (
                  <span className="flex items-center gap-2 flex-wrap">
                    <CompanySelect companies={companies} value={ev.companyId} disabled={saving}
                                   onChange={(id) => onAssignCompany(ev, id)} className="!h-8" />
                    {ev.source === "loan" && <span className="text-[11px] text-slate-500">เปลี่ยนทั้งสัญญา (ทุกงวด)</span>}
                  </span>
                ) : (
                  <>
                    <CompanyTag companies={companies} companyId={ev.companyId} mode="full" className="text-[11px]" />
                    {companyEditHint(ev.source as CashflowSource) && (
                      <span className="ml-2 text-xs text-slate-500">{companyEditHint(ev.source as CashflowSource)}</span>
                    )}
                  </>
                )}
                {!ev.companyId && <p className="mt-1 text-xs text-amber-700">ยังไม่ระบุบริษัท — ดูทีละบริษัทจะไม่ถูกนับ</p>}
              </Row>
            )}
            <Row label="วันที่เงินเข้า/ออก">
              <span className="font-medium">{formatDate(ev.date)}</span>
              {moved && (
                <span className="ml-2 text-xs text-blue-600">
                  (ลองเลื่อนจาก {formatDayMonthTH(originalDate!)} — ยังไม่บันทึก)
                </span>
              )}
            </Row>
            <Row label="ทำไมเป็นวันนี้">
              <span className={ev.dateConfident ? "text-slate-700" : "text-amber-700"}>
                {ev.dateNote || (ev.dateConfident ? "ระบุไว้ในเอกสารแล้ว" : "ระบบเดาวันให้")}
              </span>
            </Row>
            {cert && <Row label="ความมั่นใจ"><span className="text-slate-600">{cert.hint}</span></Row>}
            {ev.note && <Row label="หมายเหตุ"><span className="text-slate-600">{ev.note}</span></Row>}
          </div>

          {/* ---- เลื่อนวัน ---- */}
          {ev.movable ? (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
              <p className="text-sm font-semibold text-slate-800 mb-1">เลื่อน{moveCfg?.label ?? "วัน"}</p>
              <p className="text-xs text-slate-500 mb-2.5">เลือกวันใหม่ได้เลย — ยังไม่บันทึกจนกว่าจะกด “ยืนยัน” ที่กระดาน</p>
              <div className="flex items-center gap-2 flex-wrap">
                <div className="w-40">
                  <DateInput value={ev.date} onChange={(iso) => iso && onMove(ev.id, iso)} />
                </div>
                <button onClick={() => onMove(ev.id, addDaysISO(ev.date, -7))}
                        className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                  −7 วัน
                </button>
                {[7, 15, 30].map((d) => (
                  <button key={d} onClick={() => onMove(ev.id, addDaysISO(ev.date, d))}
                          className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                    +{d} วัน
                  </button>
                ))}
                <button onClick={() => onMove(ev.id, endOfMonthISO(ev.date))}
                        className="h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg hover:bg-slate-50">
                  สิ้นเดือน
                </button>
                {moved && (
                  <button onClick={() => onMove(ev.id, originalDate!)}
                          className="h-8 px-2.5 text-xs text-slate-600 border border-slate-300 rounded-lg hover:bg-white">
                    คืนวันเดิม
                  </button>
                )}
              </div>
              <label className="flex items-center gap-2 mt-3 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={selected} onChange={() => onToggleSelect(ev.id)} />
                เลือกใบนี้ไว้ (เลือกหลายใบแล้วลากทีเดียวได้)
              </label>
            </div>
          ) : (
            <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-800">
              <Icon name="lock" size={14} className="inline -mt-0.5 mr-1" /><b>เลื่อนวันไม่ได้</b> —{" "}
              {ev.source === "manual"
                ? "รายการประจำต้องแก้ที่หน้ากระแสเงินสด → แท็บตั้งค่า (ลากบนกระดานจะกลายเป็นแก้รอบทั้งชุด)"
                : ev.source === "loan" ? "งวดผ่อนตามสัญญากับธนาคาร เลื่อนเองไม่ได้"
                : ev.source === "payroll" ? "รอบจ่ายเงินเดือน พนักงานรอไม่ได้"
                : "ดอกเบี้ยธนาคารตัดตามรอบของธนาคาร"}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-start gap-3 px-3 py-2">
    <span className="w-32 shrink-0 text-slate-500 text-xs pt-0.5">{label}</span>
    <span className="min-w-0">{children}</span>
  </div>
);

type BoardProps = {
  /** เงินกันขั้นต่ำ — ต่ำกว่านี้ระบายเหลือง + เส้นประส้ม */
  buffer: number;
  days: string[];
  cardsByDay: Map<string, BoardCard[]>;
  notesByDay: Map<string, BoardNote[]>;
  byDay: Map<string, CashflowEvent[]>;
  levelByDay: { date: string; bal: number }[];
  balanceByDay: Map<string, number>;
  today: string;
  dragIds: string[] | null;
  overDay: string | null;
  pending: Record<string, string>;
  selected: Set<string>;
  openGroups: Set<string>;
  canManage: boolean;
  companies: CompanyRef[];
  /** ดูทั้งกลุ่ม = โชว์ป้ายบริษัทบนการ์ด (ดูบริษัทเดียวไม่ต้องโชว์ ซ้ำทุกใบ) */
  showCompany: boolean;
  originalDate: (id: string) => string;
  onDragStart: (ids: string[]) => void;
  onDragEnd: () => void;
  onOver: (day: string | null) => void;
  onDrop: (day: string) => void;
  onToggleSelect: (id: string) => void;
  onSelectDay: (day: string) => void;
  onOpenDetail: (id: string) => void;
  onToggleGroup: (key: string) => void;
  onAddNote: (day: string) => void;
  onEditNote: (n: BoardNote) => void;
};

function Board(p: BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const colRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [path, setPath] = useState<{ line: string; area: string; zeroY: number; bufY: number; w: number; h: number } | null>(null);
  /** แถบเดือน — ความกว้างของแต่ละเดือนต้องเท่ากับผลรวมคอลัมน์ของเดือนนั้น */
  const [monthBand, setMonthBand] = useState<{ ym: string; width: number }[]>([]);

  // คอลัมน์กว้างไม่เท่ากัน → ต้องวัดจริงหลัง layout ถึงจะวางเส้น/แถบเดือนได้ตรง
  const draw = useCallback(() => {
    const el = boardRef.current;
    if (!el) return;
    const w = el.scrollWidth, h = el.clientHeight;
    if (!w || !h || !p.levelByDay.length) return;

    const bands: { ym: string; width: number }[] = [];
    for (const day of p.days) {
      const cw = colRefs.current[day]?.offsetWidth ?? 0;
      const ym = day.slice(0, 7);
      const last = bands[bands.length - 1];
      if (last && last.ym === ym) last.width += cw;
      else bands.push({ ym, width: cw });
    }
    setMonthBand(bands);

    const top = 58, bottom = h - 16, span = Math.max(40, bottom - top);
    const vals = p.levelByDay.map((x) => x.bal).concat([0, p.buffer]);
    const max = Math.max(...vals), min = Math.min(...vals);
    const range = max - min || 1;
    const y = (v: number) => top + span * (1 - (v - min) / range);

    let x = 0;
    const pts: [number, number][] = [];
    for (const item of p.levelByDay) {
      const cw = colRefs.current[item.date]?.offsetWidth ?? 0;
      pts.push([x + cw / 2, y(item.bal)]);
      x += cw;
    }
    if (!pts.length) return;
    const line = pts.map((pt, i) => `${i ? "L" : "M"}${pt[0].toFixed(1)} ${pt[1].toFixed(1)}`).join(" ");
    const zeroY = y(0);
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${zeroY.toFixed(1)} L${pts[0][0].toFixed(1)} ${zeroY.toFixed(1)} Z`;
    setPath({ line, area, zeroY, bufY: y(p.buffer), w, h });
  }, [p.levelByDay, p.days, p.buffer]);

  useLayoutEffect(() => { draw(); }, [draw]);
  useEffect(() => {
    const t1 = setTimeout(draw, 80), t2 = setTimeout(draw, 400);
    window.addEventListener("resize", draw);
    return () => { clearTimeout(t1); clearTimeout(t2); window.removeEventListener("resize", draw); };
  }, [draw]);

  return (
    <div className="overflow-x-auto">
      {/* แถบเดือน — กันสับสนตอนเลขวันวนกลับเป็น 1 */}
      {monthBand.length > 0 && (
        <div className="sticky top-0 z-30 flex border-b border-slate-200 bg-white">
          {monthBand.map((b) => (
            <div key={b.ym} style={{ width: b.width }}
                 className="shrink-0 border-r border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 whitespace-nowrap overflow-hidden">
              <span className="sticky left-2">{monthLabelTH(b.ym)}</span>
            </div>
          ))}
        </div>
      )}
      <div ref={boardRef} className="relative flex items-stretch min-h-[560px] pb-4">
        {path && (
          <svg className="absolute inset-0 pointer-events-none z-0" width={path.w} height={path.h}
               viewBox={`0 0 ${path.w} ${path.h}`} aria-hidden="true">
            <line x1="0" y1={path.zeroY} x2={path.w} y2={path.zeroY} stroke="#94a3b8" strokeWidth="1" strokeDasharray="3 4" opacity=".7" />
            <path d={path.area} fill="rgba(37,99,235,.08)" />
            <path d={path.line} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" />
            <text x="6" y={path.zeroY - 5} fontSize="10" fill="#94a3b8">฿0</text>
            {p.buffer > 0 && (
              <>
                <line x1="0" y1={path.bufY} x2={path.w} y2={path.bufY} stroke="#d97706" strokeWidth="1.25" strokeDasharray="6 4" opacity=".8" />
                <text x="6" y={path.bufY - 5} fontSize="10" fill="#b45309">เงินกันขั้นต่ำ {shortTHB(p.buffer)}</text>
              </>
            )}
          </svg>
        )}

        {p.days.map((day) => {
          const cards = p.cardsByDay.get(day) ?? [];
          const dayNotes = p.notesByDay.get(day) ?? [];
          const busy = cards.length > 0 || dayNotes.length > 0;
          const bal = p.balanceByDay.get(day);
          const tone = balanceTone(p.levelByDay.find((x) => x.date === day)?.bal ?? 0, p.buffer);
          const flood = tone === "neg";
          const dow = parseISO(day).getUTCDay();
          const width = busy ? "w-[210px]" : p.dragIds ? "w-[76px]" : "w-[26px]";
          const movableHere = (p.byDay.get(day) ?? []).filter((e) => e.movable).length;

          return (
            <div
              key={day}
              ref={(el) => { colRefs.current[day] = el; }}
              data-day={day}
              onDragOver={(e) => { if (p.dragIds) { e.preventDefault(); p.onOver(day); } }}
              onDragLeave={() => p.onOver(null)}
              onDrop={(e) => { e.preventDefault(); p.onDrop(day); }}
              className={`group/col relative z-10 shrink-0 flex flex-col border-r border-slate-200 transition-[width,background-color] duration-150 ${width}
                ${flood ? "bg-red-50/70" : tone === "low" ? "bg-amber-50/70" : dow === 0 || dow === 6 ? "bg-slate-50/60" : ""}
                ${p.overDay === day ? "bg-blue-50 ring-2 ring-inset ring-blue-400" : ""}
                ${day === p.today ? "shadow-[inset_2px_0_0_#059669]" : ""}`}
            >
              <div className="sticky top-[26px] z-20 px-2 py-1.5 border-b border-slate-200 bg-white/85 backdrop-blur">
                <div className="flex items-start justify-between gap-1">
                  <div>
                    <div className={`font-semibold tabular-nums leading-tight ${busy ? "text-[15px]" : "text-[13px] text-center"}`}>
                      {parseISO(day).getUTCDate()}
                    </div>
                    {busy && <div className="text-[10px] text-slate-400">{TH_DOW[dow]}</div>}
                  </div>
                  {busy && p.canManage && (
                    <button onClick={() => p.onAddNote(day)} title="แปะโน้ตบนวันนี้"
                            className="opacity-0 group-hover/col:opacity-100 transition-opacity h-5 w-5 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 text-xs leading-none">
                      ＋
                    </button>
                  )}
                </div>
                {busy && bal !== undefined && (
                  <div className={`text-[11px] tabular-nums mt-0.5 ${TONE_TEXT[tone]}`}>
                    {shortTHB(bal)}
                  </div>
                )}
                {busy && movableHere > 1 && (
                  <button onClick={() => p.onSelectDay(day)}
                          className="mt-1 text-[10px] text-slate-500 hover:text-blue-700 underline decoration-dotted">
                    เลือกทั้งวัน ({movableHere})
                  </button>
                )}
              </div>

              <div className={`flex-1 flex flex-col gap-1.5 ${busy ? "p-1.5" : "p-1"}`}>
                {dayNotes.map((n) => (
                  <button key={n.id} onClick={() => p.canManage && p.onEditNote(n)}
                          className={`text-left text-[11px] leading-snug rounded-md border px-2 py-1.5 whitespace-pre-wrap ${
                            NOTE_COLORS[n.color]?.card ?? NOTE_COLORS.yellow.card} ${p.canManage ? "hover:brightness-95" : "cursor-default"}`}>
                    {p.showCompany && n.company_id && <CompanyTag companies={p.companies} companyId={n.company_id} className="mr-1 align-middle" />}
                    <Icon name="notebook" size={11} className="inline -mt-0.5 mr-1" />{n.body}
                  </button>
                ))}

                {cards.map((c) =>
                  c.kind === "single" ? (
                    <Card key={c.key} ev={c.ev}
                          companies={p.showCompany ? p.companies : null}
                          dragging={!!p.dragIds?.includes(c.ev.id)}
                          checked={p.selected.has(c.ev.id)}
                          movedFrom={p.pending[c.ev.id] ? p.originalDate(c.ev.id) : null}
                          onDragStart={p.onDragStart} onDragEnd={p.onDragEnd}
                          onToggleSelect={p.onToggleSelect} onOpenDetail={p.onOpenDetail} />
                  ) : (
                    <GroupCard key={c.key} card={c} open={p.openGroups.has(c.key)}
                               companies={p.showCompany ? p.companies : null}
                               dragging={!!p.dragIds?.some((id) => c.events.some((e) => e.id === id))}
                               selected={p.selected} pending={p.pending} originalDate={p.originalDate}
                               onToggle={() => p.onToggleGroup(c.key)}
                               onDragStart={p.onDragStart} onDragEnd={p.onDragEnd}
                               onToggleSelect={p.onToggleSelect} onOpenDetail={p.onOpenDetail} />
                  ),
                )}

                {!busy && <span className="mx-auto mt-1 w-1.5 h-1.5 rounded-full bg-slate-300" />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

