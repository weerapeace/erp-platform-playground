"use client";

// ============================================================
// ฟอร์มคำสั่งพิเศษ (สร้าง/แก้) — ใช้ใน /order-ops/instructions
// - เลือกออเดอร์จากรายการ (ของกลาง PlatformOrderPicker · หมายเหตุขึ้นก่อน) หรือพิมพ์/สแกนเลข
// - เติม ช่องทาง / ลูกค้า / สินค้า / หมายเหตุลูกค้า ให้เอง (แก้ทับได้)
// - ออเดอร์หลายชิ้น: ติ๊กรุ่นที่ต้องทำ → สร้าง 1 คำสั่งต่อชิ้น (รุ่นเดียวกัน ×3 = 3 คำสั่ง สลักคนละชื่อได้)
// - ชื่อสลัก: A-Z a-z 0-9 + ตัวพิเศษที่ตั้งไว้เท่านั้น — มีตัวสลักไม่ได้ = บันทึกไม่ได้ (เจ้าของเลือก 2026-11-24)
// - เดาชื่อสลักจากหมายเหตุลูกค้า (กดรับเอง) · เลือกฟอนต์
// - กดชิปคำสั่ง → กล่องตั้งค่าของคำสั่งนั้น (ทะเบียนชนิดกล่อง lib/order-ops commandBoxOf · ค่าเก็บ command_details) — เจ้าของเลือก 2026-11-25
// - ลูกค้าแจ้งทางแชท (via_chat + โน้ต) · สถานะพิมพ์ใบสลัก = ประวัติพิมพ์กลาง (PrintHistoryBadge doc_type engrave_sheet)
// - prefill = เปิดจากปุ่ม "ส่งไปสั่งสลัก" / "+ คำสั่งพิเศษ" ในหน้ารวม (ยังไม่บันทึกจนกด "บันทึก")
// - รอบ 5 (เจ้าของเลือก widget 2026-11-25): 2 คอลัมน์ — ซ้าย = ออเดอร์ + รูปสินค้าทุกชิ้น + ปุ่มคำสั่งใหญ่ (ไอคอนขยับตอนชี้)
//   ขวา = รายการคำสั่งที่เลือก (กล่องตั้งค่าแต่ละคำสั่ง) · มือถือเรียงบน-ล่าง · "ดูออเดอร์" = ลิ้นชักรายละเอียดออเดอร์ของศูนย์ออเดอร์
//   อ่านหมายเหตุแล้วเพิ่มสลักชื่อ/การ์ดให้เอง (เอาออกได้) · ปุ่มพิมพ์ = ใบสลัก + การ์ดในครั้งเดียว
// - สเปก 7.3 (เจ้าของเลือก 2026-12-05): mode="drawer" = ลิ้นชักจากการกดแถว — บน "ข้อมูลจากร้าน · แก้ไม่ได้" ล่าง "งานของเรา · แก้ได้"
//   สลับชิ้นในออเดอร์ · ลูกศร ↑↓ = ใบก่อน/ถัดไป (ไม่ต้องปิด) · แก้หลังพิมพ์แล้วเตือนให้พิมพ์ใหม่
//   ทุกโหมด: บันทึกแล้วมีปุ่ม "ย้อนกลับ" · ออเดอร์+สินค้าเดียวกันมีคำสั่งแล้ว = เปิดใบเดิม (onOpenExisting) ไม่สร้างใบที่ 2
// - สเปก 6 ธ.ค. 1.3-1.6 (เจ้าของเลือก 2026-12-06 + ข้อเสนอ 1, 2):
//   ลิ้นชัก 2 คอลัมน์ (กว้าง ~960) ซ้าย = ข้อมูลร้าน + กฎที่ระบบอ่าน (อ่านอย่างเดียว) · ขวา = ปุ่มชนิด + รายการคำสั่ง · เลื่อนแยกกัน
//   ลิ้นชักแคบกว่า 700px / มือถือ = คอลัมน์เดียว · แถบสถานะติดบน: ยังไม่บันทึก · ขาดอะไร (กดแล้วเลื่อนไปช่องนั้น) · กรอกแล้ว x/y
//   ปุ่มชนิด (ของกลาง ChoiceTile): กดครั้งแรก = เพิ่มการ์ด · กดซ้ำ = เลื่อนไปการ์ด กระพริบ + โฟกัสช่องแรก · x = เอาออก (ย้อนได้)
//   focusMissing = เปิดแล้วพาไปช่องที่ขาด (กดป้าย "ขาด…" ในตาราง) · onSaveNext = ปุ่ม "บันทึกแล้วไปใบถัดไป"
// - สลักหลายชิ้น (เจ้าของเลือก 2026-12-17 แบบ A + ข้อเสนอ 1-7): 1 ชิ้นที่สั่ง = 1 ช่องชื่อ = 1 คำสั่ง (piece_no) · แถบนับ x/y · ชื่อเดียวกันทั้งรุ่น
//   วางรายชื่อหลายบรรทัด · เดาหลายชื่อจากหมายเหตุ (กดรับ) · เพิ่มชิ้นเกินที่สั่ง · พิมพ์ตอนไม่ครบถามก่อน — docs/order-gift-cards.md
// - 2 ภาษา (2026-12-12): ข้อความหน้าจอ t()/tr() · ชื่อคำสั่งที่ตั้งเอง = label_en (cmdName) · ค่าที่เก็บ (ชื่อคำสั่ง/ป้ายขาด) ยังเป็นไทย แปลตอนโชว์
// ============================================================

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { ConfirmDialog, Drawer, DrawerSection, ERPModal } from "@/components/modal";
import dynamic from "next/dynamic";
import { HoverImage } from "@/components/hover-image";
import { CopyButton } from "@/components/copy-button";
import { LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { classifyNote } from "@/lib/gift-card-design";
import { noteGiftWants } from "@/lib/order-buyer-note";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { PlatformOrderPicker, type PickedOrder } from "@/components/platform-order-picker";
import { PrintHistoryBadge } from "@/components/print-history";
import { Popover } from "@/components/popover";
import { useUserPref } from "@/lib/use-user-pref";
import { SwapPrefill, useSwapAsk } from "./swap-ask";
import { SWAP_COMMANDS } from "@/lib/order-swap";
import { CardBox, ChoiceBox, PhraseBox, SpecialWrapPanel, SwapBox, saveCards, useCardDrafts } from "./command-boxes";
import {
  DEFAULT_ENGRAVE_FONT, ENGRAVE_MAX_CHARS, ENGRAVE_POSITIONS, ENGRAVE_POSITION_EN, ENGRAVE_POSITION_ICON, ENGRAVE_TYPES, ENGRAVE_TYPE_EN, INSTRUCTION_STATUS,
  type EngravePosition, type EngraveType,
  commandBoxOf, commandHint, commandIconOf, commandTakesAddress, type CommandDetail,
  decodeEngraveSku, engraveNeedsAsk, engraveSkuMaps, engraveSaveError, guessEngraveFromNote, invalidEngraveChars, planEngraveSpecials, splitEngraveChars,
  engraveSlotProgress, fillEmptyEngraveSlots, freePieceNumbers, guessEngraveNamesFromNote, nextPieceNumber, splitPastedNames,
} from "@/lib/order-ops";
import { formatDateTime } from "@/lib/date";
import { ENGRAVE_ASK_MISSING, instructionMissing } from "@/lib/order-ops-stage";
import { ChoiceTile } from "@/components/choice-tile";
import { useT } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { EngraveLookModal, EngraveSetupModal, useEngraveLooks, type EngraveSetupTab } from "@/components/engrave-look";
import { engraveLookReady, engravePositionsFor, type EngraveLook } from "@/lib/engrave-look";
import { tr } from "@/lib/lang";
import { EngraveNameInput, Field, HistoryList, OrderNoField, SkuField, inputCls, labelText, opsJson, type OptionRow, type OrderHit } from "./shared";

export type Ins = {
  id: string; order_no: string; platform: string | null; customer_name: string | null; sku: string | null;
  commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; engrave_font: string | null;
  note: string | null; status: "todo" | "done"; done_at: string | null; done_by_name: string | null;
  print_count: number; is_trial: boolean; platform_order_id: string | null; created_at: string; created_by_name: string | null; deleted_at: string | null;
  command_details?: Record<string, CommandDetail> | null; via_chat?: boolean; chat_note?: string | null;
  /** ชิ้นที่ของออเดอร์+SKU เดียวกัน (สลักหลายชิ้น 2026-12-17) · null = ชิ้นที่ 1 */
  piece_no?: number | null;
  /** สถานะพิมพ์ (API คำนวณจาก print_logs + การ์ดของออเดอร์) */
  print_state?: { state: "none" | "todo" | "done"; engrave: { n: number; last: string | null } | null; card: { total: number; printed: number; last: string | null; by: string | null } | null };
};
/** ค่าตั้งต้นตอนเปิดป๊อปจากที่อื่น (ส่งไปสั่งสลัก / คำสั่งจากแชท) */
/** ค่าตั้งต้นของคำสั่งใหม่ (ยังไม่บันทึก) — engrave_font/commands/command_details ใช้ตอนเปิดจาก "ทำตัวอย่างให้ลูกค้า" (/order-ops/customer-preview) */
export type InsPrefill = Partial<Pick<Ins, "order_no" | "platform" | "customer_name" | "sku" | "engrave" | "engrave_text" | "engrave_type" | "engrave_position" | "engrave_font" | "note" | "platform_order_id" | "via_chat" | "chat_note" | "commands" | "command_details">>;

// ลิ้นชักรายละเอียดออเดอร์ (ของศูนย์ออเดอร์) หนัก — โหลดเฉพาะตอนกด "ดูออเดอร์"
const OrderDetailView = dynamic(() => import("@/app/master/platform-orders/order-detail-view").then((m) => m.OrderDetailView), { ssr: false, loading: () => <LoadingState /> });

const PLATFORMS = ["Shopee", "Lazada", "TikTok", "LINE", "Facebook", "IG", "เว็บไซต์", "อื่นๆ"];
type Item = OrderHit["items"][number];
/** 1 ชิ้นที่ต้องทำ (ออเดอร์หลายชิ้น) — group = แถวสินค้าในออเดอร์ (idx:sku) · piece = ชิ้นที่ของ SKU นี้ · extra = เกินจำนวนที่สั่ง · skip = ติ๊ก "ไม่สลักชิ้นนี้" (ไม่สร้างคำสั่ง) */
type Line = { key: string; group: string; sku: string; piece: number; extra?: boolean; skip?: boolean; text: string; type: string; position: string };
/** คำสั่งที่ออเดอร์นี้มีอยู่แล้ว (กันสร้างชิ้นซ้ำ) */
type Taken = { id: string; sku: string | null; piece_no: number | null; engrave: boolean; engrave_text: string | null };

/** ช่องตัวอย่างใบสลัก 10/20 ช่อง — ช่องที่สลักไม่ได้เป็นสีแดง */
export function EngravePreview({ text, specials, font }: { text: string; specials: string[]; font: string }) {
  const chars = splitEngraveChars(text);
  if (!chars.length) return null;
  const bad = new Set(invalidEngraveChars(text, specials));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[420px] grid-cols-10 border border-slate-800 text-center" style={{ fontFamily: `"${font}", serif` }}>
        {Array.from({ length: chars.length > 10 ? 20 : 10 }, (_, i) => {
          const c = chars[i] ?? "";
          return <div key={i} className={`flex h-12 items-end justify-center border-r border-t border-slate-800 pb-1 text-2xl font-bold [&:nth-child(10n)]:border-r-0 [&:nth-child(-n+10)]:border-t-0 ${bad.has(c) ? "bg-rose-100 text-rose-700" : ""}`}>{c}</div>;
        })}
      </div>
    </div>
  );
}

/** ปุ่มที่กดได้แม้ฟอร์มล็อก (อยู่ใน fieldset disabled — คนดูอย่างเดียวก็ดูของจริง/ตั้งตำแหน่งได้) */
const pressable = (fn: () => void) => ({
  role: "button" as const, tabIndex: 0, onClick: fn,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } },
});
const typeLabel = (x: string) => tr(x, ENGRAVE_TYPE_EN[x as EngraveType] ?? x);
const posLabel = (x: string) => tr(x, ENGRAVE_POSITION_EN[x as EngravePosition] ?? x);
/** ช่องทางที่เก็บเป็นไทย → ชื่อที่โชว์ */
const platformText = (p: string) => (p === "เว็บไซต์" ? tr("เว็บไซต์", "Website") : p === "อื่นๆ" ? tr("อื่นๆ", "Other") : p);

/** ใต้ตัวอย่างใบสลัก: ปุ่ม "ดูของจริง" + เตือนรุ่นที่ยังไม่ได้ตั้งตำแหน่งบนรูป (เจ้าของเลือก 2026-12-12 แบบ A) */
function EngraveLookBar({ look, onView, onSetup }: { look: EngraveLook | null | undefined; onView: () => void; onSetup?: () => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span {...pressable(onView)} className="inline-flex h-8 cursor-pointer select-none items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 text-xs font-medium text-sky-700 hover:bg-sky-100">
        <Icon name="eye" className="h-4 w-4" />{t("ดูของจริง", "See real look")}
      </span>
      {look && !engraveLookReady(look) && (
        <span className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-800">
          <Icon name="alert-triangle" className="h-3.5 w-3.5" />
          {t(`รุ่น ${look.parent.code} ยังไม่ได้ตั้งตำแหน่งสลักบนรูป`, `Model ${look.parent.code} has no engraving position yet`)}
          {onSetup && <span {...pressable(onSetup)} className="cursor-pointer rounded bg-amber-600 px-1.5 py-0.5 font-medium text-white hover:bg-amber-700">{t("ตั้งตอนนี้", "Set it now")}</span>}
        </span>
      )}
    </div>
  );
}

/** ลิ้นชัก: กว้างพอ (>= 700px) = 2 คอลัมน์เลื่อนแยกกัน · แคบ/มือถือ = คอลัมน์เดียว (แถบบนติดหัว) — วัดจากความกว้างลิ้นชักจริง (ลากขยายได้) */
function DrawerColumns({ top, left, right, tail, narrowTop }: { top: ReactNode; left: ReactNode; right: ReactNode; /** ท้ายคอลัมน์ซ้าย (จอกว้าง) · จอแคบ/มือถือ = ไปท้ายสุดใต้ "งานของเรา" ไม่คั่นกลาง */ tail?: ReactNode; /** ต่อท้ายแถบบนเฉพาะจอแคบ (แถบสลับชิ้น — จอกว้างกดในกล่อง "ลูกค้าซื้อ" แทน) */ narrowTop?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((es) => setWide((es[0]?.contentRect.width ?? 0) >= 700));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} className="flex h-full flex-col">
      {wide ? (
        <>
          {top}
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div data-col="shop" className="min-h-0 space-y-3 overflow-y-auto border-r border-slate-100 bg-slate-50/60 px-4 py-4 [scrollbar-gutter:stable]">{left}{tail}</div>
            <div data-col="work" className="min-h-0 overflow-y-auto px-4 py-4 [scrollbar-gutter:stable]">{right}</div>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="sticky top-0 z-10">{top}{narrowTop}</div>
          <div className="space-y-4 px-3 py-3 sm:px-5">{left}{right}{tail}</div>
        </div>
      )}
    </div>
  );
}

/** ปุ่มพิมพ์: ใบสลัก + การ์ด · ใบสลักอย่างเดียว · การ์ดอย่างเดียว (จำต่อคน user_ui_prefs order_ops_print_mode) */
type PrintMode = "both" | "engrave" | "card";
const PRINT_MODES: readonly PrintMode[] = ["both", "engrave", "card"];
const parsePrintMode = (v: unknown): PrintMode | null => (PRINT_MODES.includes(v as PrintMode) ? (v as PrintMode) : null);
const printModeLabel = (m: PrintMode) => (m === "both" ? tr("ใบสลัก + การ์ด", "Sheet + card") : m === "engrave" ? tr("ใบสลักอย่างเดียว", "Engrave sheet only") : tr("การ์ดอย่างเดียว", "Card only"));
/** ข้อความสั้นบนปุ่มหลัก */
const printModeShort = (m: PrintMode) => (m === "both" ? tr("ใบสลัก + การ์ด", "sheet + card") : m === "engrave" ? tr("ใบสลัก", "engrave sheet") : tr("การ์ด", "card"));

/**
 * ปุ่มพิมพ์ + ลูกศรเลือกว่าจะพิมพ์อะไร (เจ้าของเลือก widget 2026-12-14 + ข้อเสนอ 1, 3)
 *   ปุ่มหลัก = พิมพ์ตามที่เลือกล่าสุด · ลูกศร = เมนู 3 แบบ (ของกลาง Popover) แต่ละแบบบอกว่าพิมพ์ไปแล้วหรือยัง
 *   เลือกในเมนู = จำเป็นค่าเริ่มของคนนี้ + พิมพ์ทันที · แบบที่คำสั่งนี้ไม่มี = กดไม่ได้ พร้อมบอกเหตุผล
 */
