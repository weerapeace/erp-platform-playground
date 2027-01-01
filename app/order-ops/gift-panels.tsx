"use client";

// ============================================================
// 💌 การ์ดของขวัญ + งานเข้าจากหมายเหตุ/สินค้าสลัก — ชิ้นส่วนของหน้า "คำสั่งพิเศษ & การ์ด" (/order-ops/instructions)
// รวมเมนู เขียนการ์ดของขวัญ + คำสั่งพิเศษ เป็นหน้าเดียว (เจ้าของเลือก widget 2026-11-25 ข้อ 1-5) · /order-ops/gift-cards = พาไปหน้ารวม
// GiftInbox = ส่วน "งานเข้า" (การ์ด/สลักชื่อ/สลักไม่มีชื่อ/อื่น ๆ) · GiftCardsList = "การ์ดทั้งหมด" · แม่แบบ/ฟอนต์/ถังขยะแม่แบบ ย้ายไป ./gift-templates.tsx (2026-12-06)
// แท็บสลักชื่อดูจากสินค้า (lib/order-ops engraveOfOrder) · กดแถวเปิด OrderDetailView ของศูนย์ออเดอร์
// API /api/order-gift-cards · กติกา lib/gift-card-design · ตัวออกแบบ components/card-designer · คู่มือ docs/order-gift-cards.md
// ============================================================

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePermission } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import nextDynamic from "next/dynamic";
import { useIdlePreload } from "@/lib/idle-preload";
import type { BulkAction } from "@/components/data-table";
import type { ColumnDef } from "@tanstack/react-table";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { PlatformBadge } from "@/components/platform-icon";
import { Popover } from "@/components/popover";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERPModal } from "@/components/modal";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { CopyButton } from "@/components/copy-button";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { formatDate, formatDateTime } from "@/lib/date";
import { cardStatus, extractEngraveText } from "@/lib/gift-card-note";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ENGRAVE_MODE_LABEL, ENGRAVE_MODE_LABEL_EN, commandSummary, instructionAddress, type CommandDetail, type noteEngraveCheck, type EngraveMode, type EngraveSource } from "@/lib/order-ops";
import { noteGiftWants } from "@/lib/order-buyer-note";
import { ENGRAVE_ASK_MISSING, INS_STAGE_INFO, INS_STAGES, NOTE_ROW_GROUP_LABEL, OTHER_BUCKET, buildKindSpec, countNoteRowsLocal, filterNoteRows, filterNoteRowsByDate, guessCommandIcon, noteDaysForRange, noteRowGroup, stageText, type InsStage, type KindCommandOption, type KindSpec, type NoteDateField, type NoteRowGroup } from "@/lib/order-ops-stage";
import { DateRangeInput } from "@/components/date-input/range";
import type { Ins, InsPrefill } from "./instruction-form";
import { EngraveLookHover } from "@/components/engrave-look";
import { useOpsOptions } from "./shared";
import { JobSeen, PhoneJobSheet, runAfterClose, useJobProducts, type JobAction, type JobProduct, type PhoneJob } from "./phone-job";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { r2ImageUrl } from "@/lib/r2-image";

type CardMini = { id: string; message: string | null; printed_at: string | null; hand_written_at: string | null; updated_at: string };
type InsMini = { id: string; status: string; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; engrave_font?: string | null; commands: string[]; command_details?: Record<string, CommandDetail> | null; via_chat?: boolean; chat_note?: string | null; note?: string | null; sku?: string | null; done_at?: string | null; piece_no?: number | null };
type NoteRow = {
  id: string; order_no: string | null; customer_name: string | null; status: string | null; ordered_at: string | null; ship_by_at: string | null; packed_at: string | null;
  platform: string | null; platform_code: string | null; brand_id: string | null; brand_name: string | null; note: string | null;
  kind: { card: boolean; engrave: boolean; chat?: boolean }; kind_auto: { card: boolean; engrave: boolean }; overridden: boolean;
  cards: CardMini[]; instructions: InsMini[];
  /** สินค้าสลักชื่อในออเดอร์ (กติกากลาง lib/order-ops engraveOfOrder) */
  engrave: { sources: EngraveSource[]; items: { sku_code: string | null; name: string | null; qty: number; parent_code: string | null; mode: EngraveMode | null; decoded: { type: string | null; position: string | null } | null }[]; needs_name: boolean; ask?: boolean;
    /** ข้อความลูกค้ามีตัวที่เครื่องสลักทำไม่ได้ (แบบ A + ข้อ 1-4 · 2026-12-22) */
    note_check?: ReturnType<typeof noteEngraveCheck> };
  parents: { id: string; code: string | null; mode: EngraveMode | null }[];
  chat_ready: boolean;
  /** ห่อพิเศษ (สินค้ารหัสขึ้นต้นตามที่ตั้ง เช่น GIFT01) */
  special_wrap?: string[];
  /** สถานะงาน: none = ยังไม่สร้างคำสั่ง · todo = คำสั่งยังไม่ทำ · done = เสร็จ */
  work: "none" | "todo" | "done"; closed: boolean;
  /** คนกด "ไม่ใช่งานพิเศษ" ไว้ */
  not_special?: boolean;
  /** สถานะ 5 ขั้น + ช่องที่ยังขาด (lib/order-ops-stage · สเปก 6 ธ.ค. 1.2-1.3) — null = ส่งแล้ว/ยกเลิก ยังไม่มีคำสั่ง */
  stage?: InsStage | null; missing?: string[];
  print: { state: "none" | "todo" | "done"; engrave_total: number; engrave_printed: number; engrave_last: string | null; card_total: number; card_printed: number; engrave_printed_ids?: string[] };
};
type Counts = { /** การ์ดไม่ผูกออเดอร์ที่ยังไม่พิมพ์/เขียน (ปุ่ม "ออกแบบการ์ด") */ design_open: number; due_soon: number; packed_undone: number; hidden: number; no_ins: number; ins_todo: number; print_todo: number; done_today: number; chat: number; card: number; card_todo: number; engrave: number; engrave_missing: number; engrave_ask: number; engrave_todo: number; other: number; all: number; cards: number; open: number; stage_waiting: number; stage_incomplete: number; stage_print: number; stage_wait: number; stage_done: number; cut_packed: number };
type CardRow = { id: string; platform_order_id: string | null; order_no: string | null; platform: string | null; brand_name: string | null; customer_note: string | null; message: string | null; note: string | null; print_count: number; printed_at: string | null; printed_by_name: string | null; hand_written_at: string | null; updated_at: string; updated_by_name: string | null; deleted_at: string | null };

