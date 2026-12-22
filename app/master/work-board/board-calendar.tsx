"use client";

/**
 * BoardCalendar — มุมมองปฏิทินของบอร์ดจ่ายงาน (2 ปฏิทินในตัวเดียว)
 *
 *  1) 📦 นัดส่งลูกค้า  = วันกำหนดส่งของ "ใบสั่งผลิต" (manufacturing_orders.due_date)
 *     + งวดส่ง (mo_delivery_plan) ถ้าใบไหนแบ่งส่งหลายวัน จะโชว์ทีละงวด
 *  2) 🪑 นัดส่งงาน (ภายใน) = วันกำหนดเสร็จของ "ใบจ่ายงาน" ที่จ่ายให้โต๊ะ/ช่าง (mo_work_orders.due_date)
 *     + ใบสั่งผลิตที่ยังไม่ได้จ่ายงาน ใช้ manufacturing_orders.internal_due_date (ตั้งวันล่วงหน้าได้)
 *
 * ทำอะไรได้:
 *  - ดูเป็นเดือน · เลื่อนเดือน · กดวันนี้ · นับงาน/ชิ้นต่อวัน
 *  - งานที่ "ยังไม่กำหนดวัน" อยู่แถบบนสุด → ลากไปวางบนวัน = ตั้งวันให้เลย
 *  - ลากการ์ดในปฏิทินไปวางวันอื่น = เลื่อนวัน · ลากกลับแถบบน = ล้างวัน
 *  - กดการ์ด = เปิดรายละเอียดงาน (ป๊อปเดียวกับบอร์ด)
 *  - กดช่องวัน (เลขวัน หรือที่ว่างในช่อง) = ป๊อปรายการของวันนั้น (DayItemsModal · 2026-12-22 · มีทุกหน้าที่ใช้ปฏิทินนี้)
 *
 * ของกลาง: apiFetch · useToast · HoverImage · /api/mo/set-due-date (ใบสั่งผลิต) · /api/mo/work-orders/<id> (ใบจ่ายงาน)
 *
 * ฝังในแท็บของโหมดตาราง (ดูเฉพาะงานของแท็บนั้น): lockMode = ล็อกปฏิทินเดียว · woDate = วันที่ใช้วางใบจ่ายงาน
 *   ("due" กำหนดเสร็จ ลากตั้งวันได้ · "dispatch" วันที่จ่าย / "received" วันที่ช่างส่ง = ดูอย่างเดียว) · hideSearch = ใช้ช่องค้นของบอร์ดแทน
 *
 * ฝังในหน้าแผนก (โกดัง QC · 2026-12-19): canEdit={false} = ดูอย่างเดียว · highlightMoNos = ใบที่อยู่แผนกนั้นแล้ว (กรอบเขียวน้ำทะเล + ป้าย)
 *   lateBanner = แถบแดงบนสุด "เลยนัด n ใบ" + รายชื่อ 3 ใบแรก (กดชื่อ = เปิดรายละเอียด)
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { HoverImage } from "@/components/hover-image";
import { deptColor } from "@/lib/dept-color";
import { CalendarOverview, ZoomLevelSwitch, overviewTitle, useCalendarZoom, useZoomMemory, type CalZoomLevel, type CalZoomTarget } from "@/components/calendar-zoom";

import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import type { DayItem } from "./day-items-modal";

const DayItemsModal = dynamic(() => import("./day-items-modal").then((m) => m.DayItemsModal), { ssr: false });

type CalMO = {
  id: string; mo_no: string; product_sku: string | null; product_name: string | null;
  qty: number; remaining: number; due_date: string | null; internal_due_date?: string | null; image_url: string | null;
  brand?: string | null; brand_oem?: boolean; ready?: boolean;
};
// 1 แถว = ส่งกี่ชิ้น วันไหน (ใบเดียวมีได้หลายงวด)
type CalPlan = { id: string; mo_id: string; mo_no: string; due_date: string; qty: number; note?: string | null;
  shipped?: boolean; shipped_at?: string | null; dn_number?: string | null; delivery_note_id?: string | null };
type CalWO = {
  id: string; mo_no: string; product_sku: string | null; product_name: string | null;
  qty: number; due_date?: string | null; department_name?: string | null; assignee_name: string | null;
  image_url?: string | null; status: string; brand?: string | null; brand_oem?: boolean;
  dispatch_date?: string | null;
};

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const TH_DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const EN_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const BOARD_ZOOM_LEVELS: readonly CalZoomLevel[] = ["day", "week", "month", "quarter", "year"];

export function BoardCalendar({ pending, extraMos = [], plans = [], workOrders, departments = [], canEdit: canEditProp, moGroups, groupOf, onOpenMO, onOpenWO, onReload, lockMode, woDate = "due", hideSearch = false, slimHead = false, slimTitle, slimRight, initialGroup, highlightMoNos, highlightLabel, lateBanner = false, dimPast = false, greyShipped = false, zoom: zoomOn = true, zoomKey = "board" }: {
  pending: CalMO[];
  extraMos?: CalMO[];          // ใบที่จ่ายงานครบแล้ว — ยังต้องส่งลูกค้า จึงต้องอยู่ในปฏิทินนัดส่งลูกค้า
  plans?: CalPlan[];           // งวดส่ง (แบ่งส่งหลายวัน)
  workOrders: CalWO[];
  departments?: { id: string; name: string }[];   // รายชื่อโต๊ะทั้งหมด (ใช้ทำ dropdown + สีประจำโต๊ะ)
  canEdit: boolean;
  moGroups: { name: string; mo_nos: string[] }[];
  groupOf: (moNo: string) => string | null;
  onOpenMO: (moId: string) => void;
  onOpenWO: (woId: string) => void;
  onReload: () => void | Promise<void>;
  /** ล็อกให้เหลือปฏิทินเดียว (ซ่อนปุ่มสลับ) */
  lockMode?: "customer" | "internal";
  /** วันที่ใช้วางใบจ่ายงาน — ไม่ใช่ "due" = ดูอย่างเดียว (ลากเปลี่ยนวันไม่ได้) */
  woDate?: "due" | "dispatch" | "received";
  /** ซ่อนช่องค้นหาของปฏิทิน (หน้าที่ฝังมีช่องค้นของตัวเองแล้ว) */
  hideSearch?: boolean;
  /** กรองกลุ่มนี้ไว้ตั้งแต่เปิด (ชื่อกลุ่ม · มาจากลิงก์ ?group=) */
  initialGroup?: string;
  /** ใบสั่งผลิตที่อยู่แผนกนี้แล้ว (เช่น ของอยู่โกดัง QC) → กรอบเขียวน้ำทะเล + ป้าย highlightLabel */
  highlightMoNos?: Set<string>;
  /** ระบายเทาวันที่ผ่านมาแล้ว (โกดัง QC ขอ 2026-12-19) */
  dimPast?: boolean;
  /** ใบที่ส่งลูกค้าแล้วเป็นสีเทา (แทนสีเขียว · โกดัง QC ขอ 2026-12-19) */
  greyShipped?: boolean;
  /** ซูมปฏิทิน (ของกลาง calendar-zoom): Ctrl+ลูกกลิ้ง / สองนิ้ว / ปุ่ม เดือน ↔ 3 เดือน ↔ ปี · false = ปิด */
  zoom?: boolean;
  /** ชื่อจำระดับซูมต่อหน้า (หลายปฏิทินในหน้าเดียวตั้งไม่ซ้ำ) */
  zoomKey?: string;
  highlightLabel?: string;
  /** แถบแดงบนสุด: เลยนัดกี่ใบ + 3 ใบแรก */
  lateBanner?: boolean;
  /** หัวบาง (หน้าแผนก QC เลือกแบบ B · 2026-12-20): ทุกอย่างแถวเดียว · ซูม = เมนูเล็ก · ตัวกรองอยู่ในปุ่ม · เลยนัด = ชิปแดงกดดูรายชื่อ · สรุปเป็นบรรทัดเล็กท้ายปฏิทิน (กดไฮไลต์วัน) */
  slimHead?: boolean;
  /** หัวข้อซ้ายสุดของแถวหัวบาง */
  slimTitle?: ReactNode;
  /** ปุ่มขวาสุดของแถวหัวบาง (เช่น ย่อ) */
  slimRight?: ReactNode;
}) {
  const t = useT();
  const toast = useToast();
  const canEdit = canEditProp && woDate === "due";
  const [modeState, setMode] = useState<"customer" | "internal">(lockMode ?? "customer");
  const mode = lockMode ?? modeState;
  const [cursor, setCursor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ kind: "mo" | "wo" | "plan"; field: "due" | "internal"; id: string; label: string } | null>(null);
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState(initialGroup || "__all__");
  const [brandFilter, setBrandFilter] = useState("__all__");
  const [deskFilter, setDeskFilter] = useState("__all__");   // กรองตามโต๊ะ/แผนก
  // นัดส่งลูกค้า: ปกติโชว์เฉพาะ "งานลูกค้า (OEM)" — ของแบรนด์เราเองไม่ใช่นัดส่งลูกค้า
  // แต่บางทีก็ต้องส่งของแบรนด์เราไปขาย offline → กดสวิตช์นี้เพื่อโชว์เพิ่ม
  const [showOwn, setShowOwn] = useState(false);

  const today = ymd(new Date());
  // ซูมปฏิทิน (ของกลาง components/calendar-zoom · 2026-12-19): เดือน ↔ 3 เดือน ↔ ปี
  const [zl, setZl] = useZoomMemory(`board-cal:${zoomKey}`, "month", zoomOn);
  const level: CalZoomLevel = zoomOn ? zl : "month";
  const overview = level === "quarter" || level === "year" ? level : null;
  // วันที่โฟกัส (ซูมเข้า = สัปดาห์ของวันที่ชี้ → วันนั้นวันเดียว · เจ้าของขอ 2026-12-19)
  const [focus, setFocus] = useState<string>(() => ymd(new Date()));
  const goFocus = (k: string) => { setFocus(k); setCursor(new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1)); };
  const goZoom = (next: CalZoomLevel, target: CalZoomTarget) => {
    if (target.day) goFocus(target.day);
    else if (target.month) {
      setCursor(new Date(Number(target.month.slice(0, 4)), Number(target.month.slice(5, 7)) - 1, 1));
      if ((next === "week" || next === "day") && focus.slice(0, 7) !== target.month) setFocus(`${target.month}-01`);
    }
    setZl(next);
  };
  const stepFocus = (n: number) => { const d = new Date(`${focus}T00:00:00`); d.setDate(d.getDate() + n); goFocus(ymd(d)); };
  const zoomer = useCalendarZoom({ level: zoomOn ? level : null, onZoom: goZoom, levels: BOARD_ZOOM_LEVELS });

  // ── รายการที่จะวางบนปฏิทิน (ตามโหมด) ──
  // field = วันที่กำลังแก้ ("due" = นัดส่งลูกค้า · "internal" = ส่งงานภายใน) · desk = โต๊ะ/แผนกที่งานอยู่
  type Item = { key: string; kind: "mo" | "wo" | "plan"; field: "due" | "internal"; id: string; moId?: string; moNo: string; date: string | null; sku: string | null; name: string | null; qty: number; img: string | null; sub: string; brand: string | null; oem: boolean; desk: string | null; lot?: string; shipped?: boolean; dn?: string | null };

  // ใบสั่งผลิตใบไหนอยู่โต๊ะไหนบ้าง (จากใบจ่ายงานที่ยังไม่ยกเลิก) — ใช้กรองโต๊ะในโหมดนัดส่งลูกค้า
  const desksByMo = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const w of workOrders) {
      if (w.status === "cancelled" || !w.department_name) continue;
      const arr = m.get(w.mo_no) ?? []; if (!arr.includes(w.department_name)) arr.push(w.department_name);
      m.set(w.mo_no, arr);
    }
    return m;
  }, [workOrders]);
  const dispatchedMoNos = useMemo(() => new Set(workOrders.filter((w) => w.status !== "cancelled").map((w) => w.mo_no)), [workOrders]);

  const allItems: Item[] = useMemo(() => {
    if (mode === "customer") {
      // นัดส่งลูกค้า = ทุกใบที่ยังไม่ปิด (รวมใบที่จ่ายงานครบแล้ว — ของยังไม่ถึงมือลูกค้า)
      // ใบที่ "แบ่งงวดส่ง" ไว้ → 1 การ์ด = 1 งวด · ที่เหลือยังไม่แบ่งค่อยโชว์เป็นการ์ดใบรวม
      const out: Item[] = [];
      for (const m of [...pending, ...extraMos]) {
        const desk = (desksByMo.get(m.mo_no) ?? [])[0] ?? null;
        const base = { sku: m.product_sku, name: m.product_name, img: m.image_url, brand: m.brand ?? null, oem: !!m.brand_oem, desk, moNo: m.mo_no, moId: m.id };
        const rows = plans.filter((p) => p.mo_id === m.id);
        rows.forEach((p, i) => out.push({
          ...base, key: `plan:${p.id}`, kind: "plan" as const, field: "due" as const, id: p.id, date: p.due_date,
          qty: Number(p.qty) || 0, lot: t(`งวด ${i + 1}/${rows.length}`, `Lot ${i + 1}/${rows.length}`), shipped: !!p.shipped, dn: p.dn_number ?? null,
          sub: `${t("งวด", "Lot")} ${i + 1}/${rows.length} · ${m.mo_no}${p.shipped ? t(" · ส่งแล้ว ✓", " · Shipped ✓") : ""}${p.note ? ` · ${p.note}` : ""}`,
        }));
        const planned = rows.reduce((n, p) => n + (Number(p.qty) || 0), 0);
        const left = Math.round(((m.qty || 0) - planned) * 100) / 100;
        if (left > 0.0001 || rows.length === 0) out.push({
          ...base, key: `mo:${m.id}`, kind: "mo" as const, field: "due" as const, id: m.id, date: m.due_date,
          qty: rows.length ? left : m.qty,
          sub: `${rows.length ? t("ยังไม่แบ่งงวด · ", "Not split yet · ") : ""}${m.mo_no}${m.brand ? ` · ${m.brand}` : ""}`,
        });
      }
      return out;
    }
    // ภายใน = ใบจ่ายงานที่ยังทำอยู่ + ใบสั่งผลิตที่ยังไม่ได้จ่ายงานเลย (ตั้งวันภายในล่วงหน้าได้)
    const woItems = workOrders.filter((w) => w.status !== "done").map((w) => ({
      key: `wo:${w.id}`, kind: "wo" as const, field: "internal" as const, id: w.id, moNo: w.mo_no,
      date: (woDate === "dispatch" ? w.dispatch_date : w.due_date)?.slice(0, 10) ?? null, sku: w.product_sku, name: w.product_name,
      qty: w.qty, img: w.image_url ?? null, sub: `${w.department_name ?? "—"}${w.assignee_name ? ` · ${w.assignee_name}` : ""}`, brand: w.brand ?? null, oem: !!w.brand_oem,
      desk: w.department_name ?? null,
    }));
    const moItems = pending.filter((m) => !dispatchedMoNos.has(m.mo_no)).map((m) => ({
      key: `moi:${m.id}`, kind: "mo" as const, field: "internal" as const, id: m.id, moNo: m.mo_no, date: m.internal_due_date ?? null, sku: m.product_sku, name: m.product_name,
      qty: m.remaining, img: m.image_url, sub: `${t("ยังไม่จ่ายงาน", "Not dispatched")} · ${m.mo_no}`, brand: m.brand ?? null, oem: !!m.brand_oem,
      desk: null,
    }));
    return [...woItems, ...moItems];
  }, [mode, pending, extraMos, plans, workOrders, desksByMo, dispatchedMoNos, woDate, t]);

  const brandOptions = useMemo(() => [...new Set(allItems.map((i) => i.brand).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, "th")), [allItems]);
  const deskOptions = useMemo(() => {
    const fromItems = allItems.map((i) => i.desk).filter(Boolean) as string[];
    const fromDepts = departments.map((d) => d.name);
    return [...new Set([...fromDepts, ...fromItems])].sort((a, b) => a.localeCompare(b, "th"));
  }, [allItems, departments]);
  const ownCount = useMemo(() => (mode === "customer" ? allItems.filter((i) => !i.oem).length : 0), [allItems, mode]);
  // แถบสีประจำโต๊ะ (กดเพื่อกรองได้) — นับจำนวนงานของแต่ละโต๊ะ
  const deskLegend = useMemo(() => {
    const n = new Map<string, number>();
    for (const i of allItems) {
      const desks = mode === "customer" ? (desksByMo.get(i.moNo) ?? []) : (i.desk ? [i.desk] : []);
      for (const d of desks) n.set(d, (n.get(d) ?? 0) + 1);
    }
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [allItems, mode, desksByMo]);

  const items: Item[] = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((i) => {
      // นัดส่งลูกค้า = เฉพาะงาน OEM (รับจ้างผลิต) เว้นแต่กดโชว์แบรนด์เราเอง
      if (mode === "customer" && !showOwn && !i.oem) return false;
      if (groupFilter !== "__all__") {
        const g = groupOf(i.moNo);
        if (groupFilter === "__none__" ? g !== null : g !== groupFilter) return false;
      }
      if (brandFilter !== "__all__") {
        if (brandFilter === "__none__" ? !!i.brand : i.brand !== brandFilter) return false;
      }
      if (deskFilter !== "__all__") {
        // โหมดลูกค้า: 1 ใบอาจอยู่หลายโต๊ะ → เทียบทั้งชุด · โหมดภายใน: เทียบโต๊ะของใบจ่ายงานนั้น
        const desks = mode === "customer" ? (desksByMo.get(i.moNo) ?? []) : (i.desk ? [i.desk] : []);
        if (deskFilter === "__none__" ? desks.length > 0 : !desks.includes(deskFilter)) return false;
      }
      if (q && !`${i.sku ?? ""} ${i.name ?? ""} ${i.moNo} ${i.sub}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allItems, mode, showOwn, groupFilter, brandFilter, deskFilter, desksByMo, groupOf, search]);

  /**
   * สรุปยอดต้องส่ง — นับเฉพาะที่ "ยังไม่ส่ง" (งวดที่ติ๊กส่งแล้วไม่นับ)
   * เลยกำหนด / วันนี้ / ใน 7 วัน / เดือนนี้ — รวมทุกลูกค้า
   */
  const summary = useMemo(() => {
    const wk = new Date(`${today}T00:00:00Z`); wk.setUTCDate(wk.getUTCDate() + 7);
    const in7 = wk.toISOString().slice(0, 10);
    const monthEnd = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-31`;
    const monthStart = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-01`;
    const box = () => ({ n: 0, qty: 0 });
    const out = { late: box(), today: box(), week: box(), month: box() };
    for (const i of items) {
      if (i.shipped || !i.date) continue;
      const d = i.date.slice(0, 10);
      const add = (b: { n: number; qty: number }) => { b.n += 1; b.qty += i.qty || 0; };
      if (d < today) add(out.late);
      else if (d === today) add(out.today);
      if (d >= today && d <= in7) add(out.week);
      if (d >= monthStart && d <= monthEnd) add(out.month);
    }
    return out;
  }, [items, today, cursor]);

  const byDate = useMemo(() => {
    const m = new Map<string, Item[]>();
    for (const it of items) { if (!it.date) continue; const k = it.date.slice(0, 10); (m.get(k) ?? m.set(k, []).get(k)!).push(it); }
    return m;
  }, [items]);
  const noDate = useMemo(() => items.filter((i) => !i.date && !(greyShipped && i.shipped)), [items, greyShipped]);
  // เลยนัด (ยังไม่ส่ง) เก่าสุดก่อน — แถบแดงของหน้าแผนก
  const late = useMemo(() => (lateBanner || slimHead ? items.filter((i) => !i.shipped && i.date && i.date.slice(0, 10) < today).sort((a, b) => String(a.date).localeCompare(String(b.date))) : []), [items, today, lateBanner, slimHead]);
  // หัวบาง: ป๊อปเลยนัด / ตัวกรอง + ชิปสรุปที่กดแล้วไฮไลต์วัน
  const [lateOpen, setLateOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [bucket, setBucket] = useState<"late" | "today" | "week" | "month" | null>(null);
  const lateRef = useRef<HTMLSpanElement>(null);
  const filterRef = useRef<HTMLSpanElement>(null);
  const inBucket = useMemo(() => {
    const wk = new Date(`${today}T00:00:00Z`); wk.setUTCDate(wk.getUTCDate() + 7);
    const in7 = wk.toISOString().slice(0, 10);
    const mk = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`;
    return (k: string) => bucket === "late" ? k < today : bucket === "today" ? k === today : bucket === "week" ? k >= today && k <= in7 : bucket === "month" ? k.slice(0, 7) === mk : false;
  }, [bucket, today, cursor]);
  const daysLate = (d: string | null) => (d ? Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${d.slice(0, 10)}T00:00:00Z`)) / 86400000)) : 0);

  // ── ป๊อปรายการของวันที่กด ──
  const [openDay, setOpenDay] = useState<string | null>(null);
  const dayItems: DayItem[] = useMemo(() => (openDay ? byDate.get(openDay) ?? [] : []).map((i) => ({
    key: i.key, sku: i.sku, name: i.name, moNo: i.moNo, sub: i.sub, qty: i.qty, img: i.img, desk: i.desk, lot: i.lot,
    state: i.shipped ? "shipped" : highlightMoNos?.has(i.moNo) ? "here" : "todo",
  })), [openDay, byDate, highlightMoNos]);
  const dayHidden = useMemo(() => (openDay ? allItems.filter((i) => i.date?.slice(0, 10) === openDay).length - dayItems.length : 0), [openDay, allItems, dayItems]);
  const dayTitle = (k: string) => {
    const d = new Date(`${k}T00:00:00`).toLocaleDateString(t("th-TH", "en-GB"), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return mode === "customer" ? t(`ต้องส่ง ${d}`, `To deliver ${d}`)
      : woDate === "dispatch" ? t(`จ่ายงาน ${d}`, `Dispatched ${d}`)
      : woDate === "received" ? t(`ช่างส่งงาน ${d}`, `Received ${d}`)
      : t(`งานครบกำหนด ${d}`, `Work due ${d}`);
  };

  // ── ตารางเดือน (เริ่มวันอาทิตย์) ──
  const cells = useMemo(() => {
    if (level === "day") return [new Date(`${focus}T00:00:00`)];
    if (level === "week") { const f = new Date(`${focus}T00:00:00`); const st = new Date(f); st.setDate(f.getDate() - f.getDay()); return Array.from({ length: 7 }, (_, i) => { const d = new Date(st); d.setDate(st.getDate() + i); return d; }); }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = new Date(first); start.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; });
  }, [cursor, level, focus]);

  const monthLabel = cursor.toLocaleDateString(t("th-TH", "en-GB"), { month: "long", year: "numeric" });
  const inMonth = (d: Date) => level === "day" || level === "week" || d.getMonth() === cursor.getMonth();
  const loc = t("th-TH", "en-GB");
  const navLabel = level === "day" ? new Date(`${focus}T00:00:00`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : level === "week" && cells.length === 7 ? `${cells[0].toLocaleDateString(loc, { day: "numeric", month: "short" })} – ${cells[6].toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric" })}`
    : null;

  // ── ตั้ง/ล้างวัน ──
  const setDate = async (it: { kind: "mo" | "wo" | "plan"; field: "due" | "internal"; id: string; label: string }, date: string | null) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      // งวดส่งต้องมีวันเสมอ → ลากออกนอกปฏิทิน = ยกเลิกงวดนั้น (จำนวนกลับไปเป็น "ยังไม่แบ่งงวด")
      if (it.kind === "plan") {
        const r = date
          ? await apiFetch("/api/mo/delivery-plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: it.id, due_date: date }) })
          : await apiFetch(`/api/mo/delivery-plan?id=${encodeURIComponent(it.id)}`, { method: "DELETE" });
        const jr = await r.json(); if (jr.error) throw new Error(jr.error);
        toast.success(date ? t(`เลื่อนงวดส่ง ${it.label} แล้ว`, `Moved delivery lot ${it.label}`) : t(`ยกเลิกงวดส่ง ${it.label} แล้ว`, `Cancelled delivery lot ${it.label}`));
        await onReload();
        return;
      }
      const res = it.kind === "mo"
        ? await apiFetch("/api/mo/set-due-date", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(it.field === "internal" ? { id: it.id, internal_due_date: date } : { id: it.id, due_date: date }) })
        : await apiFetch(`/api/mo/work-orders/${encodeURIComponent(it.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ due_date: date }) });
      const j = await res.json(); if (j.error) throw new Error(j.error);
      toast.success(date ? t(`ตั้งวัน ${it.label} → ${new Date(date + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`, `Set ${it.label} → ${new Date(date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`) : t(`ล้างวันของ ${it.label} แล้ว`, `Cleared the date of ${it.label}`));
      await onReload();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ตั้งวันไม่สำเร็จ", "Couldn't set the date")); }
    finally { setBusy(false); setDrag(null); }
  };

  const openItem = (it: Item) => (it.kind === "wo" ? onOpenWO(it.id) : onOpenMO(it.kind === "plan" ? (it.moId ?? it.id) : it.id));
  const chip = (it: Item, compact = false) => {
    const dc = deptColor(it.desk);
    const hl = !!highlightMoNos?.has(it.moNo);
    return (
    <div key={it.key}
      draggable={canEdit}
      onDragStart={() => setDrag({ kind: it.kind, field: it.field, id: it.id, label: it.sku ?? it.sub })}
      onDragEnd={() => setDrag(null)}
      onClick={(e) => { e.stopPropagation(); openItem(it); }}
      title={`${it.sku ?? ""} ${it.name ?? ""}\n${it.sub}\n${fmt(it.qty)} ${t("ชิ้น", "pcs")}${hl && highlightLabel ? `\n${highlightLabel}` : ""}${canEdit ? `\n${t("(ลากไปวางวันอื่นเพื่อเลื่อนวัน)", "(drag to another day to move it)")}` : ""}`}
      style={it.desk ? { borderLeftWidth: 3, borderLeftColor: dc.dot } : undefined}
      className={`group flex items-center gap-1 rounded-md border px-1 py-0.5 cursor-pointer ${it.shipped ? (greyShipped ? "border-slate-200 bg-slate-100 opacity-60 hover:opacity-100" : "border-emerald-300 bg-emerald-50 hover:bg-emerald-100") : hl ? "border-teal-400 bg-teal-50 ring-1 ring-teal-300 hover:bg-teal-100" : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50"} ${canEdit ? "active:cursor-grabbing" : ""}`}>
      <HoverImage url={it.img} size={compact ? 16 : 20} previewSize={220} />
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold text-slate-700 truncate leading-tight">
          {it.lot && <span className={`mr-1 px-1 rounded text-[9px] align-middle ${it.shipped ? (greyShipped ? "bg-slate-200 text-slate-600" : "bg-emerald-200 text-emerald-800") : "bg-indigo-100 text-indigo-700"}`}>{it.shipped ? "✓ " : ""}{it.lot}</span>}
          {hl && highlightLabel && <span className="mr-1 px-1 rounded text-[9px] align-middle bg-teal-100 text-teal-800">{highlightLabel}</span>}
          {it.sku ?? "—"}
        </span>
        {!compact && <span className="block text-[9px] text-slate-400 truncate leading-tight">{it.sub}</span>}
      </span>
      <span className="shrink-0 text-[9px] text-indigo-700 font-semibold">{fmt(it.qty)}</span>
    </div>
    );
  };

  // หัวบาง: แถวตัวกรองเดิมย้ายเข้าไปอยู่ในป๊อปของปุ่ม "ตัวกรอง" (ของกลาง FloatingDropdown)
  const wrapFilters = (row: ReactNode) => (!slimHead ? row : (
    <FloatingDropdown anchorRef={filterRef} open={filterOpen} onClose={() => setFilterOpen(false)} minWidth={240}>
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-lg">{row}</div>
    </FloatingDropdown>
  ));
  return (
    <div className="space-y-2">
      {slimHead && (() => {
        const step = (dir: 1 | -1) => (level === "day" || level === "week" ? stepFocus(dir * (level === "day" ? 1 : 7)) : setCursor((c) => new Date(c.getFullYear(), c.getMonth() + dir * (overview === "year" ? 12 : overview ? 3 : 1), 1)));
        const nFilters = [groupFilter !== "__all__", brandFilter !== "__all__", deskFilter !== "__all__", mode === "customer" && showOwn].filter(Boolean).length;
        const navBtn = "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {slimTitle}
            {!lockMode && <div className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs">
              <button type="button" onClick={() => setMode("customer")} aria-pressed={mode === "customer"} title={t("นัดส่งลูกค้า", "Customer delivery")} className={`h-8 px-2.5 font-medium ${mode === "customer" ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="📦" /> {t("ลูกค้า", "Customer")}</button>
              <button type="button" onClick={() => setMode("internal")} aria-pressed={mode === "internal"} title={t("นัดส่งงาน (ช่าง)", "Internal due (craftsmen)")} className={`h-8 border-l border-slate-200 px-2.5 font-medium ${mode === "internal" ? "bg-violet-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="🪑" /> {t("ช่าง", "Craftsmen")}</button>
            </div>}
            <span className="inline-flex items-center gap-1">
              <button type="button" onClick={() => step(-1)} aria-label={t("ก่อนหน้า", "Previous")} className={navBtn}><Icon name="chevron-left" size={15} /></button>
              <span className="min-w-[96px] text-center text-sm font-semibold text-slate-700">{overview ? overviewTitle(overview, cursor, t("th-TH", "en-US"), t) : navLabel ?? monthLabel}</span>
              <button type="button" onClick={() => step(1)} aria-label={t("ถัดไป", "Next")} className={navBtn}><Icon name="chevron-right" size={15} /></button>
              <button type="button" onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setFocus(ymd(d)); }} className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50">{t("วันนี้", "Today")}</button>
            </span>
            {zoomOn && <ZoomLevelSwitch variant="menu" level={level} onChange={(l) => goZoom(l, {})} levels={BOARD_ZOOM_LEVELS} />}
            <span className="flex-1" />
            {late.length > 0 && <span ref={lateRef} className="inline-flex">
              <button type="button" onClick={() => { const v = !lateOpen; setLateOpen(v); setBucket(v ? "late" : null); }} aria-expanded={lateOpen} title={t("ใบที่เลยนัดแล้วยังไม่ส่ง — กดดูรายชื่อ", "Overdue, not sent — click for the list")}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-rose-100 px-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-200"><Icon value="⏰" /> {t(`เลยนัด ${late.length}`, `${late.length} late`)}</button>
            </span>}
            <FloatingDropdown anchorRef={lateRef} open={lateOpen} onClose={() => { setLateOpen(false); setBucket((b) => (b === "late" ? null : b)); }} minWidth={260} maxWidth={360}>
              <div className="overflow-y-auto rounded-xl border border-rose-200 bg-white py-1 shadow-lg" style={{ maxHeight: "min(60vh, var(--fd-max-h, 60vh))" }}>
                <div className="px-3 py-1 text-[11px] font-semibold text-rose-700">{t(`เลยนัด ${late.length} ใบ · เก่าสุดก่อน`, `${late.length} overdue · oldest first`)}</div>
                {late.slice(0, 60).map((it) => (
                  <button key={it.key} type="button" onClick={() => { setLateOpen(false); setBucket(null); if (it.kind === "wo") onOpenWO(it.id); else onOpenMO(it.kind === "plan" ? (it.moId ?? it.id) : it.id); }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-rose-50">
                    <HoverImage url={it.img} size={20} previewSize={200} />
                    <span className="min-w-0 flex-1 truncate"><b className="text-slate-800">{it.sku ?? it.moNo}</b> <span className="text-slate-500">{it.sub}</span></span>
                    <span className="shrink-0 text-rose-600">{t(`เลย ${daysLate(it.date)} วัน`, `${daysLate(it.date)}d late`)}</span>
                  </button>
                ))}
                {late.length > 60 && <div className="px-3 py-1 text-[11px] text-slate-400">{t(`…และอีก ${late.length - 60} ใบ`, `…and ${late.length - 60} more`)}</div>}
              </div>
            </FloatingDropdown>
            <span ref={filterRef} className="inline-flex">
              <button type="button" onClick={() => setFilterOpen((v) => !v)} aria-expanded={filterOpen}
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium ${nFilters ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                <Icon name="filter" size={14} /> {t("ตัวกรอง", "Filters")}{nFilters ? ` (${nFilters})` : ""}
              </button>
            </span>
            {slimRight}
          </div>
        );
      })()}
      {/* แถบเครื่องมือ */}
      {!slimHead && <div className="flex flex-wrap items-center gap-2">
        {!lockMode && <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-sm">
          <button onClick={() => setMode("customer")} className={`h-9 px-3 font-medium ${mode === "customer" ? "bg-indigo-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="📦" /> {t("นัดส่งลูกค้า", "Customer delivery")}</button>
          <button onClick={() => setMode("internal")} className={`h-9 px-3 font-medium border-l border-slate-200 ${mode === "internal" ? "bg-violet-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}><Icon value="🪑" /> {t("นัดส่งงาน (ภายใน)", "Internal due (craftsmen)")}</button>
        </div>}
        <div className="inline-flex max-w-full flex-wrap items-center gap-1">
          <button onClick={() => (level === "day" || level === "week" ? stepFocus(level === "day" ? -1 : -7) : setCursor((c) => new Date(c.getFullYear(), c.getMonth() - (overview === "year" ? 12 : overview ? 3 : 1), 1)))} className="h-9 w-9 border border-slate-200 rounded-lg bg-white text-slate-600 hover:bg-slate-50">‹</button>
          <span className="min-w-[150px] text-center text-sm font-semibold text-slate-700">{overview ? overviewTitle(overview, cursor, t("th-TH", "en-US"), t) : navLabel ?? monthLabel}</span>
          <button onClick={() => (level === "day" || level === "week" ? stepFocus(level === "day" ? 1 : 7) : setCursor((c) => new Date(c.getFullYear(), c.getMonth() + (overview === "year" ? 12 : overview ? 3 : 1), 1)))} className="h-9 w-9 border border-slate-200 rounded-lg bg-white text-slate-600 hover:bg-slate-50">›</button>
          <button onClick={() => { const d = new Date(); setCursor(new Date(d.getFullYear(), d.getMonth(), 1)); setFocus(ymd(d)); }} className="h-9 px-3 text-sm border border-slate-200 rounded-lg bg-white text-slate-600 hover:bg-slate-50">{t("วันนี้", "Today")}</button>
          {zoomOn && <ZoomLevelSwitch level={level} onChange={(l) => goZoom(l, {})} levels={BOARD_ZOOM_LEVELS} />}
          {zoomOn && level !== "month" && <button type="button" onClick={() => setZl("month")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-100"><Icon value="📅" />{t("กลับไปเต็มเดือน", "Back to full month")}</button>}
        </div>
        <span className="text-[11px] text-slate-500">
          {mode === "customer" ? t("วันกำหนดส่งของใบสั่งผลิต (ส่งลูกค้า)", "Manufacturing order due date (to customer)") : woDate === "dispatch" ? t("วันที่จ่ายงานให้โต๊ะ/ช่าง (ดูอย่างเดียว)", "Dispatch date to desks/craftsmen (view only)") : woDate === "received" ? t("วันที่ช่างส่งงานคืน (ดูอย่างเดียว)", "Date craftsmen returned work (view only)") : t("วันที่ช่าง/โต๊ะต้องทำเสร็จ (รวมใบที่ยังไม่จ่ายงาน)", "Date craftsmen/desks must finish (incl. not yet dispatched)")}
          {" · "}{t("มีวันแล้ว", "Dated")} {items.length - noDate.length} · {t("ยังไม่กำหนด", "No date")} {noDate.length}
        </span>
      </div>}

      {/* ค้นหา + กรอง — หัวบาง: อยู่ในป๊อปของปุ่ม "ตัวกรอง" */}
      {wrapFilters(<div className={slimHead ? "flex flex-col items-stretch gap-2" : "flex flex-wrap items-center gap-2"}>
        {!hideSearch && <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("ค้นหา รหัส / ชื่อ / เลขใบ / โต๊ะ-ช่าง…", "Search code / name / doc no. / desk…")}
          className="h-8 px-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-400 min-w-[220px] flex-1 max-w-sm" />}
        {moGroups.length > 0 && (
          <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} title={t("กรองตามกลุ่มงาน", "Filter by job group")}
            className="h-8 px-2 text-[12px] border border-slate-200 rounded-lg bg-white text-slate-600">
            <option value="__all__">{t("ทุกกลุ่ม", "All groups")}</option>
            {moGroups.map((g) => <option key={g.name} value={g.name}>{g.name}</option>)}
            <option value="__none__">— {t("ยังไม่จับกลุ่ม", "Not grouped")} —</option>
          </select>
        )}
        {brandOptions.length > 0 && (
          <select value={brandFilter} onChange={(e) => setBrandFilter(e.target.value)} title={t("กรองตามแบรนด์", "Filter by brand")}
            className="h-8 px-2 text-[12px] border border-slate-200 rounded-lg bg-white text-slate-600">
            <option value="__all__">{t("ทุกแบรนด์", "All brands")}</option>
            {brandOptions.map((b) => <option key={b} value={b}>{b}</option>)}
            <option value="__none__">— {t("ไม่ระบุแบรนด์", "No brand")} —</option>
          </select>
        )}
        {deskOptions.length > 0 && (
          // กรองตามโต๊ะ — แต่ละโต๊ะมีสีประจำ (สีเดียวกับแถบซ้ายของการ์ด) จะได้กวาดตาหาได้เร็ว
          <span className="inline-flex items-center gap-1.5 h-8 pl-2 pr-1 rounded-lg border bg-white"
            style={{ borderColor: deskFilter !== "__all__" && deskFilter !== "__none__" ? deptColor(deskFilter).dot : "#e2e8f0" }}>
            <i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: deskFilter === "__all__" || deskFilter === "__none__" ? "#cbd5e1" : deptColor(deskFilter).dot }} />
            <select value={deskFilter} onChange={(e) => setDeskFilter(e.target.value)} title={t("กรองตามโต๊ะ/แผนก", "Filter by desk/department")}
              className="h-7 pr-1 text-[12px] bg-transparent text-slate-600 focus:outline-none">
              <option value="__all__">{t("ทุกโต๊ะ", "All desks")}</option>
              {deskOptions.map((d) => <option key={d} value={d} style={{ color: deptColor(d).text }}>● {d}</option>)}
              <option value="__none__">— {t("ยังไม่จ่ายงาน", "Not dispatched")} —</option>
            </select>
          </span>
        )}
        {mode === "customer" && (
          <label className={`flex items-center gap-1.5 h-8 px-2.5 text-[12px] rounded-lg border cursor-pointer ${showOwn ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600"}`}
            title={t("ปกติปฏิทินนี้โชว์เฉพาะงานลูกค้า (OEM) — ติ๊กเพื่อโชว์ของแบรนด์เราเองด้วย (เช่น ส่งไปขาย offline)", "Normally shows customer (OEM) jobs only — tick to include our own brands (e.g. offline sales)")}>
            <input type="checkbox" checked={showOwn} onChange={(e) => setShowOwn(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
            <Icon value="🏷️" /> {t("รวมแบรนด์เราเอง", "Include own brands")}{ownCount > 0 ? ` (${ownCount})` : ""}
          </label>
        )}
      </div>)}

      {/* แถบแดงเลยนัด (หน้าแผนก) — 3 ใบแรก กดเปิดรายละเอียด */}
      {lateBanner && !slimHead && late.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12px] text-rose-700">
          <span className="inline-flex items-center gap-1 font-semibold"><Icon value="⏰" /> {t(`เลยนัด ${late.length} ใบ`, `${late.length} overdue`)}</span>
          {late.slice(0, 3).map((it) => (
            <button key={it.key} type="button" onClick={() => (it.kind === "wo" ? onOpenWO(it.id) : onOpenMO(it.kind === "plan" ? (it.moId ?? it.id) : it.id))} className="rounded-md bg-white/70 px-1.5 py-0.5 hover:bg-white">
              {it.sku ?? it.moNo} · {t(`เลย ${daysLate(it.date)} วัน`, `${daysLate(it.date)}d late`)}
            </button>
          ))}
          {late.length > 3 && <span className="text-rose-500">+{late.length - 3}</span>}
        </div>
      )}

      {/* สรุปยอดต้องส่ง (ยังไม่ติ๊กว่าส่งแล้ว) — รวมทุกลูกค้า · โหมดดูวันจ่าย/วันส่งคืน ไม่ใช่ "นัด" จึงไม่โชว์ */}
      {woDate === "due" && !slimHead && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([
          ["⏰", t("เลยกำหนด ยังไม่ส่ง", "Overdue, not sent"), summary.late, "border-rose-300 bg-rose-50 text-rose-700"],
          ["📦", t("ต้องส่งวันนี้", "Due today"), summary.today, "border-indigo-300 bg-indigo-50 text-indigo-700"],
          ["🗓️", t("ใน 7 วัน", "Next 7 days"), summary.week, "border-amber-200 bg-amber-50 text-amber-700"],
          ["📅", t("ทั้งเดือนที่ดูอยู่", "This month"), summary.month, "border-slate-200 bg-white text-slate-600"],
        ] as const).map(([ic, label, v, cls]) => (
          <div key={label} className={`rounded-xl border px-3 py-1.5 ${cls}`}>
            <div className="inline-flex items-center gap-1 text-[10px] opacity-80"><Icon value={ic} />{label}</div>
            <div className="text-sm font-bold tabular-nums">{v.n} {t("ใบ", "docs")} <span className="font-normal opacity-70">· {fmt(v.qty)} {t("ชิ้น", "pcs")}</span></div>
          </div>
        ))}
      </div>}

      {/* แถบสีประจำโต๊ะ — กดที่สีเพื่อกรองเฉพาะโต๊ะนั้น (กดซ้ำ = ยกเลิก) */}
      {deskLegend.length > 0 && !slimHead && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-slate-400 mr-0.5">{t("สีตามโต๊ะ:", "Desk colours:")}</span>
          {deskLegend.map(([name, n]) => {
            const c = deptColor(name); const on = deskFilter === name;
            return (
              <button key={name} type="button" onClick={() => setDeskFilter(on ? "__all__" : name)}
                style={{ background: on ? c.bg : "#fff", borderColor: on ? c.dot : c.border, color: c.text }}
                className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border text-[10px] hover:shadow-sm ${on ? "font-semibold" : ""}`}>
                <i className="w-2 h-2 rounded-full shrink-0" style={{ background: c.dot }} />{name}
                <span className="text-slate-400">{n}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ปฏิทินซ้าย + กล่อง "ยังไม่กำหนดวัน" ขวา (จอเล็กกล่องไปอยู่ล่าง) */}
      <div className="flex flex-col lg:flex-row gap-2 items-start">
      {/* ตารางเดือน */}
      <div ref={zoomer.ref} className="relative flex-1 min-w-0 w-full rounded-xl border border-slate-200 bg-white overflow-hidden">
        {zoomer.badge}
        {overview ? (
          <div className="p-2"><CalendarOverview mode={overview} cursor={cursor} count={(k) => byDate.get(k)?.length ?? 0} unit={t("ใบ", "docs")}
            onOpenMonth={(y, m) => { setCursor(new Date(y, m, 1)); setZl("month"); }} onDay={(k) => { setCursor(new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)) - 1, 1)); setZl("month"); }} /></div>
        ) : <>
        {level !== "day" && <div className="grid grid-cols-7 bg-slate-50 border-b border-slate-200">
          {TH_DAYS.map((d0, i) => { const d = t(d0, EN_DAYS[i]); return <div key={d0} className={`px-2 py-1 text-[11px] font-semibold text-center ${i === 0 || i === 6 ? "text-rose-500" : "text-slate-500"}`}>{d}</div>; })}
        </div>}
        <div className={level === "day" ? "grid grid-cols-1" : "grid grid-cols-7"}>
          {cells.map((d) => {
            const key = ymd(d);
            const list = byDate.get(key) ?? [];
            const isToday = key === today;
            const past = key < today;
            const qty = list.reduce((n, x) => n + x.qty, 0);
            return (
              <div key={key} data-cal-day={key} data-cal-hl={bucket && inBucket(key) && list.some((x) => !x.shipped) ? "1" : undefined}
                onDragOver={(e) => { if (canEdit && drag) e.preventDefault(); }}
                onDrop={() => { if (canEdit && drag) void setDate(drag, key); }}
                onClick={() => setOpenDay(key)}
                className={`cursor-pointer ${level === "day" ? "min-h-[360px] p-3" : level === "week" ? "min-h-[300px] p-1" : "min-h-[110px] p-1"} border-b border-r border-slate-100 ${dimPast && past && !isToday ? "bg-slate-100" : inMonth(d) ? "bg-white" : "bg-slate-50/60"} ${isToday ? "ring-2 ring-inset ring-indigo-400" : ""} ${canEdit && drag ? "hover:bg-indigo-50/50" : ""} ${bucket ? (inBucket(key) && list.some((x) => !x.shipped) ? "!bg-amber-50 ring-2 ring-inset ring-amber-400" : "opacity-40") : ""}`}>
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <button type="button" title={t("ดูรายการของวันนี้", "Show this day's list")} aria-label={t(`ดูรายการวันที่ ${d.getDate()}`, `Show the list for day ${d.getDate()}`)}
                    className={`-m-0.5 rounded p-0.5 text-[11px] font-semibold hover:bg-indigo-100 hover:text-indigo-700 ${isToday ? "text-indigo-700" : dimPast && past ? "text-slate-400" : inMonth(d) ? "text-slate-600" : "text-slate-300"}`}>{d.getDate()}</button>
                  {list.length > 0 && (
                    <span className={`text-[9px] px-1 rounded ${past ? "bg-rose-100 text-rose-700" : "bg-indigo-50 text-indigo-700"}`}>{list.length} {t("ใบ", "docs")} · {fmt(qty)}</span>
                  )}
                </div>
                <div className={`space-y-0.5 overflow-y-auto scrollbar-hide ${level === "day" ? "max-h-[60vh]" : level === "week" ? "max-h-[420px]" : "max-h-[120px]"}`}>{list.map((it) => chip(it, level === "month"))}</div>
              </div>
            );
          })}
        </div>
        </>}
      </div>

      {/* กล่องขวา: ยังไม่กำหนดวัน — ลากออกไปวางบนวันในปฏิทิน · ลากกลับมาที่นี่ = ล้างวัน */}
      <div
        onDragOver={(e) => { if (canEdit && drag) e.preventDefault(); }}
        onDrop={() => { if (canEdit && drag) void setDate(drag, null); }}
        className="w-full lg:w-64 shrink-0 rounded-xl border border-amber-200 bg-amber-50/60 p-2">
        <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800"><Icon value="⏳" /> {t("ยังไม่กำหนดวัน", "No date yet")} ({noDate.length})</div>
        {canEdit && <div className="text-[10px] text-amber-600 mb-1 leading-tight">{t("ลากไปวางบนวันในปฏิทิน = ตั้งวัน · ลากกลับมาที่นี่ = ล้างวัน", "Drag onto a day = set date · drag back here = clear")}</div>}
        {noDate.length === 0 ? <div className="text-[11px] text-amber-600/70 py-1"><span className="inline-flex items-center gap-1">{t("กำหนดวันครบทุกงานแล้ว", "Every job has a date")} <Icon value="🎉" /></span></div> : (
          <div className="space-y-1 overflow-y-auto scrollbar-hide" style={{ maxHeight: "calc(100vh - 300px)" }}>
            {noDate.slice(0, 300).map((it) => chip(it))}
            {noDate.length > 300 && <div className="text-[10px] text-amber-600/70 text-center py-1">{t(`…และอีก ${noDate.length - 300} ใบ (ใช้ตัวกรองช่วยแคบลง)`, `…and ${noDate.length - 300} more (use filters to narrow)`)}</div>}
          </div>
        )}
      </div>
      </div>

      {slimHead && woDate === "due" && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {([
            ["today", t("วันนี้", "Today"), summary.today, "bg-indigo-50 text-indigo-700"],
            ["week", t("7 วัน", "7 days"), summary.week, "bg-amber-50 text-amber-800"],
            ["month", t("เดือนนี้", "This month"), summary.month, "bg-slate-100 text-slate-700"],
          ] as const).map(([k, label, v, cls]) => (
            <button key={k} type="button" onClick={() => setBucket(bucket === k ? null : k)} aria-pressed={bucket === k} title={t("กดเพื่อไฮไลต์วันในปฏิทิน · กดซ้ำ = ยกเลิก", "Click to highlight days · click again to clear")}
              className={`rounded-full px-2 py-0.5 ${cls} ${bucket === k ? "ring-2 ring-amber-400" : "hover:brightness-95"}`}>
              {label} <b className="tabular-nums">{v.n}</b> <span className="opacity-70">· {fmt(v.qty)} {t("ชิ้น", "pcs")}</span>
            </button>
          ))}
          <span className="text-slate-400">· {t("มีวันแล้ว", "Dated")} {items.length - noDate.length} · {t("ยังไม่กำหนด", "No date")} {noDate.length}</span>
          {bucket && <button type="button" onClick={() => setBucket(null)} className="text-indigo-600 hover:underline">{t("ล้างไฮไลต์", "Clear highlight")}</button>}
        </div>
      )}
      {!slimHead && <p className="text-[11px] text-slate-400">
        {t("กดการ์ด = เปิดรายละเอียดงาน · กดวันที่ = ดูรายการทั้งวัน", "Click a card = open details · click a day = that day's list")} · {canEdit ? t("ลากการ์ดวางบนวัน = ตั้ง/เลื่อนวัน (บันทึกทันที)", "Drag a card onto a day = set/move date (saves now)") : t("ดูอย่างเดียว", "View only")} · {t("วันที่ผ่านมาแล้วขึ้นป้ายแดง", "Past days show a red badge")}
      </p>}
      {openDay && (
        <DayItemsModal day={openDay} today={today} title={dayTitle(openDay)} items={dayItems} hidden={dayHidden}
          hereLabel={highlightMoNos ? highlightLabel : undefined} showLate={woDate === "due"}
          onDay={(n) => { const d = new Date(`${openDay}T00:00:00`); d.setDate(d.getDate() + n); const k = ymd(d); setOpenDay(k); goFocus(k); }}
          onPick={(key) => { const it = byDate.get(openDay)?.find((x) => x.key === key); setOpenDay(null); if (it) openItem(it); }}
          onClose={() => setOpenDay(null)} />
      )}
      {busy && <div className="text-[11px] text-indigo-500">{t("กำลังบันทึก…", "Saving…")}</div>}
    </div>
  );
}