function PrintSplitButton({ mode, canPrint, onPrint, disabled, dirty, engraveDone, cardDone, pieceCount = 0, onPrintOne }: {
  mode: PrintMode; canPrint: (m: PrintMode) => boolean; disabled: boolean; dirty: boolean;
  /** remember = เลือกจากเมนู (จำเป็นค่าเริ่มของคนนี้) · ปุ่มหลัก = ไม่จำ (กันแบบสำรองทับค่าที่เลือกไว้) */
  onPrint: (m: PrintMode, remember: boolean) => void;
  /** สถานะพิมพ์จากประวัติกลาง — null = ไม่มีของชนิดนี้/ยังไม่บันทึก */
  engraveDone: { n: number; last: string | null } | null;
  cardDone: { total: number; printed: number; last: string | null } | null;
  /** ใบสลักทั้งออเดอร์กี่ใบ (ลิ้นชักใบที่มีหลายชิ้น) — >1 = ปุ่มบอก "ใบสลัก N ใบ" + เมนู "เฉพาะชิ้นนี้" (เจ้าของเลือก 2026-12-17 ข้อ 3) */
  pieceCount?: number;
  onPrintOne?: () => void;
}) {
  const t = useT();
  const many = pieceCount > 1 && mode !== "card";
  const when = (iso: string | null) => (iso ? ` · ${formatDateTime(iso)}` : "");
  const engText = engraveDone == null ? null : engraveDone.n > 0
    ? { ok: true, s: t(`ใบสลัก: พิมพ์แล้ว ${engraveDone.n} ครั้ง${when(engraveDone.last)}`, `Sheet: printed ${engraveDone.n}×${when(engraveDone.last)}`) }
    : { ok: false, s: t("ใบสลัก: ยังไม่พิมพ์", "Sheet: not printed") };
  // ยังไม่มีการ์ดที่บันทึก (เพิ่งกรอก) = บอกตรง ๆ — พิมพ์การ์ดอย่างเดียวจะบันทึกก่อน/เตือนให้กรอกข้อความ
  const cardText: { ok: boolean | null; s: string } = cardDone == null || cardDone.total === 0 ? { ok: null, s: t("การ์ด: ยังไม่บันทึก", "Card: not saved yet") } : cardDone.printed >= cardDone.total
    ? { ok: true, s: t(`การ์ด: พิมพ์แล้ว${cardDone.total > 1 ? ` ${cardDone.total} ใบ` : ""}${when(cardDone.last)}`, `Card: printed${cardDone.total > 1 ? ` ${cardDone.total}` : ""}${when(cardDone.last)}`) }
    : cardDone.printed > 0
      ? { ok: false, s: t(`การ์ด: พิมพ์แล้ว ${cardDone.printed}/${cardDone.total} ใบ`, `Card: printed ${cardDone.printed}/${cardDone.total}`) }
      : { ok: false, s: t("การ์ด: ยังไม่พิมพ์", "Card: not printed") };
  const statusOf = (m: PrintMode) => (m === "both" ? [engText, cardText] : m === "engrave" ? [engText] : [cardText]).filter((x): x is { ok: boolean | null; s: string } => !!x);
  const reason = (m: PrintMode) => (m === "card" ? t("คำสั่งนี้ไม่มีการ์ด", "This job has no card") : m === "engrave" ? t("คำสั่งนี้ไม่มีสลักชื่อ", "This job has no engraving") : t("ต้องมีทั้งสลักชื่อและการ์ด", "Needs both engraving and a card"));
  const anyPrinted = !!(engraveDone && engraveDone.n > 0) || !!(cardDone && cardDone.printed > 0);
  return (
    <div className={`inline-flex items-stretch rounded-lg border border-slate-300 ${disabled ? "opacity-50" : ""}`}>
      <button type="button" onClick={() => onPrint(mode, false)} disabled={disabled}
        title={dirty ? t(`บันทึกก่อนแล้วเปิดหน้าพิมพ์ (${printModeLabel(mode)})`, `Save first, then print (${printModeLabel(mode)})`) : t(`เปิดหน้าพิมพ์ (${printModeLabel(mode)})`, `Open the print page (${printModeLabel(mode)})`)}
        className="inline-flex items-center gap-1 rounded-l-lg px-3 py-2 text-sm hover:bg-slate-50 disabled:cursor-not-allowed">
        <Icon name="printer" className="h-4 w-4" /> {t("พิมพ์", "Print")}<span className="hidden sm:inline"> {printModeShort(mode)}</span>{many && <span className="ml-0.5 rounded-full bg-sky-100 px-1.5 text-[11px] font-medium text-sky-800">{t(`${pieceCount} ใบ`, `${pieceCount}`)}</span>}
      </button>
      {/* align left + กว้าง 280px = ตรงกับที่ Popover กันล้นจอ (ชิดขวาแล้วเมนูเลยขอบซ้ายบนมือถือ) */}
      <Popover align="left" panelClassName="w-[17.5rem] p-1"
        trigger={(toggle, open) => (
          <button type="button" onClick={toggle} disabled={disabled} aria-haspopup="menu" aria-expanded={open} aria-label={t("เลือกว่าจะพิมพ์อะไร", "Choose what to print")} title={t("เลือกว่าจะพิมพ์อะไร", "Choose what to print")}
            className={`inline-flex h-full items-center rounded-r-lg border-l border-slate-300 px-1.5 hover:bg-slate-50 disabled:cursor-not-allowed ${open ? "bg-slate-100" : ""}`}>
            <Icon value="i:chevron-down" size={14} />
          </button>
        )}>
        {(close) => (
          <div role="menu" aria-label={t("เลือกว่าจะพิมพ์อะไร", "Choose what to print")}>
            {PRINT_MODES.map((m) => {
              const ok = canPrint(m);
              const st = statusOf(m);
              return (
                <button key={m} type="button" role="menuitem" disabled={!ok} onClick={() => { close(); onPrint(m, true); }}
                  className={`flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${m === mode ? "bg-sky-50/60" : ""}`}>
                  <Icon value={m === "card" ? "i:gift-card" : "i:printer"} size={16} className="mt-0.5 shrink-0 text-slate-500" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-[13px] font-medium text-slate-800">{printModeLabel(m)}{m === mode && <Icon value="i:check" size={13} className="text-sky-600" />}</span>
                    {!ok ? <span className="block text-[11px] text-slate-500">{reason(m)}</span>
                      : st.map((x) => <span key={x.s} className={`block text-[11px] ${x.ok === null ? "text-slate-500" : x.ok ? "text-emerald-700" : "text-rose-600"}`}>{x.s}</span>)}
                  </span>
                </button>
              );
            })}
            {pieceCount > 1 && onPrintOne && (
              <button type="button" role="menuitem" disabled={!canPrint("engrave")} onClick={() => { close(); onPrintOne(); }}
                className="flex w-full items-start gap-2 border-t border-slate-100 px-2.5 py-2 text-left hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                <Icon value="i:file" size={16} className="mt-0.5 shrink-0 text-slate-500" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-slate-800">{t("ใบสลักเฉพาะชิ้นนี้", "Sheet for this piece only")}</span>
                  <span className="block text-[11px] text-slate-500">{t(`ปกติพิมพ์ทุกชิ้นของออเดอร์ (${pieceCount} ใบ)`, `Normally prints every piece in the order (${pieceCount})`)}</span>
                </span>
              </button>
            )}
            <p className="border-t border-slate-100 px-2.5 py-1.5 text-[11px] text-slate-500">
              {dirty && anyPrinted ? <span className="text-amber-700">{t("แก้หลังพิมพ์แล้ว — พิมพ์ใหม่จะบันทึกก่อน", "Edited after printing — printing again saves first")}</span>
                : t("ปุ่มพิมพ์จำแบบที่คุณเลือกล่าสุด", "The print button remembers your last choice")}
            </p>
          </div>
        )}
      </Popover>
    </div>
  );
}

const ENGRAVE_KEY = "สลักชื่อ";
/** ป้าย "ขาด…" → การ์ดคำสั่งที่ต้องไปกรอก */
function missingKey(m: string, cmds: string[]): string | null {
  if (m === "ชื่อที่จะสลัก" || m === ENGRAVE_ASK_MISSING) return ENGRAVE_KEY;
  return cmds.find((c) => m === `ข้อความบน${c}` || m === `สินค้าที่จะ${c}`) ?? null;
}

/** ค่าเดิมของใบ (ช่องที่ฟอร์มแก้ได้) — ใช้ปุ่ม "ย้อนกลับ" หลังบันทึก */
function undoPatchOf(r: Ins): Record<string, unknown> {
  return {
    order_no: r.order_no, platform: r.platform, customer_name: r.customer_name, sku: r.sku, platform_order_id: r.platform_order_id,
    commands: r.commands, command_details: r.command_details ?? {}, note: r.note, status: r.status,
    engrave: r.engrave, engrave_text: r.engrave_text, engrave_type: r.engrave_type, engrave_position: r.engrave_position, engrave_font: r.engrave_font,
    via_chat: r.via_chat ?? false, chat_note: r.chat_note ?? null,
  };
}

