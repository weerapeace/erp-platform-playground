"use client";

// ============================================================
// การ์ดงาน (ของกลาง) — ใช้ร่วมกัน: บอร์ดการ์ด · มุมมอง WIP · "งานของฉัน" ในภาพรวม · กระดานลากวาง
// เลือกโชว์ข้อมูลผ่าน KanbanTheme (รูปปก/แบรนด์/ผู้รับผิดชอบ/กำหนดส่ง/ความสำคัญ/ความคืบหน้า/เลขที่งาน/ประเภท/สินค้า)
// + CardExtra (ป้ายสถานะ/นับวันกำหนดส่ง/แถบสีซ้าย/ป้ายเล็ก) — ห้ามเขียนการ์ดงานใหม่เองในหน้า
// ============================================================

import type { ReactNode } from "react";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { HoverPreview } from "@/components/hover-image";
import { TaskHoverWrap, DEFAULT_HOVER_FIELDS } from "./task-hover-card";
import { AssigneeStack } from "./assignee-avatar";
import { TaskTypeChip } from "./task-type-chip";
import { statusMeta, isTerminal } from "./use-statuses";
import { taskProgress } from "./task-progress";
import { checklistProgress } from "@/lib/record-tasks";
import { Icon } from "@/components/icon";
import { PRIORITY_META, priorityLabel, isOverdue, type CreativeTask, type CreativePriority } from "./data";
import type { KanbanTheme, CardLook } from "./overview-customizer";
import { BrandStrip } from "@/components/brand-strip";
import { autoReviewBadge } from "@/lib/task-auto-review";
import { waitingListing, WAIT_LISTING_LABEL } from "@/lib/task-review-flow";

/** ค่าตั้งต้นของการ์ด (เปิดเฉพาะที่ระบุ) — ใช้กับการ์ดนอกบอร์ด เช่น "งานของฉัน" / กระดานลากวาง */
export function taskCardCfg(p: Partial<KanbanTheme>): KanbanTheme {
  return { view: "kanban", groupBy: "status", cover: false, brand: false, assignee: false, due: false, priority: false, progress: false, brandBorder: false,
    sku: false, taskNo: false, taskType: false, compact: false, ...p };
}

// รูปการ์ด: Parent SKU มาก่อน (ตามกฎเดียวกับ drawer) → รูปที่อัปเอง → รูป SKU
export function coverKey(task: CreativeTask): string | null {
  return (task.parent_sku_image_key as string) || (task.cover_image_r2_key as string) || (task.sku_image_key as string) || null;
}

