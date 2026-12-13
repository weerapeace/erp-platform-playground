"use client";

// ============================================================
// 💌 การ์ดของขวัญ + งานเข้าจากหมายเหตุ/สินค้าสลัก — ชิ้นส่วนของหน้า "คำสั่งพิเศษ & การ์ด" (/order-ops/instructions)
// รวมเมนู เขียนการ์ดของขวัญ + คำสั่งพิเศษ เป็นหน้าเดียว (เจ้าของเลือก widget 2026-11-25 ข้อ 1-5) · /order-ops/gift-cards = พาไปหน้ารวม
// GiftInbox = ส่วน "งานเข้า" (การ์ด/สลักชื่อ/สลักไม่มีชื่อ/อื่น ๆ) · GiftCardsList = "การ์ดทั้งหมด" · แม่แบบ/ฟอนต์/ถังขยะแม่แบบ ย้ายไป ./gift-templates.tsx (2026-12-06)
// แท็บสลักชื่อดูจากสินค้า (lib/order-ops engraveOfOrder) · กดแถวเปิด OrderDetailView ของศูนย์ออเดอร์
// API /api/order-gift-cards · กติกา lib/gift-card-design · ตัวออกแบบ components/card-designer · คู่มือ docs/order-gift-cards.md
// ============================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePermission } from "@/components/auth";
import { ErrorState, LoadingState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { StatFilterCards, type StatFilterCard } from "@/components/stat-filter-cards";
import { PlatformBadge } from "@/components/platform-icon";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { Popover } from "@/components/popover";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERPModal } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { formatDateTime } from "@/lib/date";
import { cardStatus, extractEngraveText } from "@/lib/gift-card-design";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ENGRAVE_MODE_LABEL, ENGRAVE_MODE_LABEL_EN, ENGRAVE_SOURCE_LABEL, ENGRAVE_SOURCE_LABEL_EN, commandSummary, type CommandDetail, type EngraveMode, type EngraveSource } from "@/lib/order-ops";
import { INS_STAGE_INFO, INS_STAGES, stageText, type InsStage } from "@/lib/order-ops-stage";
import { InstructionForm, type Ins, type InsPrefill } from "./instruction-form";
import { EngravePrintPreview } from "./engrave-print-preview";
import { EngraveLookHover } from "@/components/engrave-look";
import { useOpsOptions } from "./shared";

type CardMini = { id: string; message: string | null; printed_at: string | null; hand_written_at: string | null; updated_at: string };
type InsMini = { id: string; status: string; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; engrave_font?: string | null; commands: string[]; command_details?: Record<string, CommandDetail> | null; via_chat?: boolean; chat_note?: string | null; note?: string | null; sku?: string | null; done_at?: string | null };
type NoteRow = {
  id: string; order_no: string | null; customer_name: string | null; status: string | null; ordered_at: string | null; ship_by_at: string | null; packed_at: string | null;
  platform: string | null; platform_code: string | null; brand_id: string | null; brand_name: string | null; note: string | null;
  kind: { card: boolean; engrave: boolean; chat?: boolean }; kind_auto: { card: boolean; engrave: boolean }; overridden: boolean;
  cards: CardMini[]; instructions: InsMini[];
  /** สินค้าสลักชื่อในออเดอร์ (กติกากลาง lib/order-ops engraveOfOrder) */
  engrave: { sources: EngraveSource[]; items: { sku_code: string | null; name: string | null; qty: number; parent_code: string | null; mode: EngraveMode | null; decoded: { type: string | null; position: string | null } | null }[]; needs_name: boolean };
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
  print: { state: "none" | "todo" | "done"; engrave_total: number; engrave_printed: number; engrave_last: string | null; card_total: number; card_printed: number };
};
type Counts = { due_soon: number; packed_undone: number; hidden: number; no_ins: number; ins_todo: number; print_todo: number; done_today: number; chat: number; card: number; card_todo: number; engrave: number; engrave_missing: number; engrave_todo: number; other: number; all: number; cards: number; open: number; stage_waiting: number; stage_incomplete: number; stage_print: number; stage_wait: number; stage_done: number };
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
export type GiftInboxTab = "open" | InsStage | "no_ins" | "ins_todo" | "engrave_missing" | "print_todo" | "due_soon" | "packed_undone" | "done_today" | "all" | "hidden";
export const GIFT_INBOX_TABS: GiftInboxTab[] = ["open", ...INS_STAGES, "no_ins", "ins_todo", "engrave_missing", "print_todo", "due_soon", "packed_undone", "done_today", "all", "hidden"];
export type GiftInboxKind = "" | "card" | "engrave" | "chat" | "other";
export type GiftCounts = Partial<Counts>;

/** การ์ดตัวเลขหลัก = ค้างทั้งหมด + สถานะ 5 ขั้น (สเปก 6 ธ.ค. 1.2) — ที่เหลืออยู่ใต้ "ดูทั้งหมด" */
const MAIN_STATS: GiftInboxTab[] = ["open", ...INS_STAGES];