async function gcJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(j.error || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong, please try again"));
  return j;
}
const fmt = (s: string | null) => (s ? formatDateTime(s) : "—");
const TONE = { danger: toneClass("danger"), accent: toneClass("info"), success: toneClass("success") } as const;   // ของกลาง lib/tone
function StatusPill({ c }: { c: { printed_at?: string | null; hand_written_at?: string | null } | null }) {
  const s = cardStatus(c);
  const t = useT();
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[s.tone]}`}>{t(s.label, s.label_en)}</span>;
}

/**
 * ส่วน "งานพิเศษ" ของหน้า คำสั่งพิเศษ & การ์ด — รวมงานเข้า + คำสั่งพิเศษเป็นรายการเดียว (เจ้าของเลือก 2026-11-25 ข้อ 1-5)
 *   1 แถว = 1 ออเดอร์ (มีหมายเหตุ/สินค้าสลัก/มีคำสั่ง) · คำสั่งที่ไม่ผูกออเดอร์ = แถวของตัวเอง
 *   กดแถว = ป๊อปคำสั่งพิเศษ (มีแล้วเปิดแก้ · ยังไม่มีเปิดใหม่กรอกให้แล้ว) · ดูออเดอร์ = ปุ่มในป๊อป
 */
export type GiftInboxTab = "open" | InsStage | "no_ins" | "ins_todo" | "engrave_missing" | "engrave_ask" | "print_todo" | "due_soon" | "packed_undone" | "done_today" | "all" | "hidden";
export const GIFT_INBOX_TABS: GiftInboxTab[] = ["open", ...INS_STAGES, "no_ins", "ins_todo", "engrave_missing", "engrave_ask", "print_todo", "due_soon", "packed_undone", "done_today", "all", "hidden"];
/** "" | card | engrave | chat | other + ชนิดตามคำสั่งที่ตั้งเอง c:<คำสั่ง> · c:* · cmd · cmd:<คำสั่ง> (lib/order-ops-stage · 2026-12-17) */
export type GiftInboxKind = string;
/** จำนวนคอลัมน์บนจอใหญ่ตามจำนวนการ์ดชนิดงาน (เขียนเต็มชื่อคลาส ให้ Tailwind เห็น) — ให้อยู่แถวเดียว */
const KIND_LG_COLS: Record<number, string> = { 7: "lg:grid-cols-7", 8: "lg:grid-cols-8", 9: "lg:grid-cols-9", 10: "lg:grid-cols-10" };
export type GiftCounts = Partial<Counts>;

/** การ์ดตัวเลขหลัก = ค้างทั้งหมด + สถานะ 5 ขั้น (สเปก 6 ธ.ค. 1.2) — ที่เหลืออยู่ใต้ "ดูทั้งหมด" */
const MAIN_STATS: GiftInboxTab[] = ["open", ...INS_STAGES];

export function GiftInbox({ tab, onTab, kind, onKind, openIns, onCounts, pullSignal, commandOptions = [] }: {
  tab: GiftInboxTab; onTab: (t: GiftInboxTab) => void; kind: GiftInboxKind; onKind: (k: GiftInboxKind) => void;
  /** เปิดคำสั่งใบนี้ทันที (ลิงก์เก่า ?s=orders&open=) */
  openIns?: string | null; onCounts?: (c: GiftCounts) => void;
  /** เพิ่มทีละ 1 หลังกด "ดึงออเดอร์ตอนนี้" → โหลดรายการใหม่ (ไม่ล้างตัวกรอง) + บอกงานพิเศษที่เข้ามาใหม่ */
  pullSignal?: number;
  /** คำสั่งจาก "จัดการคำสั่ง" (ชุดเดียวกับที่หน้าส่งให้ป๊อปจัดการ — แก้แล้วการ์ดชนิดงานเปลี่ยนตามทันที) */
  commandOptions?: KindCommandOption[];
}) {
  useIdlePreload(PRELOAD);
  const [counts, setCounts] = useState<GiftCounts>({});
  const [statsOpen, setStatsOpen] = useState(false);
  // มือถือ (แบบ A · เจ้าของเลือก 2027-01-01): ชนิดงาน/วันที่/กลุ่มอื่น อยู่ในแผ่น "กรอง" · ขั้นงาน = แถวปุ่มเดียว
  const isPhone = useMediaQuery("(max-width: 767px)");
  const [filterOpen, setFilterOpen] = useState(false);
  const [showTools, setShowTools] = useState(false);
  /** กด "คำสั่งอื่น" ในแผ่นกรอง = กางรายคำสั่งให้เลือกต่อ (ยังไม่กรอง) */
  const [cmdPeek, setCmdPeek] = useState(false);
  const closeFilter = () => { setFilterOpen(false); setCmdPeek(false); };
  /** ปิดแผ่นก่อนแล้วค่อยเปลี่ยนตัวกรอง — ตัวกรองอยู่ในลิงก์ ส่วนแผ่นถอยประวัติ 1 ก้าวตอนปิด (useBackClose) ทำพร้อมกัน = ตัวกรองหาย */
  const applyFilter = (fn: () => void) => runAfterClose(closeFilter, fn);
  // ช่วงวันที่ข้างช่องค้นหา (เจ้าของเลือก 2026-12-17 ข้อ 2-4) — แทนตัวเลือก "90 วันล่าสุด" เดิม
  //   ไม่เลือกช่วง = 90 วันล่าสุดเหมือนเดิม (รวมงานค้างเก่า) · เลือกช่วง = โหลดย้อนให้ครอบ แล้วคัดในเครื่อง
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [dateField, setDateField] = useState<NoteDateField>("ordered");
  const days = noteDaysForRange(range, dateField);
  /** ตัวเลขที่คิดจากแถวที่เห็นอยู่ (หลังกรองวันที่) — ข้อ 1, 5 */
  const [local, setLocal] = useState<Record<string, number> | null>(null);
  const t = useT();
  const onCountsRef = useRef(onCounts); onCountsRef.current = onCounts;
  const num = (k: string): number | null => local?.[k] ?? (counts as Record<string, number | undefined>)[k] ?? null;
  // ชนิดงาน = การ์ดไอคอนใหญ่ (เจ้าของเลือก 2026-12-08 แทนปุ่มเม็ดยาเล็ก) · ของกลาง StatFilterCards iconTiles
  // ไอคอนขยับ (เจ้าของเลือกแบบ A 2026-12-14): เปิดหน้าเล่น 1 รอบ + ชี้/แตะการ์ด = เล่นซ้ำ · เครื่องที่ตั้งลดการเคลื่อนไหว = นิ่ง
  // ตัวเลขชนิดงาน = งานค้างทั้งหมด (ขั้น 1-4) ไม่ขึ้นกับขั้นที่เลือก · กดการ์ดชนิดงาน → กลับไปขั้น "ค้างทั้งหมด" ให้รายการตรงกับตัวเลข (เจ้าของเลือก 2026-12-18)
  const kindNum = (k: string) => (local ? local[`kind_${k}`] ?? null : null);
  // ชนิดงานตามคำสั่งที่ตั้งเอง (เจ้าของเลือกแบบ B 2026-12-17 + ข้อ 1-5): การ์ด/ห่อ แยกรายคำสั่ง · คำสั่งอื่นรวมการ์ด "คำสั่งอื่น" + ชิป
  //   เพิ่ม/ซ่อนคำสั่งใน "จัดการคำสั่ง" แล้วการ์ด/ชิปเปลี่ยนตามเอง · ไอคอน = ที่เลือกไว้ (extra.icon) หรือเดาจากชื่อ
  const spec = useMemo(() => buildKindSpec(commandOptions), [commandOptions]);
  const cmdName = (o: KindCommandOption) => (o.label === OTHER_BUCKET ? t("อื่น ๆ", "Other") : t(o.label, o.label_en || o.label));
  const cmdIcon = (o: KindCommandOption) => <Icon value={o.extra?.icon || `a:${guessCommandIcon(o.label)}`} intro />;
  const umbrellaCard: StatFilterCard = { key: "card", label: t("การ์ด / ห่อ", "Card / wrap"), value: kindNum("card"), tone: "danger", icon: <Icon value="a:gift" intro />, keep: true };
  const kindCards: StatFilterCard[] = [
    { key: "", label: t("ทุกชนิด", "All types"), value: kindNum("all"), tone: "neutral", icon: <Icon value="a:stack-2" intro />, keep: true },
    // ยังโหลดคำสั่งไม่เสร็จ / ไม่มีคำสั่งการ์ด / ลิงก์เก่า ?kind=card = การ์ดรวมแบบเดิม
    ...(spec.card.length === 0 || kind === "card" ? [umbrellaCard] : []),
    ...spec.card.map((o): StatFilterCard => ({ key: `c:${o.label}`, label: cmdName(o), value: kindNum(`c:${o.label}`), tone: "danger", icon: cmdIcon(o), keep: true })),
    // งานการ์ดที่ยังไม่มีคำสั่ง/ชื่อคำสั่งเก่า นับอยู่ใน ห่อ/การ์ดธรรมดา แล้ว (rowCardKinds) · การ์ดไม่ผูกออเดอร์ = ปุ่ม "ออกแบบการ์ด" บนหัวหน้า (เจ้าของเลือกแบบ B 2026-12-26)
    { key: "engrave", label: t("สลักชื่อ", "Engraving"), value: kindNum("engrave"), tone: "info", icon: <Icon value="a:signature" intro />, keep: true },
    { key: "chat", label: t("แจ้งทางแชท", "Via chat"), value: kindNum("chat"), tone: "warning", icon: <Icon value="a:message-circle" intro />, keep: true },
    { key: "other", label: t("หมายเหตุอื่น", "Other notes"), value: kindNum("other"), tone: "neutral", icon: <Icon value="a:notes" intro />, keep: true },
    { key: "cmd", label: t("คำสั่งอื่น", "Other commands"), value: kindNum("cmd"), tone: "neutral", icon: <Icon value="a:list-check" intro />, keep: true },
  ];
  // ชิปใต้การ์ด "คำสั่งอื่น" — ซ่อนคำสั่งที่ไม่มีงานในขั้นที่เลือก (ข้อ 2) ยกเว้นตัวที่เลือกอยู่ · กองของเก่า (ไม่มีคำสั่ง "อื่นๆ") โชว์เมื่อมีงาน
  const cmdOpen = cmdPeek || kind === "cmd" || kind.startsWith("cmd:");
  const cmdChips: StatFilterCard[] = cmdOpen ? [
    { key: "cmd", label: t("ทั้งหมด", "All"), value: kindNum("cmd"), tone: "neutral", keep: true },
    ...[...spec.other, ...(spec.otherBucket === OTHER_BUCKET ? [{ label: OTHER_BUCKET } as KindCommandOption] : [])]
      .filter((o) => kind === `cmd:${o.label}` || (kindNum(`cmd:${o.label}`) ?? 0) > 0)
      .map((o): StatFilterCard => ({ key: `cmd:${o.label}`, label: cmdName(o), value: kindNum(`cmd:${o.label}`), tone: "neutral", icon: <Icon value={o.extra?.icon || `i:${guessCommandIcon(o.label)}`} />, keep: true })),
  ] : [];
  const stateLabel = (k: string): string => {
    if ((INS_STAGES as string[]).includes(k)) { const s = INS_STAGE_INFO[k as InsStage]; return `${s.no} ${t(s.label, s.label_en)}`; }
    const m: Record<string, [string, string]> = { open: ["ค้างทั้งหมด", "All open"], engrave_missing: ["สลัก แต่ไม่มีชื่อ", "Engrave, no name"], engrave_ask: ["ชื่อสลักรอลูกค้าตอบ", "Engraving name: ask customer"], due_soon: ["ใกล้/เลยกำหนดส่ง", "Due soon / overdue"], packed_undone: ["แพ็ก/ส่งแล้ว", "Packed/shipped"], done_today: ["เสร็จวันนี้", "Done today"], all: ["ทั้งหมด", "All"], hidden: ["ไม่ใช่งานพิเศษ", "Not special"], no_ins: ["ยังไม่มีคำสั่ง", "No instruction"], ins_todo: ["มีคำสั่งค้าง", "Open instructions"], print_todo: ["รอพิมพ์", "To print"] };
    return m[k] ? t(m[k][0], m[k][1]) : k;
  };
  const rangeLabel = range ? (range.from === range.to ? formatDate(range.from) : `${formatDate(range.from)} – ${formatDate(range.to)}`) : t("90 วันล่าสุด", "Last 90 days");
  // ช่องวันที่ — วางข้างช่องค้นหาของตารางกลาง (searchAddon) · ของกลาง DateRangeInput (ปุ่มลัด วันนี้/7 วัน/30 วัน/เดือนนี้/เดือนก่อน)
  const dateAddon = (
    <div className="flex items-center gap-1">
      <select value={dateField} onChange={(e) => setDateField(e.target.value as NoteDateField)} aria-label={t("กรองตามวัน", "Filter by date")}
        className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-[12px] text-slate-600">
        <option value="ordered">{t("วันสั่ง", "Order date")}</option>
        <option value="ship">{t("กำหนดส่ง", "Ship by")}</option>
      </select>
      <DateRangeInput value={{ from: range?.from ?? "", to: range?.to ?? "" }} placeholder={t("90 วันล่าสุด", "Last 90 days")} className="w-[13.5rem] max-w-[60vw]"
        onChange={(r) => setRange(r.from || r.to ? { from: r.from || r.to, to: r.to || r.from } : null)} />
    </div>
  );
    const all: StatFilterCard[] = [
      { key: "open", label: t("ค้างทั้งหมด", "All open"), value: num("open"), tone: "neutral", icon: <Icon value="i:inbox" />, hint: t("ขั้น 1-4 · เลยกำหนดขึ้นก่อน", "Steps 1-4 · overdue first"), keep: true },
      ...INS_STAGES.map((st): StatFilterCard => ({ key: st, label: `${INS_STAGE_INFO[st].no} ${t(INS_STAGE_INFO[st].label, INS_STAGE_INFO[st].label_en)}`, value: num(`stage_${st}`), tone: INS_STAGE_INFO[st].tone, icon: <Icon value={INS_STAGE_INFO[st].icon} />, keep: true })),
      { key: "engrave_missing", label: t("สลัก แต่ไม่มีชื่อ", "Engrave, no name"), value: num("engrave_missing"), tone: "danger", icon: <Icon value="i:alert-triangle" />, hint: t("ต้องทักลูกค้า", "Message the customer"), keep: true },
      // ชื่อมีตัวที่เครื่องสลักทำไม่ได้ — ระบบไม่ตัดเอง ต้องถามลูกค้าก่อน (แบบ B ข้อเสนอ 5 · 2026-12-20)
      { key: "engrave_ask", label: t("ชื่อสลักรอลูกค้าตอบ", "Engraving name: ask customer"), value: num("engrave_ask"), tone: "danger", icon: <Icon value="i:message-circle" />, hint: t("มีตัวที่เครื่องสลักทำไม่ได้", "Has characters the machine can't engrave"), keep: true },
      { key: "due_soon", label: t("ใกล้/เลยกำหนดส่ง", "Due soon / overdue"), value: num("due_soon"), tone: "danger", icon: <Icon value="i:clock" />, hint: t("งานยังไม่เสร็จ ส่งภายในพรุ่งนี้", "Not done, ships by tomorrow"), keep: true },
      // สวิตช์ตัดที่แพ็กเปิด (ค่าเริ่ม · 2026-12-16) = กลุ่มไล่ดูย้อนหลัง ไม่ใช่คำเตือน
      counts.cut_packed === 0
        ? { key: "packed_undone", label: t("แพ็ก/ส่งแล้ว งานยังไม่เสร็จ", "Packed/shipped, work not done"), value: num("packed_undone"), tone: "danger", icon: <Icon value="i:package" />, hint: t("กันลืมสลัก/การ์ด", "So engraving/cards aren't missed"), keep: true }
        : { key: "packed_undone", label: t("แพ็ก/ส่งแล้ว ยังไม่ปิดงาน", "Packed/shipped, not closed"), value: num("packed_undone"), tone: "neutral", icon: <Icon value="i:package" />, hint: t("ไม่นับในงานค้าง · ไล่ดูย้อนหลัง", "Not counted as open · for review"), keep: true },
      { key: "done_today", label: t("เสร็จวันนี้", "Done today"), value: num("done_today"), tone: "success", icon: <Icon value="i:check" />, keep: true },
      { key: "all", label: t("ทั้งหมด", "All"), value: num("all"), tone: "neutral", keep: true },
      { key: "hidden", label: t("ไม่ใช่งานพิเศษ", "Not special"), value: num("hidden"), tone: "neutral", icon: <Icon value="i:eye-off" />, hint: t("ซ่อนไว้ · กดดูคืนได้", "Hidden · tap to view"), keep: true },
    ];
    const main = all.filter((c) => MAIN_STATS.includes(c.key as GiftInboxTab));
    const rest = all.filter((c) => !MAIN_STATS.includes(c.key as GiftInboxTab)).map((c) => ({ ...c, keep: c.key === tab }));
    const restShown = rest.filter((c) => c.keep || (c.value ?? 0) > 0);
  // ── มือถือ: แถวขั้นงาน (เลื่อนข้าง ไม่โชว์แถบเลื่อน · ของกลาง ScrollTabRow) + ตัวกรองที่เปิดอยู่ ──
  const dueSoon = all.find((c) => c.key === "due_soon");
  const chipCards = [...main, ...(tab === "due_soon" || (dueSoon?.value ?? 0) > 0 ? [dueSoon] : []), ...rest.filter((c) => c.key === tab && c.key !== "due_soon")].filter((c): c is StatFilterCard => !!c);
  const kindLabel = [...kindCards, ...cmdChips].find((c) => c.key === kind)?.label;
  const filterCount = (kind ? 1 : 0) + (range ? 1 : 0);
  const offChip = "inline-flex h-8 items-center gap-1 rounded-full bg-sky-50 px-3 text-[12px] font-medium text-sky-700";
  const phoneChips = (
    <div className="space-y-2">
      <ScrollTabRow activeKey={tab} className="gap-1.5" ariaLabel={t("ขั้นงาน", "Steps")}>
        {chipCards.map((c) => (
          <button key={c.key} type="button" data-tab-key={c.key} aria-pressed={tab === c.key} onClick={() => onTab(c.key as GiftInboxTab)}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] ${tab === c.key ? "border-sky-600 bg-sky-600 font-medium text-white" : c.key === "due_soon" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600"}`}>
            {c.label} <b className="font-semibold tabular-nums">{c.value ?? "…"}</b>
          </button>
        ))}
      </ScrollTabRow>
      {filterCount > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {kind && <button type="button" onClick={() => onKind("")} className={offChip} aria-label={t("เลิกกรองชนิดงาน", "Clear job type filter")}>{kindLabel ?? kind} <Icon value="i:x" size={12} /></button>}
          {range && <button type="button" onClick={() => setRange(null)} className={offChip} aria-label={t("ล้างวันที่", "Clear dates")}>{rangeLabel} <Icon value="i:x" size={12} /></button>}
        </div>
      )}
    </div>
  );
  const phoneFilterBtn = (
    <button type="button" onClick={() => setFilterOpen(true)} aria-haspopup="dialog"
      className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-sm ${filterCount ? "border-sky-300 bg-sky-50 font-medium text-sky-700" : "border-slate-200 bg-white text-slate-700"}`}>
      <Icon value="i:filter" /> {t("กรอง", "Filter")}{filterCount ? ` ${filterCount}` : ""}
    </button>
  );
  return (
    <>
      {!isPhone && <>
      {/* ตัวเลขแบบ B (เจ้าของเลือก 2026-11-27): 3 การ์ดงานที่ต้องทำ + "ดูทั้งหมด" ขยายตัวที่เหลือเป็นแถวเตี้ย · ตัวที่เป็น 0 ไม่โชว์ (ยกเว้นตัวที่เลือกอยู่) */}
      {(() => {
        const open = statsOpen || rest.some((c) => c.key === tab);
        return (
          // การ์ดสรุปค้างติดบนตอนเลื่อนตาราง (สเปก 1.3) · ใกล้/เลยกำหนด = ป้ายแดงแยก ไม่ใช่ขั้น (1.2)
          <div className="sticky top-0 z-20 -mx-1 mb-2 bg-white/95 px-1 pb-1.5 pt-1 backdrop-blur">
            <StatFilterCards value={tab} onChange={(k) => onTab(k as GiftInboxTab)} showZero cards={main} />
            {(num("due_soon") ?? 0) > 0 && tab !== "due_soon" && (
              <button type="button" onClick={() => onTab("due_soon")} className="mt-1.5 mr-1 inline-flex h-7 items-center gap-1 rounded-full bg-rose-600 px-2.5 text-[12px] font-medium text-white hover:bg-rose-700"><Icon value="i:clock" /> {t("ใกล้/เลยกำหนดส่ง", "Due soon / overdue")} {num("due_soon")}</button>
            )}
            {open && restShown.length > 0 && <StatFilterCards className="mt-2" compact value={tab} onChange={(k) => onTab(k as GiftInboxTab)} cards={restShown} />}
            {restShown.length > 0 && !rest.some((c) => c.key === tab) && (
              <button type="button" onClick={() => setStatsOpen((o) => !o)} className="mt-1.5 inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] text-slate-500 hover:bg-slate-100">
                {statsOpen ? t("ย่อ", "Less") : `${t("ดูทั้งหมด", "Show all")} (${restShown.length})`} <Icon value={statsOpen ? "i:chevron-up" : "i:chevron-down"} />
              </button>
            )}
          </div>
        );
      })()}
      {/* ป้ายบอกว่าตัวเลขชนิดงานนับจากอะไร (ข้อ 1) */}
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[12px] text-slate-500">
        <Icon value="i:filter" /> {t("นับจาก:", "Counting:")}
        <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700">{stateLabel(tab)}</span>
        <span>· {rangeLabel}{range ? ` (${dateField === "ship" ? t("กำหนดส่ง", "ship by") : t("วันสั่ง", "order date")})` : ""}</span>
        {range && <button type="button" onClick={() => setRange(null)} className="text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline">{t("ล้างวันที่", "Clear dates")}</button>}
      </div>
      {/* ชนิดงาน: การ์ด/ห่อแยกรายคำสั่ง + "คำสั่งอื่น" (กดแล้วมีชิปเลือกทีละคำสั่ง) — แถวเดียวบนจอใหญ่ · มือถือ 3 ต่อแถว */}
      <StatFilterCards iconTiles showZero className={`${cmdOpen ? "mb-1.5" : "mb-2"} ${KIND_LG_COLS[kindCards.length] ?? ""}`} value={cmdOpen ? "cmd" : kind} onChange={(k) => onKind(k as GiftInboxKind)} cards={kindCards} />
      {cmdOpen && (
        <div className="mb-2 flex items-start gap-1.5">
          <Icon value="i:corner-down-right" className="mt-1.5 shrink-0 text-slate-300" />
          {cmdChips.length > 1
            ? <StatFilterCards compact className="min-w-0 flex-1" value={kind} onChange={(k) => onKind(k as GiftInboxKind)} cards={cmdChips} />
            : <span className="py-1 text-[12px] text-slate-400">{t("ไม่มีงานจากคำสั่งที่ตั้งเองในขั้นนี้ · เพิ่มคำสั่งได้ที่ “จัดการคำสั่ง”", "No work from custom commands in this step · add commands in “Manage commands”")}</span>}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {/* ที่กด "ไม่ใช่งานพิเศษ" ไว้ — ลิงก์เบา ๆ ไว้เช็กกดผิด (เจ้าของสั่ง 2026-11-29 ไม่ต้องเด่น) */}
        <span className="flex-1" />
        {tab === "hidden"
          ? <button type="button" onClick={() => onTab("open")} className="inline-flex items-center gap-1 text-[12px] text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline"><Icon value="i:arrow-back-up" /> {t("กลับรายการงานพิเศษ", "Back to special jobs")}</button>
          : <button type="button" onClick={() => onTab("hidden")} title={t("ออเดอร์ที่กด “ไม่ใช่งานพิเศษ” ไว้ — เช็กว่ากดผิดไหม กดกลับเป็นงานพิเศษได้", "Orders marked “not special” — check for mistakes; you can mark them special again")} className="inline-flex items-center gap-1 text-[12px] text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"><Icon value="i:eye-off" /> {t("ที่กดไม่ใช่งานพิเศษ", "Marked not special")}{num("hidden") != null ? ` (${num("hidden")})` : ""}</button>}
      </div>
      </>}
      {isPhone && (
        <BottomSheet open={filterOpen} onClose={closeFilter} title={t("กรองงาน", "Filter jobs")} backKey="ins-filter"
          footer={<button type="button" onClick={closeFilter} className="h-11 w-full rounded-lg bg-sky-600 text-sm font-medium text-white">{t("ดูรายการ", "Show jobs")}</button>}>
          <div className="space-y-4">
            <section>
              <h3 className="mb-1.5 text-[13px] font-medium text-slate-700">{t("ชนิดงาน", "Job type")}</h3>
              <StatFilterCards iconTiles showZero value={cmdOpen ? "cmd" : kind} onChange={(k) => (k === "cmd" && (kindNum("cmd") ?? 0) > 0 ? setCmdPeek(true) : applyFilter(() => onKind(k as GiftInboxKind)))} cards={kindCards} />
              {cmdOpen && cmdChips.length > 1 && <StatFilterCards compact className="mt-2" value={kind} onChange={(k) => applyFilter(() => onKind(k as GiftInboxKind))} cards={cmdChips} />}
            </section>
            <section>
              <h3 className="mb-1.5 text-[13px] font-medium text-slate-700">{t("ช่วงวันที่", "Date range")}</h3>
              {dateAddon}
            </section>
            <section>
              <h3 className="mb-1.5 text-[13px] font-medium text-slate-700">{t("กลุ่มอื่น", "Other groups")}</h3>
              <StatFilterCards compact showZero value={tab} onChange={(k) => applyFilter(() => onTab(k as GiftInboxTab))} cards={rest.map((c) => ({ ...c, keep: true }))} />
            </section>
            <label className="flex min-h-[44px] items-center gap-2.5 border-t border-slate-100 pt-2 text-sm text-slate-700">
              <input type="checkbox" checked={showTools} onChange={(e) => setShowTools(e.target.checked)} className="h-5 w-5" />
              {t("แสดงเครื่องมือตาราง (ตาราง/การ์ด · จัดกลุ่ม · Export)", "Show table tools (table/cards · group · export)")}
            </label>
          </div>
        </BottomSheet>
      )}
      <NotesList phone={isPhone ? { chips: phoneChips, filterBtn: phoneFilterBtn, showTools } : null} spec={spec} pullSignal={pullSignal} tab={tab} kind={kind} days={days} range={range} dateField={dateField} searchAddon={dateAddon} onLocalCounts={setLocal} openIns={openIns} onCounts={(c) => { setCounts((x) => ({ ...x, ...c })); onCountsRef.current?.(c); }} />
    </>
  );
}

// ───────────── รายการงานพิเศษ ─────────────

const DAY = 86_400_000;
/** เริ่มวันนี้ (เวลาไทย) */
const startTodayTH = () => { const d = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); return new Date(`${d}T00:00:00+07:00`).getTime(); };
const orderRow = (r: NoteRow) => !r.id.startsWith("ins:") && !r.id.startsWith("card:");
const isSpecialRow = (r: NoteRow) => r.kind.card || r.kind.engrave || !!r.special_wrap?.length || r.instructions.length > 0;
/** แพ็ก/ส่งแล้วแต่งานพิเศษยังไม่เสร็จ (ข้อ 4) — ตรงกับตัวนับฝั่ง API (lib/order-ops-stage packedUndone) */
const packedUndone = (r: NoteRow) => (!!r.packed_at || r.status === "packed" || r.status === "shipped") && r.work !== "done" && isSpecialRow(r) && r.status !== "cancelled";
/** เลยกำหนดส่ง + งานยังไม่เสร็จ (สเปก 1.3 · แดง เรียงบนสุด — API เรียงตามกำหนดส่งอยู่แล้ว) */
const overdue = (r: NoteRow) => !!r.ship_by_at && !r.closed && r.work !== "done" && r.status !== "shipped" && new Date(r.ship_by_at).getTime() < Date.now();
const pillCls = "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium";
/** แพ็ก / ส่ง รวมเป็นป้ายเดียว (ข้อเสนอ 2 · เจ้าของเลือก 2026-12-14) — ใช้ทั้งป้ายในตาราง/การ์ด และข้อความตอนส่งออก Excel
 *  ยกเลิก · ส่งแล้ว · แพ็กแล้ว งานยังไม่เสร็จ (แดง กันลืมสลัก/การ์ด) · แพ็กแล้ว HH:MM · เลยกำหนด (แดง) · ส่งภายในวันนี้/พรุ่งนี้ (เหลือง) · ส่งภายใน วันที่ */
type ShipPill = { th: string; en: string; cls: string; title?: string; icon?: string };
/** ร้าน / ขนส่ง (แบบ A · เจ้าของเลือก 2026-12-17 ข้อเสนอ 1, 3, 4) — คืนป้าย 1-2 ใบ: สถานะร้าน + กำหนดส่ง
 *  ข้อ 1: ร้านขึ้น "packed" (นัดขนส่ง/พิมพ์ใบปะหน้า) ≠ แพ็คจริง → "พิมพ์ใบปะหน้าแล้ว" · "แพ็คแล้ว" = แพ็คจริงที่สถานีแพ็ค (packed_at) เท่านั้น
 *  ข้อ 3: แดง = อันตรายจริง (แพ็คจริง/ส่งแล้ว แต่งานพิเศษยังไม่เสร็จ · เลยกำหนด) · ใกล้กำหนด = เหลือง
 *  ข้อ 4: ยังไม่แพ็คจริง = โชว์กำหนดส่งคู่เสมอ */
function packShip(r: NoteRow): ShipPill[] {
  if (r.status === "cancelled") return [{ th: "ยกเลิก", en: "Cancelled", cls: "bg-slate-100 text-slate-500" }];
  const undone = packedUndone(r);
  if (r.status === "shipped") return [undone
    ? { th: "ส่งแล้ว แต่งานยังไม่เสร็จ", en: "Shipped, work not done", cls: "bg-rose-100 text-rose-700", icon: "i:alert-triangle", title: tr("ของออกไปแล้ว แต่สลัก/การ์ดยังไม่กดเสร็จ — เช็กว่าทำไปแล้วหรือยัง", "Already shipped but the engraving/card isn't marked done — check whether it was done") }
    : { th: "ส่งแล้ว", en: "Shipped", cls: "bg-emerald-50 text-emerald-700", icon: "i:truck" }];
  if (r.packed_at) {
    const hm = new Date(r.packed_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    if (undone) return [r.closed && r.work !== "todo"
      ? { th: `แพ็คแล้ว ${hm} · ยังไม่ปิดงาน`, en: `Packed ${hm} · not closed`, cls: "bg-slate-100 text-slate-600", title: tr("แพ็คจริงแล้ว ไม่นับในงานค้าง", "Really packed, not counted as open") }
      : { th: "แพ็คแล้ว แต่งานยังไม่เสร็จ", en: "Packed, work not done", cls: "bg-rose-100 text-rose-700", icon: "i:alert-triangle", title: tr(`แพ็คจริงที่สถานีแพ็คเมื่อ ${fmt(r.packed_at)} แต่สลัก/การ์ดยังไม่กดเสร็จ — เช็กของก่อนส่ง`, `Packed at the pack station ${fmt(r.packed_at)} but the engraving/card isn't marked done — check before shipping`) }];
    return [{ th: `แพ็คแล้ว ${hm}`, en: `Packed ${hm}`, cls: "bg-emerald-50 text-emerald-700", icon: "i:package", title: fmt(r.packed_at) }];
  }
  const out: ShipPill[] = [];
  if (r.status === "packed") out.push({ th: "พิมพ์ใบปะหน้าแล้ว", en: "Label printed", cls: "bg-sky-50 text-sky-700", icon: "i:file-text", title: tr("ร้านนัดขนส่ง/พิมพ์ใบปะหน้าแล้ว แต่ยังไม่ได้แพ็คที่สถานีแพ็ค", "The shop arranged shipping / printed the label, but it isn't packed at the pack station yet") });
  if (!r.ship_by_at) { if (!out.length && orderRow(r)) out.push({ th: "รอแพ็ค", en: "To pack", cls: "bg-slate-100 text-slate-600", title: tr("ยังไม่มีกำหนดส่งจากร้าน", "No ship-by date from the shop yet") }); return out; }
  const due = new Date(r.ship_by_at).getTime();
  const t0 = startTodayTH();
  const title = fmt(r.ship_by_at);
  if (due < Date.now()) { const d = Math.max(1, Math.ceil((Date.now() - due) / DAY)); out.push({ th: `เลยกำหนด ${d} วัน`, en: `${d}d overdue`, cls: "bg-rose-100 text-rose-700", icon: "i:clock", title }); }
  else if (due < t0 + DAY) out.push({ th: "ส่งภายในวันนี้", en: "Ship today", cls: "bg-amber-100 text-amber-800", icon: "i:clock", title });
  else if (due < t0 + 2 * DAY) out.push({ th: "ส่งภายในพรุ่งนี้", en: "Ship by tomorrow", cls: "bg-amber-50 text-amber-700", title });
  else { const dm = (loc: string) => new Date(r.ship_by_at as string).toLocaleDateString(loc, { day: "numeric", month: "short" }); out.push({ th: `ส่งภายใน ${dm("th-TH")}`, en: `Ship by ${dm("en-GB")}`, cls: "bg-slate-100 text-slate-600", title }); }
  return out;
}
function PackShipPill({ r }: { r: NoteRow }) {
  const t = useT();
  return (
    <div className="flex flex-col items-start gap-1">
      {packShip(r).map((p) => <span key={p.th} className={`${pillCls} items-center gap-1 ${p.cls}`} title={p.title}>{p.icon && <Icon value={p.icon} size={12} />}{t(p.th, p.en)}</span>)}
    </div>
  );
}
/** คำอธิบายป้าย (ข้อเสนอ 5) — กด ? ที่หัวคอลัมน์ */
function ShipLegend() {
  const t = useT();
  const row = (cls: string, th: string, en: string, dth: string, den: string) => <li className="flex items-start gap-2"><span className={`${pillCls} shrink-0 ${cls}`}>{t(th, en)}</span><span className="text-slate-600">{t(dth, den)}</span></li>;
  return (
    <div className="space-y-2">
      <div className="font-medium text-slate-800">{t("ร้าน / ขนส่ง อ่านยังไง", "How to read Shop / shipping")}</div>
      <ul className="space-y-1.5">
        {row("bg-sky-50 text-sky-700", "พิมพ์ใบปะหน้าแล้ว", "Label printed", "ร้านนัดขนส่งแล้ว ของยังไม่ได้แพ็ค", "Shipping arranged, not packed yet")}
        {row("bg-emerald-50 text-emerald-700", "แพ็คแล้ว 09:12", "Packed 09:12", "แพ็คจริงที่สถานีแพ็ค", "Really packed at the pack station")}
        {row("bg-emerald-50 text-emerald-700", "ส่งแล้ว", "Shipped", "ขนส่งรับของแล้ว", "Picked up by the carrier")}
        {row("bg-rose-100 text-rose-700", "แพ็คแล้ว แต่งานยังไม่เสร็จ", "Packed, work not done", "อันตราย: ของแพ็ค/ส่งไปแล้ว แต่สลัก/การ์ดยังไม่กดเสร็จ", "Danger: packed/shipped but the engraving/card isn't done")}
        {row("bg-rose-100 text-rose-700", "เลยกำหนด 1 วัน", "1d overdue", "เลยกำหนดส่งของร้านแล้ว", "Past the shop's ship-by date")}
        {row("bg-amber-100 text-amber-800", "ส่งภายในวันนี้", "Ship today", "ใกล้กำหนดส่ง (วันนี้/พรุ่งนี้ = เหลือง)", "Due soon (today/tomorrow = yellow)")}
      </ul>
    </div>
  );
}
function ProgressLegend() {
  const t = useT();
  const steps: [string, string, string, string][] = [
    ["1 รอสร้างคำสั่ง", "1 Waiting", "ต่อไป: สร้างคำสั่ง", "Next: create the instruction"],
    ["2 กรอกไม่ครบ", "2 Incomplete", "ต่อไป: กรอกช่องที่ขาด (กดคำว่า ขาด… เพื่อไปที่ช่องนั้น)", "Next: fill the missing field (click Missing… to jump there)"],
    ["3 รอพิมพ์", "3 To print", "ต่อไป: พิมพ์ใบสลัก / การ์ด", "Next: print the engrave sheet / card"],
    ["4 พิมพ์แล้ว", "4 Printed", "ต่อไป: ทำงานเสร็จแล้วกด เสร็จ", "Next: when the work is done, press Done"],
    ["5 เสร็จ", "5 Done", "งานพิเศษเสร็จแล้ว รอแพ็ค/ส่ง", "Special work done, waiting to pack/ship"],
  ];
  return (
    <div className="space-y-2">
      <div className="font-medium text-slate-800">{t("งานของเรา อ่านยังไง", "How to read Our work")}</div>
      <p className="text-slate-600">{t("แถบ 5 ช่อง = งานสลัก/การ์ดของเราไปถึงไหน · บรรทัด \"ต่อไป\" บอกสิ่งที่ต้องทำ พร้อมปุ่มกดทำได้เลย", "The 5-step bar shows how far our engraving/card work is · the \"Next\" line says what to do, with a button to do it")}</p>
      <ul className="space-y-1">{steps.map(([a, b, c, d]) => <li key={a} className="flex gap-2"><span className="w-24 shrink-0 font-medium text-slate-700">{t(a, b)}</span><span className="text-slate-600">{t(c, d)}</span></li>)}</ul>
      <p className="text-slate-500">{t("ป้ายเล็ก ใบสลัก/การ์ด: เขียว = พิมพ์แล้ว · แดง = ยังไม่พิมพ์", "Small sheet/card chips: green = printed · red = not printed")}</p>
    </div>
  );
}

