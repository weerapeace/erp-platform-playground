"use client";

/**
 * 🪟 Design Dashboard: ชี้ที่การ์ดใบงาน = กล่องรูปใหญ่ + รายละเอียดงาน (เจ้าของ 2026-10-20: "อยากได้ที่หน้า design dashboard ด้วย" — แบบเดียวกับบอร์ดงาน)
 *   - กล่องลอย/ตำแหน่ง/ชิปตั้งค่า = ของกลาง components/hover-card
 *   - ตั้งค่าต่อคน (user_ui_prefs key design_dashboard_hover = { on, fields }) · ไม่เคยตั้ง = เปิด + DEFAULT_SHEET_HOVER_FIELDS
 *   - ปุ่มตั้งค่า "⚙️ ตั้งค่า Hover ▾" บนแถบเครื่องมือ (จอคอมเท่านั้น — ทัชไม่เด้งอยู่แล้ว)
 *     (เดิมชื่อ "🪟 ชี้ที่การ์ด" — เจ้าของหาไม่เจอ เพราะไม่รู้ว่าเป็นปุ่มตั้งค่า → ชื่อต้องมีคำว่า "ตั้งค่า" + "Hover")
 * ใช้ที่: การ์ดบอร์ด (renderBoardCard) + การ์ดรูปใหญ่ (renderGalleryCard) ใน components/design-dashboard
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import { apiFetch } from "@/lib/api";
import { withImageWidth } from "@/lib/r2-image";
import { QUOTE_STATUS } from "@/lib/design-sheets-meta";
import { withNewDefaults } from "@/lib/hover-fields";
import { taskTitleWithLinks } from "@/lib/record-tasks";
import { FloatingDropdown } from "@/components/floating-dropdown";
import { HoverCardWrap, HoverFieldsPicker, HoverRow, type HoverFieldDef } from "@/components/hover-card";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

export type SheetHoverField =
  | "image" | "name" | "code" | "status" | "waiting" | "brand" | "jobType" | "orderDate" | "deadline"
  | "steps" | "quoteStatus" | "quotePrice" | "comments" | "detail" | "note" | "updated";

/** รายการที่เลือกได้ (ลำดับ = ลำดับที่โชว์ในกล่อง) */
export const SHEET_HOVER_FIELDS: HoverFieldDef<SheetHoverField>[] = [
  { key: "image", th: "รูปใหญ่", en: "Large image" },
  { key: "name", th: "ชื่องาน", en: "Name" },
  { key: "code", th: "เลขที่ใบงาน", en: "Sheet no." },
  { key: "status", th: "สถานะ", en: "Status" },
  { key: "waiting", th: "⏳ รออะไรอยู่", en: "Waiting for" },
  { key: "brand", th: "แบรนด์", en: "Brand" },
  { key: "jobType", th: "งานลูกค้า / แบรนด์เรา", en: "Customer / own brand" },
  { key: "orderDate", th: "วันที่สั่ง", en: "Order date" },
  { key: "deadline", th: "กำหนดส่ง", en: "Deadline" },
  { key: "steps", th: "ตีราคา / มีราคา / มี SKU", en: "Costed / quoted / SKU" },
  { key: "quoteStatus", th: "สถานะตีราคา", en: "Quote status" },
  { key: "quotePrice", th: "ราคาที่เสนอ", en: "Offered price" },
  { key: "comments", th: "Comment ลูกค้า", en: "Customer comments" },
  { key: "detail", th: "รายละเอียดงาน", en: "Details" },
  { key: "note", th: "โน้ต", en: "Note" },
  { key: "updated", th: "แก้ล่าสุด", en: "Last updated" },
];
export const DEFAULT_SHEET_HOVER_FIELDS: SheetHoverField[] = ["image", "name", "code", "status", "waiting", "brand", "deadline", "steps", "quoteStatus", "quotePrice", "comments", "detail", "note"];

const PREF_KEY = "design_dashboard_hover";
type Pref = { on: boolean; fields: SheetHoverField[] | null };
/** หัวข้อรุ่นแรก (ก่อน 2026-10-20 16:19) — ค่าที่บันทึกตอนยังไม่มี seen ถือว่าเห็นแค่นี้ → หัวข้อใหม่ในค่าเริ่มต้น (เช่น ⏳ รออะไรอยู่) โผล่ให้เอง */
const FIRST_FIELDS: SheetHoverField[] = ["image", "name", "code", "status", "brand", "jobType", "orderDate", "deadline", "steps", "detail", "note", "updated"];