export function GiftInbox({ tab, onTab, kind, onKind, openIns, onCounts }: {
  tab: GiftInboxTab; onTab: (t: GiftInboxTab) => void; kind: GiftInboxKind; onKind: (k: GiftInboxKind) => void;
  /** เปิดคำสั่งใบนี้ทันที (ลิงก์เก่า ?s=orders&open=) */
  openIns?: string | null; onCounts?: (c: GiftCounts) => void;
}) {
  const [counts, setCounts] = useState<GiftCounts>({});
  const [statsOpen, setStatsOpen] = useState(false);
  const t = useT();
  const onCountsRef = useRef(onCounts); onCountsRef.current = onCounts;
  // ชนิดงาน = การ์ดไอคอนใหญ่ (เจ้าของเลือก 2026-12-08 แทนปุ่มเม็ดยาเล็ก) · ของกลาง StatFilterCards iconTiles
  const kindCards: StatFilterCard[] = [
    { key: "", label: t("ทุกชนิด", "All types"), value: counts.all ?? null, tone: "neutral", icon: <Icon value="i:stack-2" />, keep: true },
    { key: "card", label: t("การ์ด / ห่อ", "Card / wrap"), value: counts.card ?? null, tone: "danger", icon: <Icon value="i:gift" />, keep: true },
    { key: "engrave", label: t("สลักชื่อ", "Engraving"), value: counts.engrave ?? null, tone: "info", icon: <Icon value="i:signature" />, keep: true },
    { key: "chat", label: t("แจ้งทางแชท", "Via chat"), value: counts.chat ?? null, tone: "warning", icon: <Icon value="i:message-circle" />, keep: true },
    { key: "other", label: t("หมายเหตุอื่น", "Other notes"), value: counts.other ?? null, tone: "neutral", icon: <Icon value="i:notes" />, keep: true },
  ];
  return (
    <>
      {/* ตัวเลขแบบ B (เจ้าของเลือก 2026-11-27): 3 การ์ดงานที่ต้องทำ + "ดูทั้งหมด" ขยายตัวที่เหลือเป็นแถวเตี้ย · ตัวที่เป็น 0 ไม่โชว์ (ยกเว้นตัวที่เลือกอยู่) */}
      {(() => {
        const all: StatFilterCard[] = [
          { key: "open", label: t("ค้างทั้งหมด", "All open"), value: counts.open ?? null, tone: "neutral", icon: <Icon value="i:inbox" />, hint: t("ขั้น 1-4 · เลยกำหนดขึ้นก่อน", "Steps 1-4 · overdue first"), keep: true },
          ...INS_STAGES.map((st): StatFilterCard => ({ key: st, label: `${INS_STAGE_INFO[st].no} ${t(INS_STAGE_INFO[st].label, INS_STAGE_INFO[st].label_en)}`, value: (counts as Record<string, number | undefined>)[`stage_${st}`] ?? null, tone: INS_STAGE_INFO[st].tone, icon: <Icon value={INS_STAGE_INFO[st].icon} />, keep: true })),
          { key: "engrave_missing", label: t("สลัก แต่ไม่มีชื่อ", "Engrave, no name"), value: counts.engrave_missing ?? null, tone: "danger", icon: <Icon value="i:alert-triangle" />, hint: t("ต้องทักลูกค้า", "Message the customer"), keep: true },
          { key: "due_soon", label: t("ใกล้/เลยกำหนดส่ง", "Due soon / overdue"), value: counts.due_soon ?? null, tone: "danger", icon: <Icon value="i:clock" />, hint: t("งานยังไม่เสร็จ ส่งภายในพรุ่งนี้", "Not done, ships by tomorrow"), keep: true },
          { key: "packed_undone", label: t("แพ็กแล้ว งานยังไม่เสร็จ", "Packed, work not done"), value: counts.packed_undone ?? null, tone: "danger", icon: <Icon value="i:package" />, hint: t("กันลืมสลัก/การ์ด", "So engraving/cards aren't missed"), keep: true },
          { key: "done_today", label: t("เสร็จวันนี้", "Done today"), value: counts.done_today ?? null, tone: "success", icon: <Icon value="i:check" />, keep: true },
          { key: "all", label: t("ทั้งหมด", "All"), value: counts.all ?? null, tone: "neutral", keep: true },
          { key: "hidden", label: t("ไม่ใช่งานพิเศษ", "Not special"), value: counts.hidden ?? null, tone: "neutral", icon: <Icon value="i:eye-off" />, hint: t("ซ่อนไว้ · กดดูคืนได้", "Hidden · tap to view"), keep: true },
        ];
        const main = all.filter((c) => MAIN_STATS.includes(c.key as GiftInboxTab));
        const rest = all.filter((c) => !MAIN_STATS.includes(c.key as GiftInboxTab)).map((c) => ({ ...c, keep: c.key === tab }));
        const restShown = rest.filter((c) => c.keep || (c.value ?? 0) > 0);
        const open = statsOpen || rest.some((c) => c.key === tab);
        return (
          // การ์ดสรุปค้างติดบนตอนเลื่อนตาราง (สเปก 1.3) · ใกล้/เลยกำหนด = ป้ายแดงแยก ไม่ใช่ขั้น (1.2)
          <div className="sticky top-0 z-20 -mx-1 mb-2 bg-white/95 px-1 pb-1.5 pt-1 backdrop-blur">
            <StatFilterCards value={tab} onChange={(k) => onTab(k as GiftInboxTab)} showZero cards={main} />
            {(counts.due_soon ?? 0) > 0 && tab !== "due_soon" && (
              <button type="button" onClick={() => onTab("due_soon")} className="mt-1.5 mr-1 inline-flex h-7 items-center gap-1 rounded-full bg-rose-600 px-2.5 text-[12px] font-medium text-white hover:bg-rose-700"><Icon value="i:clock" /> {t("ใกล้/เลยกำหนดส่ง", "Due soon / overdue")} {counts.due_soon}</button>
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
      <StatFilterCards iconTiles showZero className="mb-2" value={kind} onChange={(k) => onKind(k as GiftInboxKind)} cards={kindCards} />
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {/* ที่กด "ไม่ใช่งานพิเศษ" ไว้ — ลิงก์เบา ๆ ไว้เช็กกดผิด (เจ้าของสั่ง 2026-11-29 ไม่ต้องเด่น) */}
        <span className="flex-1" />
        {tab === "hidden"
          ? <button type="button" onClick={() => onTab("open")} className="inline-flex items-center gap-1 text-[12px] text-slate-500 underline-offset-2 hover:text-slate-700 hover:underline"><Icon value="i:arrow-back-up" /> {t("กลับรายการงานพิเศษ", "Back to special jobs")}</button>
          : <button type="button" onClick={() => onTab("hidden")} title={t("ออเดอร์ที่กด “ไม่ใช่งานพิเศษ” ไว้ — เช็กว่ากดผิดไหม กดกลับเป็นงานพิเศษได้", "Orders marked “not special” — check for mistakes; you can mark them special again")} className="inline-flex items-center gap-1 text-[12px] text-slate-400 underline-offset-2 hover:text-slate-600 hover:underline"><Icon value="i:eye-off" /> {t("ที่กดไม่ใช่งานพิเศษ", "Marked not special")}{counts.hidden != null ? ` (${counts.hidden})` : ""}</button>}
      </div>
      <NotesList tab={tab} kind={kind} openIns={openIns} onCounts={(c) => { setCounts((x) => ({ ...x, ...c })); onCountsRef.current?.(c); }} />
    </>
  );
}

// ───────────── รายการงานพิเศษ ─────────────

const DAY = 86_400_000;
/** เริ่มวันนี้ (เวลาไทย) */
const startTodayTH = () => { const d = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); return new Date(`${d}T00:00:00+07:00`).getTime(); };
const orderRow = (r: NoteRow) => !r.id.startsWith("ins:") && !r.id.startsWith("card:");
const isSpecialRow = (r: NoteRow) => r.kind.card || r.kind.engrave || !!r.special_wrap?.length || r.instructions.length > 0;
/** แพ็กแล้วแต่งานพิเศษยังไม่เสร็จ (ข้อ 4) — ตรงกับตัวนับฝั่ง API */
const packedUndone = (r: NoteRow) => (!!r.packed_at || r.status === "packed") && r.work !== "done" && isSpecialRow(r) && r.status !== "cancelled";
/** เลยกำหนดส่ง + งานยังไม่เสร็จ (สเปก 1.3 · แดง เรียงบนสุด — API เรียงตามกำหนดส่งอยู่แล้ว) */
const overdue = (r: NoteRow) => !!r.ship_by_at && !r.closed && r.work !== "done" && r.status !== "shipped" && new Date(r.ship_by_at).getTime() < Date.now();
const pillCls = "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium";
/** สถานะแพ็ก (จากศูนย์ออเดอร์) */
function PackPill({ r }: { r: NoteRow }) {
  const t = useT();
  if (r.status === "cancelled") return <span className={`${pillCls} bg-slate-100 text-slate-500`}>{t("ยกเลิก", "Cancelled")}</span>;
  if (r.packed_at || r.status === "packed" || r.status === "shipped") return <span className={`${pillCls} bg-emerald-50 text-emerald-700`} title={r.packed_at ? fmt(r.packed_at) : ""}>{t("แพ็กแล้ว", "Packed")}{r.packed_at ? ` ${new Date(r.packed_at).toLocaleTimeString(t("th-TH", "en-GB"), { hour: "2-digit", minute: "2-digit" })}` : ""}</span>;
  if (!orderRow(r)) return <span className="text-[11px] text-slate-300">—</span>;
  return <span className={`${pillCls} bg-slate-100 text-slate-600`}>{t("รอแพ็ก", "To pack")}</span>;
}
/** สถานะส่ง: ส่งแล้ว · ยกเลิก · เลยกำหนด (แดง) · ส่งภายในวันนี้/พรุ่งนี้ (เหลือง) · ส่งภายใน วันที่ (ข้อ 2) */
function ShipPill({ r }: { r: NoteRow }) {
  const t = useT();
  if (r.status === "shipped") return <span className={`${pillCls} bg-emerald-50 text-emerald-700`}>{t("ส่งแล้ว", "Shipped")}</span>;
  if (r.status === "cancelled") return <span className={`${pillCls} bg-slate-100 text-slate-500`}>{t("ยกเลิก", "Cancelled")}</span>;
  if (!r.ship_by_at) return <span className="text-[11px] text-slate-300">{orderRow(r) ? t("ไม่มีกำหนดส่ง", "No ship date") : "—"}</span>;
  const due = new Date(r.ship_by_at).getTime();
  const t0 = startTodayTH();
  if (due < Date.now()) { const d = Math.max(1, Math.ceil((Date.now() - due) / DAY)); return <span className={`${pillCls} bg-rose-100 text-rose-700`} title={fmt(r.ship_by_at)}>{t(`เลยกำหนด ${d} วัน`, `${d}d overdue`)}</span>; }
  if (due < t0 + DAY) return <span className={`${pillCls} bg-amber-100 text-amber-800`} title={fmt(r.ship_by_at)}>{t("ส่งภายในวันนี้", "Ship today")}</span>;
  if (due < t0 + 2 * DAY) return <span className={`${pillCls} bg-amber-50 text-amber-700`} title={fmt(r.ship_by_at)}>{t("ส่งภายในพรุ่งนี้", "Ship by tomorrow")}</span>;
  return <span className={`${pillCls} bg-slate-100 text-slate-600`} title={fmt(r.ship_by_at)}>{t("ส่งภายใน", "Ship by")} {new Date(r.ship_by_at).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short" })}</span>;
}

const SELLER_CHAT: Record<string, { label: string; label_en: string; href: string }> = {
  shopee: { label: "เปิดแชทใน Shopee Seller Centre", label_en: "Open chat in Shopee Seller Centre", href: "https://seller.shopee.co.th/webchat/conversations" },
  tiktok: { label: "เปิด TikTok Seller Center", label_en: "Open TikTok Seller Center", href: "https://seller-th.tiktok.com/" },
  lazada: { label: "เปิด Lazada Seller Center", label_en: "Open Lazada Seller Center", href: "https://sellercenter.lazada.co.th/" },
};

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
        {r.kind.card && !(r.special_wrap?.length && !r.note) && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">{t("การ์ด / ห่อ", "Card / wrap")}</span>}
        {/* ชี้ชื่อสลัก = เด้งรูปจริง (รุ่นที่ตั้งตำแหน่งแล้ว · ข้อเสนอ 6 · 2026-12-12) */}
        {engIns.map((i) => (
          <EngraveLookHover key={i.id} sku={i.sku} text={i.engrave_text ?? ""} type={i.engrave_type} position={i.engrave_position} font={i.engrave_font}>
            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{t("สลัก", "Engrave")}: {i.engrave_text}{i.engrave_type ? ` · ${i.engrave_type}` : ""}</span>
          </EngraveLookHover>
        ))}
        {r.instructions.flatMap((i) => i.commands.map((c) => <span key={`${i.id}${c}`} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">{commandSummary(c, i.command_details?.[c])}</span>))}
      </div>
      {!engIns.length && its.slice(0, compact ? 2 : 3).map((it, i) => (
        <div key={i} className="flex flex-wrap items-center gap-1">
          <span className="inline-flex rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">{it.decoded ? [t("สลัก", "Engrave"), it.decoded.type, it.decoded.position].filter(Boolean).join(" · ") : t("สลักชื่อ", "Engraving")}</span>
          <span className="font-mono text-[11px] text-slate-500">{it.sku_code ?? it.parent_code ?? ""}{it.qty > 1 ? ` ×${it.qty}` : ""}</span>
        </div>
      ))}
      {!compact && !engIns.length && r.engrave.sources.length > 0 && <div className="flex flex-wrap gap-1">{r.engrave.sources.map((s) => <span key={s} className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">{t(ENGRAVE_SOURCE_LABEL[s], ENGRAVE_SOURCE_LABEL_EN[s])}</span>)}</div>}
    </div>
  );
}

function NoteCell({ r }: { r: NoteRow }) {
  const chat = r.instructions.find((i) => i.via_chat && i.chat_note)?.chat_note;
  const t = useT();
  if (r.engrave.needs_name) return <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[12px] font-medium text-rose-700"><Icon value="i:alert-triangle" /> {t("ลูกค้าไม่บอกชื่อที่จะสลัก", "Customer didn't give a name to engrave")}</span>;
  if (!r.note) return chat ? <span className="text-[12px] text-amber-800">{t("แชท", "Chat")}: {chat}</span> : <span className="text-[12px] text-slate-400">{t("ไม่มีหมายเหตุ", "No note")}{r.status === "shipped" ? t(" (ส่งแล้ว)", " (shipped)") : r.status === "cancelled" ? t(" (ยกเลิก)", " (cancelled)") : ""}</span>;
  return <span className="whitespace-pre-line text-[13px] text-amber-900">{r.note}</span>;
}

const WORK_PILL: Record<NoteRow["work"], { label: string; label_en: string; cls: string }> = {
  none: { label: "ยังไม่สร้างคำสั่ง", label_en: "No instruction yet", cls: "bg-slate-100 text-slate-600" },
  todo: { label: "คำสั่งยังไม่ทำ", label_en: "Instruction not done", cls: "bg-amber-50 text-amber-700" },
  done: { label: "เสร็จ", label_en: "Done", cls: "bg-emerald-50 text-emerald-700" },
};
/** ป้ายสถานะ 5 ขั้น — เห็นเสมอทุกแถว (สเปก 1.3) · ช่องที่ขาดกดแล้วเปิดลิ้นชักตรงช่องนั้น (ข้อเสนอ 2) */
const STAGE_CLS: Record<InsStage, string> = { waiting: "bg-slate-100 text-slate-700", incomplete: "bg-amber-100 text-amber-800", print: "bg-sky-100 text-sky-800", wait: "bg-violet-50 text-violet-700", done: "bg-emerald-50 text-emerald-700" };
function StagePill({ r, onMissing }: { r: NoteRow; onMissing?: (field: string) => void }) {
  const st = r.stage;
  const t = useT();
  if (!st) return <WorkPill r={r} />;
  const info = INS_STAGE_INFO[st];
  const miss = r.missing ?? [];
  return (
    <div className="flex flex-col items-start gap-0.5">
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${STAGE_CLS[st]}`} title={t(info.hint, info.hint_en)}><Icon value={info.icon} />{t(info.label, info.label_en)}</span>
      {st === "incomplete" && miss.map((m) => onMissing
        ? <button key={m} type="button" onClick={(e) => { e.stopPropagation(); onMissing(m); }} title={t("เปิดคำสั่งตรงช่องนี้", "Open the instruction at this field")} className="text-left text-[11px] font-medium text-amber-800 underline decoration-amber-300 underline-offset-2 hover:text-amber-900">{t("ขาด", "Missing: ")}{m}</button>
        : <span key={m} className="text-[11px] text-amber-800">{t("ขาด", "Missing: ")}{m}</span>)}
      {r.instructions.length > 1 && <span className="text-[10px] text-slate-400">{r.instructions.length} {t("คำสั่ง", "instructions")}</span>}
      {r.closed && <span className="text-[10px] text-slate-400">{r.status === "cancelled" ? t("ออเดอร์ยกเลิก", "Order cancelled") : t("ส่งแล้ว", "Shipped")}</span>}
    </div>
  );
}
function WorkPill({ r }: { r: NoteRow }) {
  const w = WORK_PILL[r.work];
  const t = useT();
  return <div className="flex flex-col items-start gap-0.5"><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${w.cls}`}>{t(w.label, w.label_en)}</span>{r.instructions.length > 1 && <span className="text-[10px] text-slate-400">{r.instructions.length} {t("คำสั่ง", "instructions")}</span>}{r.closed && <span className="text-[10px] text-slate-400">{r.status === "cancelled" ? t("ออเดอร์ยกเลิก", "Order cancelled") : t("ส่งแล้ว", "Shipped")}</span>}</div>;
}
function PrintCell({ r }: { r: NoteRow }) {
  const p = r.print;
  const t = useT();
  if (p.state === "none") return <span className="text-[12px] text-slate-300">-</span>;
  return (
    <div className="space-y-0.5 text-[11px] leading-tight">
      {p.engrave_total > 0 && <div className={p.engrave_printed >= p.engrave_total ? "text-emerald-700" : "text-rose-600"}>{t("ใบสลัก", "Engrave sheet")} {p.engrave_printed >= p.engrave_total ? t("พิมพ์แล้ว", "printed") : t("ยังไม่พิมพ์", "not printed")}{p.engrave_total > 1 ? ` ${p.engrave_printed}/${p.engrave_total}` : ""}{p.engrave_last ? <span className="block text-slate-400">{fmt(p.engrave_last)}</span> : null}</div>}
      {p.card_total > 0 && <div className={p.card_printed >= p.card_total ? "text-emerald-700" : "text-rose-600"}>{t("การ์ด", "Card")} {p.card_printed >= p.card_total ? t("พิมพ์แล้ว", "printed") : t("ยังไม่พิมพ์", "not printed")}{p.card_total > 1 ? ` ${p.card_printed}/${p.card_total}` : ""}</div>}
    </div>
  );
}

function NotesList({ tab, kind, openIns, onCounts }: { tab: GiftInboxTab; kind: GiftInboxKind; openIns?: string | null; onCounts: (c: Partial<Counts>) => void }) {
  const toast = useToast();
  const router = useRouter();
  const canEdit = usePermission("order_ops.edit");
  const canManage = usePermission("order_ops.manage");
  const t = useT();
  const canDeleteIns = usePermission("order_ops.delete");
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [rows, setRows] = useState<NoteRow[] | null>(null);
  const [suggest, setSuggest] = useState<{ id: string; code: string | null; name: string | null }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [days, setDays] = useState(90);
  const [sel, setSel] = useState<Set<string>>(new Set());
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

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await gcJson<{ rows: NoteRow[]; counts: Counts; suggest?: { id: string; code: string | null; name: string | null }[] }>(`/api/order-gift-cards?view=notes&state=${tab}&kind=${kind}&days=${days}`);
      setRows(j.rows); setSuggest(j.suggest ?? []); onCountsRef.current(j.counts);
    } catch (e) { setErr((e as Error).message); }
  }, [tab, kind, days]);
  useEffect(() => { setRows(null); setSel(new Set()); void load(); }, [load]);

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
  const openRowObj = openFor ? (rows ?? []).find((x) => x.id === openFor) ?? null : null;
  const closeIns = () => { setInsFor(null); setInsRow(null); setOpenFor(null); setFocusField(null); };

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
      setSel(new Set());
      void load();
      toast.undo(value ? t(`ซ่อน ${ids.length} ออเดอร์แล้ว (ไม่ใช่งานพิเศษ)`, `Hid ${ids.length} orders (not special)`) : t(`กลับเป็นงานพิเศษ ${ids.length} ออเดอร์`, `${ids.length} orders marked special again`), async () => {
        await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify({ action: "not_special", order_ids: ids, value: !value }) });
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const setKind = async (r: NoteRow, next: { card: boolean; engrave: boolean } | null) => {
    try {
      await gcJson("/api/order-gift-cards", { method: "POST", body: JSON.stringify(next ? { action: "kind", order_id: r.id, ...next } : { action: "kind", order_id: r.id, reset: true }) });
      toast.success(next ? t("เปลี่ยนชนิดงานแล้ว", "Job type changed") : t("กลับไปใช้ที่ระบบเดาแล้ว", "Back to the system's guess"));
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

  // ── ทำหลายรายการ (ข้อ 5) ──
  const selRows = (rows ?? []).filter((r) => sel.has(r.id));
  const selIns = selRows.flatMap((r) => r.instructions);
  // พิมพ์ใบสลัก = เปิดหน้าต่างตรวจก่อนพิมพ์ (รวมออเดอร์ที่ยังไม่มีคำสั่ง · แก้ได้ในตัว · เจ้าของเลือก 2026-12-08)
  const [engravePreview, setEngravePreview] = useState<NoteRow[] | null>(null);
  const printEngrave = () => {
    const list = selRows.filter((r) => r.instructions.some((i) => i.engrave) || r.engrave.items.length > 0 || r.kind.engrave);
    if (!list.length) { toast.error(t("แถวที่เลือกไม่มีงานสลักชื่อ", "The selected rows have no engraving jobs")); return; }
    setEngravePreview(list);
  };
  const printCards = () => {
    const ids = selRows.flatMap((r) => r.cards.map((c) => c.id));
    if (!ids.length) { toast.error(t("ที่เลือกยังไม่มีการ์ด — กดเขียนการ์ดก่อน", "No cards in the selection yet — write a card first")); return; }
    router.push(`/print/order-gift-cards?ids=${ids.join(",")}`);
  };
  const bulkStatus = async (status: "todo" | "done") => {
    const prev = selIns.map((i) => ({ id: i.id, status: i.status }));
    if (!prev.length) { toast.error(t("ที่เลือกยังไม่มีคำสั่ง", "No instructions in the selection yet")); return; }
    try {
      await gcJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", ids: prev.map((x) => x.id), patch: { status } }) });
      setSel(new Set()); void load();
      toast.undo(status === "done" ? t(`ทำเครื่องหมายเสร็จ ${prev.length} คำสั่ง`, `Marked ${prev.length} instructions done`) : t(`ตั้งเป็นยังไม่ทำ ${prev.length} คำสั่ง`, `Set ${prev.length} instructions to not done`), async () => {
        for (const st of ["todo", "done"] as const) {
          const back = prev.filter((x) => x.status === st).map((x) => x.id);
          if (back.length) await gcJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", ids: back, patch: { status: st } }) });
        }
        void load();
      });
    } catch (e) { toast.error((e as Error).message); }
  };
  const bulkDelete = async () => {
    const ids = selIns.map((i) => i.id);
    if (!ids.length) { toast.error(t("ที่เลือกยังไม่มีคำสั่งให้ลบ", "No instructions to delete in the selection")); return; }
    if (!(await askConfirm({ title: t(`ลบคำสั่ง ${ids.length} รายการ?`, `Delete ${ids.length} instructions?`), message: t("ย้ายลงถังขยะ กู้คืนได้ (ออเดอร์ไม่ถูกลบ)", "Moves to trash and can be restored (the order isn't deleted)"), confirmText: t("ย้ายลงถังขยะ", "Move to trash"), variant: "danger" }))) return;
    try {
      await gcJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids }) });
      setSel(new Set()); void load();
      toast.undo(t(`ย้ายคำสั่ง ${ids.length} รายการลงถังขยะแล้ว`, `Moved ${ids.length} instructions to trash`), async () => { await gcJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids, restore: true }) }); void load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const writeHref = (r: NoteRow) => (r.cards[0] ? `/order-ops/gift-cards/edit?id=${r.cards[0].id}` : `/order-ops/gift-cards/edit?order=${r.id}`);
  const isOrderRow = (r: NoteRow) => !r.id.startsWith("ins:") && !r.id.startsWith("card:");

  const kindMenu = (r: NoteRow) => (
    <Popover align="right" panelClassName="w-72 p-2 text-[13px]" trigger={(toggle) => <button type="button" onClick={toggle} title={t("เมนู", "Menu")} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><Icon value="i:dots-vertical" /></button>}>
      {(close) => (
        <div className="space-y-1">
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

  const cols: MiniColumn<NoteRow>[] = [
    // รวมคอลัมน์ให้ตารางพอดีจอ (เจ้าของเลือกข้อ 1-3 · 2026-11-29): ร้าน+ออเดอร์ · สถานะ+พิมพ์ · แพ็ก+ส่ง
    { key: "order", header: t("ร้าน / ออเดอร์", "Shop / order"), width: "9.5rem", cell: (r) => <div className="min-w-0"><div className="flex min-w-0 items-center gap-1"><PlatformBadge code={r.platform_code} name={r.platform} size="xs" />{r.brand_name && <span className="truncate text-[10px] text-slate-400" title={r.brand_name}>{r.brand_name}</span>}</div><div className="mt-0.5 truncate font-mono text-[12px] text-slate-800" title={r.order_no ?? ""}>{r.order_no}</div><div className="text-[11px] text-slate-400">{fmt(r.ordered_at)}{!isOrderRow(r) ? t(" · ไม่ผูกศูนย์ออเดอร์", " · not linked to an order") : ""}</div></div>, sortValue: (r) => r.ordered_at ?? "" },
    { key: "work", header: t("งาน (สินค้า / คำสั่ง)", "Job (product / instruction)"), width: "minmax(12rem,1.4fr)", cell: (r) => <WorkCell r={r} /> },
    { key: "note", header: t("ข้อความลูกค้า", "Customer message"), width: "minmax(11rem,1.3fr)", cell: (r) => <NoteCell r={r} />, sortValue: (r) => (r.engrave.needs_name ? "0" : "1") },
    { key: "state", header: t("สถานะ / พิมพ์", "Status / print"), width: "8.5rem", cell: (r) => <div className="flex flex-col items-start gap-1"><StagePill r={r} onMissing={canEdit ? (m) => openRow(r, undefined, m) : undefined} />{packedUndone(r) && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700">{t("แพ็กไปแล้ว งานยังไม่เสร็จ", "Packed, work not done")}</span>}{r.print.state !== "none" && <PrintCell r={r} />}</div>, sortValue: (r) => (r.stage ? INS_STAGE_INFO[r.stage].no : 9) },
    { key: "ship", header: t("แพ็ก / ส่ง", "Pack / ship"), width: "7.5rem", cell: (r) => <div className="flex flex-col items-start gap-1"><PackPill r={r} /><ShipPill r={r} /></div>, sortValue: (r) => (r.ship_by_at && !r.closed ? r.ship_by_at : "9999") },
    { key: "act", header: "", width: "8.75rem", align: "right", cell: actions, noExport: true },
  ];

  if (err) return <ErrorState title={err} onRetry={load} />;
  if (!rows) return <LoadingState />;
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
      {/* คำสั่งหลายรายการ = แถบลอยติดขอบล่างจอ (ของกลาง BulkActionBar · เจ้าของสั่ง 2026-11-29) — เลื่อนลงไปไกลก็ยังกดได้ */}
      <BulkActionBar count={sel.size} unit={t("แถว", "rows")} onClear={() => setSel(new Set())} extra={`${t("คำสั่ง", "Instructions")} ${selIns.length}`}>
        <button type="button" onClick={printEngrave} className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20"><Icon value="i:printer" /> {t("พิมพ์ใบสลัก", "Print engrave sheets")}</button>
        <button type="button" onClick={printCards} className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20"><Icon value="i:printer" /> {t("พิมพ์การ์ด", "Print cards")}</button>
        {canEdit && <button type="button" onClick={() => void bulkStatus("done")} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20">{t("เสร็จ", "Done")}</button>}
        {canEdit && <button type="button" onClick={() => void bulkStatus("todo")} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20">{t("ยังไม่ทำ", "Not done")}</button>}
        {canEdit && (tab === "hidden"
          ? <button type="button" onClick={() => void setNotSpecial((rows ?? []).filter((r) => sel.has(r.id)), false)} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20">{t("กลับเป็นงานพิเศษ", "Mark special again")}</button>
          : <button type="button" onClick={() => void setNotSpecial((rows ?? []).filter((r) => sel.has(r.id)), true)} className="rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20">{t("ไม่ใช่งานพิเศษ", "Not special")}</button>)}
        {canDeleteIns && <button type="button" onClick={() => void bulkDelete()} className="rounded-lg bg-rose-500/90 px-2.5 py-1.5 text-xs text-white hover:bg-rose-500">{t("ลบคำสั่ง", "Delete instructions")}</button>}
      </BulkActionBar>
      <MiniTable
        rows={rows}
        rowKey={(r) => r.id}
        columns={cols}
        searchText={(r) => `${r.order_no ?? ""} ${r.note ?? ""} ${r.customer_name ?? ""} ${r.platform ?? ""} ${r.engrave.items.map((i) => i.sku_code ?? "").join(" ")} ${r.instructions.map((i) => `${i.engrave_text ?? ""} ${i.sku ?? ""} ${i.chat_note ?? ""}`).join(" ")}`}
        searchPlaceholder={t("ค้นเลขออเดอร์ / ชื่อลูกค้า / ชื่อสลัก / รหัสสินค้า", "Search order no. / customer / engraved name / product code")}
        selectable
        selected={sel}
        onSelectedChange={setSel}
        onRowClick={(r) => openRow(r)}
        activeRow={(r) => r.id === openFor && !!(insFor || insRow)}
        onVisibleRowsChange={(v) => { visibleRef.current = v; }}
        countUnit={t("ออเดอร์", "orders")}
        layout={isMobile ? "cards" : "table"}
        renderCard={(r) => (
          <div className={`space-y-1.5 p-3 ${overdue(r) ? "bg-rose-50/70" : r.engrave.needs_name ? "bg-rose-50/40" : ""}`}>
            <div className="flex items-center gap-2"><PlatformBadge code={r.platform_code} name={r.platform} size="xs" /><span className="font-mono text-[12px] text-slate-700">{r.order_no}</span><span className="flex-1" /><StagePill r={r} onMissing={canEdit ? (m) => openRow(r, undefined, m) : undefined} /></div>
            <WorkCell r={r} compact />
            <NoteCell r={r} />
            <PrintCell r={r} />
            <div className="flex flex-wrap gap-1"><PackPill r={r} /><ShipPill r={r} />{packedUndone(r) && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-medium text-rose-700">{t("แพ็กไปแล้ว งานยังไม่เสร็จ", "Packed, work not done")}</span>}</div>
            <div className="flex items-center justify-between gap-2"><span className="text-[11px] text-slate-400">{fmt(r.ordered_at)}</span>{actions(r)}</div>
          </div>
        )}
        actions={
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-8 rounded-md border border-slate-200 bg-white px-2 text-[12px]" aria-label={t("ช่วงเวลา", "Period")}>
            {[30, 90, 180, 365].map((d) => <option key={d} value={d}>{t(`${d} วันล่าสุด`, `Last ${d} days`)}</option>)}
          </select>
        }
        emptyText={tab === "open" ? t("ไม่มีงานค้าง", "No open jobs") : (INS_STAGES as string[]).includes(tab) ? t(`ไม่มีงานในขั้น "${INS_STAGE_INFO[tab as InsStage].label}"`, `No jobs in step "${INS_STAGE_INFO[tab as InsStage].label_en}"`) : tab === "no_ins" ? t("ไม่มีออเดอร์ที่ยังไม่สร้างคำสั่ง", "No orders without an instruction") : tab === "ins_todo" ? t("ไม่มีคำสั่งที่ยังไม่ทำ", "No instructions left to do") : tab === "engrave_missing" ? t("ไม่มีออเดอร์สลักชื่อที่ลูกค้ายังไม่บอกชื่อ", "No engraving orders missing a name") : tab === "print_todo" ? t("พิมพ์ครบทุกออเดอร์แล้ว", "Everything is printed") : tab === "done_today" ? t("วันนี้ยังไม่มีคำสั่งที่เสร็จ", "No instructions done today yet") : tab === "due_soon" ? t("ไม่มีงานที่ใกล้กำหนดส่ง", "Nothing due soon") : tab === "packed_undone" ? t("ไม่มีออเดอร์ที่แพ็กแล้วแต่งานยังไม่เสร็จ", "No packed orders with unfinished work") : tab === "hidden" ? t("ยังไม่มีออเดอร์ที่ตั้งว่าไม่ใช่งานพิเศษ", "No orders marked not special yet") : t("ไม่มีรายการในช่วงนี้", "Nothing in this period")}
      />

      {(insFor || insRow) && (
        // กดแถว = ลิ้นชัก (สเปก 7.3 · เจ้าของเลือก 2026-12-05) · key = ใบ → เปลี่ยนใบแล้วฟอร์มเริ่มใหม่
        <InstructionForm key={insRow?.id ?? `new:${openFor ?? ""}:${insFor?.sku ?? ""}`} mode="drawer"
          row={insRow} prefill={insFor} options={opsOptions} onOptionsChanged={reloadOpsOptions} readOnly={!canEdit} canDelete={canDeleteIns}
          pieces={openRowObj && openRowObj.instructions.length > 1 ? openRowObj.instructions.map((i, n) => ({ id: i.id, label: i.sku || t(`ชิ้นที่ ${n + 1}`, `Piece ${n + 1}`) })) : undefined}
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
      <EngravePrintPreview open={!!engravePreview} rows={engravePreview ?? []} canEdit={canEdit} onClose={() => setEngravePreview(null)} onSaved={() => void load()} />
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

export function GiftCardsList({ onCount, trashOnly = false }: { onCount: (n: number) => void; /** โชว์แค่ถังขยะ (หน้าตั้งค่า) */ trashOnly?: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const t = useT();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const [trash, setTrash] = useState(trashOnly);
  const [status, setStatus] = useState<"" | "todo" | "done">("");
  const [rows, setRows] = useState<CardRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const onCountRef = useRef(onCount); onCountRef.current = onCount;

  const load = useCallback(async () => {
    setErr(null);
    try {
      const j = await gcJson<{ cards: CardRow[] }>(`/api/order-gift-cards?view=cards${trash ? "&trash=1" : ""}${status ? `&status=${status}` : ""}`);
      setRows(j.cards); if (!trash && !status) onCountRef.current(j.cards.length);
    } catch (e) { setErr((e as Error).message); }
  }, [trash, status]);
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

  const cols: MiniColumn<CardRow>[] = [
    { key: "order", header: t("ออเดอร์", "Order"), width: "11rem", cell: (r) => <div><div className="font-mono text-[12px] text-slate-800">{r.order_no ?? <span className="text-slate-400">{t("ไม่ผูกออเดอร์", "No order")}</span>}</div><div className="text-[11px] text-slate-400">{r.platform ?? ""}{r.brand_name ? ` · ${r.brand_name}` : ""}</div></div>, sortValue: (r) => r.order_no ?? "" },
    { key: "msg", header: t("ข้อความบนการ์ด", "Card message"), width: "minmax(12rem,2fr)", cell: (r) => <span className="line-clamp-2 whitespace-pre-line text-[13px] text-slate-800">{r.message || <span className="text-slate-400">{t("(ไม่มีข้อความ)", "(no message)")}</span>}</span> },
    { key: "note", header: t("หมายเหตุลูกค้า", "Customer note"), width: "minmax(10rem,1.4fr)", cell: (r) => <span className="line-clamp-2 text-[12px] text-amber-800">{r.customer_note ?? "—"}</span>, defaultHidden: isMobile },
    { key: "status", header: t("สถานะ", "Status"), width: "8rem", cell: (r) => <div className="flex flex-col items-start gap-0.5"><StatusPill c={r} />{r.print_count > 0 && <span className="text-[11px] text-slate-400">{t(`พิมพ์ ${r.print_count} ครั้ง`, `Printed ${r.print_count}×`)}</span>}</div>, sortValue: (r) => cardStatus(r).key },
    { key: "upd", header: t("แก้ล่าสุด", "Last edited"), width: "9rem", cell: (r) => <span className="text-[11px] text-slate-500">{fmt(r.updated_at)}{r.updated_by_name ? ` · ${r.updated_by_name}` : ""}</span>, sortValue: (r) => r.updated_at },
    { key: "act", header: "", width: "8rem", align: "right", noExport: true, cell: (r) => trash
      ? canDelete && <button type="button" onClick={() => void del([r.id], true)} className="text-[12px] text-sky-700 hover:underline">{t("กู้คืน", "Restore")}</button>
      : <Link href={`/order-ops/gift-cards/edit?id=${r.id}`} className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[12px] text-slate-700 hover:bg-slate-50"><Icon value="i:pencil" /> {canEdit ? t("แก้", "Edit") : t("ดู", "View")}</Link> },
  ];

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
          <div className="flex justify-end">{cols[5].cell(r)}</div>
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
      emptyText={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีการ์ด — ไปที่แท็บ \"การ์ด / ห่อของขวัญ\" แล้วกดเขียนการ์ด", "No cards yet — go to the \"Card / gift wrap\" tab and click write card")}
    />
  );
}