export function InstructionForm({ row, prefill, options, readOnly, canDelete, onManageEngrave, onOptionsChanged, onClose, onSaved, mode = "modal", pieces, onPiece, onAddPiece, nav, onOpenExisting, focusMissing, onSaveNext, overlay, aside, saveGate, onSavedIds }: {
  row: Ins | null; prefill?: InsPrefill | null; options: OptionRow[]; readOnly: boolean; canDelete: boolean;
  /** เปิดหน้าตั้งค่าตัวพิเศษ/ฟอนต์ (หัวหน้า/แอดมิน) — ไม่ส่ง = ไม่มีปุ่ม */
  onManageEngrave?: () => void;
  /** ตัวเลือกเปลี่ยน (แท็บ "เครื่องสลัก" ในป๊อปตั้งค่าสลัก) → โหลดตัวเลือกใหม่ */
  onOptionsChanged?: () => void;
  onClose: () => void; onSaved: () => void;
  /** drawer = ลิ้นชักจากการกดแถวในตาราง (ข้อมูลร้านล็อก · งานของเราแก้ได้) · modal = ป๊อปเดิม (สร้างจากปุ่ม) */
  mode?: "modal" | "drawer";
  /** คำสั่งทุกชิ้นของออเดอร์นี้ (ลิ้นชัก) — มีมากกว่า 1 = แถบสลับชิ้น */
  pieces?: { id: string; label: string; sku?: string | null; piece_no?: number | null; engrave?: boolean; engrave_text?: string | null; printed?: boolean }[];
  onPiece?: (id: string) => void;
  /** เพิ่มคำสั่งให้ชิ้นอื่นของออเดอร์ (ลิ้นชัก) */
  onAddPiece?: () => void;
  /** ใบก่อน/ถัดไปตามลำดับที่เห็นในตาราง — ส่งต่อให้ Drawer กลาง (ปุ่ม ▲ n/N ▼ บนหัว + ลูกศร ↑↓) · ยังไม่บันทึก = ไม่เลื่อน */
  nav?: { ids: readonly string[]; id: string; onNavigate: (id: string) => void };
  /** มีคำสั่งของออเดอร์+สินค้านี้อยู่แล้ว → เปิดใบเดิมแทนสร้างใหม่ */
  onOpenExisting?: (id: string) => void;
  /** เปิดแล้วพาไปช่องที่ขาด (ชื่อป้าย เช่น "ชื่อที่จะสลัก") — มาจากกดป้าย "ขาด…" ในตาราง (ข้อเสนอ 2) */
  focusMissing?: string | null;
  /** มี = ปุ่ม "บันทึกแล้วไปใบถัดไป" (ข้อเสนอ 1) — เรียกแทน onSaved */
  onSaveNext?: () => void;
  /** แคปแชท (docs/chat-capture.md): ค่าที่อ่านได้ วางทับค่าเดิม = ถือว่ามีการแก้ (ยังไม่บันทึก) · ใช้ได้ทั้งใบใหม่และใบเดิม */
  overlay?: InsPrefill | null;
  /** ส่วนเสริมบนสุดของคอลัมน์ซ้าย (ป๊อปแบบ modal) — แคปแชทใช้โชว์รูป/ธงเตือน */
  aside?: ReactNode;
  /** มีข้อความ = ยังบันทึกไม่ได้ (เช่น ยังไม่ติ๊ก "ตรวจตัวสะกดแล้ว") */
  saveGate?: string | null;
  /** บันทึกแล้ว — รหัสคำสั่งที่บันทึก (เรียกก่อน onSaved) */
  onSavedIds?: (ids: string[]) => void;
}) {
  const drawer = mode === "drawer";
  const toast = useToast();
  const t = useT();
  const [printPref, setPrintPref] = useUserPref<PrintMode>("order_ops_print_mode", "both", parsePrintMode);
  // 👁 ดูของจริง + ⚙ ตั้งค่าสลัก (เจ้าของเลือก 2026-12-12 แบบ A + ข้อเสนอ 1-6)
  const canSetupPos = usePermission("products.edit");
  const canManageOps = usePermission("order_ops.manage");
  const [look, setLook] = useState<{ sku: string; text: string; type: string; position: string; lineKey: string | null } | null>(null);
  const [setup, setSetup] = useState<{ tab: EngraveSetupTab; sku: string | null; text: string; type: string; position: string } | null>(null);
  const commands = options.filter((o) => o.kind === "instruction_command");
  const specials = options.filter((o) => o.kind === "engrave_special" && o.is_active).map((o) => o.label);
  const fontOpts = options.filter((o) => o.kind === "engrave_font" && (o.is_active || o.label === row?.engrave_font)).map((o) => o.label);
  const fonts = fontOpts.length ? fontOpts : [DEFAULT_ENGRAVE_FONT];
  // รหัสท้าย SKU → รูปแบบ/ตำแหน่ง (WK45-05G/2 = ฟอยทอง · ตรงกลาง) · ตั้งได้ในหน้าตั้งค่าเครื่องสลัก
  const maps = useMemo(() => engraveSkuMaps(options), [options]);
  const dec = (sku: string | null | undefined) => decodeEngraveSku(sku, maps.types, maps.positions);
  const decLabel = (sku: string | null) => { const d = dec(sku); return d ? [d.type && typeLabel(d.type), d.position && posLabel(d.position)].filter(Boolean).join(" · ") || null : null; };
  /** ชื่อคำสั่งที่โชว์ (ชื่อที่เก็บ = ไทย · มีชื่ออังกฤษในตัวเลือก = ใช้ตอนเลือกภาษาอังกฤษ) */
  const cmdName = (c: string) => (c === ENGRAVE_KEY ? t("สลักชื่อ", "Name engraving") : labelText(options, "instruction_command", c));

  const init = useMemo(() => {
    const pf = row ? {} : (prefill ?? {});
    return {
      order_no: row?.order_no ?? pf.order_no ?? "", platform: row?.platform ?? pf.platform ?? "", customer_name: row?.customer_name ?? pf.customer_name ?? "", sku: row?.sku ?? pf.sku ?? "",
      commands: row?.commands ?? pf.commands ?? [], engrave: row?.engrave ?? pf.engrave ?? false, engrave_text: row?.engrave_text ?? pf.engrave_text ?? "",
      engrave_type: row?.engrave_type ?? pf.engrave_type ?? "พิมพ์จม", engrave_position: row?.engrave_position ?? pf.engrave_position ?? "มุมขวา", engrave_font: row?.engrave_font ?? pf.engrave_font ?? "",
      note: row?.note ?? (drawer && /^ลูกค้าเขียน:/.test(pf.note ?? "") ? "" : pf.note) ?? "", status: row?.status ?? "todo", platform_order_id: row?.platform_order_id ?? pf.platform_order_id ?? null as string | null,
      command_details: (row?.command_details ?? pf.command_details ?? {}) as Record<string, CommandDetail>,
      via_chat: row?.via_chat ?? pf.via_chat ?? false, chat_note: row?.chat_note ?? pf.chat_note ?? "",
    };
  }, [row, prefill]);
  // เปิดจากที่อื่นพร้อมค่าตั้งต้น = ยังไม่บันทึก → ถือว่ามีของค้าง (ปิดแล้วถามก่อน)
  const prefilled = !row && !!prefill?.order_no;
  const [f, setF] = useState(() => (overlay ? applyOverlay(init, overlay) : init));
  // ลิ้นชัก: ค่าตั้งต้นหลังเติมจากออเดอร์ = "ยังไม่ได้แก้" (กดดูแถวเฉย ๆ ไม่ถามก่อนปิด/เลื่อนใบ)
  const [base, setBase] = useState(init);
  const rebase = useRef(false);
  /** ข้อมูลออเดอร์ส่วนที่ฟอร์มไม่เก็บ (ที่อยู่ ยอด วันที่) — โชว์ในส่วน "ข้อมูลจากร้าน" */
  const [orderInfo, setOrderInfo] = useState<{ ship_to: string | null; total: number | null; ordered_at: string | null; status: string | null } | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [lines, setLines] = useState<Line[]>([]);            // สร้างใหม่ + ออเดอร์หลายชิ้น: ชิ้นที่ติ๊ก (1 ชิ้น = 1 คำสั่ง)
  /** ค่าตั้งต้นของชิ้น (หลังติ๊กให้เอง) — ไม่ต่างจากนี้ = ยังไม่ได้แก้ */
  const [linesBase, setLinesBase] = useState("[]");
  /** คำสั่งที่ออเดอร์นี้มีอยู่แล้ว (สร้างใหม่) — null = ยังไม่โหลด */
  const [taken, setTaken] = useState<Taken[] | null>(null);
  const autoTicked = useRef<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  /** กดพิมพ์ตอนชื่อยังไม่ครบ → ถามก่อน (ข้อเสนอ 5) */
  const [printAsk, setPrintAsk] = useState<{ print: PrintMode; next: boolean; missing: number; named: number; pieces?: boolean } | null>(null);
  const [buyerNote, setBuyerNote] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [orderOpen, setOrderOpen] = useState(false);
  /** คำสั่งที่ระบบเพิ่มให้จากหมายเหตุลูกค้า (เอาออกได้) */
  const [auto, setAuto] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  /** ลิ้นชัก: กล่อง "กฎที่ระบบอ่านได้" พับไว้ก่อน (เจ้าของเลือก 2026-12-14) */
  const [rulesOpen, setRulesOpen] = useState(false);
  const [history, setHistory] = useState<{ id: string; action: string; metadata: Record<string, unknown> | null; created_at: string }[]>([]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const font = f.engrave_font || fonts[0];
  // หลายชิ้น = หลายรุ่น หรือรุ่นเดียวหลายใบ (สลักหลายชิ้น 2026-12-17) → 1 ชิ้น = 1 ช่องชื่อ = 1 คำสั่ง
  const totalQty = items.reduce((n, i) => n + Math.max(1, Number(i.qty) || 1), 0);
  const multi = !row && (items.length > 1 || totalQty > 1);
  const activeLines = lines.filter((l) => !l.skip);
  const { looks } = useEngraveLooks(f.engrave ? (multi ? lines.map((l) => l.sku) : [f.sku]) : []);
  const lookOf = (sku: string | null | undefined) => ((sku ?? "").trim() ? looks[(sku ?? "").trim()] : null);
  /** ตำแหน่งที่รุ่นของ SKU นี้เปิดไว้ (ยังไม่ได้ตั้ง = ทุกตำแหน่ง · ที่เลือกอยู่แต่รุ่นปิด = ต่อท้ายให้เห็น) */
  const posOptions = (sku: string | null | undefined, current?: string | null) => { const lk = lookOf(sku); return engravePositionsFor(lk && engraveLookReady(lk) ? lk.config : null, current); };
  const posBtn = (x: EngravePosition) => { const icon = ENGRAVE_POSITION_ICON[x]; return <>{icon && <Icon name={icon} className="mr-1 inline h-3.5 w-3.5" />}{posLabel(x)}</>; };
  /** ⚙ ตั้งค่าสลัก — ไม่มีสิทธิ์แก้สินค้า = แท็บเครื่องสลักอย่างเดียว */
  const openSetup = (tab: EngraveSetupTab, sku: string | null, text: string, type: string, position: string) =>
    setSetup({ tab: canSetupPos && sku ? tab : "machine", sku: canSetupPos ? sku : null, text, type, position });
  const canSetup = canSetupPos || canManageOps;
  const linesDirty = JSON.stringify(lines) !== linesBase;
  /** การ์ดที่แก้หน้าตา/เพิ่มข้อความในฟอร์มแล้วยังไม่บันทึก (เก็บใน CardBox ไม่อยู่ใน f) */
  const [cardEdits, setCardEdits] = useState<Record<string, boolean>>({});
  const cardDirty = Object.values(cardEdits).some(Boolean);
  const dirty = cardDirty || (drawer ? JSON.stringify(f) !== JSON.stringify(base) || linesDirty : prefilled || JSON.stringify(f) !== JSON.stringify(init) || linesDirty);
  /** ใบนี้พิมพ์ไปแล้ว (ใบสลัก/การ์ด) — แก้แล้วต้องพิมพ์ใหม่ */
  const printed = !!row && ((row.print_state?.engrave?.n ?? 0) > 0 || (row.print_state?.card?.printed ?? 0) > 0 || (row.print_count ?? 0) > 0);
  useEffect(() => { if (rebase.current) { rebase.current = false; setBase(f); } }, [f]);
  const cardDrafts = useCardDrafts();
  const setDetail = (cmd: string, patch: Partial<CommandDetail>) => setF((p) => ({ ...p, command_details: { ...p.command_details, [cmd]: { ...(p.command_details[cmd] ?? {}), ...patch } } }));

  useEffect(() => {
    if (!row) return;
    opsJson<{ history: typeof history }>(`/api/order-ops?t=instructions&id=${row.id}`).then((r) => setHistory(r.history)).catch(() => {});
  }, [row]);

  /** เติมข้อมูลจากออเดอร์ (เลือกจากรายการ หรือเจอจากเลขที่พิมพ์) — ช่องที่กรอกแล้วไม่ทับ */
  const fillFrom = (o: { id: string; platform: string | null; customer_name: string | null; note: string | null; items: Item[] }) => {
    setItems(o.items);
    setBuyerNote(o.note);
    setF((p) => {
      const sku = p.sku || (o.items.length === 1 ? o.items[0].sku ?? "" : "");
      const d = !p.sku && sku ? dec(sku) : null;
      return {
        ...p, platform_order_id: o.id,
        platform: p.platform || o.platform || "", customer_name: p.customer_name || o.customer_name || "",
        sku, note: p.note || (o.note && !drawer ? `ลูกค้าเขียน: ${o.note}` : ""),
        ...(d ? { engrave: true, engrave_type: d.type ?? p.engrave_type, engrave_position: d.position ?? p.engrave_position } : {}),
      };
    });
    if (!row) { setLines([]); setLinesBase("[]"); setTaken(null); autoTicked.current = null; }
    autoFromNote(o.note);
  };
  /** อ่านหมายเหตุลูกค้า → ติ๊กสลักชื่อ (+ชื่อที่เดาได้) / เพิ่มคำสั่งห่อ / การ์ดธรรมดา ตามที่ลูกค้าขอ (ไม่ชัด เช่น "เป็นของขวัญ" = ไม่เดา) · ไม่ทับที่กรอกแล้ว · เฉพาะคำสั่งใหม่ */
  const autoFromNote = (note: string | null) => {
    if (row || !note) { setAuto([]); return; }
    const cls = classifyNote(note);
    const g = guessEngraveFromNote(note);
    const regCard = commands.find((o) => o.is_active && commandBoxOf(o.label, o.value) === "card" && !/พิเศษ/.test(o.label))?.label ?? null;
    const wantEngrave = !!g.text || cls.engrave;
    const wrapCmd = commands.find((o) => o.is_active && /ห่อ/.test(o.label))?.label ?? null;
    const wants = noteGiftWants(note);
    const adds = [wants.wrap ? wrapCmd : null, wants.card ? regCard : null].filter((c): c is string => !!c);
    setF((p) => ({
      ...p,
      // สลักติ๊กอยู่แล้ว (จากรหัสท้าย SKU/รุ่นต้องสลัก): เติมชื่อถ้ายังว่าง · ตำแหน่งจากหมายเหตุ (เช่น "แนวตั้ง") ใช้เมื่อรหัสท้าย SKU ไม่ได้บอกตำแหน่ง
      ...(wantEngrave ? (p.engrave ? { ...(p.engrave_text ? {} : { engrave_text: g.text ?? "" }), ...(g.position && !dec(p.sku)?.position ? { engrave_position: g.position } : {}) }
        : { engrave: true, engrave_text: p.engrave_text || g.text || "", engrave_type: g.type ?? p.engrave_type, engrave_position: g.position ?? p.engrave_position }) : {}),
      ...(adds.length ? { commands: [...new Set([...p.commands, ...adds])] } : {}),
    }));
    setAuto([...(wantEngrave ? ["สลักชื่อ"] : []), ...adds]);
  };
  const undoAuto = () => {
    setF((p) => ({ ...p, ...(auto.includes("สลักชื่อ") ? { engrave: false } : {}), commands: p.commands.filter((c) => !auto.includes(c)) }));
    setAuto([]);
  };
  const onFound = (o: OrderHit | null) => {
    if (!o) { setItems([]); setBuyerNote(null); setOrderInfo(null); set("platform_order_id", null); return; }
    setOrderInfo({ ship_to: o.ship_to ?? null, total: o.total ?? null, ordered_at: o.ordered_at, status: o.status });
    fillFrom(o);
  };
  // ลิ้นชัก: ไม่มีช่องพิมพ์เลขออเดอร์ → ดึงข้อมูลออเดอร์เอง · ใบที่มีอยู่แล้ว = ไม่แตะค่าในฟอร์ม · ใบใหม่ = เติมเหมือนป๊อป
  useEffect(() => {
    if (!drawer) return;
    const no = (row?.order_no ?? prefill?.order_no ?? "").trim();
    if (no.length < 4) return;
    let alive = true;
    setOrderLoading(true);
    opsJson<{ order: OrderHit | null }>(`/api/order-ops?lookup=${encodeURIComponent(no)}`).then(({ order: o }) => {
      if (!alive || !o) return;
      setOrderInfo({ ship_to: o.ship_to ?? null, total: o.total ?? null, ordered_at: o.ordered_at, status: o.status });
      if (row) { setItems(o.items); setBuyerNote(o.note); }
      else { rebase.current = true; fillFrom(o); }
    }).catch(() => {}).finally(() => { if (alive) setOrderLoading(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- โหลดครั้งเดียวต่อใบ (ลิ้นชักเปลี่ยนใบ = ประกอบใหม่ด้วย key)
  }, [drawer, row?.id]);
  const onPick = (o: PickedOrder) => {
    setF((p) => ({ ...p, order_no: o.order_no, platform: "", customer_name: "", sku: "", note: "" }));
    fillFrom({ ...o });
    if (o.has_instruction) toast.warning(t("ออเดอร์นี้มีคำสั่งพิเศษอยู่แล้ว — เช็กก่อนว่าไม่ลงซ้ำ", "This order already has a special order — check it isn't a duplicate"));
  };

  const guess = useMemo(() => guessEngraveFromNote(buyerNote), [buyerNote]);
  const applyGuess = () => {
    setF((p) => ({ ...p, engrave: true, engrave_text: guess.text ?? p.engrave_text, engrave_type: guess.type ?? p.engrave_type, engrave_position: guess.position ?? p.engrave_position }));
    if (multi && guess.text) setLines((ls) => { const i = ls.findIndex((l) => !l.skip && !l.text.trim()); return i < 0 ? ls : ls.map((l, n) => (n === i ? { ...l, text: guess.text ?? l.text } : l)); });
  };

  // ── สลักหลายชิ้น (เจ้าของเลือก 2026-12-17 แบบ A + ข้อเสนอ 1-7) ─────────────────────
  // 1 ชิ้นที่ลูกค้าสั่ง = 1 ช่องชื่อ = 1 คำสั่ง (order_instructions.piece_no) · รุ่นเดียวกันหลายแถว = ต่อเลขชิ้นกัน
  /** หมายเหตุมีหลายชื่อ (ข้อเสนอ 6 · กดรับเอง) */
  const guessNames = useMemo(() => guessEngraveNamesFromNote(buyerNote), [buyerNote]);
  // คำสั่งที่ออเดอร์นี้มีอยู่แล้ว → ชิ้นที่มีใบแล้วไม่สร้างซ้ำ
  useEffect(() => {
    if (row || !multi) return;
    const no = f.order_no.trim();
    if (no.length < 4) { setTaken([]); return; }
    let alive = true;
    opsJson<{ existing?: { instructions?: Partial<Taken>[] } }>(`/api/order-ops?lookup=${encodeURIComponent(no)}`)
      .then((r) => { if (alive) setTaken((r.existing?.instructions ?? []).filter((x): x is Partial<Taken> & { id: string } => !!x.id).map((x) => ({ id: x.id, sku: x.sku ?? null, piece_no: x.piece_no ?? null, engrave: x.engrave === true, engrave_text: x.engrave_text ?? null }))); })
      .catch(() => { if (alive) setTaken([]); });
    return () => { alive = false; };
  }, [row, multi, f.order_no]);
  const qtyOf = (it: Item) => Math.max(1, Number(it.qty) || 1);
  const skuKey = (s: string | null | undefined) => (s ?? "").trim();
  const groupKey = (it: Item, idx: number) => `${idx}:${it.sku ?? ""}`;
  const sortLines = (ls: Line[]) => [...ls].sort((a, b) => (Number(a.group.split(":")[0]) - Number(b.group.split(":")[0])) || (a.piece - b.piece));
  /** เลขชิ้นแรกของแถวนี้ − 1 (รุ่นเดียวกันในแถวก่อน ๆ) */
  const offsetOf = (idx: number) => items.slice(0, idx).filter((x) => skuKey(x.sku) === skuKey(items[idx]?.sku)).reduce((n, x) => n + qtyOf(x), 0);
  const takenOf = (sku: string | null | undefined) => (taken ?? []).filter((x) => skuKey(x.sku) === skuKey(sku));
  /** เลขชิ้นของแถวนี้ที่ยังไม่มีใบ */
  const freeOf = (idx: number) => { const off = offsetOf(idx); return freePieceNumbers(off + qtyOf(items[idx]), takenOf(items[idx].sku).map((x) => x.piece_no)).filter((n) => n > off); };
  /** ใบที่มีอยู่แล้วของแถวนี้ (ตามเลขชิ้น) */
  const takenInRow = (idx: number) => { const off = offsetOf(idx); const max = off + qtyOf(items[idx]); return takenOf(items[idx].sku).filter((x) => { const n = x.piece_no && x.piece_no > 0 ? x.piece_no : 1; return n > off && n <= max; }); };
  const newLine = (it: Item, idx: number, piece: number, extra = false): Line => {
    const d = dec(it.sku);
    return { key: `${groupKey(it, idx)}:${piece}`, group: groupKey(it, idx), sku: it.sku ?? "", piece, ...(extra ? { extra: true } : {}), text: "", type: d?.type ?? f.engrave_type, position: d?.position ?? f.engrave_position };
  };
  /** ชิ้นของแถวนี้ที่จะสร้าง — สลักชื่อ = ทุกชิ้นที่ยังไม่มีใบ · ไม่สลัก (เช่น การ์ดอย่างเดียว) = 1 คำสั่งต่อรุ่นเหมือนเดิม */
  const linesFor = (idx: number, perPiece = f.engrave) => { const free = freeOf(idx); return (perPiece ? free : free.slice(0, 1)).map((n) => newLine(items[idx], idx, n)); };
  /** ชิ้นที่ยุบไปตอนเอาสลักออก — เปิดสลักกลับมาแล้วได้ชื่อเดิมคืน */
  const collapsed = useRef<Map<string, Line>>(new Map());
  // ข้อเสนอ 1: โหลดออเดอร์ + ใบเดิมเสร็จ → ติ๊กให้เองทุกชิ้นของรุ่นที่สลักได้ (รหัสท้าย SKU) · ออเดอร์มีรุ่นเดียว = ติ๊กให้ด้วย
  useEffect(() => {
    if (row || !multi || taken === null) return;
    const sig = `${f.order_no}|${items.map((i) => `${i.sku}x${i.qty}`).join(",")}`;
    if (autoTicked.current === sig) return;
    autoTicked.current = sig;
    collapsed.current.clear();
    const single = new Set(items.map((i) => skuKey(i.sku))).size === 1;
    const willEngrave = f.engrave || items.some((it) => !!dec(it.sku));
    let next: Line[] = [];
    items.forEach((it, idx) => { if (single || dec(it.sku)) next.push(...linesFor(idx, willEngrave)); });
    next = sortLines(next);
    if (willEngrave && next.length && !guessNames.length && f.engrave_text.trim()) next[0] = { ...next[0], text: f.engrave_text.trim() };
    if (!f.engrave && willEngrave) { if (drawer) rebase.current = true; set("engrave", true); }
    setLines(next);
    setLinesBase(JSON.stringify(next));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ติ๊กครั้งเดียวต่อออเดอร์ (sig)
  }, [row, multi, taken, items]);
  // เปิด/ปิดสลักชื่อทีหลัง → แตกเป็นรายชิ้น / ยุบเหลือ 1 คำสั่งต่อรุ่น (ชื่อที่พิมพ์ไว้เก็บไว้ คืนให้ตอนเปิดกลับ)
  const engraveRef = useRef(f.engrave);
  useEffect(() => {
    if (engraveRef.current === f.engrave) return;
    engraveRef.current = f.engrave;
    if (row || !multi || taken === null) return;
    setLines((ls) => {
      const groups = [...new Set(ls.map((l) => l.group))];
      if (!groups.length) return ls;
      if (!f.engrave) {
        const keep = groups.map((g) => ls.find((l) => l.group === g && !l.extra) ?? ls.find((l) => l.group === g)).filter((l): l is Line => !!l);
        ls.filter((l) => !keep.includes(l)).forEach((l) => collapsed.current.set(l.key, l));
        return keep;
      }
      const out = [...ls];
      groups.forEach((g) => {
        const idx = Number(g.split(":")[0]);
        if (!items[idx]) return;
        for (const n of freeOf(idx)) {
          const key = `${g}:${n}`;
          if (!out.some((l) => l.key === key)) out.push(collapsed.current.get(key) ?? newLine(items[idx], idx, n));
        }
        collapsed.current.forEach((l, k) => { if (l.extra && l.group === g && !out.some((x) => x.key === k)) out.push(l); });
      });
      collapsed.current.clear();
      return sortLines(out);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ทำเมื่อสลักชื่อเปิด/ปิดเท่านั้น
  }, [f.engrave]);
  /** ติ๊ก/เอาติ๊กออกทั้งรุ่น (สลัก = ทุกชิ้นที่ยังไม่มีใบ) */
  const toggleGroup = (it: Item, idx: number) => {
    const g = groupKey(it, idx);
    const willEngrave = f.engrave || !!dec(it.sku);
    if (dec(it.sku)) set("engrave", true);
    setLines((ls) => {
      if (ls.some((l) => l.group === g)) return ls.filter((l) => l.group !== g);
      const add = linesFor(idx, willEngrave);
      if (!ls.length && add.length && f.engrave_text.trim() && !guessNames.length) add[0] = { ...add[0], text: f.engrave_text.trim() };
      return sortLines([...ls, ...add]);
    });
  };
  const patchLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const focusLine = (key: string) => window.setTimeout(() => {
    const el = (bodyRef.current ?? document).querySelector<HTMLElement>(`[data-line="${key.replace(/"/g, '\\"')}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    el.querySelector<HTMLElement>("input:not([type=checkbox]):not([disabled])")?.focus({ preventScroll: true });
  }, 60);
  /** ข้อเสนอ 7: เพิ่มชิ้นเกินที่สั่ง (ลูกค้าขอเพิ่มทางแชท) — ป้ายแดง "เกินที่สั่ง" */
  const addExtra = (idx: number) => {
    const it = items[idx];
    const sku = skuKey(it.sku);
    const ordered = items.filter((x) => skuKey(x.sku) === sku).reduce((n, x) => n + qtyOf(x), 0);
    const used = [...takenOf(sku).map((x) => x.piece_no), ...lines.filter((l) => skuKey(l.sku) === sku).map((l) => l.piece), ...Array.from({ length: ordered }, (_, i) => i + 1)];
    const ln = newLine(it, idx, nextPieceNumber(used), true);
    setLines((ls) => sortLines([...ls, ln]));
    focusLine(ln.key);
  };
  const removeLine = (key: string) => {
    const prev = lines;
    setLines((ls) => ls.filter((l) => l.key !== key));
    toast.undo(t("เอาชิ้นนี้ออกแล้ว", "Piece removed"), () => setLines(prev));
  };
  /** ข้อเสนอ 2: ใช้ชื่อชิ้นแรกกับทุกชิ้นของรุ่นนี้ */
  const sameNameInGroup = (group: string) => {
    const g = lines.filter((l) => l.group === group && !l.skip);
    const name = g.find((l) => l.text.trim())?.text.trim();
    if (!name) { toast.warning(t("ใส่ชื่อชิ้นแรกก่อน", "Enter the first piece's name first")); return; }
    const prev = lines;
    setLines((ls) => ls.map((l) => (l.group === group && !l.skip ? { ...l, text: name } : l)));
    toast.undo(t(`ใส่ "${name}" ทุกชิ้นของรุ่นนี้แล้ว`, `Set "${name}" on every piece of this model`), () => setLines(prev));
  };
  /** ข้อเสนอ 3 + 6: เติมรายชื่อลงช่องที่ยังว่างตามลำดับ */
  const fillNames = (names: string[]) => {
    if (!names.length) { toast.warning(t("ยังไม่มีชื่อให้เติม — 1 บรรทัด = 1 ชื่อ", "No names to fill — one name per line")); return false; }
    if (!lines.some((l) => !l.skip && !l.text.trim())) { toast.warning(t("ทุกชิ้นมีชื่อแล้ว — ลบชื่อเดิมหรือกด \"+ เพิ่มชิ้น\" ก่อน", "Every piece has a name — clear one or press \"+ Add piece\" first")); return false; }
    const prev = lines;
    const r = fillEmptyEngraveSlots(lines, names);
    setLines(r.slots);
    if (!f.engrave) set("engrave", true);
    toast.undo(t(`ใส่ชื่อแล้ว ${r.used} ชิ้น`, `Filled ${r.used} piece(s)`), () => setLines(prev));
    if (r.left.length) toast.warning(t(`เหลือ ${r.left.length} ชื่อที่ไม่มีช่อง (${r.left.join(", ")}) — ถ้าลูกค้าสั่งเพิ่ม กด "+ เพิ่มชิ้น"`, `${r.left.length} name(s) had no slot (${r.left.join(", ")}) — press "+ Add piece" if the customer ordered more`));
    return true;
  };
  const progress = engraveSlotProgress(lines);

  /** เปลี่ยน SKU → ถ้าเป็น SKU สลัก ตั้งรูปแบบ/ตำแหน่งตามรหัสท้ายให้เอง */
  const setSku = (v: string) => setF((p) => {
    const d = dec(v);
    return { ...p, sku: v, ...(d ? { engrave: true, engrave_type: d.type ?? p.engrave_type, engrave_position: d.position ?? p.engrave_position } : {}) };
  });
  const skuDec = !multi ? dec(f.sku) : null;
  // ใบใหม่: รุ่นตั้งตำแหน่งไว้แล้วแต่ไม่มีตำแหน่งที่เลือก (เช่น WK46 มีแค่แนวตั้ง/แนวนอน แต่ค่าเริ่ม = มุมขวา) → สลับเป็นตำแหน่งแรกที่รุ่นเปิดให้เอง
  // ไม่แตะเมื่อรหัสท้าย SKU หรือหมายเหตุลูกค้าบอกตำแหน่งไว้ (ให้คำเตือน "ไม่ตรงกับรหัสสินค้า" ทำงานตามเดิม)
  useEffect(() => {
    if (row || !f.engrave || guess.position) return;
    if (!multi) {
      const opts = posOptions(f.sku);
      if (!dec(f.sku)?.position && !opts.includes(f.engrave_position as EngravePosition)) set("engrave_position", opts[0]);
      return;
    }
    setLines((ls) => {
      let changed = false;
      const next = ls.map((l) => {
        const opts = posOptions(l.sku);
        if (dec(l.sku)?.position || opts.includes(l.position as EngravePosition)) return l;
        changed = true;
        return { ...l, position: opts[0] };
      });
      return changed ? next : ls;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ทำเมื่อข้อมูลรุ่นโหลดมา/เปลี่ยน SKU/ติ๊กสลัก
  }, [looks, f.sku, f.engrave, multi, row, lines.length, guess.position]);
  const mismatch = (sku: string, type: string, position: string) => {
    const d = dec(sku);
    return !!d && ((!!d.type && d.type !== type) || (!!d.position && d.position !== position));
  };
  const isCardCmd = (c: string) => commandBoxOf(c, commands.find((o) => o.label === c)?.value) === "card";
  const cardCmds = f.commands.filter(isCardCmd);
  const existingCardIds = cardCmds.map((c) => f.command_details[c]?.card_id).filter((x): x is string => !!x);
  // พิมพ์อะไร (เจ้าของเลือก widget 2026-12-14 + ข้อเสนอ 1, 3): ใบสลัก + การ์ด · ใบสลักอย่างเดียว · การ์ดอย่างเดียว
  // ปุ่มหลักจำตัวที่เลือกล่าสุดต่อคน (useUserPref) · คำสั่งนี้ไม่มีของชนิดนั้น = ใช้ชนิดที่มีแทน
  const hasEngrave = f.engrave;
  const hasCard = cardCmds.length > 0;
  const canPrint = (m: PrintMode) => (m === "both" ? hasEngrave && hasCard : m === "engrave" ? hasEngrave : hasCard);
  const printMode: PrintMode = canPrint(printPref) ? printPref : hasEngrave && hasCard ? "both" : hasEngrave ? "engrave" : "card";
  /** หน้าพิมพ์: มีสลัก = ใบสลัก (+การ์ดพิมพ์พร้อมกันถ้าโหมดรวมการ์ด) · การ์ดอย่างเดียว = หน้าพิมพ์การ์ด */
  const printUrl = (insIds: string[], cIds: string[], mode: PrintMode) => {
    const cards = mode === "engrave" ? [] : cIds;
    return mode !== "card" && f.engrave && insIds.length
      ? `/print/engrave-sheets?ids=${insIds.join(",")}${cards.length ? `&cards=${cards.join(",")}` : ""}`
      : cards.length ? `/print/order-gift-cards?ids=${cards.join(",")}` : null;
  };
  // 🔁 ตัวใหม่ไม่ตรงกับใบอื่นของออเดอร์ → ถามตอนบันทึก (เฉพาะใบใหม่/เปลี่ยนตัว)
  const swapAsk = useSwapAsk();
  const swapCmd = f.commands.find((c) => (SWAP_COMMANDS as readonly string[]).includes(c));
  const swapNew = swapCmd ? f.command_details[swapCmd] : undefined;
  const swapOld = swapCmd && row?.commands.includes(swapCmd) ? row.command_details?.[swapCmd] : undefined;
  const swapSkus = multi ? [...new Set(activeLines.map((l) => l.sku ?? ""))] : [f.sku];
  /** บันทึก (print = บันทึกแล้วเปิดหน้าพิมพ์ตามที่เลือก · เปิดหน้าต่างก่อนรอ กันเบราว์เซอร์บล็อกป๊อป)
   *  partialOk = ตอบ "พิมพ์เฉพาะชิ้นที่มีชื่อ" ในป๊อปถามแล้ว (ข้อเสนอ 5) */
  const save = async (print: PrintMode | null = null, next = false, partialOk = false, scope: "all" | "one" = "all") => {
    if (saveGate) { toast.error(saveGate); return; }
    if (!f.order_no.trim()) { toast.error(t("กรุณาใส่เลขออเดอร์", "Please enter the order number")); return; }
    if (print && !f.engrave && !cardCmds.length) { toast.error(t("ยังไม่มีอะไรให้พิมพ์ — เลือกสลักชื่อหรือการ์ดก่อน", "Nothing to print yet — add engraving or a card first")); return; }
    if (print && print !== "card" && needsAsk) { toast.error(t("ชื่อสลักยังรอลูกค้าตอบ (มีตัวที่เครื่องสลักทำไม่ได้) — ทักลูกค้าแล้วแก้ชื่อก่อน จึงพิมพ์ใบสลักได้ · กดบันทึกไว้ก่อนได้", "The engraving name is waiting for the customer (it has characters the machine can't do) — ask the customer and fix the name before printing the sheet · you can save now")); return; }
    if (print && !canPrint(print)) { toast.error(print === "card" ? t("คำสั่งนี้ไม่มีการ์ด", "This job has no card") : print === "engrave" ? t("คำสั่งนี้ไม่มีสลักชื่อ", "This job has no engraving") : t("คำสั่งนี้มีแค่อย่างเดียว — เลือกพิมพ์ใบสลักหรือการ์ด", "This job has only one kind — print the sheet or the card")); return; }
    if (multi && !activeLines.length) { toast.error(lines.length ? t("ทุกชิ้นติ๊ก \"ไม่สลัก\" ไว้ — ยังไม่มีชิ้นให้บันทึก", "Every piece is marked \"don't engrave\" — nothing to save") : t("ออเดอร์นี้มีหลายชิ้น — ติ๊กสินค้าที่ต้องทำคำสั่งก่อน", "This order has several items — tick the items that need a job first")); return; }
    const texts = multi ? activeLines.map((l) => l.text) : [f.engrave_text];
    // ลิ้นชักใบที่มีหลายชิ้น: พิมพ์ใบสลัก = ทุกชิ้นของออเดอร์เป็นค่าเริ่ม (เจ้าของเลือก 2026-12-17 ข้อ 3) · "เฉพาะชิ้นนี้" = scope one
    const sibs = showPieces && scope === "all" && print && print !== "card" ? (pieces ?? []).filter((p) => (p.id === row?.id ? f.engrave : !!p.engrave)) : [];
    const sibNamed = sibs.filter((p) => (p.id === row?.id ? f.engrave_text : p.engrave_text ?? "").trim()).map((p) => p.id);
    const useSibs = sibs.length > 1 && sibNamed.length > 0;
    if (useSibs && print && sibNamed.length < sibs.length && !partialOk) {
      // ข้อ 4: ยังมีชิ้นที่ไม่มีชื่อ → ถามก่อน พิมพ์เฉพาะชิ้นที่มีชื่อ หรือกลับไปใส่ชื่อ
      for (const tx of texts) { const e = f.engrave ? engraveSaveError(tx, specials) : null; if (e) { toast.error(e); return; } }
      setPrintAsk({ print, next, missing: sibs.length - sibNamed.length, named: sibNamed.length, pieces: true });
      return;
    }
    const engIds = (fallback: string[]) => (useSibs ? sibNamed : fallback);
    if (f.engrave) {
      for (const tx of texts) { const e = engraveSaveError(tx, specials); if (e) { toast.error(e); return; } }
      // หลายชิ้น ชื่อมีบางชิ้น → ถามก่อน "พิมพ์เฉพาะชิ้นที่มีชื่อไหม" (ข้อเสนอ 5)
      const named = texts.filter((tx) => tx.trim()).length;
      if (multi && print && print !== "card" && named > 0 && named < texts.length && !partialOk) {
        setPrintAsk({ print, next, missing: texts.length - named, named });
        return;
      }
      // ชื่อว่าง = บันทึกได้ (ใส่ทีหลัง) · แต่พิมพ์ใบสลักยังไม่ได้
      if (print && print !== "card" && !partialOk && !useSibs && texts.some((tx) => !tx.trim())) {
        if (print === "engrave" || !cardCmds.length) { toast.error(t("ยังไม่มีชื่อสลัก — บันทึกได้ แต่พิมพ์ใบสลักยังไม่ได้", "No engraving name yet — you can save, but can't print the engrave sheet")); return; }
        toast.warning(t("ยังไม่มีชื่อสลัก — พิมพ์เฉพาะการ์ดก่อน", "No engraving name yet — printing the card only"));
      }
    }
    if (print && row && !dirty) { const u = printUrl(engIds([row.id]), existingCardIds, print); if (u) window.open(u, "_blank"); else toast.error(t("การ์ดยังไม่ได้บันทึก — พิมพ์ข้อความการ์ดแล้วกดบันทึกก่อน", "The card isn't saved yet — type the card message and save first")); return; }
    let swapFix: (() => Promise<() => Promise<void>>) | undefined;
    if (swapNew?.sku_code && (!swapOld || swapOld.sku_id !== swapNew.sku_id || (row?.sku ?? "") !== f.sku) && swapSkus.length === 1) {
      setSaving(true);
      const asked = await swapAsk.ask({ source: "instruction", id: row?.id, order_id: f.platform_order_id, order_no: f.order_no, sku: swapSkus[0], item_id: swapNew.item_id, qty: swapNew.qty, to: swapNew.sku_code });
      if (!asked.go) { setSaving(false); return; }
      swapFix = asked.fix;
    }
    const win = print ? window.open("about:blank", "_blank") : null;
    if (print && !win) toast.warning(t("เบราว์เซอร์กันหน้าพิมพ์ไว้ — บันทึกแล้วกดพิมพ์จากรายการอีกครั้ง", "The browser blocked the print page. After saving, print from the list"));
    setSaving(true);
    try {
      const ids: string[] = [];
      /** หลายชิ้น: เฉพาะใบที่มีชื่อสลัก (พิมพ์ใบสลักเฉพาะชิ้นที่ครบ) */
      const namedIds: string[] = [];
      let dupSkipped = 0;
      // การ์ด: บันทึกคำสั่ง = สร้าง/อัปเดตการ์ดของออเดอร์ (ข้อ 3) → จำ card_id ไว้ในคำสั่ง
      const cardIds = await saveCards(cardDrafts.current, cardCmds, f.platform_order_id, f.order_no);
      const details = Object.fromEntries(Object.entries(f.command_details).filter(([k]) => f.commands.includes(k)).map(([k, v]) => [k, cardIds[k] ? { ...v, card_id: cardIds[k] } : v]));
      for (const [k, id] of Object.entries(cardIds)) if (!details[k]) details[k] = { card_id: id };
      // จัดหน้าตาการ์ดไว้แต่ยังไม่มีข้อความเลย = ไม่ได้สร้างการ์ด → บอกตรง ๆ ไม่ให้เข้าใจว่าบันทึกแล้ว
      if (cardCmds.some((c) => cardEdits[c] && !cardIds[c])) toast.warning(t("การ์ดยังไม่มีข้อความ — ยังไม่ได้บันทึกการ์ด ใส่ข้อความแล้วกดบันทึกอีกครั้ง", "The card has no text yet, so it wasn't saved — add text and save again"));
      const base = {
        ...f, engrave_font: f.engrave ? font : null,
        command_details: details,
        chat_note: f.via_chat ? f.chat_note : null,
        engrave_text: f.engrave ? f.engrave_text.trim() : null, engrave_type: f.engrave ? f.engrave_type : null, engrave_position: f.engrave ? f.engrave_position : null,
      };
      if (row) { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", id: row.id, patch: base }) }); ids.push(row.id); }
      else if (multi) {
        // 1 ชิ้น = 1 คำสั่ง (piece_no กันซ้ำรายชิ้น) · ชิ้นที่มีใบอยู่แล้ว (409) ข้ามแล้วบอกทีหลัง ไม่ล้มทั้งชุด
        for (const l of activeLines) {
          try {
            const r = await opsJson<{ row: { id: string } }>("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "instructions", ...base, sku: l.sku, piece_no: l.piece, engrave_text: f.engrave ? l.text.trim() : null, engrave_type: f.engrave ? l.type : null, engrave_position: f.engrave ? l.position : null }) });
            ids.push(r.row.id);
            if (l.text.trim()) namedIds.push(r.row.id);
          } catch (e) {
            const ex = (e as { data?: { existing_id?: unknown } }).data?.existing_id;
            if (typeof ex === "string" && ex && activeLines.length > 1) { dupSkipped++; continue; }
            if (ids.length) await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids }) }).catch(() => {});
            throw e;
          }
        }
        if (!ids.length) throw new Error(t("ทุกชิ้นมีคำสั่งอยู่แล้ว — เปิดใบเดิมจากตารางแทน", "Every piece already has an instruction — open it from the table instead"));
        if (dupSkipped) toast.warning(t(`ข้าม ${dupSkipped} ชิ้นที่มีคำสั่งอยู่แล้ว`, `Skipped ${dupSkipped} piece(s) that already had an instruction`));
      } else { const r = await opsJson<{ row: { id: string } }>("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "instructions", ...base }) }); ids.push(r.row.id); }
      // ย้อนกลับได้ (CLAUDE.md 4.1): แก้ = คืนค่าเดิม · สร้าง = ย้ายลงถังขยะ (ข้อความการ์ดที่บันทึกไปแล้วไม่ถอย)
      let undoOthers: (() => Promise<void>) | null = null;
      if (swapFix) {
        try { undoOthers = await swapFix(); }
        catch (e) { toast.warning(`${t("บันทึกใบนี้แล้ว แต่แก้ใบอื่นไม่สำเร็จ", "This one is saved, but the other records weren't changed")}: ${(e as Error).message}`); }
      }
      const before = row ? undoPatchOf(row) : null;
      toast.undo(undoOthers ? t("บันทึกแล้ว แก้ให้ตรงกันทุกใบ", "Saved. All records now match") : row ? (printed ? t("บันทึกแล้ว — ใบนี้พิมพ์ไปแล้ว อย่าลืมพิมพ์ใหม่", "Saved — this was already printed, remember to print again") : t("บันทึกแล้ว", "Saved")) : multi ? t(`บันทึกแล้ว ${ids.length} คำสั่ง`, `Saved ${ids.length} jobs`) : t("บันทึกแล้ว", "Saved"), async () => {
        try {
          if (undoOthers) await undoOthers();
          if (row && before) await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "instructions", id: row.id, patch: before }) });
          else await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids }) });
          toast.success(row ? t("ย้อนการแก้แล้ว", "Changes undone") : t("ย้อนแล้ว (ย้ายลงถังขยะ)", "Undone (moved to trash)"));
          onSaved();
        } catch (e) { toast.error((e as Error).message); }
      });
      if (win) {
        const cIds = [...new Set([...Object.values(cardIds), ...existingCardIds])];
        const u = printUrl(multi && f.engrave ? namedIds : engIds(ids), cIds, print ?? printMode);
        if (u) win.location.href = u; else { win.close(); toast.warning(t("บันทึกแล้ว แต่ยังไม่มีการ์ดให้พิมพ์ (ข้อความการ์ดว่าง)", "Saved, but there's no card to print (card message is empty)")); }
      }
      onSavedIds?.(ids);
      if (next && onSaveNext) onSaveNext(); else onSaved();
    } catch (e) {
      win?.close();
      const ex = ((e as { data?: { existing_id?: unknown } }).data?.existing_id);
      if (typeof ex === "string" && ex) {
        toast.warning((e as Error).message);
        if (onOpenExisting) onOpenExisting(ex);
        return;
      }
      toast.error((e as Error).message);
    }
    finally { setSaving(false); }
  };
  const del = async () => {
    if (!row) return;
    try {
      await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids: [row.id] }) });
      onSaved();
      toast.undo(t("ย้ายลงถังขยะแล้ว", "Moved to trash"), async () => { await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ t: "instructions", ids: [row.id], restore: true }) }); onSaved(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  const activeCmds = commands.filter((c) => c.is_active || f.commands.includes(c.label)).map((c) => c.label);
  const hasBad = f.engrave && (multi ? activeLines.some((l) => !!engraveSaveError(l.text, specials)) : !!engraveSaveError(f.engrave_text, specials));
  /** ชื่อสลักมีตัวที่เครื่องทำไม่ได้ = รอลูกค้าตอบ · บันทึกได้ แต่พิมพ์ใบสลักไม่ได้ (แบบ B · 2026-12-20) */
  const needsAsk = f.engrave && (multi ? activeLines.some((l) => engraveNeedsAsk(l.text, specials)) : engraveNeedsAsk(f.engrave_text, specials));
  const noName = f.engrave && (multi ? (!activeLines.length || activeLines.some((l) => !l.text.trim())) : !f.engrave_text.trim());
  // ── สถานะ "กรอกครบไหม" (สเปก 1.3) — กติกาเดียวกับป้ายในตาราง (lib/order-ops-stage) ──
  const boxOfCmd = (c: string) => commandBoxOf(c, commands.find((o) => o.label === c)?.value);
  const missing = [...instructionMissing({ engrave: f.engrave, engrave_text: noName ? "" : "ok", commands: f.commands, command_details: f.command_details, status: f.status }, boxOfCmd), ...(needsAsk && !noName && f.status !== "done" ? [ENGRAVE_ASK_MISSING] : [])];
  const reqTotal = (f.engrave ? 1 : 0) + f.commands.filter((c) => { const b = boxOfCmd(c); return b === "card" || b === "swap"; }).length;
  const missingKeys = new Set(missing.map((m) => missingKey(m, f.commands)).filter(Boolean) as string[]);
  /** ป้าย "ขาด…" ที่โชว์ (ค่ากติกาเป็นไทย — แปลตอนโชว์เท่านั้น) */
  const missText = (m: string) => {
    if (m === "ชื่อที่จะสลัก") return t(m, "name to engrave");
    if (m === ENGRAVE_ASK_MISSING) return t("ชื่อสลักที่ลูกค้ายังไม่ยืนยัน", "engraving name the customer hasn't confirmed");
    const c = f.commands.find((x) => m === `ข้อความบน${x}`);
    if (c) return t(`ข้อความบน${cmdName(c)}`, `message on ${cmdName(c)}`);
    const s = f.commands.find((x) => m === `สินค้าที่จะ${x}`);
    return s ? t(`สินค้าที่จะ${cmdName(s)}`, `product for ${cmdName(s)}`) : m;
  };
  const missingList = missing.map(missText).join(", ");
  const bodyRef = useRef<HTMLDivElement>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /** เลื่อนไปการ์ดคำสั่ง + กระพริบ + โฟกัสช่องแรก (สเปก 1.5) */
  const goTo = (key: string) => {
    window.setTimeout(() => {
      const root: ParentNode = bodyRef.current ?? document;
      const el = root.querySelector<HTMLElement>(`[data-cmd="${key.replace(/"/g, '\\"')}"]`);
      if (!el) return;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      setFlash(key);
      window.setTimeout(() => setFlash((x) => (x === key ? null : x)), 1300);
      window.setTimeout(() => el.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=radio]):not([disabled]), textarea:not([disabled]), [contenteditable=true]")?.focus({ preventScroll: true }), reduce ? 0 : 380);
    }, 60);
  };
  /** กดปุ่มชนิด: ยังไม่มี = เพิ่มการ์ด · มีแล้ว = ไปที่การ์ด (1 ชนิดต่อ 1 ใบ) */
  const pickKind = (key: string) => {
    const on = key === ENGRAVE_KEY ? f.engrave : f.commands.includes(key);
    if (!on) { if (key === ENGRAVE_KEY) set("engrave", true); else set("commands", [...f.commands, key]); }
    goTo(key);
  };
  /** เอาคำสั่งออก — ค่าที่กรอกไว้ยังอยู่ กด "ย้อนกลับ" ได้ */
  const removeKind = (key: string) => {
    const prev = { engrave: f.engrave, commands: f.commands };
    if (key === ENGRAVE_KEY) set("engrave", false); else set("commands", f.commands.filter((x) => x !== key));
    toast.undo(t(`เอา "${cmdName(key)}" ออกแล้ว`, `Removed "${cmdName(key)}"`), () => setF((p) => ({ ...p, ...prev })));
  };
  // เปิดจากป้าย "ขาด…" ในตาราง → พาไปช่องนั้นหลังโหลดเสร็จ (ครั้งเดียวต่อใบ)
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (!focusMissing || focusedOnce.current || orderLoading) return;
    const k = missingKey(focusMissing, f.commands);
    if (!k) return;
    focusedOnce.current = true;
    window.setTimeout(() => goTo(k), 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMissing, orderLoading]);
  const cardCls = (key: string) => `rounded-lg border bg-white p-3 motion-safe:transition-shadow motion-safe:duration-300 ${missingKeys.has(key) && !readOnly ? "border-amber-300 bg-amber-50/30" : "border-slate-200"} ${flash === key ? "ring-4 ring-sky-300" : ""}`;
  const missPill = (key: string) => missingKeys.has(key) && !readOnly && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">{t("ยังไม่กรอก", "Not filled")}</span>;

  /** เจอออเดอร์ในศูนย์ออเดอร์ (มีรายการสินค้า) → ช่องทาง/ลูกค้า/SKU อ่านอย่างเดียว */
  const linked = !!f.platform_order_id && items.length > 0;
  const listItems: Item[] = items.length ? items : f.sku ? [{ sku: f.sku, name: null, qty: 1, sku_id: null, image_key: null }] : [];

  // ── สลักหลายชิ้น แบบ A (เจ้าของเลือก 2026-12-17): แถบนับ + วางรายชื่อ + การ์ดต่อรุ่น (ชิ้นที่ n/qty) ──
  const skuOrdered = (sku: string | null | undefined) => items.filter((x) => skuKey(x.sku) === skuKey(sku)).reduce((n, x) => n + qtyOf(x), 0);
  const lineGroups = items.map((it, idx) => ({ it, idx, group: groupKey(it, idx), lines: lines.filter((l) => l.group === groupKey(it, idx)), taken: taken ? takenInRow(idx) : [] }))
    .filter((g) => g.lines.length || (f.engrave && g.taken.some((x) => x.engrave)));
  const orderedTicked = lineGroups.filter((g) => g.lines.length).reduce((n, g) => n + qtyOf(g.it), 0);
  const extraCount = lines.filter((l) => l.extra).length;
  const takenCount = lineGroups.reduce((n, g) => n + g.taken.length, 0);
  /** รุ่นที่สลักได้ (รหัสท้าย SKU) แต่ยังไม่ได้ติ๊ก และยังมีชิ้นที่ไม่มีใบ */
  const unticked = multi && taken ? items.map((it, idx) => ({ it, idx })).filter(({ it, idx }) => dec(it.sku) && !lines.some((l) => l.group === groupKey(it, idx)) && freeOf(idx).length > 0) : [];
  const chipCls = "inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50";
  const pieceRow = (line: Line) => (
    <div key={line.key} data-line={line.key} className={`mt-2 rounded-md border p-2 ${line.skip ? "border-slate-100 bg-slate-50 opacity-60" : !line.text.trim() ? "border-amber-200 bg-amber-50/40" : "border-slate-100 bg-slate-50/60"}`}>
      <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        <span className="font-medium text-slate-700">{line.extra ? t(`ชิ้นที่ ${line.piece}`, `Piece ${line.piece}`) : t(`ชิ้นที่ ${line.piece} / ${skuOrdered(line.sku)}`, `Piece ${line.piece} / ${skuOrdered(line.sku)}`)}</span>
        {line.extra && <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-medium text-rose-700">{t("เกินที่สั่ง", "Over the order")}</span>}
        {!line.skip && !line.text.trim() && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">{t("ยังไม่ใส่ชื่อ", "No name yet")}</span>}
        <span className="flex-1" />
        {!readOnly && !line.extra && (
          <label className="inline-flex cursor-pointer select-none items-center gap-1">
            <input type="checkbox" checked={!!line.skip} onChange={(e) => patchLine(line.key, { skip: e.target.checked })} />{t("ไม่สลักชิ้นนี้", "Don't engrave this one")}
          </label>
        )}
        {!readOnly && line.extra && <button type="button" onClick={() => removeLine(line.key)} aria-label={t("เอาชิ้นนี้ออก", "Remove this piece")} title={t("เอาออก", "Remove")} className="rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="x" className="h-4 w-4" /></button>}
      </div>
      {!line.skip && (
        <>
          <EngraveNameInput askCustomer value={line.text} onChange={(v) => patchLine(line.key, { text: v })} specials={specials} label={t(`ชื่อที่ต้องสลัก (สูงสุด ${ENGRAVE_MAX_CHARS} ตัว)`, `Name to engrave (max ${ENGRAVE_MAX_CHARS})`)} />
          <div className="mt-2 flex flex-wrap gap-1">
            {ENGRAVE_TYPES.map((x) => <button key={x} type="button" disabled={readOnly} onClick={() => patchLine(line.key, { type: x })} className={`rounded-md border px-2 py-0.5 text-xs ${line.type === x ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600"}`}>{typeLabel(x)}</button>)}
            <span className="mx-1 w-px bg-slate-200" />
            {posOptions(line.sku, line.position).map((x) => <button key={x} type="button" disabled={readOnly} onClick={() => patchLine(line.key, { position: x })} className={`rounded-md border px-2 py-0.5 text-xs ${line.position === x ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600"}`}>{posBtn(x)}</button>)}
          </div>
          {mismatch(line.sku, line.type, line.position) && <p className="mt-1 text-xs text-amber-700"><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />{t(`ไม่ตรงกับรหัสสินค้า ${line.sku} (${decLabel(line.sku)}) — เช็กกับลูกค้าก่อน`, `Doesn't match product code ${line.sku} (${decLabel(line.sku)}) — check with the customer`)}</p>}
          {line.text.trim() && <div className="mt-2"><EngravePreview text={line.text} specials={specials} font={font} /></div>}
          <div className="mt-2">
            <EngraveLookBar look={lookOf(line.sku)}
              onView={() => setLook({ sku: line.sku, text: line.text, type: line.type, position: line.position, lineKey: line.key })}
              onSetup={canSetupPos ? () => openSetup("pos", line.sku, line.text, line.type, line.position) : undefined} />
          </div>
        </>
      )}
    </div>
  );
  const multiOk = progress.active > 0 && progress.missing.length === 0 && unticked.length === 0;
  const multiEngrave = multi && (
    <div className="space-y-2">
      {lines.length > 0 && (
        <div role="status" className={`rounded-lg border px-3 py-2 ${multiOk ? "border-emerald-200 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
          <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm ${multiOk ? "text-emerald-800" : "text-amber-900"}`}>
            <Icon name={multiOk ? "check" : "alert-triangle"} className="h-4 w-4" />
            <b className="font-medium">{t(`ใส่ชื่อแล้ว ${progress.named} / ${progress.active} ชิ้น`, `Names entered: ${progress.named} / ${progress.active}`)}</b>
            <span className="text-xs">
              {[t(`ลูกค้าสั่งรุ่นที่ติ๊ก ${orderedTicked} ชิ้น`, `${orderedTicked} ordered of the ticked models`),
                progress.skipped ? t(`ไม่สลัก ${progress.skipped}`, `${progress.skipped} not engraved`) : "",
                extraCount ? t(`เกินที่สั่ง ${extraCount}`, `${extraCount} over the order`) : "",
                takenCount ? t(`มีคำสั่งแล้ว ${takenCount}`, `${takenCount} already have an instruction`) : ""].filter(Boolean).join(" · ")}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/80" aria-hidden>
            <div className={`h-full rounded-full ${multiOk ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${progress.active ? Math.round((progress.named / progress.active) * 100) : 0}%` }} />
          </div>
          {progress.missing.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-amber-900">
              <span>{t("ยังขาดชื่อ:", "Still missing a name:")}</span>
              {progress.missing.map((i) => lines[i]).map((l) => (
                <button key={l.key} type="button" onClick={() => focusLine(l.key)} className="font-medium underline decoration-amber-400 underline-offset-2 hover:text-amber-950">{l.sku} {t(`ชิ้นที่ ${l.piece}`, `#${l.piece}`)}</button>
              ))}
            </div>
          )}
          {unticked.length > 0 && (
            <div className="mt-1 text-xs text-amber-900">
              {t("รุ่นสลักที่ยังไม่ได้ติ๊ก:", "Engraving models not ticked yet:")} {unticked.map(({ it, idx }) => (
                <button key={idx} type="button" disabled={readOnly} onClick={() => toggleGroup(it, idx)} className="mr-2 font-medium underline decoration-amber-400 underline-offset-2">{it.sku} ×{qtyOf(it)}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {!lines.length && (
        <p className="text-xs text-amber-700">
          {t("ติ๊กสินค้าที่ต้องสลักในรายการสินค้าก่อน (1 ชิ้น = 1 ช่องชื่อ = 1 คำสั่ง)", "Tick the items to engrave in the item list first (1 piece = 1 name = 1 job)")}
          {!readOnly && taken && items.length > 0 && <button type="button" onClick={() => { const all = sortLines(items.flatMap((_, idx) => linesFor(idx))); setLines(all); }} className="ml-2 font-medium text-sky-700 underline underline-offset-2">{t("เลือกทุกชิ้น", "Select every piece")}</button>}
        </p>
      )}
      {!readOnly && lines.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={() => setPasteOpen((o) => !o)} className={chipCls}><Icon name="list" className="h-3.5 w-3.5" />{t("วางรายชื่อหลายบรรทัด", "Paste a list of names")}</button>
        </div>
      )}
      {pasteOpen && !readOnly && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/60 p-2">
          <p className="mb-1 text-xs text-sky-800">{t("1 บรรทัด = 1 ชื่อ · เติมลงช่องที่ยังว่างตามลำดับ (ชิ้นที่ติ๊ก \"ไม่สลัก\" ข้ามไป)", "One name per line · fills empty pieces in order (pieces marked \"don't engrave\" are skipped)")}</p>
          <textarea value={pasteText} onChange={(e) => setPasteText(e.target.value)} rows={3} placeholder={"Tom\nAmy\nMAX"} className={`${inputCls} w-full font-mono`} />
          <div className="mt-1 flex justify-end gap-1.5">
            <button type="button" onClick={() => setPasteOpen(false)} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" onClick={() => { if (fillNames(splitPastedNames(pasteText))) { setPasteText(""); setPasteOpen(false); } }} className="rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-700">{t("เติมชื่อ", "Fill names")}</button>
          </div>
        </div>
      )}
      {!readOnly && guessNames.length > 1 && lines.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-xs text-violet-900">
          <Icon name="sparkles" className="h-3.5 w-3.5" />
          <span>{t(`หมายเหตุลูกค้ามี ${guessNames.length} ชื่อ: `, `The customer note has ${guessNames.length} names: `)}<b className="font-medium">{guessNames.join(", ")}</b></span>
          <button type="button" onClick={() => fillNames(guessNames)} className="rounded-md border border-violet-300 bg-white px-2 py-0.5 font-medium text-violet-800 hover:bg-violet-100">{t("ใส่ลงช่องตามลำดับ", "Fill in order")}</button>
          <span className="text-violet-600">{t("· ระบบเดา เช็กอีกทีนะ", "· a guess — please double-check")}</span>
        </div>
      )}
      {lineGroups.map((g) => {
        const act = g.lines.filter((l) => !l.skip);
        const named = act.filter((l) => l.text.trim()).length;
        const url = r2ImageUrl(g.it.image_key ?? null, 200);
        return (
          <div key={g.group} className="rounded-lg border border-slate-200 bg-white p-2">
            <div className="flex items-center gap-2">
              {url ? <HoverImage url={url} size={36} previewSize={280} rounded="rounded-md" /> : <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400"><Icon name="photo" className="h-4 w-4" /></div>}
              <div className="min-w-0 flex-1">
                <div className="text-xs"><span className="font-mono font-medium text-slate-800">{g.it.sku ?? "?"}</span> <span className="text-slate-500">×{qtyOf(g.it)}</span></div>
                {g.it.name && <div className="truncate text-[11px] text-slate-500">{g.it.name}</div>}
              </div>
              {act.length > 0 && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${named === act.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{named}/{act.length}</span>}
            </div>
            {!readOnly && g.lines.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {act.length > 1 && <button type="button" onClick={() => sameNameInGroup(g.group)} className={chipCls}><Icon name="check" className="h-3.5 w-3.5" />{t("ใช้ชื่อชิ้นแรกทุกชิ้นของรุ่นนี้", "Use the first name on every piece")}</button>}
                <button type="button" onClick={() => addExtra(g.idx)} className={chipCls}><Icon name="plus" className="h-3.5 w-3.5" />{t("เพิ่มชิ้น", "Add piece")}</button>
              </div>
            )}
            {g.taken.map((x) => (
              <div key={x.id} className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-slate-100 bg-slate-50 px-2 py-1 text-xs text-slate-500">
                <Icon name="lock" className="h-3.5 w-3.5" />
                <span>{t(`ชิ้นที่ ${x.piece_no ?? 1} · มีคำสั่งแล้ว`, `Piece ${x.piece_no ?? 1} · already has an instruction`)}{x.engrave_text ? `: ${x.engrave_text}` : ""}</span>
                {onOpenExisting && <button type="button" onClick={() => { if (dirty) toast.warning(t("ยังไม่ได้บันทึก — กดบันทึกหรือยกเลิกก่อน", "Not saved — save or cancel first")); else onOpenExisting(x.id); }} className="font-medium text-sky-700 underline underline-offset-2">{t("เปิดใบนี้", "Open it")}</button>}
              </div>
            ))}
            {g.lines.map(pieceRow)}
          </div>
        );
      })}
    </div>
  );

  const engraveBox = f.engrave && (
    <div data-cmd={ENGRAVE_KEY} className={cardCls(ENGRAVE_KEY)}>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-700">
        <Icon name="signature" className="h-4 w-4" /> {t("สลักชื่อ", "Name engraving")} {missPill(ENGRAVE_KEY)}
        {row && <span className="ml-auto font-normal"><PrintHistoryBadge docType="engrave_sheet" docId={row.id} label={t("ใบสลัก", "Engrave sheet")} /></span>}
        {canSetup && (
          <span {...pressable(() => openSetup("pos", multi ? lines[0]?.sku ?? null : f.sku || null, multi ? lines[0]?.text ?? "" : f.engrave_text, multi ? lines[0]?.type ?? f.engrave_type : f.engrave_type, multi ? lines[0]?.position ?? f.engrave_position : f.engrave_position))}
            title={t("ตั้งค่าสลักชื่อ: ตำแหน่งบนรูป · ตัวพิเศษ · ฟอนต์ · รหัสท้าย SKU", "Engraving settings: position on photo · special characters · fonts · SKU codes")}
            className={`${row ? "" : "ml-auto"} inline-flex cursor-pointer select-none items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-normal text-slate-600 hover:bg-slate-50`}>
            <Icon name="settings" className="h-3.5 w-3.5" />{t("ตั้งค่าสลัก", "Engraving settings")}
          </span>
        )}
        {!readOnly && <button type="button" onClick={() => removeKind(ENGRAVE_KEY)} aria-label={t("เอาสลักชื่อออก", "Remove engraving")} title={t("เอาออก", "Remove")} className={`${row || canSetup ? "" : "ml-auto"} rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600`}><Icon name="x" className="h-4 w-4" /></button>}
      </div>
      <div className="space-y-2">
        {!multi && <EngraveNameInput askCustomer value={f.engrave_text} onChange={(v) => set("engrave_text", v)} specials={specials} onManage={onManageEngrave} label={t(`ชื่อที่ต้องสลัก (อังกฤษ A-Z a-z ตัวเลข 0-9 และตัวพิเศษที่ตั้งไว้ · สูงสุด ${ENGRAVE_MAX_CHARS} ตัว)`, `Name to engrave (A-Z a-z 0-9 and the special characters set up · max ${ENGRAVE_MAX_CHARS})`)} />}
        {multiEngrave}
        <div className="flex flex-wrap gap-4">
          <Field label={t("ฟอนต์", "Font")}>
            <select value={font} onChange={(e) => set("engrave_font", e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1 text-sm">
              {fonts.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          {!multi && <Field label={t("รูปแบบ", "Style")}>
            <div className="flex gap-1">{ENGRAVE_TYPES.map((x) => <button key={x} type="button" onClick={() => set("engrave_type", x)} className={`rounded-md border px-2.5 py-1 text-xs ${f.engrave_type === x ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"}`}>{typeLabel(x)}</button>)}</div>
          </Field>}
          {!multi && <Field label={t("ตำแหน่ง", "Position")}>
            <div className="flex flex-wrap gap-1">{posOptions(f.sku, f.engrave_position).map((x) => <button key={x} type="button" onClick={() => set("engrave_position", x)} className={`rounded-md border px-2.5 py-1 text-xs ${f.engrave_position === x ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"}`}>{posBtn(x)}</button>)}</div>
          </Field>}
        </div>
        {!multi && skuDec && (mismatch(f.sku, f.engrave_type, f.engrave_position)
          ? <p className="text-xs text-amber-700"><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />{t(`ไม่ตรงกับรหัสสินค้า ${f.sku} (${decLabel(f.sku)}) — เช็กกับลูกค้าก่อน`, `Doesn't match product code ${f.sku} (${decLabel(f.sku)}) — check with the customer`)}</p>
          : <p className="text-xs text-emerald-700"><Icon name="check" className="mr-1 inline h-3.5 w-3.5" />{t(`รูปแบบ/ตำแหน่งตั้งจากรหัสสินค้า ${f.sku}`, `Style/position set from product code ${f.sku}`)}</p>)}
        {!multi && <EngravePreview text={f.engrave_text} specials={specials} font={font} />}
        {!multi && f.engrave_text.trim() && <p className="text-[11px] text-slate-400">{t(`ตัวอย่างใช้ฟอนต์ ${font} · ช่องแดง = สลักไม่ได้`, `Preview uses font ${font} · red box = can't be engraved`)}</p>}
        {!multi && (
          <EngraveLookBar look={lookOf(f.sku)}
            onView={() => setLook({ sku: f.sku, text: f.engrave_text, type: f.engrave_type, position: f.engrave_position, lineKey: null })}
            onSetup={canSetupPos ? () => openSetup("pos", f.sku || null, f.engrave_text, f.engrave_type, f.engrave_position) : undefined} />
        )}
      </div>
    </div>
  );

  /** ลิ้นชักใบที่ออเดอร์มีหลายชิ้น — ชิ้นในกล่อง "ลูกค้าซื้อ" + พิมพ์ใบสลักทุกชิ้น (ต้องประกาศก่อน footer — กัน TDZ) */
  const showPieces = drawer && !multi && (pieces?.length ?? 0) > 1;
  const footer = readOnly ? undefined : (
    <div className="flex w-full items-center gap-2">
      {row && canDelete && <button onClick={del} className="rounded-lg border border-rose-200 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50">{t("ลบ", "Delete")}</button>}
      <span className="flex-1" />
      {hasBad ? <span className="hidden text-xs text-rose-600 sm:inline">{t(`ชื่อสลักยาวเกิน ${ENGRAVE_MAX_CHARS} ตัว`, `Engraving name over ${ENGRAVE_MAX_CHARS} characters`)}</span>
        : needsAsk ? <span className="hidden text-xs font-medium text-rose-600 sm:inline" title={t("บันทึกได้ — ยังพิมพ์ใบสลักไม่ได้จนกว่าลูกค้าตอบ", "You can save — the sheet can't print until the customer replies")}>{t("ชื่อสลักรอลูกค้าตอบ · บันทึกได้ ยังพิมพ์ใบสลักไม่ได้", "Engraving name: ask customer · can save, can't print the sheet")}</span>
        : missing.length > 0 && <span className="hidden max-w-[16rem] truncate text-xs text-amber-700 sm:inline" title={t(`ยังขาด: ${missingList} — บันทึกไว้ก่อนได้ แล้วค่อยกรอก (งานจะอยู่ในขั้น "กรอกไม่ครบ")`, `Still missing: ${missingList} — you can save now and fill it in later (the job stays in "Incomplete")`)}>{t(`ยังขาด ${missingList} · บันทึกได้ ใส่ทีหลัง`, `Missing ${missingList} · can save, fill in later`)}</span>}
      {(hasEngrave || hasCard) && (
        <PrintSplitButton mode={printMode} canPrint={canPrint} disabled={saving || hasBad} dirty={dirty}
          engraveDone={hasEngrave ? row?.print_state?.engrave ?? (row ? { n: 0, last: null } : null) : null}
          cardDone={hasCard ? row?.print_state?.card ?? null : null}
          onPrint={(m, remember) => { if (remember && m !== printPref) setPrintPref(m); void save(m); }}
          pieceCount={showPieces ? (pieces ?? []).filter((p) => (p.id === row?.id ? f.engrave : !!p.engrave)).length : 0}
          onPrintOne={() => void save("engrave", false, false, "one")} />
      )}
      <button onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button>
      {drawer && onSaveNext && <button onClick={() => save(null, true)} disabled={saving || hasBad} title={t("บันทึกใบนี้แล้วเปิดใบถัดไปในตาราง", "Save this one and open the next in the table")} className="hidden items-center gap-1 rounded-lg border border-sky-300 px-3 py-2 text-sm text-sky-700 hover:bg-sky-50 disabled:opacity-50 sm:inline-flex">{t("บันทึกแล้วไปใบถัดไป", "Save & next")} <Icon value="i:arrow-right" /></button>}
      <button onClick={() => save()} disabled={saving || hasBad} title={hasBad ? t(`แก้ชื่อสลักก่อน — ยาวเกิน ${ENGRAVE_MAX_CHARS} ตัว`, `Fix the engraving name first — over ${ENGRAVE_MAX_CHARS} characters`) : missing.length ? t(`ยังขาด: ${missingList} — บันทึกไว้ก่อนได้`, `Still missing: ${missingList} — you can save now`) : ""} className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
    </div>
  );

  /** รายการสินค้าในออเดอร์ (รูป · รหัส · จำนวน · ราคา) — ออเดอร์หลายชิ้นตอนสร้างใหม่ = ติ๊กชิ้นที่ต้องทำ */
  // ───── ชิ้นในออเดอร์ (ลิ้นชัก · ใบมีหลายชิ้น) — อยู่ใต้รุ่นในกล่อง "ลูกค้าซื้อ" กดสลับได้ (เจ้าของเลือก 2026-12-17 ข้อ 1-2) ─────
  const { piecesByItem, orphanPieces } = (() => {
    const by = new Map<number, NonNullable<typeof pieces>>();
    const orphan: NonNullable<typeof pieces> = [];
    if (showPieces) for (const pc of pieces ?? []) {
      const idx = listItems.findIndex((it) => !!pc.sku && it.sku === pc.sku);
      if (idx < 0) orphan.push(pc); else by.set(idx, [...(by.get(idx) ?? []), pc]);
    }
    by.forEach((list) => list.sort((a, b) => (a.piece_no ?? 1) - (b.piece_no ?? 1)));
    return { piecesByItem: by, orphanPieces: orphan };
  })();
  const switchPiece = (id: string) => {
    if (id === row?.id) return;
    if (dirty) { toast.warning(t("ยังไม่ได้บันทึก — กดบันทึกหรือยกเลิกก่อนสลับชิ้น", "Not saved — save or cancel before switching items")); return; }
    onPiece?.(id);
  };
  const orderPieceRow = (pc: NonNullable<typeof pieces>[number]) => {
    const cur = pc.id === row?.id;
    const name = (cur ? f.engrave_text : pc.engrave_text ?? "").trim();
    const eng = cur ? f.engrave : !!pc.engrave;
    const sameSku = (pieces ?? []).filter((x) => x.sku === pc.sku).length > 1;
    return (
      <button key={pc.id} type="button" onClick={() => switchPiece(pc.id)} aria-current={cur ? "true" : undefined}
        title={cur ? t("ใบที่กำลังแก้", "The one being edited") : t("กดเพื่อแก้ชิ้นนี้", "Click to edit this piece")}
        className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-xs ${cur ? "border-sky-400 bg-sky-50 ring-1 ring-sky-300" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
        <span className="w-14 shrink-0 text-slate-500">{sameSku || !pc.sku ? t(`ชิ้นที่ ${pc.piece_no ?? 1}`, `Piece ${pc.piece_no ?? 1}`) : <span className="font-mono">{pc.sku}</span>}</span>
        <span className="min-w-0 flex-1 truncate font-medium text-slate-800">
          {eng ? (name || <span className="font-normal text-rose-600">{t("ยังไม่ใส่ชื่อ", "No name yet")}</span>) : <span className="font-normal text-slate-500">{t("ไม่สลัก", "No engraving")}</span>}
        </span>
        {eng && <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${name ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{name ? t("มีชื่อ", "Named") : t("ขาดชื่อ", "Missing")}</span>}
        {eng && <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] ${pc.printed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}><Icon name="printer" className="h-3 w-3" />{pc.printed ? t("พิมพ์แล้ว", "Printed") : t("ยังไม่พิมพ์", "Not printed")}</span>}
        {cur && <Icon name="edit" className="h-3.5 w-3.5 shrink-0 text-sky-600" />}
      </button>
    );
  };
  const itemsBlock = listItems.length > 0 && (
    <div>
      <div className="mb-1 text-xs text-slate-500">{multi ? t(`ลูกค้าซื้อ ${totalQty} ชิ้น — ติ๊กรุ่นที่ต้องทำคำสั่ง (1 ชิ้น = 1 คำสั่ง · สั่ง ×3 = 3 ช่องชื่อ)`, `The customer bought ${totalQty} pieces — tick the models that need a job (1 piece = 1 job · ×3 = 3 names)`) : t(`ลูกค้าซื้อ ${listItems.reduce((n, i) => n + i.qty, 0)} ชิ้น`, `The customer bought ${listItems.reduce((n, i) => n + i.qty, 0)} item(s)`)}</div>
      <div className="space-y-1.5">
        {listItems.map((it, idx) => {
          const key = `${idx}:${it.sku ?? ""}`;
          const on = lines.some((l) => l.group === key);
          const pcs = lines.filter((l) => l.group === key && !l.skip); const pcsNamed = pcs.filter((l) => l.text.trim()).length; const pcsTaken = multi && taken ? takenInRow(idx).length : 0;
          const url = r2ImageUrl(it.image_key ?? null, 400);
          const mine = drawer && !!row?.sku && it.sku === row.sku && listItems.length > 1;
          const body = (
            <>
              {url ? <HoverImage url={url} size={48} previewSize={300} rounded="rounded-md" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400"><Icon name="photo" className="h-5 w-5" /></div>}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5"><span className="font-mono text-xs font-medium">{it.sku ?? "?"}</span><span className="text-xs text-slate-500">×{it.qty}</span>{it.price != null && <span className="text-xs text-slate-500">฿{it.price.toLocaleString("th-TH")}</span>}{mine && <span className="rounded-full bg-sky-100 px-1.5 text-[10px] text-sky-700">{t("ใบนี้", "This one")}</span>}</div>
                {it.name && <div className="truncate text-[11px] text-slate-500">{it.name}</div>}
                {decLabel(it.sku) && <span className="mt-0.5 inline-block rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] text-indigo-700">{t("สลัก", "Engrave")} {decLabel(it.sku)}</span>}
                {multi && f.engrave && pcs.length > 0 && <span className={`ml-1 mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${pcsNamed === pcs.length ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{t(`ชื่อ ${pcsNamed}/${pcs.length}`, `Names ${pcsNamed}/${pcs.length}`)}</span>}
                {pcsTaken > 0 && <span className="ml-1 mt-0.5 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-600">{t(`มีคำสั่งแล้ว ${pcsTaken}`, `${pcsTaken} already done`)}</span>}
              </div>
            </>
          );
          if (multi) return <label key={key} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-1.5 ${on ? "border-sky-300 bg-sky-50/60" : "border-slate-200 bg-white"}`}><input type="checkbox" checked={on} disabled={readOnly} onChange={() => toggleGroup(it, idx)} className="ml-1" />{body}</label>;
          // ลิ้นชัก: ชิ้นของรุ่นนี้ที่มีใบแล้ว → แถวรายชิ้นกดสลับได้ (เจ้าของเลือก 2026-12-17 ข้อ 1)
          const own = piecesByItem.get(idx) ?? [];
          return (
            <div key={key} className={`rounded-lg border bg-white p-1.5 ${mine && !own.length ? "border-sky-300" : "border-slate-200"}`}>
              <div className="flex items-center gap-2">{body}</div>
              {own.length > 0 && <div className="mt-1.5 space-y-1 pl-2">{own.map(orderPieceRow)}</div>}
            </div>
          );
        })}
        {orphanPieces.length > 0 && <div className="space-y-1 rounded-lg border border-slate-200 bg-white p-1.5">{orphanPieces.map(orderPieceRow)}</div>}
        {drawer && onAddPiece && !readOnly && (
          <button type="button" onClick={() => { if (dirty) toast.warning(t("ยังไม่ได้บันทึก — กดบันทึกหรือยกเลิกก่อน", "Not saved — save or cancel first")); else onAddPiece(); }}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"><Icon name="add" className="h-3.5 w-3.5" /> {t("คำสั่งชิ้นอื่น", "Job for another item")}</button>
        )}
      </div>
    </div>
  );
  /** หมายเหตุลูกค้า — ไฮไลต์ชื่อที่ระบบเดาว่าจะสลัก (ข้อเสนอ 4 · 2026-12-14) */
  const noteText = (() => {
    const s = buyerNote ?? "", g = (guess.text ?? "").trim();
    const i = g ? s.toLowerCase().indexOf(g.toLowerCase()) : -1;
    if (i < 0) return s;
    return <>{s.slice(0, i)}<mark title={t("ชื่อที่ระบบเดาว่าจะสลัก", "The name the system guessed to engrave")} className="rounded bg-yellow-200 px-0.5 font-semibold text-amber-950">{s.slice(i, i + g.length)}</mark>{s.slice(i + g.length)}</>;
  })();
  const buyerNoteBox = buyerNote && (
    <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <Icon name="message" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1 whitespace-pre-line break-words"><b className="font-medium">{t("หมายเหตุลูกค้า:", "Customer note:")}</b> “{noteText}”</div>
      <CopyButton value={buyerNote} title={t("คัดลอกหมายเหตุลูกค้า", "Copy the customer note")} className="mt-0.5" />
    </div>
  );
  /** คำแนะนำจากหมายเหตุลูกค้า (เพิ่มให้แล้ว/เดาชื่อสลัก) */
  const hints = (
    <>
      {auto.length > 0 && !readOnly && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-800">
          <Icon name="sparkles" className="h-4 w-4" /> {t("เพิ่มจากหมายเหตุลูกค้าให้แล้ว:", "Added from the customer's note:")} <b className="font-medium">{auto.map(cmdName).join(" · ")}</b>
          <button type="button" onClick={undoAuto} className="ml-auto rounded-md border border-indigo-300 bg-white px-2 py-0.5 hover:bg-indigo-100">{t("เอาออก", "Remove")}</button>
        </div>
      )}
      {guess.text && !readOnly && f.engrave && !multi && (f.engrave_text.trim() !== guess.text) && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-800">
          <Icon name="sparkles" className="h-4 w-4" />
          <span>{t("เดาจากหมายเหตุลูกค้า: สลัก", "Guessed from the customer's note: engrave")} <b className="font-semibold">{guess.text}</b>{guess.type ? ` · ${typeLabel(guess.type)}` : ""}{guess.position ? ` · ${posLabel(guess.position)}` : ""}</span>
          <button type="button" onClick={applyGuess} className="ml-auto rounded-md border border-indigo-300 bg-white px-2 py-0.5 font-medium hover:bg-indigo-100">{t("ใช้ค่านี้", "Use this")}</button>
        </div>
      )}
    </>
  );
  const tiles = (
    <div>
      <div className="mb-1.5 text-xs font-medium text-slate-600">{t("กดเพื่อเพิ่มคำสั่ง · กดซ้ำ = ไปที่การ์ดนั้น · x = เอาออก", "Tap to add a job · tap again = go to it · x = remove")}</div>
      <div className={`grid gap-2 ${drawer ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-4"}`}>
        <ChoiceTile icon={`a:${commandIconOf(ENGRAVE_KEY)}`} label={cmdName(ENGRAVE_KEY)} selected={f.engrave} disabled={readOnly}
          onSelect={() => pickKind(ENGRAVE_KEY)} onRemove={() => removeKind(ENGRAVE_KEY)} removeLabel={t("เอาสลักชื่อออก", "Remove engraving")} />
        {activeCmds.map((c) => (
          <ChoiceTile key={c} icon={`a:${commandIconOf(c)}`} label={cmdName(c)} selected={f.commands.includes(c)} disabled={readOnly}
            onSelect={() => pickKind(c)} onRemove={() => removeKind(c)} removeLabel={t(`เอา ${cmdName(c)} ออก`, `Remove ${cmdName(c)}`)} />
        ))}
      </div>
    </div>
  );
  /** รายการคำสั่งที่เลือก + แจ้งทางแชท + หมายเหตุ + สถานะ (งานของเรา) */
  const workList = (
    <>
      <div className="text-xs font-medium text-slate-600">{t("รายการคำสั่ง", "Jobs")} ({(f.engrave ? 1 : 0) + f.commands.length})</div>
      {!f.engrave && !f.commands.length && <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-8 text-center text-xs text-slate-400">{t("กดปุ่มคำสั่งด้านบนเพื่อเพิ่ม", "Tap a job button above to add one")}</p>}
      {engraveBox}
      {f.commands.map((c) => {
        const opt = commands.find((o) => o.label === c);
        const box = commandBoxOf(c, opt?.value);
        const hint = commandHint(c);
        const d = f.command_details[c] ?? {};
        return (
          <div key={c} data-cmd={c} className={cardCls(c)}>
            <div className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-700">
              <Icon name={commandIconOf(c)} className="h-4 w-4" /> {cmdName(c)} {missPill(c)}
              {!readOnly && <button type="button" onClick={() => removeKind(c)} aria-label={t(`เอา ${cmdName(c)} ออก`, `Remove ${cmdName(c)}`)} title={t("เอาออก", "Remove")} className="ml-auto rounded p-0.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Icon name="x" className="h-4 w-4" /></button>}
            </div>
            {box === "none" && <p className="text-xs text-slate-500">{hint ?? t("ไม่ต้องตั้งค่าเพิ่ม", "Nothing else to set")}</p>}
            {box === "choice" && <ChoiceBox command={c} options={options} detail={d} onChange={(pp) => setDetail(c, pp)} />}
            {box === "swap" && c === swapCmd && <SwapPrefill args={readOnly || swapOld || swapSkus.length !== 1 ? null : { source: "instruction", id: row?.id, order_id: f.platform_order_id, order_no: f.order_no, sku: swapSkus[0] }} value={d.sku_code ?? ""} onFill={(v) => setDetail(c, v)} />}
            {box === "swap" && <SwapBox fromSku={f.sku} detail={d} onChange={(pp) => setDetail(c, pp)} />}
            {box === "phrase" && <PhraseBox command={c} options={options} detail={d} onChange={(pp) => setDetail(c, pp)} />}
            {box === "card" && <CardBox command={c} option={opt} options={options} orderId={f.platform_order_id} index={cardCmds.indexOf(c)} detail={d} onChange={(pp) => setDetail(c, pp)} draftRef={cardDrafts} customerName={f.customer_name} savedMessage={row?.command_details?.[c]?.message} onEdited={(e) => setCardEdits((p) => (!!p[c] === e ? p : { ...p, [c]: e }))} />}
            {(box === "text" || box === "choice") && <input value={d.text ?? ""} onChange={(e) => setDetail(c, { text: e.target.value })} placeholder={box === "text" ? t("รายละเอียดคำสั่ง", "Job details") : t("รายละเอียดเพิ่ม (ว่างได้)", "More details (optional)")} className={`${inputCls} ${box === "choice" ? "mt-2" : ""}`} />}
            {/* 📍 ส่งไปที่อยู่อื่น (เจ้าของเลือกแบบ A + ข้อ 1-4 · 2026-12-18) — เฉพาะคำสั่ง "อื่นๆ" · ขึ้นในใบสลัก + หน้าแพ็ค + ตาราง */}
            {commandTakesAddress(c) && (
              <div className="mt-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" role="switch" disabled={readOnly} checked={d.address !== undefined} onChange={(e) => setDetail(c, { address: e.target.checked ? (d.address ?? "") : undefined })} />
                  <Icon name="map-pin" className="h-4 w-4" /> {t("ใส่ที่อยู่ส่ง", "Add a ship-to address")}
                </label>
                {d.address !== undefined && (
                  <div className="mt-1.5">
                    <textarea value={d.address} readOnly={readOnly} onChange={(e) => setDetail(c, { address: e.target.value })} rows={3} maxLength={500}
                      placeholder={t("ชื่อผู้รับ · เบอร์ · ที่อยู่", "Recipient · phone · address")} className={`${inputCls} bg-white`} />
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {!readOnly && orderInfo?.ship_to && <button type="button" onClick={() => setDetail(c, { address: orderInfo.ship_to ?? "" })} className="rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-600 hover:border-slate-400">{t("ดึงที่อยู่ร้านมาแก้", "Copy the shop address to edit")}</button>}
                      <span>{t("ขึ้นในใบสลักและหน้าแพ็ค ว่าส่งที่อยู่นี้ ไม่ใช่ตามใบปะหน้า", "Shows on the engrave sheet and packing page: ship here, not to the label address")}</span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.via_chat} onChange={(e) => set("via_chat", e.target.checked)} /> {t("ลูกค้าแจ้งทางแชท", "Customer told us in chat")} <span className="text-xs text-slate-400">{t("(ไม่ได้ลงหมายเหตุในออเดอร์)", "(not in the order note)")}</span></label>
        {f.via_chat && <input value={f.chat_note} onChange={(e) => set("chat_note", e.target.value)} maxLength={300} placeholder={t("โน้ต เช่น แจ้งใน Shopee chat 25/11 · ขอห่อสีแดง", "Note, e.g. said in Shopee chat 25/11 · wants red wrapping")} className={`${inputCls} mt-2`} />}
      </div>
      {/* ลิ้นชัก: ไม่มีช่องหมายเหตุภายในแล้ว (ฝั่งซ้ายมีหมายเหตุลูกค้า · เจ้าของเลือกแบบ ก 2026-12-14) — ใบที่มีโน้ตอยู่แล้วยังแก้/ลบได้ และคนแพ็กยังเห็น */}
      {(!drawer || !!init.note.trim()) && (
        <Field label={drawer ? t("หมายเหตุภายใน (คนแพ็กเห็น)", "Internal note (packers see it)") : t("หมายเหตุ", "Note")}
          hint={drawer ? t("ลบข้อความแล้วบันทึก = ช่องนี้หายไป", "Clear it and save to remove this box") : undefined}>
          <textarea value={f.note} onChange={(e) => set("note", e.target.value)} rows={2} className={`${inputCls} bg-white`} />
        </Field>
      )}
      {row && (
        <Field label={t("สถานะ", "Status")}>
          <div className="flex gap-1">{(["todo", "done"] as const).map((st) => <button key={st} type="button" onClick={() => set("status", st)} className={`rounded-md border px-3 py-1 text-xs ${f.status === st ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600"}`}>{t(INSTRUCTION_STATUS[st].label, INSTRUCTION_STATUS[st].label_en)}</button>)}</div>
        </Field>
      )}
    </>
  );
  const historyBox = row && (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <div className="mb-1 text-xs font-medium text-slate-600">{t("ประวัติ — ใครแก้อะไร เมื่อไร", "History — who changed what, when")}</div>
      <HistoryList logs={history} />
    </div>
  );
  const extras = (
    <>
      <PlatformOrderPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={onPick} itemBadge={decLabel} />
      {/* ข้อเสนอ 5: กดพิมพ์ตอนชื่อยังไม่ครบ → บันทึกทุกชิ้น แต่พิมพ์ใบสลักเฉพาะชิ้นที่มีชื่อ */}
      {swapAsk.node}
      <ConfirmDialog open={!!printAsk} onClose={() => setPrintAsk(null)}
        onConfirm={() => { const a = printAsk; setPrintAsk(null); if (a) void save(a.print, a.next, true); }}
        title={t("ชื่อสลักยังไม่ครบ", "Engraving names aren't complete")}
        message={printAsk?.pieces ? t(`ออเดอร์นี้ยังขาดชื่อ ${printAsk.missing} ชิ้น — พิมพ์ใบสลักเฉพาะ ${printAsk.named} ชิ้นที่มีชื่อไหม? (ชิ้นที่ขาด กดชิ้นนั้นในกล่อง "ลูกค้าซื้อ" แล้วใส่ชื่อ ค่อยพิมพ์ทีหลัง)`, `${printAsk.missing} piece(s) in this order have no name — print the sheet only for the ${printAsk.named} named piece(s)? (Open a missing piece in the "bought" box to add its name and print later)`) : printAsk ? t(`ยังขาดชื่อ ${printAsk.missing} ชิ้น — บันทึกทุกชิ้นไว้ก่อน แล้วพิมพ์ใบสลักเฉพาะ ${printAsk.named} ชิ้นที่มีชื่อไหม? (ชิ้นที่ขาดค่อยใส่ชื่อแล้วพิมพ์ทีหลัง)`, `${printAsk.missing} piece(s) still have no name — save every piece now and print the sheet only for the ${printAsk.named} named piece(s)? (Add the rest later and print them then)`) : ""}
        confirmText={printAsk?.pieces ? t(`พิมพ์ ${printAsk.named} ใบที่มีชื่อ`, `Print the ${printAsk.named} named`) : printAsk ? t(`บันทึก + พิมพ์ ${printAsk.named} ชิ้น`, `Save + print ${printAsk.named}`) : ""}
        cancelText={t("กลับไปใส่ชื่อ", "Go back and add names")} />
      {look && (
        <EngraveLookModal open onClose={() => setLook(null)} sku={look.sku} text={look.text} type={look.type} position={look.position} font={font}
          onChange={readOnly ? undefined : (p) => {
            const type = p.engrave_type ?? look.type, position = p.engrave_position ?? look.position;
            setLook({ ...look, type, position });
            if (look.lineKey) setLines((ls) => ls.map((l) => (l.key === look.lineKey ? { ...l, type, position } : l)));
            else setF((x) => ({ ...x, engrave_type: type, engrave_position: position }));
          }}
          onSetup={canSetupPos && look.sku.trim() ? () => openSetup("pos", look.sku, look.text, look.type, look.position) : undefined} />
      )}
      {setup && (
        <EngraveSetupModal open onClose={() => setSetup(null)} sku={setup.sku} initialTab={setup.tab} sample={setup.text} type={setup.type} position={setup.position}
          machine={canManageOps ? <EngraveMachineSettings options={options} onChanged={() => onOptionsChanged?.()} /> : undefined} />
      )}
      {orderOpen && f.platform_order_id && (
        <Drawer open onClose={() => setOrderOpen(false)} size="xl" storageKey="order-ops-order-detail" title={t(`ออเดอร์ ${f.order_no}`, `Order ${f.order_no}`)}
          headerActions={() => <a href={`/master/platform-orders/${f.platform_order_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50" title={t("เปิดเต็มหน้าในแท็บใหม่", "Open full page in a new tab")}><Icon name="external-link" />{t("เต็มหน้า", "Full page")}</a>}>
          <OrderDetailView key={f.platform_order_id} id={f.platform_order_id} layout="drawer" />
        </Drawer>
      )}
    </>
  );

  // ── ลิ้นชัก (กดแถวในตาราง · สเปก 7.3) ──
  if (drawer) {
    const info = ([
      [t("เลขออเดอร์", "Order no."), <span key="no" className="font-mono">{f.order_no || "-"}</span>],
      [t("ร้าน", "Shop"), f.platform ? <span key="pf" className="inline-flex items-center gap-1"><PlatformIcon name={f.platform} size={16} title={false} />{platformText(f.platform)}</span> : "-"],
      [t("ลูกค้า", "Customer"), f.customer_name || "-"],
      [t("วันที่สั่ง", "Ordered"), orderInfo?.ordered_at ? formatDateTime(orderInfo.ordered_at) : "-"],
      [t("ยอดออเดอร์", "Order total"), orderInfo?.total != null ? `฿${orderInfo.total.toLocaleString("th-TH")}` : "-"],
    ] as const);
    // กฎที่ระบบอ่านได้ (อ่านอย่างเดียว · ฝั่งซ้าย) — รหัสท้าย SKU / หมายเหตุลูกค้า
    const noteCls = buyerNote ? classifyNote(buyerNote) : null;
    const noteWants = noteGiftWants(buyerNote);
    const rules: string[] = [
      ...listItems.filter((it) => decLabel(it.sku)).map((it) => t(`รหัส ${it.sku} = สลัก ${decLabel(it.sku)}`, `Code ${it.sku} = engrave ${decLabel(it.sku)}`)),
      ...(noteCls?.engrave ? [t("หมายเหตุลูกค้าพูดถึงการสลักชื่อ", "The customer's note mentions engraving")] : []),
      ...(noteCls?.card ? [noteWants.wrap && noteWants.card ? t("หมายเหตุลูกค้าขอห่อ + การ์ด", "The customer's note asks for gift wrap + a card") : noteWants.wrap ? t("หมายเหตุลูกค้าขอห่อ", "The customer's note asks for gift wrap") : noteWants.card ? t("หมายเหตุลูกค้าพูดถึงการ์ด", "The customer's note mentions a card") : t("หมายเหตุลูกค้าพูดถึงของขวัญ (ไม่ได้บอกว่าห่อหรือการ์ด)", "The customer's note mentions a gift (wrap or card not stated)")] : []),
      ...(guess.text ? [t(`เดาชื่อสลักจากหมายเหตุ: ${guess.text}`, `Engraving name guessed from the note: ${guess.text}`)] : []),
      ...(auto.length ? [t(`เพิ่มให้แล้วจากหมายเหตุ: ${auto.map(cmdName).join(" · ")}`, `Added from the note: ${auto.map(cmdName).join(" · ")}`)] : []),
    ];
    const piecesBar = (pieces?.length ?? 0) > 1 && (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-slate-500">{t("ชิ้นในออเดอร์:", "Items in order:")}</span>
        {(pieces ?? []).map((pc) => (
          <button key={pc.id} type="button" disabled={pc.id === row?.id}
            onClick={() => { if (dirty) toast.warning(t("ยังไม่ได้บันทึก — กดบันทึกหรือยกเลิกก่อนสลับชิ้น", "Not saved — save or cancel before switching items")); else onPiece?.(pc.id); }}
            className={`rounded-full border px-2.5 py-1 font-mono text-xs ${pc.id === row?.id ? "border-sky-400 bg-sky-50 text-sky-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{pc.label}{pc.engrave ? ((pc.id === row?.id ? f.engrave_text : pc.engrave_text ?? "").trim() ? " ✓" : " !") : ""}</button>
        ))}
      </div>
    );
    // แถบสถานะติดบน (สเปก 1.3): ยังไม่บันทึก · ขาดอะไร (กดแล้วไปช่องนั้น) · กรอกแล้ว x/y
    const statusBar = (
      <div className="space-y-1.5 border-b border-slate-100 bg-white/95 px-3 py-2 backdrop-blur sm:px-4" aria-live="polite">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {readOnly ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{t("ดูอย่างเดียว — ไม่มีสิทธิ์แก้", "View only — no permission to edit")}</span>
            : dirty ? <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800"><span className="h-1.5 w-1.5 rounded-full bg-amber-500 motion-safe:animate-pulse" />{t("ยังไม่บันทึก", "Not saved")}</span>
            : row ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700"><Icon value="i:check" className="h-3 w-3" />{t("บันทึกแล้ว", "Saved")}</span> : null}
          {reqTotal > 0 && <span className={`rounded-full px-2 py-0.5 ${missing.length ? "bg-slate-100 text-slate-700" : "bg-emerald-50 text-emerald-700"}`}>{t("กรอกแล้ว", "Filled")} <b>{reqTotal - missing.length}/{reqTotal}</b></span>}
          {!readOnly && missing.map((m) => {
            const k = missingKey(m, f.commands);
            return <button key={m} type="button" onClick={() => k && goTo(k)} className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-amber-800 hover:bg-amber-100">{t(`ขาด${missText(m)}`, `Missing ${missText(m)}`)}<Icon value="i:arrow-right" className="h-3 w-3" /></button>;
          })}
          {!f.engrave && !f.commands.length && !readOnly && <span className="text-slate-500">{t("ยังไม่ได้เลือกคำสั่ง", "No job picked yet")}</span>}
          {printed && dirty && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-amber-800"><Icon name="warning" className="h-3 w-3" />{t("พิมพ์ไปแล้ว — แก้แล้วต้องพิมพ์ใหม่", "Already printed — print again after editing")}</span>}
        </div>
      </div>
    );
    const left = (
      <>
        <DrawerSection tone="muted" className="space-y-3"
          title={<span className="inline-flex items-center gap-1.5"><Icon name="lock" className="h-3.5 w-3.5" /> {t("ข้อมูลจากร้าน · แก้ไม่ได้", "From the shop · read only")}{orderLoading && <span className="font-normal text-slate-400">{t("กำลังโหลด…", "Loading…")}</span>}</span>}
          right={f.platform_order_id ? <button type="button" onClick={() => setOrderOpen(true)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="layout-sidebar-right" className="h-3.5 w-3.5" /> {t("ดูออเดอร์เต็ม", "Full order")}</button> : undefined}>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            {info.map(([l, v]) => (
              <div key={l} className="min-w-0"><dt className="text-[11px] text-slate-500">{l}</dt><dd className="truncate text-slate-800">{v}</dd></div>
            ))}
            <div className="col-span-2 min-w-0"><dt className="text-[11px] text-slate-500">{t("ที่อยู่จัดส่ง", "Ship to")}</dt><dd className="break-words text-slate-800">{orderInfo?.ship_to || "-"}</dd></div>
          </dl>
          {!orderLoading && !f.platform_order_id && <p className="text-[11px] text-slate-500">{t("ไม่เจอในศูนย์ออเดอร์ (ใบเก่า/ยังไม่ดึง) — หน้าแพ็กยังเตือนได้จากเลขออเดอร์", "Not in the order center (old / not pulled yet) — the packing page still warns by order number")}</p>}
          {buyerNoteBox}
          {itemsBlock}
        </DrawerSection>
        <SpecialWrapPanel orderId={f.platform_order_id} />
      </>
    );
    // ท้ายสุด: ประวัติ + กฎที่ระบบอ่านได้ (พับไว้ · โชว์จำนวน) — จอกว้าง = ท้ายคอลัมน์ซ้าย · มือถือ = ใต้งานของเรา (เจ้าของเลือก 2026-12-14)
    const tail = (historyBox || rules.length > 0) && (
      <>
        {historyBox}
        {rules.length > 0 && (
          <DrawerSection tone="muted" className={rulesOpen ? "" : "pb-1"}
            title={
              <button type="button" onClick={() => setRulesOpen((v) => !v)} aria-expanded={rulesOpen} className="inline-flex w-full items-center gap-1.5 text-left hover:text-slate-700">
                <Icon name="sparkles" className="h-3.5 w-3.5" /> {t("กฎที่ระบบอ่านได้", "Rules the system read")} ({rules.length})
                <Icon name={rulesOpen ? "chevron-down" : "chevron-right"} className="ml-auto h-3.5 w-3.5" />
              </button>
            }>
            {rulesOpen && <ul className="space-y-1 text-xs text-slate-700">{rules.map((r) => <li key={r} className="flex gap-1.5"><span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-indigo-400" />{r}</li>)}</ul>}
          </DrawerSection>
        )}
      </>
    );
    const right = (
      <fieldset disabled={readOnly} className="min-w-0 space-y-3">{/* min-w-0: fieldset ยืดตามเนื้อหาเป็นค่าเริ่ม → ช่องตัวอย่างสลัก 420px ดันทั้งคอลัมน์ล้นจอมือถือ */}
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><Icon name="edit" className="h-3.5 w-3.5" /> {t("งานของเรา · แก้ได้", "Our work · editable")}</div>
        {hints}
        {tiles}
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">{workList}</div>
      </fieldset>
    );
    return (
      <Drawer open onClose={onClose} size="xl" defaultWidth={960} storageKey="order-ops-instruction-drawer-2col" hasUnsavedChanges={dirty && !readOnly} bodyFlush
        title={row ? t(`คำสั่งพิเศษ — ${row.order_no}`, `Special order — ${row.order_no}`) : t(`สร้างคำสั่งพิเศษ — ${f.order_no}`, `New special order — ${f.order_no}`)}
        description={row ? `${t(INSTRUCTION_STATUS[row.status].label, INSTRUCTION_STATUS[row.status].label_en)}${row.created_by_name ? t(` · สร้างโดย ${row.created_by_name}`, ` · created by ${row.created_by_name}`) : ""}` : t("ยังไม่บันทึก — กรอกงานของเราแล้วกดบันทึก", "Not saved — fill in our work and press Save")}
        nav={nav ? { ...nav, onNavigate: (id) => { if (dirty) toast.warning(t("ยังไม่ได้บันทึก — กดบันทึกหรือยกเลิกก่อนเลื่อนไปใบอื่น", "Not saved — save or cancel before moving to another one")); else nav.onNavigate(id); } } : undefined}
        footer={footer}>
        <div ref={bodyRef} className="h-full">
          <DrawerColumns top={statusBar} left={left} right={right} tail={tail} narrowTop={piecesBar ? <div className="border-b border-slate-100 bg-white/95 px-3 py-1.5 sm:px-4">{piecesBar}</div> : null} />
        </div>
        {extras}
      </Drawer>
    );
  }

  return (
    <ERPModal
      open onClose={onClose} title={row ? t(`คำสั่งพิเศษ — ${row.order_no}`, `Special order — ${row.order_no}`) : t("เพิ่มคำสั่งพิเศษ", "Add special order")} size="xl" defaultExpanded={false}
      storageKey="order-ops-instruction-form-v2" hasUnsavedChanges={dirty && !readOnly}
      footer={footer}
    >
      <fieldset disabled={readOnly} className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        {/* ── ซ้าย: ออเดอร์ · สินค้า · ปุ่มคำสั่ง ── */}
        <div className="min-w-0 space-y-3">
          {aside}
          <Field label={t("ออเดอร์ *", "Order *")}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><OrderNoField value={f.order_no} onChange={(v) => set("order_no", v)} onFound={onFound} autoFocus={!row} /></div>
              <button type="button" onClick={() => setPickerOpen(true)} title={t("เลือกออเดอร์จากรายการ", "Pick an order from the list")} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-sm hover:bg-slate-50"><Icon name="list" className="h-4 w-4" /><span className="hidden sm:inline">{t("เลือก", "Pick")}</span></button>
              {f.platform_order_id && <button type="button" onClick={() => setOrderOpen(true)} title={t("ดูรายละเอียดออเดอร์ (ลิ้นชักข้าง ฟอร์มไม่หาย)", "See order details (side drawer, the form stays)")} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-2 text-sm hover:bg-slate-50"><Icon name="layout-sidebar-right" className="h-4 w-4" /><span className="hidden sm:inline">{t("ดูออเดอร์", "View order")}</span></button>}
            </div>
          </Field>
          {linked ? (
            // เจอออเดอร์ในศูนย์ออเดอร์ = ข้อมูลจากร้าน อ่านอย่างเดียว (เจ้าของสั่ง 2026-11-25) · เปลี่ยนออเดอร์ได้จากปุ่ม "เลือก"
            <div className="grid grid-cols-2 gap-2">
              {([[t("ช่องทาง", "Channel"), f.platform], [t("ชื่อลูกค้า", "Customer name"), f.customer_name]] as const).map(([l, v], i) => (
                <div key={l}>
                  <div className="mb-1 text-xs text-slate-500">{l}</div>
                  <div title={t("มาจากศูนย์ออเดอร์ — แก้ไม่ได้", "From the order center — can't be edited")} className="flex h-9 items-center gap-1.5 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"><Icon name="lock" className="h-3.5 w-3.5 shrink-0 text-slate-400" />{i === 0 && v && <PlatformIcon name={v} size={16} title={false} />}<span className="truncate">{(i === 0 && v ? platformText(v) : v) || "-"}</span></div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t("ช่องทาง", "Channel")}>
                  <select value={f.platform} onChange={(e) => set("platform", e.target.value)} className={inputCls}>
                    <option value="">-</option>
                    {[...new Set([...PLATFORMS, ...(f.platform ? [f.platform] : [])])].map((p) => <option key={p} value={p}>{platformText(p)}</option>)}
                  </select>
                </Field>
                <Field label={t("ชื่อลูกค้า", "Customer name")}><input value={f.customer_name} onChange={(e) => set("customer_name", e.target.value)} className={inputCls} /></Field>
              </div>
              {!multi && <Field label={t("สินค้า (SKU)", "Product (SKU)")}><SkuField value={f.sku} onChange={setSku} items={items} decode={decLabel} /></Field>}
            </>
          )}
          {itemsBlock}
          <SpecialWrapPanel orderId={f.platform_order_id} />
          {buyerNoteBox}
          {hints}
          {tiles}
        </div>

        {/* ── ขวา: รายการคำสั่ง ── */}
        <div className="min-w-0 space-y-3 rounded-xl bg-slate-50 p-3">{workList}</div>
      </fieldset>
      {historyBox}
      {extras}
    </ERPModal>
  );
}

/** ป๊อปตั้งค่าเครื่องสลักชื่อ: ตัวที่สลักได้เสมอ (ล็อก) + ตัวพิเศษ + ฟอนต์ — เพิ่ม/แก้/เรียง/ซ่อน (ไม่ลบจริง) */
export function EngraveSettings({ open, onClose, options, onChanged }: { open: boolean; onClose: () => void; options: OptionRow[]; onChanged: () => void }) {
  const t = useT();
  return (
    <ERPModal open={open} onClose={onClose} title={t("ตั้งค่าเครื่องสลักชื่อ", "Engraving machine settings")} size="md" defaultExpanded={false} storageKey="order-ops-engrave-settings" zIndex={60}>
      <EngraveMachineSettings options={options} onChanged={onChanged} />
    </ERPModal>
  );
}

/** เนื้อหาตั้งค่าเครื่องสลัก (ตัวพิเศษ · ฟอนต์ · รหัสท้าย SKU) — ใช้ทั้งป๊อปเดิม และแท็บ "เครื่องสลัก" ในป๊อปตั้งค่าสลักชื่อ (components/engrave-look) */
export function EngraveMachineSettings({ options, onChanged }: { options: OptionRow[]; onChanged: () => void }) {
  const t = useT();
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 text-xs font-medium text-slate-600">{t("ตัวที่สลักได้เสมอ", "Always engravable")}</div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">A-Z · a-z · 0-9 · {t("เว้นวรรค", "space")} <span className="text-xs text-slate-400">{t("(ล็อกไว้ แก้ไม่ได้)", "(locked)")}</span></div>
      </div>
      <OptionList kind="engrave_special" title={t("ตัวพิเศษที่สลักได้ (ปุ่มลัดในฟอร์ม)", "Special characters (shortcut buttons in the form)")} placeholder={t("วางได้หลายตัว เช่น _ - . ♥", "Paste one or more, e.g. _ - . ♥")} options={options} onChanged={onChanged} single />
      <OptionList kind="engrave_font" title={t("ฟอนต์ที่เครื่องสลักมี (ตัวบนสุด = ค่าเริ่มต้น)", "Fonts on the machine (top = default)")} placeholder={t("ชื่อฟอนต์ใหม่ เช่น Arial", "New font name, e.g. Arial")} options={options} onChanged={onChanged} fontPreview />
      <SkuCodeList kind="engrave_sku_type" title={t("รหัสท้าย SKU → รูปแบบ (ตัวอักษรก่อน / เช่น WK45-05G/2 → G)", "SKU suffix → style (letter before /, e.g. WK45-05G/2 → G)")} choices={ENGRAVE_TYPES} options={options} onChanged={onChanged} />
      <SkuCodeList kind="engrave_sku_pos" title={t("รหัสท้าย SKU → ตำแหน่ง (ตัวเลขหลัง / เช่น WK45-05G/2 → 2)", "SKU suffix → position (number after /, e.g. WK45-05G/2 → 2)")} choices={ENGRAVE_POSITIONS} options={options} onChanged={onChanged} />
      <p className="text-[11px] text-slate-400">{t("ซ่อนแทนลบ — คำสั่งเก่าที่ใช้ตัวนั้นไม่พัง · ทุกการแก้ลงประวัติ", "Hide instead of delete — old jobs keep working · every change is logged")}</p>
    </div>
  );
}

function OptionList({ kind, title, placeholder, options, onChanged, single, fontPreview }: {
  kind: OptionRow["kind"]; title: string; placeholder: string; options: OptionRow[]; onChanged: () => void; single?: boolean; fontPreview?: boolean;
}) {
  const toast = useToast();
  const t = useT();
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = options.filter((o) => o.kind === kind);
  const setActive = (id: string, is_active: boolean) => opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id, patch: { is_active } }) });
  /** ตัวพิเศษ: วางหลายตัวพร้อมกันได้ (2026-12-25) — ตัวที่ซ่อนอยู่ = เปิดกลับ · ตัวที่มีแล้ว = ข้าม · ย้อนกลับ = ซ่อนชุดที่เพิ่งใส่ */
  const addMany = async (v: string) => {
    if (busy) return;
    const { add: fresh, show, skip } = planEngraveSpecials(v, rows);
    if (!fresh.length && !show.length) { toast.error(t("ตัวนี้สลักได้อยู่แล้ว ไม่ต้องเพิ่ม", "This one can already be engraved, no need to add it")); return; }
    setBusy(true);
    const done: string[] = [];
    let order = Math.max(0, ...rows.map((r) => r.sort_order));
    try {
      for (const id of show) { await setActive(id, true); done.push(id); }
      for (const c of fresh) { const r = await opsJson<{ row: { id: string } }>("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind, label: c, sort_order: ++order }) }); done.push(r.row.id); }
      setLabel("");
    } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
    onChanged();
    if (done.length) toast.undo(t(`เพิ่มแล้ว ${done.length} ตัว`, `Added ${done.length}`) + (skip.length ? t(` · มีอยู่แล้ว ${skip.join(" ")}`, ` · already there ${skip.join(" ")}`) : ""), async () => {
      try { for (const id of done) await setActive(id, false); } catch (e) { toast.error((e as Error).message); }
      onChanged();
    });
  };
  const add = async () => {
    const v = label.trim();
    if (!v) return;
    if (single) { await addMany(v); return; }
    try { await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind, label: v, sort_order: rows.length + 1 }) }); setLabel(""); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const patch = async (o: OptionRow, p: Partial<OptionRow>) => {
    try { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: p }) }); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const rename = async (o: OptionRow) => {
    const v = window.prompt(t("แก้ไข", "Edit"), o.label);
    if (v && v.trim() && v.trim() !== o.label) await patch(o, { label: v.trim() });
  };
  const move = async (i: number, d: -1 | 1) => {
    const a = rows[i], b = rows[i + d];
    if (!a || !b) return;
    const sa = a.sort_order, sb = b.sort_order === sa ? sa + d : b.sort_order;
    await patch(a, { sort_order: sb });
    await patch(b, { sort_order: sa });
  };
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{title}</div>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map((o, i) => (
          <li key={o.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
            <span className={`flex-1 ${single ? "text-lg" : ""} ${o.is_active ? "" : "text-slate-400 line-through"}`} style={fontPreview ? { fontFamily: `"${o.label}", serif` } : undefined}>{o.label}</span>
            <button title={t("เลื่อนขึ้น", "Move up")} onClick={() => move(i, -1)} className="text-slate-400 hover:text-slate-700"><Icon name="chevron-up" className="h-4 w-4" /></button>
            <button title={t("เลื่อนลง", "Move down")} onClick={() => move(i, 1)} className="text-slate-400 hover:text-slate-700"><Icon name="chevron-down" className="h-4 w-4" /></button>
            <button title={t("แก้ไข", "Edit")} onClick={() => rename(o)} className="text-slate-400 hover:text-slate-700"><Icon name="edit" className="h-4 w-4" /></button>
            <button onClick={() => patch(o, { is_active: !o.is_active })} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
          </li>
        ))}
        <li className="flex gap-2 px-3 py-1.5">
          <input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={placeholder} className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm" />
          <button onClick={add} disabled={busy} className="rounded-md bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50">{t("เพิ่ม", "Add")}</button>
        </li>
      </ul>
    </div>
  );
}

/** ตารางรหัสท้าย SKU → ความหมาย (เพิ่ม · เปลี่ยนความหมาย · ซ่อน/เปิด) */
function SkuCodeList({ kind, title, choices, options, onChanged }: {
  kind: "engrave_sku_type" | "engrave_sku_pos"; title: string; choices: readonly string[]; options: OptionRow[]; onChanged: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [code, setCode] = useState("");
  const [val, setVal] = useState<string>(choices[0]);
  const rows = options.filter((o) => o.kind === kind);
  const isType = kind === "engrave_sku_type";
  const choiceText = (c: string) => (isType ? typeLabel(c) : posLabel(c));
  const add = async () => {
    const c = code.trim().toUpperCase();
    if (!(isType ? /^[A-Z]$/ : /^\d{1,2}$/).test(c)) { toast.error(isType ? t("รหัสต้องเป็นตัวอักษรอังกฤษ 1 ตัว", "The code must be 1 English letter") : t("รหัสต้องเป็นตัวเลข", "The code must be a number")); return; }
    try { await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind, label: c, value: val, sort_order: rows.length + 1 }) }); setCode(""); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const patch = async (o: OptionRow, p: Partial<OptionRow>) => {
    try { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: p }) }); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{title}</div>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {rows.map((o) => (
          <li key={o.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
            <span className={`w-8 font-mono font-semibold ${o.is_active ? "" : "text-slate-400 line-through"}`}>{o.label}</span>
            <span className="text-slate-400">=</span>
            <select value={o.value ?? ""} onChange={(e) => patch(o, { value: e.target.value })} className="flex-1 rounded-md border border-slate-200 px-2 py-0.5 text-sm">
              {!choices.includes(o.value ?? "") && <option value={o.value ?? ""}>{o.value || "-"}</option>}
              {choices.map((c) => <option key={c} value={c}>{choiceText(c)}</option>)}
            </select>
            <button onClick={() => patch(o, { is_active: !o.is_active })} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
          </li>
        ))}
        <li className="flex gap-2 px-3 py-1.5">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder={isType ? t("รหัส เช่น S", "Code, e.g. S") : t("รหัส เช่น 3", "Code, e.g. 3")} className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm" />
          <select value={val} onChange={(e) => setVal(e.target.value)} className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm">
            {choices.map((c) => <option key={c} value={c}>{choiceText(c)}</option>)}
          </select>
          <button onClick={add} className="rounded-md bg-sky-600 px-3 text-xs font-medium text-white hover:bg-sky-700">{t("เพิ่ม", "Add")}</button>
        </li>
      </ul>
    </div>
  );
}

/** แคปแชท: วางค่าที่อ่านได้ทับค่าเดิม — คำสั่งรวมกัน (ไม่ทิ้งของเดิม) · ช่องที่อ่านได้ทับ · โน้ตแชทต่อท้าย */
type OverlayBase = { order_no: string; platform: string; customer_name: string; commands: string[]; engrave: boolean; engrave_text: string; command_details: Record<string, CommandDetail>; via_chat: boolean; chat_note: string | null };
function applyOverlay<T extends OverlayBase>(base: T, o: InsPrefill): T {
  const cmds = [...new Set([...base.commands, ...(o.commands ?? [])])];
  const det: Record<string, CommandDetail> = { ...base.command_details };
  for (const [k, v] of Object.entries(o.command_details ?? {})) det[k] = { ...(det[k] ?? {}), ...v };
  const note = (o.chat_note ?? "").trim();
  const prev = base.chat_note ?? "";
  return {
    ...base,
    order_no: base.order_no || o.order_no || "",
    platform: base.platform || o.platform || "",
    customer_name: base.customer_name || o.customer_name || "",
    commands: cmds,
    command_details: det,
    engrave: base.engrave || !!o.engrave,
    engrave_text: o.engrave && o.engrave_text ? o.engrave_text : base.engrave_text,
    via_chat: true,
    chat_note: !note ? prev : !prev ? note : prev.includes(note) ? prev : (prev + " · " + note).slice(0, 300),
  };
}