/** ค่าตั้ง "ชี้ที่การ์ด" ต่อคน (โหลด/บันทึก user_ui_prefs) */
export function useSheetHoverPref() {
  const [pref, setPref] = useState<Pref>({ on: true, fields: null });
  useEffect(() => {
    apiFetch(`/api/user-prefs?key=${PREF_KEY}`).then((r) => r.json())
      .then((j) => {
        const v = j?.value;
        if (!v || typeof v !== "object") return;
        const known = new Set(SHEET_HOVER_FIELDS.map((f) => f.key));
        const saved = Array.isArray(v.fields) ? (v.fields as unknown[]).map(String).filter((k): k is SheetHoverField => known.has(k as SheetHoverField)) : null;
        const seen = Array.isArray(v.seen) ? (v.seen as unknown[]).map(String) : FIRST_FIELDS;
        setPref({ on: v.on !== false, fields: saved ? withNewDefaults(saved, seen, DEFAULT_SHEET_HOVER_FIELDS) : null });
      })
      .catch(() => {});
  }, []);
  const save = (next: Pref) => {
    setPref(next);
    const value = { ...next, seen: SHEET_HOVER_FIELDS.map((f) => f.key) };   // หัวข้อที่มีตอนบันทึก (ไว้รู้ว่าหัวข้อไหนเพิ่มมาทีหลัง)
    void apiFetch("/api/user-prefs", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: PREF_KEY, value }) }).catch(() => {});
  };
  return {
    on: pref.on,
    fields: pref.fields ?? DEFAULT_SHEET_HOVER_FIELDS,
    custom: pref.fields,
    setOn: (on: boolean) => save({ ...pref, on }),
    setFields: (fields: SheetHoverField[] | null) => save({ ...pref, fields }),
  };
}
export type SheetHoverPref = ReturnType<typeof useSheetHoverPref>;

type Tone = "danger" | "warn" | "good" | "done" | "normal";
const TONE_CLS: Record<Tone, string> = {
  danger: "font-semibold text-rose-600", warn: "font-semibold text-amber-600", good: "text-emerald-600", done: "text-violet-600", normal: "text-slate-500",
};

/** "2026-10-20" → "20 ต.ค. 2569" (ไม่เลื่อนวันตามเวลาเครื่อง) */
function fmtDate(v: string | null): string | null {
  const m = v?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return v || null;
  return new Intl.DateTimeFormat(tr("th-TH", "en-US"), { dateStyle: "medium", timeZone: "UTC" }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
}
const fmtNum = (n: number) => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 2 }).format(n);
function fmtDateTime(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat(tr("th-TH", "en-US"), { dateStyle: "medium", timeStyle: "short" }).format(d);
}