const SELLER_CHAT: Record<string, { label: string; label_en: string; href: string }> = {
  shopee: { label: "เปิดแชทใน Shopee Seller Centre", label_en: "Open chat in Shopee Seller Centre", href: "https://seller.shopee.co.th/webchat/conversations" },
  tiktok: { label: "เปิด TikTok Seller Center", label_en: "Open TikTok Seller Center", href: "https://seller-th.tiktok.com/" },
  lazada: { label: "เปิด Lazada Seller Center", label_en: "Open Lazada Seller Center", href: "https://sellercenter.lazada.co.th/" },
};

/** การ์ด หรือ ห่อ — แยกป้าย (เจ้าของสั่ง 2026-12-17 "มีการ์ดก็ขึ้นการ์ดอย่างเดียว มีห่อก็ขึ้นห่ออย่างเดียว")
 *  card/wrap = มีงานนั้นแน่ · cmdCard/cmdWrap = มีป้ายคำสั่งนั้นแล้ว (ไม่ต้องซ้ำ) · ทั้งคู่ไม่ชัด (เช่นเขียนแค่ "ของขวัญ") = ป้ายรวม "การ์ด / ห่อ" */
function cardWrapOf(r: NoteRow): { card: boolean; wrap: boolean; cmdCard: boolean; cmdWrap: boolean } {
  const cmds = r.instructions.flatMap((i) => i.commands);
  const cmdWrap = cmds.some((c) => /ห่อ/.test(c));
  const cmdCard = cmds.some((c) => /การ์ด/.test(c) && !/ห่อ/.test(c));
  const card = cmdCard || r.cards.length > 0 || noteGiftWants(r.note).card;
  const wrap = cmdWrap || !!r.special_wrap?.length || noteGiftWants(r.note).wrap;
  return { card, wrap, cmdCard, cmdWrap };
}