// กำหนดส่งเทียบวันนี้ เป็นจำนวนวัน (ลบ = เกินมาแล้ว) · ใช้วันที่ตามเวลาเครื่อง + Date.UTC กันเพี้ยน timezone
export function dueDiffDays(due: string): number {
  const [y, m, d] = due.slice(0, 10).split("-").map(Number);
  const now = new Date();
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

// ตัวเลือกเสริมของการ์ด (มุมมอง WIP ใช้) — ป้ายสถานะ / กำหนดส่งแบบนับวัน / ความสูงรูปปก / ความกว้างรูปที่โหลด
// placeholder = ไม่มีรูป → กล่องไอคอนแทน (การ์ดหน้าตาเท่ากัน) · fill = การ์ดยืดเต็มช่องกริด (สูงเท่ากันทุกใบ)
// accentLeft = แถบสีซ้าย (เช่น งานที่มีแค่ฉัน) · badge = ป้ายเล็กหน้าป้ายความสำคัญ (เช่น ⭐)
export type CardExtra = { statusPill?: boolean; relDue?: boolean; coverCls?: string; imgW?: number; placeholder?: boolean; fill?: boolean; accentLeft?: string; badge?: ReactNode;
  /** lead = ของที่วางซ้ายการ์ดแทนรูป เมื่องานไม่มีรูป (เช่น ไอคอนประเภทงานในช่องงานอื่นๆ)
   *  rowFields = เลือกสิ่งที่โชว์ในแถวรายการ (ไม่ส่ง = โชว์ครบแบบเดิม) */
  lead?: ReactNode; rowFields?: { brand?: boolean; status?: boolean; assignee?: boolean; due?: boolean } };

// ขนาดการ์ด (ย่อ/ขยายทั้งใบ — ตัวอักษร รูป ระยะใน) ต่อคน
const CARD_SCALE: Record<string, number> = { sm: 0.85, md: 1, lg: 1.15 };

// รูปปกปรับได้ต่อคน (KanbanTheme): ขนาด · ครอปเต็มกรอบ/เห็นทั้งรูป · อยู่บน/ข้างซ้าย
const COVER_TOP_H: Record<string, string> = { sm: "h-16", md: "h-28", lg: "h-44", square: "aspect-square" };
const COVER_SIDE_BOX: Record<string, string> = { auto: "w-16 h-16", sm: "w-12 h-12", md: "w-16 h-16", lg: "w-24 h-24", square: "w-20 h-20" };
// ระยะห่างระหว่างการ์ด (px) — ใช้ทั้งบอร์ดการ์ดและ WIP
const CARD_GAP_PX: Record<string, number> = { tight: 4, normal: 8, loose: 14, xloose: 22 };
export const cardGapPx = (cfg: KanbanTheme) => CARD_GAP_PX[cfg.cardGap ?? "normal"] ?? 8;

// หน้าตาการ์ดสำเร็จรูป (cfg.cardLook) — แปลงเป็นตัวเลือกเดิมของการ์ด · std = ใช้ที่ผู้ใช้ติ๊กเอง · list วาดแยก (ListRow)
// gallery = รูปใหญ่ 4:3 + ชื่อ + คน + วันส่ง · text = ไม่มีรูป เหลือชื่อ + คน + วันส่ง
function applyLook(cfg: KanbanTheme, extra: CardExtra | undefined, look: CardLook): { cfg: KanbanTheme; extra: CardExtra | undefined } {
  const lean = { priority: false, taskType: false, taskNo: false, brand: false, progress: false, sku: false, assignee: true, due: true, compact: true };
  // ป้ายประเภท/สถานะ/แถบคืบหน้า บนการ์ดสำเร็จรูป — เปิดเป็นค่าเริ่ม ปิดได้ใน ⚙️ (lookType/lookStatus/lookProgress · เจ้าของเลือก 2026-11-22)
  const keep = { taskType: cfg.lookType !== false, progress: cfg.lookProgress !== false };
  const pill = cfg.lookStatus !== false && (extra?.statusPill ?? cfg.groupBy !== "status");   // คอลัมน์ตามสถานะอยู่แล้ว = ไม่ต้องซ้ำ
  if (look === "gallery") return { cfg: { ...cfg, ...lean, ...keep, cover: true, coverPos: "top", coverSize: "auto" }, extra: { ...extra, statusPill: pill, placeholder: false, coverCls: "aspect-[4/3]", imgW: Math.max(extra?.imgW ?? 320, 480) } };
  if (look === "text") return { cfg: { ...cfg, ...lean, ...keep, cover: false }, extra: { ...extra, statusPill: pill, placeholder: false } };
  return { cfg, extra };
}

// กำหนดส่งบนการ์ด — relDue = นับวัน (เกิน X วัน / ส่งวันนี้ / อีก X วัน) · ไม่งั้นโชว์วันที่
function DueText({ task, rel }: { task: CreativeTask; rel?: boolean }) {
  const t = useT();
  if (!task.due_date) return null;
  if (rel) {
    const d = dueDiffDays(task.due_date);
    return <span title={task.due_date} className={`text-[11px] whitespace-nowrap ${d < 0 ? "text-red-600 font-semibold" : d === 0 ? "text-amber-600 font-semibold" : "text-slate-400"}`}>
      {d < 0 ? t(`⚠ เกิน ${-d} วัน`, `⚠ ${-d}d late`) : d === 0 ? t("ส่งวันนี้", "Due today") : t(`อีก ${d} วัน`, `in ${d}d`)}</span>;
  }
  const overdue = isOverdue(task);
  return <span className={`text-[11px] ${overdue ? "text-red-600 font-semibold" : "text-slate-400"}`}>{overdue && "⚠ "}{task.due_date.slice(5)}</span>;
}

// หน้าตา "แถวรายการ" — 1 บรรทัดต่องาน: รูปเล็ก | ชื่อ + แบรนด์ · สถานะ | คน + วันส่ง (เห็นงานได้มากสุดในจอเดียว)
const LIST_IMG: Record<string, string> = { sm: "h-8 w-8", md: "h-10 w-10", lg: "h-14 w-14" };
const LIST_TITLE: Record<string, string> = { sm: "text-xs", md: "text-sm", lg: "text-base" };
function ListRow({ task, cfg, dragging, extra }: { task: CreativeTask; cfg: KanbanTheme; dragging?: boolean; extra?: CardExtra }) {
  const sz = cfg.cardScale ?? "md";
  const cover = cfg.cover !== false && !isTerminal(task.status) ? coverKey(task) : null;
  const m = statusMeta(task.status);
  const fill = !!extra?.fill;
  const hoverOn = cfg.hoverCard !== false;
  const img = cover ? r2ImageUrl(cover, 160) : null;
  const imgEl = img && (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={img} alt="" loading="lazy" decoding="async" className={`${LIST_IMG[sz] ?? LIST_IMG.md} shrink-0 rounded-md border border-slate-200 object-cover bg-slate-50`} />
  );
  return (
    <TaskHoverWrap task={task} enabled={hoverOn} fields={cfg.hoverFields ?? DEFAULT_HOVER_FIELDS} off={dragging} className={fill ? "h-full" : undefined}>
    <div className={`bg-white rounded-lg border border-slate-200 shadow-sm flex items-center gap-2.5 px-2.5 py-2 ${fill ? "h-full" : ""} ${dragging ? "shadow-xl ring-2 ring-violet-300 rotate-1" : "hover:border-violet-300 hover:shadow"}`}
      style={extra?.accentLeft ? { borderLeftWidth: 3, borderLeftColor: extra.accentLeft } : undefined}>
      {imgEl ? (hoverOn ? imgEl : <HoverPreview url={r2ImageUrl(cover)} previewW={520}>{imgEl}</HoverPreview>) : extra?.lead}
      <div className="flex-1 min-w-0">
        <p className={`${LIST_TITLE[sz] ?? LIST_TITLE.md} font-medium text-slate-800 truncate`} title={task.title}>{extra?.badge}{task.title}</p>
        {(() => { const rf = extra?.rowFields; const showB = rf ? !!rf.brand : true, showS = rf ? !!rf.status : true; return (showB && task.brand_label) || showS ? (
        <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
          {showB && task.brand_label && <><span className="h-2 w-2 rounded-full shrink-0" style={{ background: task.brand_color || "#cbd5e1" }} />{task.brand_label}{showS && <span className="text-slate-300">·</span>}</>}
          {showS && <><span className={`h-1.5 w-1.5 rounded-full shrink-0 ${m.dot}`} />{m.label}</>}
        </p>) : null; })()}
      </div>
      <div className="shrink-0 flex flex-col items-end gap-0.5">
        {(!extra?.rowFields || extra.rowFields.assignee) && <AssigneeStack list={task.assignees} size={18} />}
        {(!extra?.rowFields || extra.rowFields.due) && <DueText task={task} rel={extra?.relDue} />}
      </div>
    </div>
    </TaskHoverWrap>
  );
}

// ───────── การ์ด ─────────
export function TaskCard({ task, cfg: rawCfg, dragging, extra: rawExtra }: { task: CreativeTask; cfg: KanbanTheme; dragging?: boolean; extra?: CardExtra }) {
  const t = useT();   // subscribe ภาษา
  const look = rawCfg.cardLook ?? "std";
  if (look === "list") return <ListRow task={task} cfg={rawCfg} dragging={dragging} extra={rawExtra} />;
  const { cfg, extra } = applyLook(rawCfg, rawExtra, look);
  const pr = PRIORITY_META[task.priority as CreativePriority];
  const compact = cfg.compact === true;
  // คอลัมน์ที่จบแล้ว (เสร็จ/ยกเลิก) ไม่โชว์รูปปก — เหลือแค่ตัวอักษร+ผู้รับผิดชอบ
  const showImages = cfg.cover && !isTerminal(task.status);
  const cover = showImages ? coverKey(task) : null;
  const size = cfg.coverSize ?? "auto";
  const coverUrl = cover ? r2ImageUrl(cover, size === "lg" || size === "square" ? Math.max(extra?.imgW ?? 320, 480) : extra?.imgW ?? 320) : null;
  const fitCls = cfg.coverFit === "contain" ? "object-contain bg-white" : "object-cover bg-slate-50";   // contain = เห็นทั้งรูป ไม่ครอป
  const topH = COVER_TOP_H[size] ?? extra?.coverCls ?? (compact ? "h-12" : "h-20");
  const sideBox = COVER_SIDE_BOX[size] ?? COVER_SIDE_BOX.auto;
  // งานเรียงพิมพ์ไม่ผูกสินค้า → ไม่มีรูปปก แต่มี "รูป Artwork ที่จะพิมพ์" → โชว์เป็นแถวรูปเล็กแทน
  const artKeys = showImages && !coverUrl ? (task.arrange_image_keys ?? []) : [];
  const artMax = compact ? 4 : 6;
  const artShown = artKeys.slice(0, artMax);
  const showPh = !!extra?.placeholder && showImages && !coverUrl && artShown.length === 0;   // ไม่มีรูปเลย → ไอคอนแทน
  const lead = !coverUrl && artShown.length === 0 ? extra?.lead : null;   // ไม่มีรูป → ของที่ส่งมาวางซ้ายแทน
  const side = (cfg.coverPos === "side" && (!!coverUrl || showPh)) || !!lead;   // รูปเล็กข้างซ้าย (ข้อความอยู่ขวา)
  const fill = !!extra?.fill;
  const scale = CARD_SCALE[cfg.cardScale ?? "md"] ?? 1;
  // แถบสีแบรนด์ซ้ายการ์ด (ถ้าเปิด) — ของกลาง components/brand-strip ตัวเดียวกับ Design Dashboard · แบรนด์ไม่มีสี = ไม่วาด
  const brandBorder = !!cfg.brandBorder;
  const showSku = cfg.sku !== false, showTaskNo = cfg.taskNo !== false;
  const phIcon = <span className="text-2xl opacity-40 grayscale" aria-hidden>🖼️</span>;
  // 🪟 ชี้ที่การ์ด = รูปใหญ่ + รายละเอียด (ตั้งค่าต่อคน) · เปิดอยู่ = ไม่เด้งพรีวิวรูปเดี่ยวซ้ำ
  const hoverOn = cfg.hoverCard !== false;
  const preview = (url: string | null | undefined, w: number, node: ReactNode) => (hoverOn ? node : <HoverPreview url={url} previewW={w}>{node}</HoverPreview>);
  return (
    <TaskHoverWrap task={task} enabled={hoverOn} fields={cfg.hoverFields ?? DEFAULT_HOVER_FIELDS} off={dragging} className={fill ? "h-full" : undefined}>
    <div className={`relative bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm ${fill ? "h-full flex flex-col" : ""} ${dragging ? "shadow-xl ring-2 ring-violet-300 rotate-1" : "hover:border-violet-300 hover:shadow"}`}
      style={{ ...(extra?.accentLeft ? { borderLeftWidth: 3, borderLeftColor: extra.accentLeft } : {}), ...(scale !== 1 ? { zoom: scale } : {}) }}>
      {brandBorder && <BrandStrip color={task.brand_color} fallback={null} title={task.brand_label ?? undefined} />}
      {coverUrl && !side && preview(r2ImageUrl(cover), 640,
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverUrl} alt="" loading="lazy" decoding="async" className={`${topH} w-full shrink-0 ${fitCls} border-b border-slate-100`} />
      )}
      {showPh && !side && (
        <div className={`${topH} w-full shrink-0 flex items-center justify-center bg-slate-50 border-b border-slate-100`} title={t("ยังไม่มีรูป", "No image yet")}>{phIcon}</div>
      )}
      {/* งานเรียงพิมพ์ — แถวรูป Artwork ที่จะพิมพ์ (เล็ก หลายตัว · ชี้เมาส์ดูใหญ่) */}
      {artShown.length > 0 && (
        <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-1.5 py-1.5">
          {artShown.map((k) => (
            <span key={k}>{preview(r2ImageUrl(k), 520,
              // eslint-disable-next-line @next/next/no-img-element
              <img src={r2ImageUrl(k, 160) ?? undefined} alt="" loading="lazy" decoding="async"
                className={`${compact ? "h-8 w-8" : "h-10 w-10"} rounded border border-slate-200 bg-white object-contain`} />
            )}</span>
          ))}
          {artKeys.length > artShown.length && (
            <span className="text-[10px] font-medium text-slate-400">+{artKeys.length - artShown.length}</span>
          )}
        </div>
      )}
      <div className={`${compact ? "p-2" : "p-2.5"} ${side ? "flex gap-2.5 items-start" : fill ? "flex flex-col" : ""} ${fill ? "flex-1" : ""}`}>
        {side && coverUrl && preview(r2ImageUrl(cover), 640,
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="" loading="lazy" decoding="async" className={`${sideBox} shrink-0 rounded-md border border-slate-200 ${fitCls}`} />
        )}
        {side && !coverUrl && lead && <div className="shrink-0">{lead}</div>}
        {side && !coverUrl && !lead && (
          <div className={`${sideBox} shrink-0 rounded-md border border-slate-200 bg-slate-50 flex items-center justify-center`} title={t("ยังไม่มีรูป", "No image yet")}>{phIcon}</div>
        )}
        <div className={`${side ? "flex-1 min-w-0" : ""} ${fill ? "flex flex-col flex-1 self-stretch" : ""}`}>
        {/* flex-wrap: การ์ดแคบ (3 คอลัมน์/รูปข้างซ้าย) เลขที่งานตกบรรทัดใหม่ ไม่ทับป้าย */}
        <div className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 ${compact ? "mb-1" : "mb-1.5"}`}>
          <div className="flex items-center gap-1 min-w-0">
            {extra?.badge}
            {cfg.priority && pr && <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${pr.cls}`}>{priorityLabel(task.priority as CreativePriority)}</span>}
            {cfg.taskType !== false && task.task_type && <TaskTypeChip code={task.task_type} />}
            {/* สถานะอยู่แถวเดียวกับป้ายประเภท (เจ้าของขอ 2026-11-22) */}
            {extra?.statusPill && (() => { const m = statusMeta(task.status); return (
              <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${m.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />{m.label}</span>
            ); })()}
            {/* ป้าย "ขาด N" = ความพร้อมสินค้ายังไม่ครบ (งานยังไม่ปิด) · ชี้การ์ดดูว่าขาดอะไร */}
            {cfg.progress && !isTerminal(task.status) && (() => { const p = taskProgress(task); return p.missing > 0 ? (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border border-rose-200 bg-rose-50 text-rose-700 whitespace-nowrap">{t(`ขาด ${p.missing}`, `${p.missing} missing`)}</span>
            ) : null; })()}
            {/* เช็กลิสต์ในรายละเอียดงาน "เสร็จ x/y" (เจ้าของเลือก 2026-11-30) */}
            {task.checklist && (() => { const c = checklistProgress(task.checklist); return c.total > 0 ? (
              <span title={t("เช็กลิสต์ในรายละเอียดงาน", "Checklist in task details")} className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap ${c.allDone ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:list-check" />{c.done}/{c.total}</span>
            ) : null; })()}
          </div>
          {showTaskNo && <span className="font-mono text-[10px] text-slate-400 shrink-0 ml-auto">{task.task_no}</span>}
        </div>
        <p className="text-sm font-medium text-slate-800 leading-snug line-clamp-2">{task.title}</p>
        {showSku && task.sku_code && <p className="text-[11px] text-slate-400 line-clamp-1 mt-1">📦 {task.sku_code}{task.sku_name ? ` · ${task.sku_name}` : ""}</p>}
        {cfg.brand && task.brand_label && (
          <div className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
            <span className="h-2 w-2 rounded-full" style={{ background: task.brand_color || "#cbd5e1" }} />{task.brand_label}
          </div>
        )}
        {/* ผู้รับผิดชอบ/กำหนดส่ง/ความคืบหน้า ชิดล่างเสมอ (การ์ดสูงเท่ากัน แถวล่างตรงกัน) */}
        <div className={fill ? "mt-auto" : undefined}>
        {(cfg.assignee || cfg.due) && (
          <div className="flex items-center justify-between gap-2 mt-2">
            {cfg.assignee ? <AssigneeStack list={task.assignees} size={20} /> : <span />}
            {cfg.due && <DueText task={task} rel={extra?.relDue} />}
          </div>
        )}
        {/* ป้ายกฎ 8/8 → รอตรวจ: พร้อมส่งตรวจ (ยังไม่ย้าย) / ความพร้อมตกหลังเข้ารอตรวจ (ไม่ย้ายกลับเอง) — lib/task-auto-review */}
        {/* 🏬 รอลงสินค้า x/y = รายละเอียดครบ แต่ลงร้านยังไม่ครบ (ยังอยู่กำลังทำ · แทนป้าย "พร้อมส่งตรวจ") — เจ้าของเลือก 2026-12-14 */}
        {(() => { const w = waitingListing(task); if (w) return <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800" title={t("รายละเอียดครบแล้ว — ลงร้านให้ครบก่อนส่งตรวจ", "Details done — finish listing before review")}><Icon value="i:building-store" />{t(WAIT_LISTING_LABEL.th, WAIT_LISTING_LABEL.en)} {w.done}/{w.total}</div>;
          const b = autoReviewBadge(task); return b === "ready"
          ? <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700" title={t("ความพร้อมสินค้าครบทุกข้อ — ระบบจะย้ายไปรอตรวจให้ (ถ้าเปิดกฎไว้)", "Fully ready — moves to review automatically (if the rule is on)")}><Icon value="i:check" />{t("พร้อมส่งตรวจ", "Ready for review")}</div>
          : b === "dropped"
          ? <div className="mt-2 inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[10px] font-medium text-rose-700" title={t("เข้ารอตรวจแล้วแต่ความพร้อมสินค้าไม่ครบแล้ว (เช่น รูปถูกลบ) — เปิดงานดูว่าขาดอะไร", "In review but readiness dropped — open the task to see what's missing")}><Icon value="i:alert-triangle" />{t("ความพร้อมตก", "Readiness dropped")}</div>
          : null; })()}
        {cfg.progress && (() => { const p = taskProgress(task); return (
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-1.5"
            title={p.source === "readiness" ? t(`ความพร้อมสินค้า ${p.done}/${p.total}`, `Product readiness ${p.done}/${p.total}`) : t(`ตามสถานะงาน ${p.pct}% (ยังไม่ได้เช็กความพร้อมสินค้า)`, `By task status ${p.pct}% (readiness not checked yet)`)}>
            <div className="h-1 flex-1 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full ${p.pct >= 100 ? "bg-emerald-500" : "bg-violet-400"}`} style={{ width: `${p.pct}%` }} /></div>
            <span className={`text-[10px] tabular-nums shrink-0 ${p.source === "readiness" && p.missing === 0 ? "text-emerald-600" : "text-slate-400"}`}>{p.source === "readiness" ? `${p.done}/${p.total}` : `${p.pct}%`}</span>
          </div>
        ); })()}
        </div>
        </div>
      </div>
    </div>
    </TaskHoverWrap>
  );
}