/** ห่อการ์ดใบงาน — off = ไม่เด้ง (เช่น กำลังลาก/กำลังย้าย) */
export function SheetHoverWrap({ sheet, pref, status, deadline, own, off, className, children }: {
  sheet: DesignSheetListItem;
  pref: SheetHoverPref;
  status?: { label: string; color: string } | null;
  deadline: { label: string; tone: Tone };
  own: boolean;
  off?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  const has = (k: SheetHoverField) => pref.fields.includes(k);
  const img = has("image") ? withImageWidth(sheet.cover_url, 640) : null;
  return (
    <HoverCardWrap enabled={pref.on && pref.fields.length > 0} off={off} className={className} image={img}
      hint={t("เลือกสิ่งที่โชว์: ปุ่ม ⚙️ ตั้งค่า Hover บนแถบเครื่องมือ", "Choose what to show: ⚙️ Hover settings button on the toolbar")}
      details={() => {
        const anyStep = sheet.has_cost || sheet.has_quote || sheet.parent_count > 0;
        const detail = (sheet.detail_excerpt ?? "").trim();
        const note = (sheet.note ?? "").trim();
        const waiting = sheet.waiting_items?.open ?? [];   // ⏳ ข้อที่ยังไม่เสร็จของเช็กลิสต์
        const quote = sheet.quote_latest ?? null;
        const priced = (quote?.cells ?? []).filter((c): c is typeof c & { price: number } => c.price != null);
        const comments = sheet.comments_latest ?? [];
        return (
          <>
            {(has("status") || has("code")) && (
              <div className="flex flex-wrap items-center gap-1">
                {has("status") && status && (
                  <span className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-medium" style={{ color: status.color, backgroundColor: `${status.color}1a` }}>
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: status.color }} />{status.label}
                  </span>
                )}
                {has("code") && <span className="ml-auto font-mono text-[10.5px] text-slate-400">{sheet.code}</span>}
              </div>
            )}
            {has("name") && <p className="text-[15px] font-semibold leading-snug text-slate-900">{sheet.name}</p>}
            {has("waiting") && waiting.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[12.5px] leading-snug text-amber-800">
                <span className="font-semibold">⏳ {t("รออยู่", "Waiting")}</span>
                {/* ช่องติ๊กหน้าตาเดียวกับบนการ์ด (กล่อง Hover กดไม่ได้ — ติ๊กที่การ์ด) */}
                <ul className="mt-0.5 space-y-0.5">{waiting.slice(0, 6).map((w, i) => {
                  const who = sheet.waiting_items?.who?.[i];
                  return (
                    <li key={i} className="flex items-start gap-1.5">
                      <span aria-hidden className="mt-0.5 h-4 w-4 shrink-0 rounded border border-slate-300 bg-white" />
                      <span className="min-w-0 flex-1">{taskTitleWithLinks(w, sheet.waiting_items?.links?.[i] ?? [])}{who && <span className="text-amber-600"> — {who}</span>}
                        {sheet.waiting_items?.due?.[i] && <span className="ml-1 whitespace-nowrap text-[10px] text-slate-500">📅 {+sheet.waiting_items.due[i]!.slice(8, 10)}/{+sheet.waiting_items.due[i]!.slice(5, 7)}</span>}
                        {sheet.waiting_items?.desc?.[i] && <span className="block whitespace-pre-wrap text-[11px] text-slate-500">{sheet.waiting_items.desc[i]}</span>}</span>
                    </li>
                  );
                })}</ul>
                {waiting.length > 6 && <div className="text-[11px] text-amber-600">+{waiting.length - 6} {t("ข้อ", "more")}</div>}
              </div>
            )}
            {has("brand") && (
              <HoverRow label={t("แบรนด์", "Brand")}>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: sheet.brand_color || "#cbd5e1" }} />{sheet.brand_name ?? t("ไม่ระบุแบรนด์", "No brand")}</span>
              </HoverRow>
            )}
            {has("jobType") && <HoverRow label={t("ประเภท", "Type")}>{own ? t("งานแบรนด์เรา", "Our brand job") : t("งานลูกค้า", "Customer job")}</HoverRow>}
            {has("orderDate") && sheet.order_date && <HoverRow label={t("วันที่สั่ง", "Order date")}>{fmtDate(sheet.order_date)}</HoverRow>}
            {has("deadline") && (
              <HoverRow label={t("กำหนดส่ง", "Deadline")}>
                {sheet.deadline && <span className="mr-1.5">{fmtDate(sheet.deadline)}</span>}
                <span className={TONE_CLS[deadline.tone]}>{deadline.tone === "danger" ? "⚠ " : ""}{deadline.label}</span>
              </HoverRow>
            )}
            {has("steps") && (
              <HoverRow label={t("ความคืบหน้า", "Progress")}>
                {anyStep ? (
                  <span className="flex flex-wrap gap-1 text-[11px]">
                    {sheet.has_cost && <span className="rounded bg-violet-50 px-1.5 py-0.5 text-violet-600">{t("ตีราคาแล้ว", "Costed")}</span>}
                    {sheet.has_quote && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-600">{t("มีราคาแล้ว", "Quoted")}</span>}
                    {sheet.parent_count > 0 && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-600">{t("มี SKU", "Has SKU")} ({sheet.parent_count})</span>}
                  </span>
                ) : <span className="text-slate-400">{t("ยังไม่ตีราคา / ยังไม่มี SKU", "Not costed / no SKU yet")}</span>}
              </HoverRow>
            )}
            {has("quoteStatus") && (
              <HoverRow label={t("สถานะตีราคา", "Quote status")}>
                {quote ? (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <span>{t("เสนอครั้งที่", "Quote #")} {quote.no}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${quote.status === "mixed" ? "bg-amber-50 text-amber-700" : (QUOTE_STATUS[quote.status] ?? QUOTE_STATUS.pending).cls}`}>
                      {quote.status === "mixed" ? t("◐ ผลต่างกันในครั้งนี้", "◐ Mixed results this round") : (QUOTE_STATUS[quote.status] ?? QUOTE_STATUS.pending).label}
                    </span>
                    {quote.date && <span className="text-[11px] text-slate-400">{fmtDate(quote.date)}</span>}
                  </span>
                ) : sheet.has_cost ? <span className="text-violet-600">{t("ตีราคาแล้ว · ยังไม่เสนอราคา", "Costed · not quoted yet")}</span>
                  : <span className="text-slate-400">{t("ยังไม่ตีราคา", "Not costed yet")}</span>}
              </HoverRow>
            )}
            {has("quotePrice") && priced.length > 0 && (
              <HoverRow label={t("ราคาที่เสนอ", "Offered price")}>
                <span className="block space-y-0.5">
                  {priced.slice(0, 6).map((c, i) => {
                    const what = [c.size, c.qty != null ? `${fmtNum(c.qty)} ${t("ชิ้น", "pcs")}` : null, c.label].filter(Boolean).join(" · ");
                    return (
                      <span key={i} className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-[11.5px] text-slate-500">{what || (priced.length > 1 ? `${t("ราคา", "Price")} ${i + 1}` : "")}</span>
                        <span className="shrink-0 font-semibold text-slate-800">฿{fmtNum(c.price)}</span>
                      </span>
                    );
                  })}
                  {priced.length > 6 && <span className="block text-[11px] text-slate-400">+ {t(`อีก ${priced.length - 6} ราคา (ดูในแท็บเสนอราคา)`, `${priced.length - 6} more prices (see the Quotes tab)`)}</span>}
                </span>
              </HoverRow>
            )}
            {has("updated") && sheet.updated_at && <HoverRow label={t("แก้ล่าสุด", "Last updated")}>{fmtDateTime(sheet.updated_at)}</HoverRow>}
            {has("comments") && comments.length > 0 && (
              <div className="space-y-1 rounded-md bg-sky-50 px-2 py-1.5">
                <div className="text-[11px] font-semibold text-sky-700">💬 {t("Comment ลูกค้า (ล่าสุด)", "Customer comments (latest)")}</div>
                {comments.slice(0, 2).map((c, i) => (
                  <p key={i} className="line-clamp-3 whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700">
                    {c.date && <span className="mr-1 text-[11px] text-sky-600">{fmtDate(c.date)}</span>}{c.body}
                  </p>
                ))}
              </div>
            )}
            {has("note") && note &&<p className="whitespace-pre-wrap rounded-md bg-amber-50 px-2 py-1 text-[12px] leading-relaxed text-amber-800 line-clamp-4">📝 {note}</p>}
            {has("detail") && detail && (
              <p className="line-clamp-6 whitespace-pre-wrap border-t border-slate-100 pt-1.5 text-[12px] leading-relaxed text-slate-600">{detail}</p>
            )}
          </>
        );
      }}>
      {children}
    </HoverCardWrap>
  );
}

/** แผงตั้งค่า Hover อย่างเดียว (ไม่มีปุ่ม) — ใส่ในเมนูย่อย "ตั้งค่า" ของแถบเครื่องมือ (components/menu-bar) */
export function SheetHoverSettingsPanel({ pref }: { pref: SheetHoverPref }) {
  return (
    <div className="p-0.5">
      <HoverFieldsPicker on={pref.on} onToggle={pref.setOn} fields={SHEET_HOVER_FIELDS}
        value={pref.custom} defaults={DEFAULT_SHEET_HOVER_FIELDS} onChange={pref.setFields} />
    </div>
  );
}

/** ปุ่ม "⚙️ ตั้งค่า Hover ▾" + ป๊อปตั้งค่า (เปิด/ปิด + เลือกสิ่งที่โชว์) */
export function SheetHoverSettingsButton({ pref }: { pref: SheetHoverPref }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  return (
    <div className="relative" ref={anchorRef}>
      <button type="button" onClick={() => setOpen((o) => !o)} data-sheet-hover-settings-btn
        title={t("ตั้งค่า Hover: ชี้ที่การ์ดแล้วโชว์รูปใหญ่ + รายละเอียดงาน — เลือกได้ว่าจะโชว์อะไร (จำค่าของคุณ)", "Hover settings: point at a card to see a large image + job details — choose what to show (remembered for you)")}
        className={`h-9 rounded-md border px-3 text-xs font-medium transition ${pref.on ? "border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
        ⚙️ {t("ตั้งค่า Hover", "Hover settings")}{pref.on ? "" : t(" (ปิดอยู่)", " (off)")} ▾
      </button>
      <FloatingDropdown anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} minWidth={300} maxWidth={360}>
        <div className="rounded-lg border border-slate-200 bg-white p-1.5 shadow-2xl">
          <HoverFieldsPicker on={pref.on} onToggle={pref.setOn} fields={SHEET_HOVER_FIELDS}
            value={pref.custom} defaults={DEFAULT_SHEET_HOVER_FIELDS} onChange={pref.setFields} />
        </div>
      </FloatingDropdown>
    </div>
  );
}