/** งานของแถว: สินค้าสลัก (ยังไม่มีคำสั่ง) + คำสั่งที่สร้างแล้ว + ป้ายแชท */
function WorkCell({ r, compact = false }: { r: NoteRow; compact?: boolean }) {
  const its = r.engrave.items;
  const engIns = r.instructions.filter((i) => i.engrave && i.engrave_text);
  const t = useT();
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap gap-1">
        {r.kind.chat && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">{t("แจ้งทางแชท", "Via chat")}</span>}
        {!!r.special_wrap?.length && <span className="rounded-full bg-pink-100 px-2 py-0.5 text-[11px] font-medium text-pink-800" title={r.special_wrap.join(", ")}>{t("ห่อพิเศษ", "Special wrap")} {r.special_wrap[0]}</span>}
        {r.kind.card && (() => {
          const cw = cardWrapOf(r);
          const pill = (k: string, th: string, en: string, cls: string) => <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${cls}`}>{t(th, en)}</span>;
          if (!cw.card && !cw.wrap) return pill("cw", "การ์ด / ห่อ", "Card / wrap", "bg-rose-50 text-rose-700");
          return <>
            {cw.card && !cw.cmdCard && pill("c", "การ์ด", "Card", "bg-rose-50 text-rose-700")}
            {cw.wrap && !cw.cmdWrap && !r.special_wrap?.length && pill("w", "ห่อ", "Wrap", "bg-pink-50 text-pink-700")}
          </>;
        })()}
        {/* ชี้ชื่อสลัก = เด้งรูปจริง (รุ่นที่ตั้งตำแหน่งแล้ว · ข้อเสนอ 6 · 2026-12-12) */}
        {engIns.map((i) => (
          <EngraveLookHover key={i.id} sku={i.sku} text={i.engrave_text ?? ""} type={i.engrave_type} position={i.engrave_position} font={i.engrave_font}>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{t("สลัก", "Engrave")}: {i.engrave_text}{i.engrave_type ? ` · ${i.engrave_type}` : ""}</span>
          </EngraveLookHover>
        ))}
        {r.instructions.flatMap((i) => i.commands.map((c) => <span key={`${i.id}${c}`} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{commandSummary(c, i.command_details?.[c])}</span>))}
        {(() => { const a = r.instructions.map((i) => instructionAddress(i.command_details)).find(Boolean); return a ? <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800" title={a}><Icon name="map-pin" className="h-3 w-3" />{t("ส่งที่อื่น", "Ships elsewhere")}</span> : null; })()}
      </div>
      {!engIns.length && its.slice(0, compact ? 2 : 3).map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1">
          <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{it.decoded ? [t("สลัก", "Engrave"), it.decoded.type, it.decoded.position].filter(Boolean).join(" · ") : t("สลักชื่อ", "Engraving")}</span>
          <span className="font-mono text-[11px] text-slate-500">{it.sku_code ?? it.parent_code ?? ""}{it.qty > 1 ? ` ×${it.qty}` : ""}</span>
        </div>
      ))}
    </div>
  );
}

function NoteCell({ r }: { r: NoteRow }) {
  const chat = r.instructions.find((i) => i.via_chat && i.chat_note)?.chat_note;
  const t = useT();
  if (r.engrave.needs_name) return <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[12px] font-medium text-rose-700"><Icon value="i:alert-triangle" /> {t("ลูกค้าไม่บอกชื่อที่จะสลัก", "Customer didn't give a name to engrave")}</span>;
  if (!r.note) return chat ? <span className="text-[12px] text-amber-800">{t("แชท", "Chat")}: {chat}</span> : <span className="text-[12px] text-slate-400">{t("ไม่มีหมายเหตุ", "No note")}{r.status === "shipped" ? t(" (ส่งแล้ว)", " (shipped)") : r.status === "cancelled" ? t(" (ยกเลิก)", " (cancelled)") : ""}</span>;
  const nc = r.engrave.note_check;
  if (nc) return <NoteEngraveWarn note={r.note} nc={nc} />;
  return <span className="whitespace-pre-line text-[13px] text-amber-900">{r.note}</span>;
}

/** ข้อความลูกค้า + เตือนตัวที่เครื่องสลักทำไม่ได้ (แบบ A + ข้อ 1-4 · เจ้าของเลือก 2026-12-22)
 *  ไฮไลต์ตัวนั้นแดงในข้อความ · ป้ายเตือน · ตัวที่ใช้แทนได้ · ปุ่มคัดลอกข้อความทักลูกค้า
 *  ชื่อในคำสั่งแก้เป็นตัวที่พิมพ์ได้แล้ว = ป้ายเทา "ใช้ชื่อนี้แทนแล้ว" (ไม่เตือน) */
function NoteEngraveWarn({ note, nc }: { note: string; nc: NonNullable<ReturnType<typeof noteEngraveCheck>> }) {
  const t = useT();
  const seg = (() => { try { return Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(note), (x) => x.segment); } catch { return Array.from(note); } })();
  const list = nc.bad.map((c) => `“${c}”`).join(" ");
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="whitespace-pre-line text-[13px] text-amber-900">
        {nc.fixed ? note : seg.map((c, i) => (nc.bad.includes(c) ? <mark key={i} className="rounded bg-rose-100 px-0.5 font-semibold text-rose-700">{c}</mark> : <span key={i}>{c}</span>))}
      </span>
      {nc.fixed
        ? <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600" title={t(`ข้อความลูกค้ามี ${list} ที่เครื่องสลักทำไม่ได้ — ชื่อในคำสั่งแก้แล้ว`, `The customer's message has ${list} the machine can't engrave — the name in the instruction is fixed`)}>
            <Icon value="i:check" />{t(`ใช้ “${nc.fixed}” แทนแล้ว`, `Using “${nc.fixed}” instead`)}
          </span>
        : <>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
              <Icon value="i:alert-triangle" />{t(`เครื่องพิมพ์ไม่ได้: ${list} · ถามลูกค้าก่อน`, `Machine can't engrave: ${list} · ask the customer first`)}
            </span>
            {nc.suggest && <span className="text-[11px] text-slate-600">{t("ใช้แทนได้:", "Could use instead:")} <b className="font-medium">{nc.suggest}</b></span>}
            {nc.msg && <CopyButton value={t(nc.msg, nc.msg_en)} label={t("ข้อความทักลูกค้า", "Message for customer")} doneLabel={t("คัดลอกแล้ว", "Copied")} title={t("คัดลอกข้อความถามลูกค้าเรื่องตัวที่สลักไม่ได้", "Copy a message asking the customer about the unsupported characters")} />}
          </>}
    </div>
  );
}

const WORK_PILL: Record<NoteRow["work"], { label: string; label_en: string; cls: string }> = {
  none: { label: "ยังไม่สร้างคำสั่ง", label_en: "No instruction yet", cls: "bg-slate-100 text-slate-600" },
  todo: { label: "คำสั่งยังไม่ทำ", label_en: "Instruction not done", cls: "bg-amber-50 text-amber-700" },
  done: { label: "เสร็จ", label_en: "Done", cls: "bg-emerald-50 text-emerald-700" },
};
/** ความคืบหน้า 5 ขั้น (แบบ B · เจ้าของเลือก 2026-12-14 แทนป้าย+บรรทัดพิมพ์ที่อัดในช่องเดียว "ดูยาก")
 *  แถบ 5 ช่อง + "n/5 ชื่อขั้น" (ชี้ = คำอธิบายขั้น) · ขั้น 2 มี "ขาด…" กดแล้วเปิดลิ้นชักตรงช่องนั้น · ไอคอนพิมพ์ ใบสลัก/การ์ด (เขียว = พิมพ์แล้ว · แดง = ยังไม่) */
const STAGE_BAR: Record<InsStage, string> = { waiting: "bg-slate-400", incomplete: "bg-amber-500", print: "bg-sky-500", wait: "bg-violet-500", done: "bg-emerald-500" };
const STAGE_TEXT: Record<InsStage, string> = { waiting: "text-slate-600", incomplete: "text-amber-800", print: "text-sky-800", wait: "text-violet-700", done: "text-emerald-700" };
/** ป้าย "สลัก 2/4" (สลักหลายชิ้น · เจ้าของเลือก 2026-12-17 ข้อเสนอ 4) — ชื่อที่ใส่แล้ว / ชิ้นที่ลูกค้าสั่ง
 *  โชว์เมื่อออเดอร์มีชิ้นสลักมากกว่า 1 · ไม่ครบ = สีเหลือง กดแล้วเปิดชิ้นที่ยังขาดชื่อ (ยังไม่มีใบ = เปิดใบใหม่ของชิ้นที่เหลือ) */
function engraveCount(r: NoteRow): { named: number; total: number } | null {
  const ordered = r.engrave.items.reduce((n, i) => n + Math.max(1, Number(i.qty) || 1), 0);
  const ins = r.instructions.filter((i) => i.engrave);
  const total = Math.max(ordered, ins.length);
  if (total < 2) return null;
  return { named: ins.filter((i) => (i.engrave_text ?? "").trim()).length, total };
}
function EngraveCountPill({ r, onOpen }: { r: NoteRow; onOpen?: () => void }) {
  const t = useT();
  const c = engraveCount(r);
  if (!c) return null;
  const ok = c.named >= c.total;
  const cls = `inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`;
  const label = <><Icon name={ok ? "check" : "signature"} className="h-3 w-3" />{t(`สลัก ${c.named}/${c.total}`, `Engrave ${c.named}/${c.total}`)}</>;
  const title = ok ? t("ใส่ชื่อสลักครบทุกชิ้นแล้ว", "Every piece has an engraving name") : t(`ยังขาดชื่อสลัก ${c.total - c.named} ชิ้น — กดเพื่อไปใส่`, `${c.total - c.named} piece(s) still need a name — click to fill in`);
  return !ok && onOpen
    ? <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} title={title} className={`${cls} underline decoration-amber-400 underline-offset-2 hover:bg-amber-200`}>{label}</button>
    : <span title={title} className={cls}>{label}</span>;
}
type NextAct = { create?: () => void; print?: (kind: "engrave" | "card") => void; done?: () => void };
function ProgressCell({ r, onMissing, onEngrave, act }: { r: NoteRow; onMissing?: (field: string) => void; onEngrave?: () => void; act?: NextAct }) {
  const st = r.stage;
  const t = useT();
  const p = r.print;
  const printKind: "engrave" | "card" = p.engrave_total > p.engrave_printed ? "engrave" : "card";
  const btn = (label: string, on: (() => void) | undefined, icon: string) => on
    ? <button type="button" onClick={(e) => { e.stopPropagation(); on(); }} className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700 hover:bg-sky-50"><Icon value={icon} size={12} />{label}</button>
    : null;
  /** บรรทัด "ต่อไป" ของแต่ละขั้น */
  const next = !st ? null
    : st === "waiting" ? { txt: t("สร้างคำสั่ง", "create the instruction"), b: btn(t("สร้างคำสั่ง", "Create"), act?.create, "i:plus") }
    : st === "incomplete" ? { txt: t("กรอกช่องที่ขาด", "fill the missing field"), b: null }
    : st === "print" ? { txt: printKind === "engrave" ? t("พิมพ์ใบสลัก", "print the engrave sheet") : t("พิมพ์การ์ด", "print the card"), b: btn(printKind === "engrave" ? t("พิมพ์ใบสลัก", "Print sheet") : t("พิมพ์การ์ด", "Print card"), act?.print ? () => act.print?.(printKind) : undefined, "i:printer") }
    : st === "wait" ? { txt: t("ทำงานเสร็จแล้วกด เสร็จ", "press Done when finished"), b: btn(t("เสร็จ", "Done"), act?.done, "i:check") }
    : null;
  if (!st) return <div className="flex flex-col items-start gap-1"><WorkPill r={r} /><EngraveCountPill r={r} onOpen={onEngrave} /><PrintIcons r={r} /></div>;
  const info = INS_STAGE_INFO[st];
  const miss = r.missing ?? [];
  const hint = t(info.hint, info.hint_en);
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <div className="flex w-full max-w-[9rem] gap-0.5" title={hint} role="img" aria-label={`${info.no}/5 ${t(info.label, info.label_en)}`}>
        {INS_STAGES.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i < info.no ? STAGE_BAR[st] : "bg-slate-200"}`} />)}
      </div>
      {next
        ? <span className="text-[12px] leading-tight text-slate-700" title={`${info.no}/5 ${t(info.label, info.label_en)} — ${hint}`}>{t("ต่อไป:", "Next:")} <b className={`font-medium ${STAGE_TEXT[st]}`}>{next.txt}</b></span>
        : <span className={`inline-flex items-center gap-1 text-[12px] font-medium leading-tight ${STAGE_TEXT[st]}`} title={hint}><Icon value="i:check" />{t("งานพิเศษเสร็จแล้ว", "Special work done")}</span>}
      {next?.b}
      {st === "incomplete" && miss.map((m) => {
        // ชื่อสลักรอลูกค้าตอบ = ป้ายแดง ไม่ใช่ "ขาด…" (มีชื่อแล้ว แต่ต้องถามลูกค้าก่อน)
        const ask = m === ENGRAVE_ASK_MISSING;
        const txt = ask ? t(m, "Engraving name: ask customer") : `${t("ขาด", "Missing: ")}${m === "ชื่อที่จะสลัก" ? t(m, "name to engrave") : m}`;
        const tone = ask ? "text-rose-700 decoration-rose-300 hover:text-rose-800" : "text-amber-800 decoration-amber-300 hover:text-amber-900";
        return onMissing
          ? <button key={m} type="button" onClick={(e) => { e.stopPropagation(); onMissing(m); }} title={t("เปิดคำสั่งตรงช่องนี้", "Open the instruction at this field")} className={`text-left text-[11px] font-medium underline underline-offset-2 ${tone}`}>{ask && <Icon value="i:message-circle" className="mr-0.5 inline h-3 w-3" />}{txt}</button>
          : <span key={m} className={`text-[11px] ${ask ? "text-rose-700" : "text-amber-800"}`}>{txt}</span>;
      })}
      <EngraveCountPill r={r} onOpen={onEngrave} />
      {(r.instructions.length > 1 || r.closed) && <span className="text-[10px] text-slate-400">{[r.instructions.length > 1 ? `${r.instructions.length} ${t("คำสั่ง", "instructions")}` : "", r.closed ? (r.status === "cancelled" ? t("ออเดอร์ยกเลิก", "Order cancelled") : r.status === "shipped" ? t("ส่งแล้ว", "Shipped") : t("แพ็คแล้ว", "Packed")) : ""].filter(Boolean).join(" · ")}</span>}
      {st !== "print" && <PrintIcons r={r} />}
    </div>
  );
}
/** ไอคอนพิมพ์ ใบสลัก / การ์ด — เขียว ✓ = พิมพ์แล้ว · แดง = ยังไม่พิมพ์ · ชี้ = จำนวน + เวลาพิมพ์ล่าสุด */
function PrintIcons({ r }: { r: NoteRow }) {
  const p = r.print;
  const t = useT();
  if (p.state === "none") return null;
  const chip = (key: string, label: string, printed: number, total: number, last: string | null) => {
    const ok = printed >= total;
    const count = total > 1 ? ` ${printed}/${total}` : "";
    return (
      <span key={key} title={`${label} ${ok ? t("พิมพ์แล้ว", "printed") : t("ยังไม่พิมพ์", "not printed")}${count}${last ? ` · ${t("ล่าสุด", "last")} ${fmt(last)}` : ""}`}
        className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ${ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
        <Icon value={ok ? "i:check" : "i:printer"} />{label}{count}
      </span>
    );
  };
  return (
    <div className="flex flex-wrap gap-1">
      {p.engrave_total > 0 && chip("e", t("ใบสลัก", "Engrave sheet"), p.engrave_printed, p.engrave_total, p.engrave_last)}
      {p.card_total > 0 && chip("c", t("การ์ด", "Card"), p.card_printed, p.card_total, null)}
    </div>
  );
}
function WorkPill({ r }: { r: NoteRow }) {
  const w = WORK_PILL[r.work];
  const t = useT();
  return <div className="flex flex-col items-start gap-0.5"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${w.cls}`}>{t(w.label, w.label_en)}</span>{r.instructions.length > 1 && <span className="text-[10px] text-slate-400">{r.instructions.length} {t("คำสั่ง", "instructions")}</span>}{r.closed && <span className="text-[10px] text-slate-400">{r.status === "cancelled" ? t("ออเดอร์ยกเลิก", "Order cancelled") : r.status === "shipped" ? t("ส่งแล้ว", "Shipped") : t("แพ็คแล้ว", "Packed")}</span>}</div>;
}
/** ฟอร์มคำสั่ง + ใบสลัก โหลดแยก (perf-check 2027-01-01) — ฟอร์มโหลดรอไว้ตอนหน้าว่าง กดงานแล้วขึ้นเลย */
const FormLoading = () => <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/10"><LoadingState /></div>;
const loadInstructionForm = () => import("./instruction-form");
const InstructionForm = nextDynamic(() => loadInstructionForm().then((m) => m.InstructionForm), { ssr: false, loading: FormLoading });
const EngravePrintPreview = nextDynamic(() => import("./engrave-print-preview").then((m) => m.EngravePrintPreview), { ssr: false, loading: FormLoading });
const PRELOAD = [loadInstructionForm];
/** ตารางกลางโหลดทีหลัง (ตัวตาราง+ตัวเรียง/กรอง ~49KB) — เริ่มโหลดพร้อมดึงข้อมูลตอนเปิดหน้า ระหว่างนั้นเห็น "กำลังโหลด" อยู่แล้ว
 *  ไม่ให้หน้าเกินเพดานขนาดโค้ด 700KB (perf-check 2026-12-14 วัดได้ 741KB) */
const loadDataTable = () => import("@/components/data-table");
const DataTable = nextDynamic(() => loadDataTable().then((m) => ({ default: m.DataTable })), { ssr: false, loading: () => <LoadingState /> }) as unknown as typeof import("@/components/data-table").DataTable;
/** แถวของตารางกลาง = แถวเดิม + ข้อความล้วนของแต่ละช่อง (ใช้ค้น · กรอง · ส่งออก Excel — ตารางกลางส่งออกค่าตามชื่อคอลัมน์) */
type GridRow = NoteRow & { _group?: NoteRowGroup | null; _search: string; order_txt: string; work_txt: string; note_txt: string; stage_txt: string; print_txt: string; ship_txt: string };
type TFn = (th: string, en: string) => string;
/** ช่องค้นของตาราง (ค่าคงที่ — ส่ง array ใหม่ทุกรอบ ตารางจะกรองใหม่ทุกครั้งที่หน้าวาดใหม่) */
const GRID_SEARCH_KEYS: (keyof GridRow)[] = ["_search"];
const cmpStr = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
function toGridRow(r: NoteRow, t: TFn): GridRow {
  const engIns = r.instructions.filter((i) => i.engrave && i.engrave_text);
  const work = [
    r.kind.chat ? t("แจ้งทางแชท", "Via chat") : "",
    r.special_wrap?.length ? `${t("ห่อพิเศษ", "Special wrap")} ${r.special_wrap.join(", ")}` : "",
    r.kind.card ? t("การ์ด / ห่อ", "Card / wrap") : "",
    ...engIns.map((i) => `${t("สลัก", "Engrave")}: ${i.engrave_text}${i.engrave_type ? ` · ${i.engrave_type}` : ""}`),
    ...r.instructions.flatMap((i) => i.commands.map((c) => commandSummary(c, i.command_details?.[c]))),
    ...(engIns.length ? [] : r.engrave.items.map((it) => `${t("สลัก", "Engrave")} ${it.sku_code ?? it.parent_code ?? ""}${it.qty > 1 ? ` ×${it.qty}` : ""}`)),
  ].filter(Boolean).join(" · ");
  const chat = r.instructions.find((i) => i.via_chat && i.chat_note)?.chat_note;
  const p = r.print;
  const printTxt = [
    p.engrave_total > 0 ? `${t("ใบสลัก", "Engrave sheet")} ${p.engrave_printed >= p.engrave_total ? t("พิมพ์แล้ว", "printed") : t("ยังไม่พิมพ์", "not printed")} ${p.engrave_printed}/${p.engrave_total}` : "",
    p.card_total > 0 ? `${t("การ์ด", "Card")} ${p.card_printed >= p.card_total ? t("พิมพ์แล้ว", "printed") : t("ยังไม่พิมพ์", "not printed")} ${p.card_printed}/${p.card_total}` : "",
  ].filter(Boolean).join(" · ");
  const ps = packShip(r);
  return {
    ...r,
    _search: `${r.order_no ?? ""} ${r.note ?? ""} ${r.customer_name ?? ""} ${r.platform ?? ""} ${r.engrave.items.map((i) => i.sku_code ?? "").join(" ")} ${r.instructions.map((i) => `${i.engrave_text ?? ""} ${i.sku ?? ""} ${i.chat_note ?? ""}`).join(" ")}`,
    order_txt: [r.platform, r.brand_name, r.order_no, r.ordered_at ? fmt(r.ordered_at) : ""].filter(Boolean).join(" · "),
    work_txt: work,
    note_txt: r.engrave.needs_name ? t("ลูกค้าไม่บอกชื่อที่จะสลัก", "Customer didn't give a name to engrave") : r.note || (chat ? `${t("แชท", "Chat")}: ${chat}` : ""),
    stage_txt: r.stage ? `${INS_STAGE_INFO[r.stage].no}/5 ${t(INS_STAGE_INFO[r.stage].label, INS_STAGE_INFO[r.stage].label_en)}` : t(WORK_PILL[r.work].label, WORK_PILL[r.work].label_en),
    print_txt: printTxt,
    ship_txt: ps.map((x) => t(x.th, x.en)).join(" · "),
  };
}
/** ช่องร้าน / ออเดอร์ (เหมือนเดิม — เจ้าของบอกใช้ง่ายดี) */
function OrderCell({ r, group }: { r: NoteRow; group?: NoteRowGroup | null }) {
  const t = useT();
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-1"><PlatformBadge code={r.platform_code} name={r.platform} size="xs" />{r.brand_name && <span className="truncate text-[10px] text-slate-400" title={r.brand_name}>{r.brand_name}</span>}</div>
      <div className="mt-0.5 truncate font-mono text-[12px] text-slate-800" title={r.order_no ?? ""}>{r.order_no}</div>
      <div className="text-[11px] text-slate-400">{fmt(r.ordered_at)}{!orderRow(r) ? t(" · ไม่ผูกศูนย์ออเดอร์", " · not linked to an order") : ""}</div>
      {group && <GroupPill group={group} />}
    </div>
  );
}
/** ป้ายบอกว่าแถวอยู่กลุ่มไหน — โชว์เฉพาะตอนค้นทุกกลุ่ม (เจ้าของเลือกแบบ B 2026-12-17) */
function GroupPill({ group }: { group: NoteRowGroup }) {
  const t = useT();
  const g = NOTE_ROW_GROUP_LABEL[group];
  return <span className={`mt-0.5 inline-block whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium ${g.cls}`} title={t("อยู่ในกลุ่มนี้", "In this group")}>{t(g.th, g.en)}</span>;
}

function NotesList({ tab, kind, days, range, dateField, searchAddon, onLocalCounts, openIns, onCounts, pullSignal = 0, spec, phone }: {
  /** มือถือ: แถวขั้นงาน + ปุ่มกรอง วางรวมกับช่องค้นหาเป็นแถบเดียว · null = จอคอม */
  phone: { chips: ReactNode; filterBtn: ReactNode; showTools: boolean } | null;
  pullSignal?: number;
  /** ชุดคำสั่งที่ตั้งเอง (การ์ดชนิดงานตามคำสั่ง) */
  spec: KindSpec;
  tab: GiftInboxTab; kind: GiftInboxKind; days: number; openIns?: string | null; onCounts: (c: Partial<Counts>) => void;
  /** ช่วงวันที่ + กรองตามวันไหน (เจ้าของเลือก 2026-12-17) · null = ไม่กรองในเครื่อง */
  range: { from: string; to: string } | null; dateField: NoteDateField;
  /** ช่องวันที่ที่วางข้างช่องค้นหาของตาราง */
  searchAddon?: ReactNode;
  /** ตัวเลขการ์ดทั้งหมด คิดจากแถวหลังกรองวันที่ (ชนิดงาน = นับในขั้นที่เลือก) */
  onLocalCounts: (c: Record<string, number> | null) => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const canEdit = usePermission("order_ops.edit");
  const canManage = usePermission("order_ops.manage");
  const t = useT();
  const canDeleteIns = usePermission("order_ops.delete");
  /** มือถือ: ปุ่ม "ย้อนกลับ" อยู่นานกว่าจอคอม (10 วิ) — ต้องละนิ้วขึ้นไปกดบนจอ */
  const undoOpts = phone ? { ms: 10_000 } : undefined;
  /** มือถือ: งานที่เปิดแผ่นรายละเอียดอยู่ + สินค้า/รูปของการ์ดที่วาดอยู่ */
  const [sheetId, setSheetId] = useState<string | null>(null);
  const closeSheet = () => setSheetId(null);
  const { products, see } = useJobProducts();
  // ความเร็ว (2026-12-15): โหลดทุกแถวของช่วงวันครั้งเดียว (full=1) แล้วคัดตามการ์ด/แท็บในเครื่อง — กดสลับขึ้นทันที
  //   โหลดใหม่เฉพาะเปลี่ยนช่วงวัน หรือหลังบันทึก · ระหว่างโหลดใหม่ตารางเดิมยังโชว์อยู่ (ไม่ล้างจอ)
  const [allRows, setAllRows] = useState<NoteRow[] | null>(null);
  const [allSuggest, setAllSuggest] = useState<{ id: string; code: string | null; name: string | null }[]>([]);
  /** แถวในช่วงวันที่เลือก — ทั้งตารางและตัวเลขการ์ดใช้ชุดนี้ จะได้ตรงกันเสมอ (ข้อ 5) */
  const dated = useMemo(() => (allRows ? filterNoteRowsByDate(allRows, range, dateField) : null), [allRows, range, dateField]);
  const rows = useMemo(() => (dated ? filterNoteRows(dated, tab, kind, Date.now(), spec) : null), [dated, tab, kind, spec]);
  const onLocalRef = useRef(onLocalCounts); onLocalRef.current = onLocalCounts;
  useEffect(() => { onLocalRef.current(dated ? countNoteRowsLocal(dated, tab, Date.now(), spec) : null); }, [dated, tab, spec]);
  // ค้นทุกกลุ่ม (เจ้าของเลือกแบบ B 2026-12-17 — เคยงง ค้นเลขออเดอร์ที่ร้านแพ็กแล้วใน "ค้างทั้งหมด" ไม่เจอ)
  //   พิมพ์ค้น = ค้นจากทุกแถวในช่วงวัน ไม่สนการ์ด/แท็บที่เลือก + ป้ายบอกกลุ่มในแถว · กด "ดูเฉพาะกลุ่มที่เลือก" = ค้นในกลุ่มเดิม
  const [search, setSearch] = useState("");
  const [searchOnlyTab, setSearchOnlyTab] = useState(false);
  const q = search.trim().toLowerCase();
  const searchAll = !!q && !searchOnlyTab;
  useEffect(() => { if (!q) setSearchOnlyTab(false); }, [q]);
  const suggest = kind === "engrave" || tab === "engrave_missing" ? allSuggest : [];
  const [err, setErr] = useState<string | null>(null);
  /** เปลี่ยนค่า = ล้างแถวที่ติ๊กในตารางกลาง (selectionResetKey) */
  const [resetKey, setResetKey] = useState(0);
  const [chatFor, setChatFor] = useState<NoteRow | null>(null);
  const [insFor, setInsFor] = useState<InsPrefill | null>(null);
  const [insRow, setInsRow] = useState<Ins | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  /** แถว (ออเดอร์) ที่เปิดลิ้นชักอยู่ — ไฮไลต์ในตาราง + ลูกศรเลื่อนใบ (สเปก 7.3) */
  const [openFor, setOpenFor] = useState<string | null>(null);
  /** ช่องที่ต้องเลื่อนไปหลังเปิดลิ้นชัก (กดป้าย "ขาด…" ในตาราง · ข้อเสนอ 2) */
  const [focusField, setFocusField] = useState<string | null>(null);
  const visibleRef = useRef<NoteRow[]>([]);
  const { options: opsOptions, reload: reloadOpsOptions } = useOpsOptions();
  const onCountsRef = useRef(onCounts); onCountsRef.current = onCounts;

  /** เลขรอบโหลด — คำตอบของรอบเก่าที่มาช้า (เช่น เปลี่ยนช่วงวันรัว ๆ) ไม่ทับรอบใหม่ */
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setErr(null);
    try {
      const j = await gcJson<{ rows: NoteRow[]; counts: Counts; suggest?: { id: string; code: string | null; name: string | null }[] }>(`/api/order-gift-cards?view=notes&full=1&days=${days}`);
      if (seq !== loadSeq.current) return null;
      setAllRows(j.rows); setAllSuggest(j.suggest ?? []); onCountsRef.current(j.counts);
      return j.rows;
    } catch (e) { if (seq === loadSeq.current) setErr((e as Error).message); return null; }
  }, [days]);
  // เปลี่ยนช่วงวัน = ข้อมูลคนละชุด → ล้างแล้วโหลดใหม่ · เปลี่ยนการ์ด/แท็บ = คัดในเครื่อง ไม่ต้องโหลด
  useEffect(() => { setAllRows(null); void load(); }, [load]);
  useEffect(() => { setResetKey((k) => k + 1); }, [tab, kind, days, range, dateField]);
  // หลังกด "ดึงออเดอร์ตอนนี้" (ข้อเสนอ 5 · 2026-12-17): โหลดใหม่โดยไม่ล้างหน้า → แถวที่เพิ่งเข้ามา = ไฮไลต์เหลือง 30 วิ + บอกจำนวน
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const allRowsRef = useRef(allRows); allRowsRef.current = allRows;
  const freshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenSignal = useRef(pullSignal);
  useEffect(() => {
    if (pullSignal === seenSignal.current) return; // เปิดหน้าใหม่/โหลดใหม่ = ไม่นับ · นับเฉพาะตอนเพิ่งกดดึง
    seenSignal.current = pullSignal;
    const before = new Set((allRowsRef.current ?? []).map((r) => r.id));
    void load().then((list) => {
      if (!list) return;
      const neu = list.filter((r) => !before.has(r.id) && !r.not_special);
      if (neu.length) toast.success(t(`เข้ามาเป็นงานพิเศษใหม่ ${neu.length} งาน (แถวสีเหลือง)`, `${neu.length} new special job(s) (yellow rows)`));
      else toast.info(t("ไม่มีงานพิเศษใหม่", "No new special jobs"));
      setFresh(new Set(neu.map((r) => r.id)));
      if (freshTimer.current) clearTimeout(freshTimer.current);
      freshTimer.current = setTimeout(() => setFresh(new Set()), 30_000);
    });
  }, [pullSignal, load, toast, t]);
  useEffect(() => () => { if (freshTimer.current) clearTimeout(freshTimer.current); }, []);

  /** เปิดคำสั่งที่มีอยู่ (โหลดใบเต็ม) */
  const openExisting = useCallback(async (id: string) => {
    setOpening(id);
    try { const j = await gcJson<{ row: Ins }>(`/api/order-ops?t=instructions&id=${id}`); setInsFor(null); setInsRow(j.row); }
    catch (e) { toast.error((e as Error).message); }
    finally { setOpening(null); }
  }, [toast]);
  const openedRef = useRef<string | null>(null);
  useEffect(() => { if (openIns && openedRef.current !== openIns) { openedRef.current = openIns; void openExisting(openIns); } }, [openIns, openExisting]);

  // กดแถว = ป๊อปคำสั่งพิเศษ: มีคำสั่งแล้ว → เปิดแก้ใบแรก · ยังไม่มี → เปิดใหม่กรอกจากออเดอร์ให้แล้ว (บันทึกเมื่อกด "บันทึก")
  const openRow = (r: NoteRow, sku?: string | null, focus?: string) => {
    if (r.id.startsWith("card:")) { router.push(`/order-ops/gift-cards/edit?id=${r.id.slice(5)}`); return; }
    setOpenFor(r.id);
    setFocusField(focus ?? null);
    if (r.instructions.length && sku === undefined) { void openExisting(r.instructions[0].id); return; }
    const it = sku !== undefined ? null : r.engrave.items[0];
    setInsRow(null);
    setInsFor({
      order_no: r.order_no ?? "", platform: r.platform ?? "", customer_name: r.customer_name ?? "", platform_order_id: r.id,
      sku: it?.sku_code ?? "", engrave: r.kind.engrave, engrave_text: r.kind.engrave ? extractEngraveText(r.note) || "" : "",
      ...(it?.decoded?.type ? { engrave_type: it.decoded.type } : {}), ...(it?.decoded?.position ? { engrave_position: it.decoded.position } : {}),
      note: r.note ? `ลูกค้าเขียน: ${r.note.slice(0, 480)}` : "",
    });
  };

  // ลิ้นชัก: ใบก่อน/ถัดไปตามลำดับที่เห็นในตาราง (ข้ามการ์ดไม่ผูกออเดอร์ — เปิดหน้าแก้การ์ดแยก)
  //   ส่งให้ Drawer กลาง (ปุ่ม ▲ n/N ▼ + ลูกศร ↑↓ ในตัว)
  const navRows = visibleRef.current.filter((x) => !x.id.startsWith("card:"));
  const openRowObj = openFor ? (allRows ?? []).find((x) => x.id === openFor) ?? null : null;
  const closeIns = () => { setInsFor(null); setInsRow(null); setOpenFor(null); setFocusField(null); };
  /** กดป้าย "สลัก 2/4": เปิดชิ้นแรกที่ยังไม่มีชื่อ · ทุกใบมีชื่อแต่ยังไม่ครบจำนวนที่สั่ง = เปิดใบใหม่ (ติ๊กชิ้นที่เหลือให้เอง) */
  const openEngraveGap = (r: NoteRow) => {
    const gap = r.instructions.find((i) => i.engrave && !(i.engrave_text ?? "").trim());
    if (gap) { setOpenFor(r.id); setFocusField("ชื่อที่จะสลัก"); void openExisting(gap.id); return; }
    openRow(r, null);
  };

  /** ไม่ใช่งานพิเศษ (ซ่อน) / กลับเป็นงานพิเศษ — หลายออเดอร์ได้ · ย้อนกลับจากแจ้งผลมุมจอ (ข้อ 1) */
  const setNotSpecial = async (list: NoteRow[], value: boolean) => {
    const ids = list.filter(isOrderRow).map((r) => r.id);
    if (!ids.length) { toast.warning(t("คำสั่งที่ไม่ผูกศูนย์ออเดอร์ซ่อนไม่ได้ — ลบคำสั่งแทน", "Instructions not linked to an order can't be hidden — delete the instruction instead")); return; }
    // ยืนยันก่อนซ่อน (เจ้าของสั่ง 2026-11-29 กันกดผิด) · ย้อนได้จากแจ้งผล / หน้า "ไม่ใช่งานพิเศษ"
    if (value && !(await askConfirm({
      title: ids.length > 1 ? t(`ตั้ง ${ids.length} ออเดอร์ว่า "ไม่ใช่งานพิเศษ"?`, `Mark ${ids.length} orders as "not special"?`) : t(`ออเดอร์ ${list[0]?.order_no ?? ""} ไม่ใช่งานพิเศษ?`, `Mark order ${list[0]?.order_no ?? ""} as not special?`),
      message: t("ซ่อนจากรายการงานพิเศษ — ดูคืน/กลับเป็นงานพิเศษได้ที่ลิงก์ “ที่กดไม่ใช่งานพิเศษ” ใต้ตัวเลข", "Hides it from special jobs — view or restore it from the “Marked not special” link under the numbers"),
      confirmText: t("ใช่ ไม่ใช่งานพิเศษ", "Yes, not special"),
    }))) return;
    try {
      await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "not_special", order_ids: ids, value }) });
      setResetKey((k) => k + 1);
      void load();
      toast.undo(value ? t(`ซ่อน ${ids.length} ออเดอร์แล้ว (ไม่ใช่งานพิเศษ)`, `Hid ${ids.length} orders (not special)`) : t(`กลับเป็นงานพิเศษ ${ids.length} ออเดอร์`, `${ids.length} orders marked special again`), async () => {
        await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "not_special", order_ids: ids, value: !value }) });
        void load();
      }, undoOpts);
    } catch (e) { toast.error((e as Error).message); }
  };
  const setKind = async (r: NoteRow, next: { card: boolean; engrave: boolean } | null) => {
    try {
      await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify(next ? { action: "kind", order_id: r.id, ...next } : { action: "kind", order_id: r.id, reset: true }) });
      const msg = next ? t("เปลี่ยนชนิดงานแล้ว", "Job type changed") : t("กลับไปใช้ที่ระบบเดาแล้ว", "Back to the system's guess");
      // มือถือ: นิ้วพลาดง่าย → ย้อนกลับได้ (ข้อ 4 · 2027-01-01)
      if (phone) toast.undo(msg, async () => {
        await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify(r.overridden ? { action: "kind", order_id: r.id, card: r.kind.card, engrave: r.kind.engrave } : { action: "kind", order_id: r.id, reset: true }) });
        void load();
      }, undoOpts);
      else toast.success(msg);
      void load();
    } catch (e) { toast.error((e as Error).message); }
  };
  // ตั้ง "สินค้าสลักชื่อ" ของรุ่น (ช่องเดียวกับ Parent SKU › รายละเอียด Platform) + ย้อนกลับได้จากแจ้งผลมุมจอ
  const setEngraveMode = async (p: { id: string; code: string | null }, mode: EngraveMode | null) => {
    try {
      const j = await gcJson<{ before: EngraveMode | null }>("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "engrave_mode", parent_id: p.id, mode }) });
      void load();
      toast.undo(t(`ตั้งรุ่น ${p.code ?? ""} เป็น "${mode ? ENGRAVE_MODE_LABEL[mode] : "ยังไม่ตั้ง"}" แล้ว`, `Set model ${p.code ?? ""} to "${mode ? ENGRAVE_MODE_LABEL_EN[mode] : "Not set"}"`), async () => {
        await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "engrave_mode", parent_id: p.id, mode: j.before }) });
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };

  // ── ทำหลายรายการ (ข้อ 5) — แถวที่ติ๊กมาจากตารางกลาง (bulkActions) ──
  // พิมพ์ใบสลัก = เปิดหน้าต่างตรวจก่อนพิมพ์ (รวมออเดอร์ที่ยังไม่มีคำสั่ง · แก้ได้ในตัว · เจ้าของเลือก 2026-12-08)
  const [engravePreview, setEngravePreview] = useState<NoteRow[] | null>(null);
  const printEngrave = (selRows: NoteRow[]) => {
    const list = selRows.filter((r) => r.instructions.some((i) => i.engrave) || r.engrave.items.length > 0 || r.kind.engrave);
    if (!list.length) { toast.error(t("แถวที่เลือกไม่มีงานสลักชื่อ", "The selected rows have no engraving jobs")); return; }
    setEngravePreview(list);
  };
  const printCards = (selRows: NoteRow[]) => {
    const ids = selRows.flatMap((r) => r.cards.map((c) => c.id));
    if (!ids.length) { toast.error(t("ที่เลือกยังไม่มีการ์ด — กดเขียนการ์ดก่อน", "No cards in the selection yet — write a card first")); return; }
    router.push(`/print/order-gift-cards?ids=${ids.join(",")}`);
  };
  const bulkStatus = async (selRows: NoteRow[], status: "todo" | "done") => {
    const prev = selRows.flatMap((r) => r.instructions).map((i) => ({ id: i.id, status: i.status }));
    if (!prev.length) { toast.error(t("ที่เลือกยังไม่มีคำสั่ง", "No instructions in the selection yet")); return; }
    try {
      await gcJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", ids: prev.map((x) => x.id), patch: { status } }) });
      setResetKey((k) => k + 1); void load();
      toast.undo(status === "done" ? t(`ทำเครื่องหมายเสร็จ ${prev.length} คำสั่ง`, `Marked ${prev.length} instructions done`) : t(`ตั้งเป็นยังไม่ทำ ${prev.length} คำสั่ง`, `Set ${prev.length} instructions to not done`), async () => {
        for (const st of ["todo", "done"] as const) {
          const back = prev.filter((x) => x.status === st).map((x) => x.id);
          if (back.length) await gcJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", ids: back, patch: { status: st } }) });
        }
        void load();
      }, undoOpts);
    } catch (e) { toast.error((e as Error).message); }
  };
  const bulkDelete = async (selRows: NoteRow[]) => {
    const ids = selRows.flatMap((r) => r.instructions).map((i) => i.id);
    if (!ids.length) { toast.error(t("ที่เลือกยังไม่มีคำสั่งให้ลบ", "No instructions to delete in the selection")); return; }
    if (!(await askConfirm({ title: t(`ลบคำสั่ง ${ids.length} รายการ?`, `Delete ${ids.length} instructions?`), message: t("ย้ายลงถังขยะ กู้คืนได้ (ออเดอร์ไม่ถูกลบ)", "Moves to trash and can be restored (the order isn't deleted)"), confirmText: t("ย้ายลงถังขยะ", "Move to trash"), variant: "danger" }))) return;
    try {
      await gcJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids }) });
      setResetKey((k) => k + 1); void load();
      toast.undo(t(`ย้ายคำสั่ง ${ids.length} รายการลงถังขยะแล้ว`, `Moved ${ids.length} instructions to trash`), async () => { await gcJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids, restore: true }) }); void load(); }, undoOpts);
    } catch (e) { toast.error((e as Error).message); }
  };
  const writeHref = (r: NoteRow) => (r.cards[0] ? `/order-ops/gift-cards/edit?id=${r.cards[0].id}` : `/order-ops/gift-cards/edit?order=${r.id}`);
  const isOrderRow = (r: NoteRow) => !r.id.startsWith("ins:") && !r.id.startsWith("card:");

  /** มือถือ: คำสั่งที่จอคอมเป็นไอคอนท้ายแถว ย้ายมาอยู่ในเมนู ⋮ (ปุ่มใหญ่บนการ์ดเหลือปุ่มเดียว) */
  const phoneActions = (r: NoteRow): JobAction[] => [
    ...(canEdit && r.work === "none" && !r.not_special && r.engrave.needs_name ? [{ key: "create", icon: "i:plus", label: t("สร้างคำสั่ง", "Create instruction"), on: () => openRow(r) }] : []),
    ...(r.engrave.needs_name ? [{ key: "chat", icon: "i:message-circle", label: t("ทักแชทลูกค้า", "Message customer"), on: () => setChatFor(r) }] : []),
    ...(r.kind.card && canEdit && isOrderRow(r) ? [{ key: "card", icon: "i:pencil", label: r.cards.length ? t("เปิดการ์ด", "Open card") : t("เขียนการ์ด", "Write card"), on: () => router.push(writeHref(r)) }] : []),
    ...(canEdit && isOrderRow(r) && !r.not_special && r.work === "none" ? [{ key: "hide", icon: "i:eye-off", label: t("ไม่ใช่งานพิเศษ", "Not special"), on: () => void setNotSpecial([r], true) }] : []),
    ...(canDeleteIns && r.instructions.length > 0 ? [{ key: "delete", icon: "i:trash", label: t("ลบคำสั่ง", "Delete instructions"), on: () => void bulkDelete([r]), danger: true }] : []),
  ];
  const phoneMenuItems = (r: NoteRow, close: () => void) => phoneActions(r).map((a) => (
    <button key={a.key} type="button" onClick={() => { close(); a.on?.(); }} className={`flex min-h-[40px] w-full items-center gap-2 rounded px-1 text-left hover:bg-slate-50 ${a.danger ? "text-rose-700" : "text-slate-700"}`}><Icon value={a.icon} /> {a.label}</button>
  ));
  const kindMenu = (r: NoteRow, big = false) => (
    <Popover align="right" panelClassName="w-72 p-2 text-[13px]" trigger={(toggle) => <button type="button" onClick={toggle} title={t("เมนู", "Menu")} aria-label={t("เมนู", "Menu")} className={`inline-flex items-center justify-center border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 ${big ? "h-11 w-11 rounded-lg" : "h-7 w-7 rounded-md"}`}><Icon value="i:dots-vertical" /></button>}>
      {(close) => (
        <div className="space-y-1">
          {big && phoneMenuItems(r, close)}
          {isOrderRow(r) && <a href={`/master/platform-orders/${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded px-1 py-1 text-slate-700 hover:bg-slate-50"><Icon value="i:external-link" /> {t("ดูออเดอร์ (แท็บใหม่)", "View order (new tab)")}</a>}
          {r.instructions.length > 1 && r.instructions.slice(1).map((i, n) => <button key={i.id} type="button" onClick={() => { setOpenFor(r.id); void openExisting(i.id); close(); }} className="block w-full rounded px-1 py-1 text-left text-slate-700 hover:bg-slate-50">{t("เปิดคำสั่งที่", "Open instruction")} {n + 2}{i.sku ? ` (${i.sku})` : ""}</button>)}
          {isOrderRow(r) && <>
            <div className="border-t border-slate-100 px-1 pt-1.5 text-[11px] text-slate-400">{t("ชนิดงาน", "Job type")} {r.overridden ? t("(แก้เองแล้ว)", "(set manually)") : t("(ระบบเดา)", "(system guess)")}</div>
            {([["card", t("การ์ด / ห่อของขวัญ", "Card / gift wrap")], ["engrave", t("สลักชื่อ", "Engraving")]] as const).map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-slate-50">
                <input type="checkbox" checked={r.kind[k]} disabled={!canEdit} onChange={(e) => { void setKind(r, { card: r.kind.card, engrave: r.kind.engrave, [k]: e.target.checked }); close(); }} /> {l}
              </label>))}
            {r.overridden && canEdit && <button type="button" onClick={() => { void setKind(r, null); close(); }} className="w-full rounded px-1 py-1 text-left text-sky-700 hover:bg-slate-50">{t("ให้ระบบเดาเหมือนเดิม", "Let the system guess again")}</button>}
          </>}
          {canManage && r.parents.length > 0 && (
            <div className="mt-1 border-t border-slate-100 pt-1.5">
              <div className="px-1 pb-1 text-[11px] text-slate-400">{t("ตั้งรุ่นสินค้าเป็นสินค้าสลักชื่อ (มีผลทุกออเดอร์ของรุ่นนี้)", "Set the model as an engraving product (applies to every order of this model)")}</div>
              {r.parents.map((p) => (
                <div key={p.id} className="flex items-center gap-1.5 px-1 py-0.5">
                  <a href={`/master/parent-skus?open=${encodeURIComponent(p.id)}`} target="_blank" rel="noopener noreferrer" className="w-16 shrink-0 truncate font-mono text-[12px] text-slate-700 hover:underline" title={t("เปิด Parent SKU", "Open Parent SKU")}>{p.code ?? t("รุ่น", "Model")}</a>
                  <select value={p.mode ?? ""} onChange={(e) => { void setEngraveMode(p, (e.target.value || null) as EngraveMode | null); close(); }} className="h-7 min-w-0 flex-1 rounded border border-slate-200 bg-white px-1 text-[12px]" aria-label={`${t("สินค้าสลักชื่อ", "Engraving product")} ${p.code ?? ""}`}>
                    <option value="">{t("ยังไม่ตั้ง", "Not set")}</option>
                    {(Object.keys(ENGRAVE_MODE_LABEL) as EngraveMode[]).map((m) => <option key={m} value={m}>{t(ENGRAVE_MODE_LABEL[m], ENGRAVE_MODE_LABEL_EN[m])}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
  // ปุ่มท้ายแถว = ไอคอนแถวเดียว ชี้ดูชื่อ (เจ้าของเลือกแบบ A 2026-11-29 · ตารางพอดีจอไม่ต้องเลื่อนซ้าย-ขวา)
  const actions = (r: NoteRow) => (
    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      {canEdit && r.work === "none" && !r.not_special && <button type="button" onClick={() => openRow(r)} title={t("สร้างคำสั่ง", "Create instruction")} aria-label={t("สร้างคำสั่ง", "Create instruction")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100"><Icon value="i:plus" /></button>}
      {canEdit && isOrderRow(r) && (r.not_special
        ? <button type="button" onClick={() => void setNotSpecial([r], false)} title={t("กลับเป็นงานพิเศษ", "Mark as special again")} aria-label={t("กลับเป็นงานพิเศษ", "Mark as special again")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"><Icon value="i:arrow-back-up" /></button>
        : r.work === "none" && <button type="button" onClick={() => void setNotSpecial([r], true)} title={t("ไม่ใช่งานพิเศษ — ซ่อนจากรายการ (ย้อนกลับได้)", "Not special — hide from the list (can undo)")} aria-label={t("ไม่ใช่งานพิเศษ", "Not special")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><Icon value="i:eye-off" /></button>)}
      {r.engrave.needs_name && <button type="button" onClick={() => setChatFor(r)} title={t("ทักแชทลูกค้า (ยังไม่บอกชื่อที่จะสลัก)", "Message the customer (no engraving name yet)")} aria-label={t("ทักแชทลูกค้า", "Message customer")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-white text-rose-700 hover:bg-rose-50"><Icon value="i:message-circle" /></button>}
      {r.kind.card && canEdit && isOrderRow(r) && <Link href={writeHref(r)} title={r.cards.length ? t("เปิดการ์ด (เขียนแล้ว)", "Open card (written)") : t("เขียนการ์ด", "Write card")} aria-label={r.cards.length ? t("เปิดการ์ด", "Open card") : t("เขียนการ์ด", "Write card")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border relative border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100"><Icon value="i:pencil" />{r.cards.length > 0 && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-1 ring-white" />}</Link>}
      {opening && r.instructions.some((i) => i.id === opening) && <span className="text-[11px] text-slate-400">{t("กำลังเปิด…", "Opening…")}</span>}
      {kindMenu(r)}
    </div>
  );

  // ── ตาราง = ตารางกลาง DataTable (เจ้าของสั่ง 2026-12-14 แทนตารางเล็ก MiniTable) ──
  //   ช่องในตารางอ่านฟังก์ชันล่าสุดจาก ref → คอลัมน์จำไว้ได้ ไม่สร้างใหม่ทุกรอบ
  /** ปุ่ม "ทำเลย" ในคอลัมน์งานของเรา (ข้อเสนอ 2) — ใช้ทางเดิมของหน้า: สร้าง = เปิดลิ้นชัก · พิมพ์ = หน้าต่างตรวจก่อนพิมพ์/การ์ด · เสร็จ = กดเสร็จ (ย้อนได้) */
  const nextAct = (r: NoteRow): NextAct => ({
    create: canEdit && !r.not_special ? () => openRow(r) : undefined,
    print: (k) => (k === "engrave" ? printEngrave([r]) : printCards([r])),
    done: canEdit && r.instructions.length ? () => void bulkStatus([r], "done") : undefined,
  });
  /** ปุ่มใหญ่ปุ่มเดียวบนการ์ดมือถือ = งานถัดไปของขั้นนั้น */
  const phonePrimary = (r: NoteRow): { label: string; icon: string; on: () => void; ask?: boolean } | null => {
    if (r.not_special) return canEdit && isOrderRow(r) ? { label: t("กลับเป็นงานพิเศษ", "Mark as special again"), icon: "i:arrow-back-up", on: () => void setNotSpecial([r], false) } : null;
    if (r.engrave.needs_name && (r.stage === "waiting" || r.stage === "incomplete")) return { label: t("ถามชื่อลูกค้า", "Ask customer for the name"), icon: "i:message-circle", on: () => setChatFor(r), ask: true };
    const act = nextAct(r);
    if (r.stage === "waiting" && act.create) return { label: t("สร้างคำสั่ง", "Create instruction"), icon: "i:plus", on: act.create };
    if (r.stage === "incomplete" && canEdit) return { label: t("กรอกช่องที่ขาด", "Fill missing fields"), icon: "i:pencil", on: () => openRow(r, undefined, r.missing?.[0]) };
    if (r.stage === "print" && act.print) {
      const k = r.print.engrave_total > r.print.engrave_printed ? "engrave" : "card";
      return { label: k === "engrave" ? t("พิมพ์ใบสลัก", "Print engrave sheet") : t("พิมพ์การ์ด", "Print card"), icon: "i:printer", on: () => act.print?.(k) };
    }
    // ส่ง/แพ็กไปแล้วแต่คำสั่งยังไม่ปิด (stage = null) ก็ต้องกดปิดงานได้จากการ์ด
    if ((r.stage === "wait" || (!r.stage && r.work === "todo")) && act.done) return { label: t("ทำเสร็จแล้ว", "Mark done"), icon: "i:check", on: act.done };
    return null;
  };
  const missText = (r: NoteRow) => (r.stage === "incomplete" ? r.missing ?? [] : []).map((m) => (m === ENGRAVE_ASK_MISSING ? t(m, "Engraving name: ask customer") : m === "ชื่อที่จะสลัก" ? t(m, "name to engrave") : m)).join(" · ");
  /** รูปบนการ์ด = ชิ้นที่ต้องสลักก่อน (งานของเรา) ไม่มีค่อยใช้ชิ้นแรกที่มีรูป */
  const coverOf = (r: NoteRow): { p: JobProduct | undefined; more: number } => {
    const list = products[r.id] ?? [];
    const eng = new Set(r.engrave.items.map((i) => i.sku_code));
    const p = list.find((x) => x.image_key && eng.has(x.sku_code)) ?? list.find((x) => x.image_key) ?? list[0];
    return { p, more: Math.max(0, list.length - 1) };
  };
  const phoneCard = (r: GridRow) => {
    const p = phonePrimary(r);
    const miss = missText(r);
    const cover = coverOf(r);
    return (
      <div className="p-3">
        <JobSeen id={r.id} sku={r.instructions[0]?.sku ?? null} see={see} />
        <div className="flex gap-3">
          {/* แตะรูป = เปิดรายละเอียดเหมือนแตะการ์ด (ขยายรูปได้ในแผ่นรายละเอียด) */}
          <div className="pointer-events-none relative h-16 w-16 shrink-0">
            <ImageThumbnail url={r2ImageUrl(cover.p?.image_key)} size={64} alt={cover.p?.sku_code ?? ""} />
            {cover.more > 0 && <span className="absolute -bottom-1 -right-1 rounded-full bg-slate-700 px-1.5 text-[11px] font-medium text-white">+{cover.more}</span>}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2">
              <PlatformBadge code={r.platform_code} name={r.platform} size="xs" />
              {r.brand_name && <span className="min-w-0 truncate text-[12px] text-slate-500">{r.brand_name}</span>}
              <span className="ml-auto shrink-0"><PackShipPill r={r} /></span>
            </div>
            <div className="mt-1 break-all font-mono text-[14px] font-medium text-slate-900">{r.order_no ?? "—"}</div>
            {/* รหัสของชิ้นสลักอยู่ข้างป้ายงานแล้ว → ไม่โชว์ซ้ำ */}
            {cover.p && <div className="truncate text-[12px] text-slate-500">{[r.engrave.items.some((i) => i.sku_code === cover.p?.sku_code) ? null : cover.p.sku_code, cover.p.color, cover.p.name].filter(Boolean).join(" · ")}</div>}
          </div>
        </div>
        {r._group && <GroupPill group={r._group} />}
        <div className="mt-2 space-y-1.5">
          <WorkCell r={r} compact />
          <div className={r.engrave.note_check || r.engrave.needs_name ? "" : "line-clamp-3"}><NoteCell r={r} /></div>
          {miss && <p className="text-[12px] text-amber-800">{t("ขาด: ", "Missing: ")}{miss}</p>}
          <div className="flex flex-wrap items-center gap-1.5 empty:hidden"><EngraveCountPill r={r} onOpen={canEdit ? () => openEngraveGap(r) : undefined} />{r.stage !== "waiting" && <PrintIcons r={r} />}</div>
        </div>
        <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {p
            ? <button type="button" onClick={p.on} className={`inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium ${p.ask ? "border border-rose-300 bg-white text-rose-700 active:bg-rose-50" : "bg-sky-600 text-white active:bg-sky-700"}`}><Icon value={p.icon} /> {p.label}</button>
            : <span className={`flex-1 text-[13px] ${r.work === "done" ? "text-emerald-700" : "text-slate-400"}`}>{r.work === "done" ? t("งานพิเศษเสร็จแล้ว", "Special work done") : t("ไม่มีงานต้องทำต่อ", "Nothing to do next")}</span>}
          {kindMenu(r, true)}
        </div>
      </div>
    );
  };
  /** แผ่นรายละเอียดงาน (แตะการ์ด · ข้อ 2) */
  const phoneJob = (): PhoneJob | null => {
    const r = sheetId ? (allRows ?? []).find((x) => x.id === sheetId) ?? null : null;
    if (!r) return null;
    const close = closeSheet;
    const miss = missText(r);
    const has = r.instructions.length > 0;
    const creates = r.stage === "waiting" && !r.engrave.needs_name;
    return {
        title: <span className="font-mono">{r.order_no ?? "—"}</span>,
        subtitle: [r.brand_name ?? r.platform, r.customer_name, fmt(r.ordered_at)].filter(Boolean).join(" · "),
        status: (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {r.stage && <span className={`text-sm font-medium ${STAGE_TEXT[r.stage]}`}>{t(INS_STAGE_INFO[r.stage].label, INS_STAGE_INFO[r.stage].label_en)}</span>}
              <PackShipPill r={r} /><EngraveCountPill r={r} />{r.stage !== "waiting" && <PrintIcons r={r} />}
            </div>
            <WorkCell r={r} compact />
            {r.ship_by_at && <p className={`text-[13px] ${overdue(r) ? "text-rose-700" : "text-slate-600"}`}>{t("ต้องส่งภายใน", "Ship by")} {fmt(r.ship_by_at)}</p>}
            {miss && <p className="text-[13px] text-amber-800">{t("ขาด: ", "Missing: ")}{miss}</p>}
          </div>),
        message: (
          <div className="flex flex-col items-start gap-2">
            <NoteCell r={r} />
            {/* ไม่บอกชื่อสลัก = ช่องด้านบนโชว์คำเตือนแทนข้อความ → แผ่นนี้ต้องเห็นข้อความเต็มด้วย */}
            {r.engrave.needs_name && r.note && <p className="whitespace-pre-line break-words text-[13px] text-amber-900">{r.note}</p>}
            {r.note && <CopyButton value={r.note} label={t("คัดลอกข้อความ", "Copy message")} />}
          </div>),
        products: products[r.id], expectProducts: isOrderRow(r) || !!products[r.id],
        instructions: has ? (
          <ul className="space-y-2">{r.instructions.map((i, n) => (
            <li key={i.id}>
              <button type="button" onClick={() => runAfterClose(close, () => { setOpenFor(r.id); setFocusField(null); void openExisting(i.id); })} className="flex w-full items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-left text-[13px] active:bg-slate-50">
                <span className="min-w-0 flex-1 space-y-0.5">
                  {i.sku && <span className="block font-mono text-[12px] text-slate-500">{i.sku}</span>}
                  {i.engrave && <span className="block break-words text-slate-900">{t("สลัก", "Engrave")}: <b className="font-medium">{(i.engrave_text ?? "").trim() || t("ยังไม่มีชื่อ", "no name yet")}</b></span>}
                  {i.commands.map((c) => <span key={c} className="block break-words text-slate-700">{commandSummary(c, i.command_details?.[c])}</span>)}
                  {i.note && <span className="block whitespace-pre-line break-words text-slate-500">{i.note}</span>}
                  {!i.sku && !i.engrave && !i.commands.length && !i.note && <span className="block text-slate-500">{t("คำสั่งที่", "Instruction")} {n + 1}</span>}
                </span>
                <span className={`shrink-0 text-[12px] ${i.status === "done" ? "text-emerald-700" : "text-amber-800"}`}>{i.status === "done" ? t("เสร็จ", "Done") : t("ยังไม่เสร็จ", "Not done")}</span>
                <Icon value="i:chevron-right" className="shrink-0 text-slate-400" />
              </button>
            </li>))}</ul>) : null,
        actions: [...phoneActions(r), ...(isOrderRow(r) ? [{ key: "order", icon: "i:external-link", label: t("ดูออเดอร์ (แท็บใหม่)", "View order (new tab)"), href: `/master/platform-orders/${encodeURIComponent(r.id)}`, newTab: true }] : [])],
        primary: phonePrimary(r),
        edit: has ? { label: canEdit ? t("แก้ไข", "Edit") : t("ดูคำสั่ง", "View"), on: () => openRow(r) } : creates || !canEdit || r.not_special || r.engrave.needs_name ? null : { label: t("สร้างคำสั่ง", "Create instruction"), on: () => openRow(r) },
    };
  };
  const live = useRef({ actions, openRow, openEngraveGap, canEdit, nextAct });
  live.current = { actions, openRow, openEngraveGap, canEdit, nextAct };
  const gridRows = useMemo<GridRow[] | null>(() => {
    const base = searchAll ? dated : rows;
    return base ? base.map((r) => ({ ...toGridRow(r, t), _group: searchAll ? noteRowGroup(r) : null })) : null;
  }, [rows, dated, searchAll, t]);
  /** จำนวนที่เจอ (ตัวเทียบเดียวกับตารางกลาง: ตัวเล็ก + มีคำนี้อยู่) */
  const hits = useMemo(() => (q && gridRows ? gridRows.filter((r) => r._search.toLowerCase().includes(q)).length : 0), [q, gridRows]);
  // ค้นทุกกลุ่มแล้วยังไม่เจอ → ถามเซิร์ฟเวอร์ว่ามีเลขออเดอร์นี้ไหม จะได้บอกเหตุผล (เจ้าของเลือก 2026-12-17 ข้อ 2)
  const [lookup, setLookup] = useState<{ q: string; found: boolean; id?: string; order_no?: string | null; ordered_at?: string | null; email?: boolean } | null>(null);
  useEffect(() => {
    const raw = search.trim();
    if (!searchAll || hits > 0 || raw.length < 5) { setLookup(null); return; }
    let alive = true;
    const tm = setTimeout(() => {
      gcJson<{ found: boolean; id?: string; order_no?: string | null; ordered_at?: string | null; email?: boolean }>(`/api/order-gift-cards?view=lookup&q=${encodeURIComponent(raw)}`)
        .then((j) => { if (alive) setLookup({ q: raw, ...j }); })
        .catch(() => { if (alive) setLookup(null); });
    }, 500);
    return () => { alive = false; clearTimeout(tm); };
  }, [search, searchAll, hits]);
  const lookupMsg = (() => {
    if (!lookup || lookup.q !== search.trim()) return null;
    if (!lookup.found) return { text: t(`ไม่มีเลขออเดอร์ "${lookup.q}" ในศูนย์ออเดอร์ — เช็กตัวสะกด หรือออเดอร์อาจยังไม่ดึงเข้าระบบ`, `No order "${lookup.q}" in the order center — check the spelling, or the order may not be synced yet`), href: null };
    const no = lookup.order_no ?? lookup.q;
    const href = lookup.id ? `/master/platform-orders/${encodeURIComponent(lookup.id)}` : null;
    if (lookup.email) return { text: t(`ออเดอร์ ${no} มาจากยอดขายทางอีเมล — หน้านี้ไม่รวมออเดอร์จากอีเมล`, `Order ${no} came from email sales — this page doesn't include email orders`), href };
    // นอกช่วงวันที่: มีในรายการที่โหลดมาแต่ช่วงวันที่ที่เลือกตัดทิ้ง · หรือเก่ากว่าที่โหลดมา
    const inAll = !!lookup.id && (allRows ?? []).some((r) => r.id === lookup.id);
    const inDated = !!lookup.id && (dated ?? []).some((r) => r.id === lookup.id);
    if ((inAll && !inDated) || (!inAll && lookup.ordered_at && new Date(lookup.ordered_at).getTime() < Date.now() - days * 86_400_000))
      return { text: t(`ออเดอร์ ${no} สั่งเมื่อ ${fmt(lookup.ordered_at ?? null)} — อยู่นอกช่วงวันที่ที่เลือก ลองเปลี่ยนหรือล้างช่วงวันที่ข้างช่องค้นหา`, `Order ${no} was placed on ${fmt(lookup.ordered_at ?? null)} — outside the selected dates. Change or clear the date range next to the search box`), href };
    return { text: t(`ออเดอร์ ${no} อยู่ในศูนย์ออเดอร์ แต่ไม่ใช่งานพิเศษ — ไม่มีข้อความลูกค้า ไม่ใช่สินค้าสลัก/ห่อพิเศษ และยังไม่มีคำสั่ง`, `Order ${no} is in the order center but isn't a special job — no customer message, no engraving/special-wrap item, and no instruction yet`), href };
  })();
  const columns = useMemo<ColumnDef<GridRow>[]>(() => [
    // ร้าน/ออเดอร์ เหมือนเดิม · งานของเรา = ต่อไป + ปุ่มทำเลย · ร้าน/ขนส่ง = สถานะร้าน + กำหนดส่ง (แบบ A · 2026-12-17)
    { id: "order_txt", accessorKey: "order_txt", header: t("ร้าน / ออเดอร์", "Shop / order"), size: 150,
      sortingFn: (a, b) => cmpStr(a.original.ordered_at ?? "", b.original.ordered_at ?? ""), cell: ({ row }) => <OrderCell r={row.original} group={row.original._group} /> },
    { id: "work_txt", accessorKey: "work_txt", header: t("งาน (สินค้า / คำสั่ง)", "Job (product / instruction)"), size: 250, enableSorting: false, cell: ({ row }) => <WorkCell r={row.original} /> },
    { id: "note_txt", accessorKey: "note_txt", header: t("ข้อความลูกค้า", "Customer message"), size: 230,
      sortingFn: (a, b) => cmpStr(a.original.engrave.needs_name ? "0" : "1", b.original.engrave.needs_name ? "0" : "1"), cell: ({ row }) => <NoteCell r={row.original} /> },
    { id: "stage_txt", accessorKey: "stage_txt", header: t("งานของเรา", "Our work"), size: 175,
      meta: { filterable: true, filterType: "select", filterLabel: t("ขั้นงาน", "Step"), helpPanel: <ProgressLegend />, help: t("แถบ 5 ขั้น: 1 รอสร้างคำสั่ง · 2 กรอกไม่ครบ · 3 รอพิมพ์ · 4 พิมพ์แล้ว รอของ/รอส่ง · 5 เสร็จ — ไอคอนเขียว = พิมพ์แล้ว แดง = ยังไม่พิมพ์", "5 steps: 1 waiting · 2 incomplete · 3 to print · 4 printed, awaiting goods/shipping · 5 done — green icon = printed, red = not yet") },
      sortingFn: (a, b) => (a.original.stage ? INS_STAGE_INFO[a.original.stage].no : 9) - (b.original.stage ? INS_STAGE_INFO[b.original.stage].no : 9),
      cell: ({ row }) => { const r = row.original; const l = live.current; return <ProgressCell r={r} act={l.nextAct(r)} onMissing={l.canEdit ? (m) => l.openRow(r, undefined, m) : undefined} onEngrave={l.canEdit ? () => l.openEngraveGap(r) : undefined} />; } },
    { id: "ship_txt", accessorKey: "ship_txt", header: t("ร้าน / ขนส่ง", "Shop / shipping"), size: 150,
      meta: { helpPanel: <ShipLegend />, help: t("สถานะจากร้าน + กำหนดส่ง", "Shop status + ship-by date") },
      sortingFn: (a, b) => cmpStr(a.original.ship_by_at && !a.original.closed ? a.original.ship_by_at : "9999", b.original.ship_by_at && !b.original.closed ? b.original.ship_by_at : "9999"), cell: ({ row }) => <PackShipPill r={row.original} /> },
    { id: "act", header: "", size: 175, enableSorting: false, enableHiding: false, meta: { noExport: true }, cell: ({ row }) => live.current.actions(row.original) },
  ], [t]);
  const bulkActions: BulkAction<GridRow>[] = [
    { label: t("พิมพ์ใบสลัก", "Print engrave sheets"), onClick: (rs) => printEngrave(rs), keepSelection: true },
    { label: t("พิมพ์การ์ด", "Print cards"), onClick: (rs) => printCards(rs), keepSelection: true },
    ...(canEdit ? [
      { label: t("เสร็จ", "Done"), onClick: (rs: GridRow[]) => void bulkStatus(rs, "done"), keepSelection: true },
      { label: t("ยังไม่ทำ", "Not done"), onClick: (rs: GridRow[]) => void bulkStatus(rs, "todo"), keepSelection: true },
      tab === "hidden"
        ? { label: t("กลับเป็นงานพิเศษ", "Mark special again"), onClick: (rs: GridRow[]) => void setNotSpecial(rs, false), keepSelection: true }
        : { label: t("ไม่ใช่งานพิเศษ", "Not special"), onClick: (rs: GridRow[]) => void setNotSpecial(rs, true), keepSelection: true },
    ] : []),
    ...(canDeleteIns ? [{ label: t("ลบคำสั่ง", "Delete instructions"), variant: "danger" as const, onClick: (rs: GridRow[]) => void bulkDelete(rs), keepSelection: true }] : []),
  ];
  const onVisible = useCallback((v: GridRow[]) => { visibleRef.current = v; }, []);
  // เริ่มโหลดโค้ดตารางพร้อมกับดึงข้อมูล (ไม่ต้องรอข้อมูลมาก่อนค่อยโหลดตาราง)
  useEffect(() => { void loadDataTable(); }, []);

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!rows || !gridRows) return phone ? <div className="space-y-3">{phone.chips}<LoadingState /></div> : <LoadingState />;
  return (
    <>
      {(kind === "engrave" || tab === "engrave_missing") && suggest.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[13px] text-amber-900">
          <div className="flex items-start gap-1.5"><Icon value="i:bulb" /><span>{t(`พบ ${suggest.length} รุ่นที่ชื่อมีคำว่า "สลัก" แต่ยังไม่ได้ตั้งเป็นสินค้าสลักชื่อ — ตั้งที่ Parent SKU › รายละเอียด Platform ›`, `Found ${suggest.length} models with "engrave" in the name that aren't set as engraving products — set it at Parent SKU › Platform details ›`)} <b>{t("สินค้าสลักชื่อ", "Engraving product")}</b> {t("(ระบบไม่ตั้งให้เอง)", "(the system won't set it for you)")}</span></div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {suggest.map((s) => <a key={s.id} href={`/master/parent-skus?open=${encodeURIComponent(s.id)}`} target="_blank" rel="noopener noreferrer" title={s.name ?? ""} className="rounded-md border border-amber-300 bg-white px-2 py-0.5 font-mono text-[12px] text-amber-800 hover:bg-amber-100">{s.code ?? t("รุ่น", "Model")}</a>)}
          </div>
        </div>
      )}
      {/* กำลังค้น: บอกว่าค้นทุกกลุ่มหรือเฉพาะกลุ่ม + สลับได้ · ไม่เจอเลย = บอกเหตุผล (เจ้าของเลือกแบบ B + ข้อ 2 · 2026-12-17) */}
      {q && (
        <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500">
          <Icon value="i:search" />
          <span>{searchAll ? t(`ค้นทุกกลุ่ม · เจอ ${hits} รายการ`, `Searching all groups · ${hits} found`) : t(`ค้นเฉพาะกลุ่มที่เลือก · เจอ ${hits} รายการ`, `Searching the selected group · ${hits} found`)}</span>
          <button type="button" onClick={() => setSearchOnlyTab((v) => !v)} className="text-sky-700 underline-offset-2 hover:underline">
            {searchAll ? t("ดูเฉพาะกลุ่มที่เลือก", "Only the selected group") : t("ค้นทุกกลุ่ม", "Search all groups")}
          </button>
        </div>
      )}
      {searchAll && hits === 0 && lookupMsg && (
        <div className="mb-2 flex flex-wrap items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[13px] text-amber-900">
          <Icon value="i:info" />
          <span className="min-w-0 flex-1">{lookupMsg.text}</span>
          {lookupMsg.href && <a href={lookupMsg.href} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-amber-800 underline underline-offset-2">{t("ดูออเดอร์", "View order")}</a>}
        </div>
      )}
      {/* ติ๊กหลายแถว = แถบคำสั่งลอยติดขอบล่างจอ (ตารางกลาง bulkBarPosition="bottom" → ของกลาง BulkActionBar) */}
      <div style={phone ? { "--dt-sticky-top": "3rem" } as CSSProperties : undefined}>
      <DataTable<GridRow>
        tableId="order-ops-instructions"
        data={gridRows}
        columns={columns}
        searchableKeys={GRID_SEARCH_KEYS}
        searchPlaceholder={t("ค้นเลขออเดอร์ / ชื่อลูกค้า / ชื่อสลัก / รหัสสินค้า", "Search order no. / customer / engraved name / product code")}
        // ตารางกลางซ่อนช่องค้นหาในตัวเมื่อหน้าคุมค่าค้นเอง (search=) → วางช่องค้นหาเองไว้หน้าช่องวันที่ (แก้ช่องค้นหาหาย 2026-12-17)
        // มือถือ: ค้นหา + กรอง + ขั้นงาน = แถบเดียวค้างใต้หัวแอป · เลื่อนทั้งหน้า (ไม่มีแถบเลื่อนซ้อนในกล่อง)
        compactToolbar={!!phone && !phone.showTools}
        hideCardCheckbox={!!phone}
        stickyMode={phone ? "page" : "box"}
        searchAddon={phone ? (
          <div className="w-full min-w-0 space-y-2">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" /></span>
                <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("ค้นเลขออเดอร์ / ชื่อลูกค้า / ชื่อสลัก / รหัสสินค้า", "Search order no. / customer / engraved name / SKU")}
                  placeholder={t("ค้นออเดอร์ / ชื่อ / สลัก", "Order / name / engraving")}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-2 text-base focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              {phone.filterBtn}
            </div>
            {phone.chips}
          </div>
        ) : <>
          <div className="relative min-w-[200px] max-w-xs flex-1">
            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" /></span>
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} aria-label={t("ค้นหา", "Search")}
              placeholder={t("ค้นเลขออเดอร์ / ชื่อลูกค้า / ชื่อสลัก / รหัสสินค้า", "Search order no. / customer / engraved name / product code")}
              className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-3 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          {searchAddon}
        </>}
        search={search}
        onSearchChange={setSearch}
        bulkActions={bulkActions}
        bulkBarPosition="bottom"
        bulkUnit={t("ออเดอร์", "orders")}
        selectionResetKey={resetKey}
        onRowClick={(r) => (phone && !r.id.startsWith("card:") ? setSheetId(r.id) : openRow(r))}
        // แถวที่เปิดลิ้นชักอยู่ = ฟ้า + ขีดซ้าย · เลยกำหนดส่ง = พื้นแดงอ่อน (ข้อเสนอ 5)
        rowStyle={(r) => (r.id === openFor && (insFor || insRow)) ? { backgroundColor: "#eff6ff", boxShadow: "inset 3px 0 0 0 #3b82f6" } : fresh.has(r.id) ? { backgroundColor: "#fef9c3", boxShadow: "inset 3px 0 0 0 #eab308" } : overdue(r) ? { backgroundColor: "#fff1f2" } : undefined}
        onVisibleRowsChange={onVisible}
        pageSize={50}
        exportFilename="special-instructions"
        exportEntityType="order_instructions"
        exportExtraColumns={[{ key: "customer_name", header: t("ชื่อลูกค้า", "Customer") }, { key: "print_txt", header: t("พิมพ์", "Print") }]}
        // มือถือ = 1 การ์ดต่อออเดอร์ (ข้อเสนอ 3 · การ์ดแบบกำหนดเองของตารางกลาง)
        renderCard={phone ? phoneCard : (r) => (
          <div className={`space-y-1.5 p-3 ${!overdue(r) && r.engrave.needs_name ? "bg-rose-50/40" : ""}`}>
            <div className="flex items-center gap-2"><PlatformBadge code={r.platform_code} name={r.platform} size="xs" /><span className="min-w-0 truncate font-mono text-[12px] text-slate-700">{r.order_no}</span>{r._group && <GroupPill group={r._group} />}<span className="flex-1" /><PackShipPill r={r} /></div>
            <WorkCell r={r} compact />
            <NoteCell r={r} />
            <ProgressCell r={r} act={nextAct(r)} onMissing={canEdit ? (m) => openRow(r, undefined, m) : undefined} onEngrave={canEdit ? () => openEngraveGap(r) : undefined} />
            <div className="flex items-center justify-between gap-2"><span className="text-[11px] text-slate-400">{fmt(r.ordered_at)}</span>{actions(r)}</div>
          </div>
        )}
        emptyMessage={q ? (searchAll ? t(`ไม่เจอ "${search.trim()}" ในทุกกลุ่ม (ช่วงวันที่ที่เลือก)`, `"${search.trim()}" not found in any group (selected dates)`) : t(`ไม่เจอ "${search.trim()}" ในกลุ่มที่เลือก`, `"${search.trim()}" not found in the selected group`)) : tab === "open" ?t("ไม่มีงานค้าง", "No open jobs") : (INS_STAGES as string[]).includes(tab) ? t(`ไม่มีงานในขั้น "${INS_STAGE_INFO[tab as InsStage].label}"`, `No jobs in step "${INS_STAGE_INFO[tab as InsStage].label_en}"`) : tab === "no_ins" ? t("ไม่มีออเดอร์ที่ยังไม่สร้างคำสั่ง", "No orders without an instruction") : tab === "ins_todo" ? t("ไม่มีคำสั่งที่ยังไม่ทำ", "No instructions left to do") : tab === "engrave_missing" ? t("ไม่มีออเดอร์สลักชื่อที่ลูกค้ายังไม่บอกชื่อ", "No engraving orders missing a name") : tab === "engrave_ask" ? t("ไม่มีชื่อสลักที่รอลูกค้าตอบ", "No engraving names waiting for the customer") : tab === "print_todo" ? t("พิมพ์ครบทุกออเดอร์แล้ว", "Everything is printed") : tab === "done_today" ? t("วันนี้ยังไม่มีคำสั่งที่เสร็จ", "No instructions done today yet") : tab === "due_soon" ? t("ไม่มีงานที่ใกล้กำหนดส่ง", "Nothing due soon") : tab === "packed_undone" ? t("ไม่มีออเดอร์ที่แพ็ก/ส่งแล้วแต่งานยังไม่เสร็จ", "No packed/shipped orders with unfinished work") : tab === "hidden" ? t("ยังไม่มีออเดอร์ที่ตั้งว่าไม่ใช่งานพิเศษ", "No orders marked not special yet") : t("ไม่มีรายการในช่วงนี้", "Nothing in this period")}
      />
      {phone && gridRows.length > 0 && <p className="mt-2 text-center text-[12px] text-slate-400">{t("กดค้างที่งานเพื่อเลือกหลายใบ", "Press and hold a job to select several")}</p>}
      </div>

      <PhoneJobSheet job={phone ? phoneJob() : null} onClose={closeSheet} />
      {(insFor || insRow) && (
        // กดแถว = ลิ้นชัก (สเปก 7.3 · เจ้าของเลือก 2026-12-05) · key = ใบ → เปลี่ยนใบแล้วฟอร์มเริ่มใหม่
        <InstructionForm key={insRow?.id ?? `new:${openFor ?? ""}:${insFor?.sku ?? ""}`} mode="drawer"
          row={insRow} prefill={insFor} options={opsOptions} onOptionsChanged={reloadOpsOptions} readOnly={!canEdit} canDelete={canDeleteIns}
          pieces={openRowObj && openRowObj.instructions.length > 1 ? openRowObj.instructions.map((i, n) => ({
            id: i.id, label: !i.sku ? t(`ชิ้นที่ ${n + 1}`, `Piece ${n + 1}`) : openRowObj.instructions.filter((x) => x.sku === i.sku).length > 1 ? `${i.sku} #${i.piece_no ?? 1}` : i.sku,
            // ชิ้นในกล่อง "ลูกค้าซื้อ" ของลิ้นชัก (เจ้าของเลือก 2026-12-17 ข้อ 1) — ชื่อสลัก + พิมพ์แล้วหรือยัง
            sku: i.sku ?? null, piece_no: i.piece_no ?? null, engrave: i.engrave, engrave_text: i.engrave_text, printed: !!openRowObj.print.engrave_printed_ids?.includes(i.id),
          })) : undefined}
          onPiece={(id) => void openExisting(id)}
          onAddPiece={openRowObj && canEdit && orderRow(openRowObj) && insRow ? () => openRow(openRowObj, null) : undefined}
          nav={openFor ? { ids: navRows.map((x) => x.id), id: openFor, onNavigate: (id) => { const n = navRows.find((x) => x.id === id); if (n) openRow(n); } } : undefined}
          onOpenExisting={(id) => void openExisting(id)}
          focusMissing={focusField}
          onSaveNext={navRows.length > 1 && openFor ? () => {
            // บันทึกแล้วไปใบถัดไป (ข้อเสนอ 1) — ใบถัดไปตามลำดับที่เห็นในตาราง · ใบสุดท้าย = ปิด
            const i = navRows.findIndex((x) => x.id === openFor);
            const next = i >= 0 ? navRows[i + 1] : undefined;
            void load();
            if (next) openRow(next); else closeIns();
          } : undefined}
          onClose={closeIns} onSaved={() => { closeIns(); void load(); }} />
      )}
      {engravePreview && <EngravePrintPreview open rows={engravePreview ?? []} canEdit={canEdit} onClose={() => setEngravePreview(null)} onSaved={() => void load()} />}
      <ERPModal open={!!chatFor} onClose={() => setChatFor(null)} title={t("ทักแชทลูกค้า", "Message customer")} size="sm"
        footer={<button type="button" onClick={() => setChatFor(null)} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">{t("ปิด", "Close")}</button>}>
        {chatFor && (
          <div className="space-y-3 text-sm text-slate-700">
            <p>{t("ออเดอร์", "Order")} <span className="font-mono">{chatFor.order_no}</span>{chatFor.customer_name ? ` · ${chatFor.customer_name}` : ""} {t("ซื้อสินค้าสลักชื่อ แต่ยังไม่บอกชื่อที่จะสลัก", "bought an engraving product but hasn't given the name to engrave")}</p>
            {chatFor.chat_ready ? (
              <Link href="/chat" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:messages" /> {t("เปิดห้องแชทรวม", "Open chat inbox")}</Link>
            ) : (
              <>
                <p className="rounded-lg bg-amber-50 p-2.5 text-[13px] text-amber-900">{t(`แชท ${chatFor.platform ?? "ของร้านนี้"} ยังไม่ได้เชื่อมกับระบบ (ห้องแชทรวมตอนนี้ต่อได้แค่ LINE) จึงเปิดห้องแชทของลูกค้าคนนี้ในระบบให้ไม่ได้ — คัดลอกเลขออเดอร์แล้วไปค้นในแชทของแพลตฟอร์ม`, `${chatFor.platform ?? "This shop's"} chat isn't connected yet (the chat inbox only supports LINE for now), so this customer's chat can't be opened here — copy the order number and search for it in the platform's chat`)}</p>
                <div className="flex flex-wrap gap-2">
                  <CopyButton value={chatFor.order_no ?? ""} label={t("คัดลอกเลขออเดอร์", "Copy order number")} />
                  {chatFor.platform_code && SELLER_CHAT[chatFor.platform_code] && <a href={SELLER_CHAT[chatFor.platform_code].href} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:external-link" /> {t(SELLER_CHAT[chatFor.platform_code].label, SELLER_CHAT[chatFor.platform_code].label_en)}</a>}
                </div>
                <p className="text-[12px] text-slate-400">{t("ได้ชื่อจากลูกค้าแล้ว กดแถวออเดอร์นี้ แล้วใส่ชื่อในป๊อปคำสั่งพิเศษ · ถ้าวันหลังต่อแชทแพลตฟอร์มนี้แล้ว ปุ่มนี้จะพาเข้าห้องแชทในระบบเลย", "Got the name? Click this order's row and enter it in the special instruction panel · once this platform's chat is connected, this button will open the chat here")}</p>
              </>
            )}
          </div>
        )}
      </ERPModal>
    </>
  );
}

/** ถังขยะคำสั่งพิเศษ (กู้คืน) — ลบจากรายการ = ลบแบบเก็บไว้ก่อน */
export function InstructionTrash({ open, onClose, onRestored }: { open: boolean; onClose: () => void; onRestored?: () => void }) {
  const toast = useToast();
  const t = useT();
  const [rows, setRows] = useState<{ id: string; order_no: string; engrave_text: string | null; commands: string[]; deleted_at: string | null }[] | null>(null);
  const load = useCallback(async () => {
    try { const j = await gcJson<{ rows: { id: string; order_no: string; engrave_text: string | null; commands: string[]; deleted_at: string | null }[] }>("/api/order-ops?t=instructions&trash=1&page_size=100"); setRows(j.rows); }
    catch (e) { toast.error((e as Error).message); setRows([]); }
  }, [toast]);
  useEffect(() => { if (open) { setRows(null); void load(); } }, [open, load]);
  const restore = async (id: string) => {
    try { await gcJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids: [id], restore: true }) }); toast.success(t("กู้คืนแล้ว", "Restored")); void load(); onRestored?.(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title={t("ถังขยะคำสั่งพิเศษ", "Special instruction trash")} size="md" storageKey="order-ops-ins-trash">
      {!rows ? <LoadingState /> : !rows.length ? <p className="py-6 text-center text-sm text-slate-400">{t("ถังขยะว่าง", "Trash is empty")}</p> : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <span className="font-mono text-xs">{r.order_no}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{[...r.commands, r.engrave_text ? `${t("สลัก", "Engrave")} ${r.engrave_text}` : ""].filter(Boolean).join(" · ") || "-"}</span>
              <span className="text-[11px] text-slate-400">{fmt(r.deleted_at)}</span>
              <button type="button" onClick={() => void restore(r.id)} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-sky-700 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}

// ───────────── การ์ดทั้งหมด ─────────────

/** ป๊อป "ออกแบบการ์ด" — การ์ดที่ทำเอง ไม่ผูกออเดอร์ (เจ้าของเลือกแบบ B + ข้อ 1-3 · 2026-12-26 แทนช่อง "การ์ด / ห่ออื่น ๆ") */
export function CardDesignModal({ open, onClose, onOpenCount }: { open: boolean; onClose: () => void; /** จำนวนที่ยังไม่พิมพ์/เขียน */ onOpenCount: (n: number) => void }) {
  const t = useT();
  const canEdit = usePermission("order_ops.edit");
  return (
    <ERPModal open={open} onClose={onClose} title={t("ออกแบบการ์ด", "Design cards")} size="lg" storageKey="order-ops-card-design">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-slate-500">{t("การ์ดที่ทำเอง ไม่ผูกออเดอร์", "Cards you made without an order")}</p>
        {canEdit && <Link href="/order-ops/gift-cards/edit?new=1" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700"><Icon value="i:plus" /> {t("การ์ดใหม่", "New card")}</Link>}
      </div>
      <GiftCardsList looseOnly onCount={onOpenCount} />
    </ERPModal>
  );
}

export function GiftCardsList({ onCount, trashOnly = false, looseOnly = false }: { onCount: (n: number) => void; /** โชว์แค่ถังขยะ (หน้าตั้งค่า) */ trashOnly?: boolean; /** เฉพาะการ์ดไม่ผูกออเดอร์ · เริ่มที่ "ยังไม่พิมพ์/เขียน" · onCount = จำนวนที่ยังไม่พิมพ์ */ looseOnly?: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const t = useT();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [trash, setTrash] = useState(trashOnly);
  const [status, setStatus] = useState<"" | "todo" | "done">(looseOnly ? "todo" : "");
  const [rows, setRows] = useState<CardRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const onCountRef = useRef(onCount); onCountRef.current = onCount;

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await gcJson<{ cards: CardRow[] }>(`/api/order-gift-cards?view=cards${trash ? "&trash=1" : ""}${status ? `&status=${status}` : ""}${looseOnly ? "&loose=1" : ""}`);
      setRows(j.cards);
      if (looseOnly) { if (!trash && status !== "done") onCountRef.current(j.cards.filter((c) => !c.printed_at && !c.hand_written_at).length); }
      else if (!trash && !status) onCountRef.current(j.cards.length);
    } catch (e) { setErr((e as Error).message); }
  }, [trash, status, looseOnly]);
  useEffect(() => { setRows(null); setSel(new Set()); void load(); }, [load]);

  const del = async (ids: string[], restore = false) => {
    try {
      await gcJson("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify({ kind: "card", ids, restore }) });
      setSel(new Set()); void load();
      if (!restore) toast.undo(t(`ย้าย ${ids.length} ใบลงถังขยะแล้ว`, `Moved ${ids.length} cards to trash`), async () => { await gcJson("/api/order-gift-cards", { method: "DELETE", body: JSON.stringify({ kind: "card", ids, restore: true }) }); void load(); });
      else toast.success(t("กู้คืนแล้ว", "Restored"));
    } catch (e) { toast.error((e as Error).message); }
  };
  const unprint = async (ids: string[]) => {
    try { await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "unprint", ids }) }); toast.success(t("เอาติ๊กพิมพ์แล้วออก", "Cleared the printed mark")); void load(); }
    catch (e) { toast.error((e as Error).message); }
  };

  const actCell = (r: CardRow) => trash
    ? canDelete && <button type="button" onClick={() => void del([r.id], true)} className="text-[12px] text-sky-700 hover:underline">{t("กู้คืน", "Restore")}</button>
    : (
      <span className="inline-flex items-center gap-1">
        <Link href={`/order-ops/gift-cards/edit?id=${r.id}`} className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:pencil" /> {canEdit ? t("แก้", "Edit") : t("ดู", "View")}</Link>
        {looseOnly && <Link href={`/print/order-gift-cards?ids=${r.id}`} className="inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:printer" /> {t("พิมพ์", "Print")}</Link>}
        {looseOnly && canDelete && <button type="button" onClick={() => void del([r.id])} title={t("ย้ายลงถังขยะ", "Move to trash")} aria-label={t("ย้ายลงถังขยะ", "Move to trash")} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-rose-600 hover:bg-rose-50"><Icon value="i:trash" /></button>}
      </span>
    );

  const allCols: MiniColumn<CardRow>[] = [
    { key: "order", header: t("ออเดอร์", "Order"), width: "11rem", cell: (r) => <div><div className="font-mono text-[12px] text-slate-800">{r.order_no ?? <span className="text-slate-400">{t("ไม่ผูกออเดอร์", "No order")}</span>}</div><div className="text-[11px] text-slate-400">{r.platform ?? ""}{r.brand_name ? ` · ${r.brand_name}` : ""}</div></div>, sortValue: (r) => r.order_no ?? "" },
    { key: "msg", header: t("ข้อความบนการ์ด", "Card message"), width: "minmax(12rem,2fr)", cell: (r) => <span className="line-clamp-2 whitespace-pre-line text-[13px] text-slate-800">{r.message || <span className="text-slate-400">{t("(ไม่มีข้อความ)", "(no message)")}</span>}</span> },
    { key: "note", header: t("หมายเหตุลูกค้า", "Customer note"), width: "minmax(10rem,1.4fr)", cell: (r) => <span className="line-clamp-2 text-[12px] text-amber-800">{r.customer_note ?? "—"}</span>, defaultHidden: isMobile },
    { key: "status", header: t("สถานะ", "Status"), width: "8rem", cell: (r) => <div className="flex flex-col items-start gap-0.5"><StatusPill c={r} />{r.print_count > 0 && <span className="text-[11px] text-slate-400">{t(`พิมพ์ ${r.print_count} ครั้ง`, `Printed ${r.print_count}×`)}</span>}</div>, sortValue: (r) => cardStatus(r).key },
    { key: "upd", header: t("แก้ล่าสุด", "Last edited"), width: "9rem", cell: (r) => <span className="text-[11px] text-slate-500">{fmt(r.updated_at)}{r.updated_by_name ? ` · ${r.updated_by_name}` : ""}</span>, sortValue: (r) => r.updated_at },
    { key: "act", header: "", width: looseOnly ? "12rem" : "8rem", align: "right", noExport: true, cell: actCell },
  ];
  // การ์ดไม่ผูกออเดอร์ไม่มีหมายเหตุลูกค้า → ไม่ต้องโชว์ช่องว่าง (เลขออเดอร์พิมพ์เองได้ จึงยังโชว์เมื่อมี)
  const cols = looseOnly ? allCols.filter((c) => c.key !== "note" && (c.key !== "order" || !!rows?.some((r) => r.order_no))) : allCols;

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!rows) return <LoadingState />;
  const selIds = [...sel];
  return (
    <MiniTable
      rows={rows}
      rowKey={(r) => r.id}
      columns={cols}
      searchText={(r) => `${r.order_no ?? ""} ${r.message ?? ""} ${r.customer_note ?? ""}`}
      searchPlaceholder={t("ค้นเลขออเดอร์ / ข้อความ", "Search order no. / message")}
      selectable
      selected={sel}
      onSelectedChange={setSel}
      countUnit={t("ใบ", "cards")}
      layout={isMobile ? "cards" : "table"}
      renderCard={(r) => (
        <div className="space-y-1 p-3">
          <div className="flex items-center gap-2"><span className="font-mono text-[12px] text-slate-700">{r.order_no ?? t("ไม่ผูกออเดอร์", "No order")}</span><span className="flex-1" /><StatusPill c={r} /></div>
          <p className="line-clamp-2 whitespace-pre-line text-[13px]">{r.message || t("(ไม่มีข้อความ)", "(no message)")}</p>
          <div className="flex justify-end">{actCell(r)}</div>
        </div>
      )}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {!trash && <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[12px]" aria-label={t("สถานะ", "Status")}>
            <option value="">{t("ทุกสถานะ", "All statuses")}</option><option value="todo">{t("ยังไม่พิมพ์/เขียน", "Not printed/written")}</option><option value="done">{t("พิมพ์/เขียนแล้ว", "Printed/written")}</option>
          </select>}
          {sel.size > 0 && !trash && <>
            <button type="button" onClick={() => router.push(`/print/order-gift-cards?ids=${selIds.join(",")}`)} className="inline-flex h-8 items-center gap-1 rounded-md bg-slate-900 px-3 text-[12px] font-medium text-white"><Icon value="i:printer" /> {t("พิมพ์", "Print")} ({sel.size})</button>
            {canEdit && <button type="button" onClick={() => void unprint(selIds)} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[12px]">{t("เอาติ๊กพิมพ์แล้วออก", "Clear printed mark")}</button>}
            {canDelete && <button type="button" onClick={async () => { if (await askConfirm({ title: t(`ลบการ์ด ${sel.size} ใบ?`, `Delete ${sel.size} cards?`), message: t("ย้ายลงถังขยะ กู้คืนได้", "Moves to trash and can be restored"), confirmText: t("ย้ายลงถังขยะ", "Move to trash"), variant: "danger" })) void del(selIds); }} className="h-8 rounded-md border border-rose-200 bg-white px-2 text-[12px] text-rose-600">{t("ลบ", "Delete")}</button>}
          </>}
          {canDelete && !trashOnly && <button type="button" onClick={() => setTrash((x) => !x)} className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-[12px] ${trash ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:trash" /> {trash ? t("ออกจากถังขยะ", "Exit trash") : t("ถังขยะ", "Trash")}</button>}
        </div>
      }
      emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : looseOnly ? (status === "done" ? t("ยังไม่มีการ์ดที่พิมพ์/เขียนแล้ว", "No printed or written cards yet") : t("ไม่มีการ์ดค้าง · กด “การ์ดใหม่” เพื่อเริ่มออกแบบ", "No cards waiting · press “New card” to start")) : t("ยังไม่มีการ์ด — ไปที่แท็บ \"การ์ด / ห่อของขวัญ\" แล้วกดเขียนการ์ด", "No cards yet — go to the \"Card / gift wrap\" tab and click write card")}
    />
  );
}

