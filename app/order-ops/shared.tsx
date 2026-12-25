"use client";

// ============================================================
// งานหลังขาย — ชิ้นส่วนที่ 2 หน้าใช้ร่วมกัน (/order-ops/instructions · /order-ops/after-sales)
// แถบโหมดทดลอง · ช่องเลขออเดอร์ (ดึงจากศูนย์ออเดอร์) · ป้ายสถานะ · ประวัติ · จัดการตัวเลือก
// API เดียว: /api/order-ops · กติกา: lib/order-ops
// 2 ภาษา (2026-12-12): ข้อความหน้าจอ t()/tr() · ชื่อตัวเลือกที่ตั้งเอง = order_ops_options.label_en (ว่าง = ไทย) ผ่าน optText/labelText
// ============================================================

import { useCallback, useEffect, useRef, useState } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { toneClass } from "@/lib/tone";
import { apiFetch } from "@/lib/api";
import { ERPModal } from "@/components/modal";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import Link from "next/link";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon, useIconSettings } from "@/components/icon";
import nextDynamic from "next/dynamic";
import { guessCommandIcon } from "@/lib/order-ops-stage";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { PlatformOrderPicker } from "@/components/platform-order-picker";
import { r2ImageUrl } from "@/lib/r2-image";
import { COMMAND_BOX_LABEL, commandBoxOf, engraveAskInfo, engraveAskMessage, engraveCharCount, engraveTextError, guessCommandBox, insertEngraveChar, isCommandBox, type CommandBox } from "@/lib/order-ops";
import { CopyButton } from "@/components/copy-button";

export type Tone = "neutral" | "accent" | "warning" | "success" | "danger";

// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย · accent = info)
const TONE_CLASS: Record<Tone, string> = {
  neutral: toneClass("neutral"),
  accent: toneClass("info"),
  warning: toneClass("warning"),
  success: toneClass("success"),
  danger: toneClass("danger"),
};

export function Pill({ tone = "neutral", children, title }: { tone?: Tone; children: React.ReactNode; title?: string }) {
  return <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE_CLASS[tone]}`}>{children}</span>;
}

export function TrialPill() {
  const t = useT();
  return <Pill tone="warning" title={t("ข้อมูลทดลอง — กดล้างทีเดียวได้", "Trial data — can be cleared in one go")}>{t("ทดลอง", "Trial")}</Pill>;
}

export async function opsJson<T = Record<string, unknown>>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = (await res.json().catch(() => ({}))) as T & { error?: string; error_en?: string };
  if (!res.ok) { const e = new Error((j.error && tr(j.error, j.error_en || j.error)) || tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "That didn't work. Try again.")) as Error & { status?: number; data?: unknown }; e.status = res.status; e.data = j; throw e; }
  return j;
}

/** แถบเหลืองโหมดทดลอง + ใส่ข้อมูลตัวอย่าง + ล้างข้อมูลทดลอง (ย้อนได้) */
export function TrialBanner({ trialCount, trialMode = true, onChanged }: { trialCount: number; /** สวิตช์โหมดทดลอง (หน้าตั้งค่า › ย้ายข้อมูลจากแอปเก่า) — ปิด + ไม่มีรายการทดลองค้าง = ไม่โชว์แถบ */ trialMode?: boolean; onChanged: () => void }) {
  const toast = useToast();
  const t = useT();
  const canManage = usePermission("order_ops.manage");
  const [busy, setBusy] = useState(false);

  const clear = async () => {
    const ok = await askConfirm({ title: t("ล้างข้อมูลทดลองทั้งหมด?", "Clear all trial data?"), message: t(`ย้ายรายการที่ติดป้าย "ทดลอง" ${trialCount} รายการลงถังขยะ (ทั้งคำสั่งพิเศษ รอของ ซ่อม/คืน) · กู้คืนได้จากถังขยะ · ข้อมูลจริงไม่ถูกแตะ`, `Move ${trialCount} items tagged "Trial" to the trash (special orders, waiting, repairs/returns) · restorable from the trash · real data isn't touched`), confirmText: t("ล้างข้อมูลทดลอง", "Clear trial data"), variant: "danger" });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await opsJson<{ count: number; at: string }>("/api/order-ops", { method: "DELETE", body: JSON.stringify({ action: "clear_trial" }) });
      onChanged();
      toast.undo(t(`ล้างแล้ว ${r.count} รายการ`, `Cleared ${r.count} items`), async () => {
        await opsJson("/api/order-ops", { method: "DELETE", body: JSON.stringify({ action: "undo_clear_trial", at: r.at }) });
        onChanged();
      }, { ms: 10_000 });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!trialMode && trialCount === 0) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
      <Icon name="flask" className="h-4 w-4 shrink-0" />
      {!trialMode ? <span className="min-w-0 flex-1">{t(`ใช้งานจริงแล้ว (ปิดโหมดทดลอง) — ยังมีรายการทดลองค้าง ${trialCount} รายการ ล้างทิ้งได้`, `Live now (trial mode off) — ${trialCount} trial items are left and can be cleared`)}</span> : (
      <span className="min-w-0 flex-1">
        {/* ข้อความใหม่ให้เข้าใจง่าย + ปุ่มพาไปหัวข้อย้ายข้อมูลโดยตรง (สเปก 6 ธ.ค. 1.1) */}
        <b className="font-semibold">{t("ตอนนี้ยังเป็นระบบทดลอง", "This is still a trial system")}</b> {t("ข้อมูลจากแอปเก่ายังไม่เข้ามา · รายการที่สร้างตอนนี้ติดป้าย \"ทดลอง\"", "Data from the old app isn't in yet · items created now are tagged \"Trial\"")}
      </span>)}
      {trialMode && canManage && <Link href="/order-ops/instructions?s=settings&set=migrate" className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-700"><Icon value="i:arrow-right" /> {t("ไปหน้าย้ายข้อมูล", "Go to data import")}</Link>}
      {canManage && trialCount > 0 && <button disabled={busy} onClick={clear} className="rounded-md border border-amber-300 bg-white px-2 py-1 font-medium hover:bg-amber-100 disabled:opacity-50">{t("ล้างข้อมูลทดลอง", "Clear trial data")} ({trialCount})</button>}
    </div>
  );
}

export type OrderHit = {
  id: string; order_no: string; platform: string | null; customer_name: string | null; ordered_at: string | null; status: string | null; note: string | null;
  items: { sku: string | null; name: string | null; qty: number; sku_id: string | null; image_key?: string | null; price?: number | null }[];
  ship_to?: string | null;
  /** ยอดออเดอร์ (บาท) */
  total?: number | null;
};
type Existing = { instructions: { id: string; status: string }[]; cases: { id: string; kind: string; status: string }[] };

/** ช่องเลขออเดอร์: พิมพ์/สแกนแล้วหยุด ~0.5 วิ → ดึงข้อมูลจากศูนย์ออเดอร์มาให้ (ไม่เจอก็พิมพ์ต่อเองได้) */
export function OrderNoField({ value, onChange, onFound, autoFocus }: {
  value: string; onChange: (v: string) => void; onFound: (o: OrderHit | null, existing: Existing | null) => void; autoFocus?: boolean;
}) {
  const t = useT();
  const [state, setState] = useState<"idle" | "loading" | "found" | "none">("idle");
  const [hit, setHit] = useState<OrderHit | null>(null);
  const [existing, setExisting] = useState<Existing | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const foundRef = useRef(onFound);
  foundRef.current = onFound;

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const v = value.trim();
    if (v.length < 6) { setState("idle"); setHit(null); setExisting(null); return; }
    timer.current = setTimeout(async () => {
      setState("loading");
      try {
        const r = await opsJson<{ order: OrderHit | null; existing: Existing }>(`/api/order-ops?lookup=${encodeURIComponent(v)}`);
        setHit(r.order); setExisting(r.existing); setState(r.order ? "found" : "none");
        foundRef.current(r.order, r.existing);
      } catch { setState("none"); }
    }, 500);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [value]);

  const dupCount = (existing?.instructions.length ?? 0) + (existing?.cases.length ?? 0);
  return (
    <div>
      <input autoFocus={autoFocus} value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("พิมพ์หรือสแกนเลขออเดอร์", "Type or scan the order number")} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-sky-500 focus:outline-none" />
      <div className="mt-1 min-h-[1.25rem] text-xs">
        {state === "loading" && <span className="text-slate-400">{t("กำลังหาในศูนย์ออเดอร์…", "Searching the order center…")}</span>}
        {state === "found" && hit && (
          <span className="text-emerald-700">
            <Icon name="check" className="mr-1 inline h-3.5 w-3.5" />
            {t("เจอในศูนย์ออเดอร์:", "Found in the order center:")} {hit.platform ?? "-"} · {hit.customer_name ?? t("ไม่มีชื่อ", "No name")} · {hit.items.map((i) => `${i.sku ?? "?"}×${i.qty}`).join(", ") || t("ไม่มีรายการสินค้า", "No items")}
          </span>
        )}
        {state === "none" && <span className="text-slate-500">{t("ไม่เจอในศูนย์ออเดอร์ (ใบเก่า/ยังไม่ดึง) — กรอกชื่อลูกค้าและสินค้าเองได้", "Not in the order center (old order / not pulled yet) — type the customer and product yourself")}</span>}
        {dupCount > 0 && <span className="ml-2 text-amber-700">· {t(`ออเดอร์นี้มีบันทึกอยู่แล้ว ${dupCount} รายการ`, `This order already has ${dupCount} records`)}</span>}
      </div>
    </div>
  );
}

/** เลือกสินค้าจากรายการในออเดอร์ (ถ้ามี) หรือพิมพ์รหัสเอง */
export function SkuField({ value, onChange, items, decode }: {
  value: string; onChange: (v: string) => void; items: OrderHit["items"];
  /** ถอดรหัสท้าย SKU เป็นป้าย เช่น "ฟอยทอง · ตรงกลาง" (ไม่ใช่ SKU สลัก = null) */
  decode?: (sku: string | null) => string | null;
}) {
  const t = useT();
  const own = decode?.(value) ?? null;
  return (
    <div>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("รหัสสินค้า เช่น TTM061-04", "Product code, e.g. TTM061-04")} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-sky-500 focus:outline-none" />
      {own && !items.some((i) => i.sku === value) && <div className="mt-1"><Pill tone="accent">{own}</Pill></div>}
      {items.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {items.map((i, k) => {
            const d = decode?.(i.sku) ?? null;
            return (
              <button key={k} type="button" onClick={() => onChange(i.sku ?? "")} className={`rounded-full border px-2 py-0.5 text-[11px] ${value === i.sku ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`} title={i.name ?? ""}>
                <span className="font-mono">{i.sku ?? "?"} ×{i.qty}</span>{d && <span className="ml-1 text-indigo-700">· {d}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

export const inputCls = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none";

/** ชื่อที่ลูกค้าพิมพ์ — ไฮไลต์ตัวที่เครื่องสลักทำไม่ได้ */
function EngraveBadHighlight({ text, bad }: { text: string; bad: string[] }) {
  const seg = (() => { try { return Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text), (x) => x.segment); } catch { return Array.from(text); } })();
  return <>{seg.map((c, i) => (bad.includes(c) ? <span key={i} className="rounded bg-rose-100 px-0.5 font-semibold text-rose-700">{c}</span> : <span key={i}>{c}</span>))}</>;
}

/** ชื่อสลักมีตัวที่เครื่องทำไม่ได้ → ระบบไม่ตัดเอง ต้องถามลูกค้าก่อน (แบบ B + ข้อเสนอ 1/4/6 · เจ้าของเลือก 2026-12-20)
 *  บันทึกได้ (ติดป้าย "รอลูกค้าตอบ") · ยังพิมพ์ใบสลักไม่ได้ · ปุ่ม "ลูกค้าตอบแล้ว" เปลี่ยนชื่อในช่อง (ย้อนกลับได้) แล้วกดบันทึก = ลงประวัติว่าใครแก้ */
function EngraveAskPanel({ value, specials, onChange, onEdit }: { value: string; specials: string[]; onChange: (v: string) => void; onEdit: () => void }) {
  const t = useT();
  const toast = useToast();
  const [showMsg, setShowMsg] = useState(false);
  const [lang, setLang] = useState<"th" | "en">("th");
  const { bad, removed, suggest } = engraveAskInfo(value, specials);
  if (!bad.length) return null;
  const msg = engraveAskMessage(value, specials, lang);
  const apply = (next: string, what: string) => {
    const before = value;
    onChange(next);
    toast.undo(t(`${what} — อย่าลืมกดบันทึก`, `${what} — remember to save`), () => onChange(before));
  };
  const btn = "rounded-md border px-2 py-1 text-xs font-medium";
  return (
    <div className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2 text-xs text-rose-800">
      <p><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />
        {t("เครื่องสลักทำไม่ได้:", "The machine can't engrave:")} {bad.map((c) => `“${c}”`).join(" ")} — {t("ระบบไม่ตัดให้ ต้องถามลูกค้าก่อน", "the system won't remove it — ask the customer first")}</p>
      <p className="mt-0.5 text-slate-700">{t("ชื่อตามที่ลูกค้าพิมพ์:", "Name as the customer typed:")} <b className="font-medium"><EngraveBadHighlight text={value.trim()} bad={bad} /></b></p>
      <p className="mt-0.5 text-[11px] text-rose-700/80">{t("บันทึกได้ · งานจะติดป้าย \"ชื่อสลักรอลูกค้าตอบ\" และยังพิมพ์ใบสลักไม่ได้", "You can save · the job is tagged \"Engraving name: ask customer\" and the sheet can't be printed yet")}</p>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setShowMsg((v) => !v)} className={`${btn} border-rose-300 bg-white text-rose-700 hover:bg-rose-50`}>
          <Icon value="i:message-circle" className="mr-1 inline h-3.5 w-3.5" />{t("ข้อความทักลูกค้า", "Message for the customer")}
        </button>
        <span className="ml-1 text-[11px] text-slate-500">{t("ลูกค้าตอบแล้ว →", "Customer replied →")}</span>
        {suggest && <button type="button" onClick={() => apply(suggest, t(`เปลี่ยนเป็น “${suggest}”`, `Changed to “${suggest}”`))} className={`${btn} border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50`}>{t(`ใช้ “${suggest}”`, `Use “${suggest}”`)}</button>}
        {removed && <button type="button" onClick={() => apply(removed, t(`ตัดออก ใช้ “${removed}”`, `Removed, using “${removed}”`))} className={`${btn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}>{t(`ตัดออก ใช้ “${removed}”`, `Remove it, use “${removed}”`)}</button>}
        <button type="button" onClick={onEdit} className={`${btn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Icon value="i:pencil" className="mr-1 inline h-3 w-3" />{t("เปลี่ยนเป็น… (พิมพ์ชื่อใหม่)", "Change to… (type a new name)")}</button>
      </div>
      {showMsg && (
        <div className="mt-2 rounded-md border border-slate-200 bg-white p-2 text-slate-700">
          <div className="mb-1 flex items-center gap-1">
            {(["th", "en"] as const).map((l) => <button key={l} type="button" onClick={() => setLang(l)} className={`rounded px-1.5 py-0.5 text-[11px] ${lang === l ? "bg-sky-100 font-medium text-sky-700" : "text-slate-500 hover:bg-slate-100"}`}>{l === "th" ? "ไทย" : "English"}</button>)}
            <span className="flex-1" />
            <CopyButton value={msg} label={t("คัดลอก", "Copy")} doneLabel={t("คัดลอกแล้ว", "Copied")} />
          </div>
          <p className="whitespace-pre-line text-[12px] leading-relaxed">{msg}</p>
        </div>
      )}
    </div>
  );
}

/** ช่องชื่อสลัก + ปุ่มตัวพิเศษ + ข้อความเตือน (ฟอร์มคำสั่งพิเศษ + หน้าทำตัวอย่างให้ลูกค้า)
 *  askCustomer = ตัวที่สลักไม่ได้ไม่บล็อก แต่โชว์แผง "ทักลูกค้า" (ฟอร์มคำสั่งพิเศษ · แบบ B 2026-12-20) */
export function EngraveNameInput({ value, onChange, specials, label, onManage, fixHint, maxLength, showCount, countLimit, askCustomer }: { value: string; onChange: (v: string) => void; specials: string[]; label: string; onManage?: () => void; /** ต่อท้ายข้อความเตือน (ค่าเริ่ม "แก้ก่อนบันทึก") */ fixHint?: string; maxLength?: number; /** โชว์จำนวนตัวอักษร (นับช่องว่าง) */ showCount?: boolean; /** จำนวนที่รุ่นนี้รับ (ค่าเว็บร้าน) — เกิน = เตือนสีส้ม ไม่บล็อก */ countLimit?: number | null; askCustomer?: boolean }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  // เคอร์เซอร์ล่าสุดในช่อง (จำคู่กับข้อความ — ข้อความเปลี่ยนจากที่อื่นแล้ว = ใส่ต่อท้าย)
  const selRef = useRef<{ value: string; start: number; end: number } | null>(null);
  const keepSel = (e: React.SyntheticEvent<HTMLInputElement>) => { const el = e.currentTarget; selRef.current = { value: el.value, start: el.selectionStart ?? el.value.length, end: el.selectionEnd ?? el.value.length }; };
  const insert = (c: string) => {
    const s = selRef.current;
    const { text, pos } = insertEngraveChar(value, c, s && s.value === value ? s : null);
    selRef.current = { value: text, start: pos, end: pos };
    onChange(text);
    // ขยับเคอร์เซอร์ต่อเฉพาะตอนกำลังพิมพ์อยู่ (มือถือ: ไม่เด้งแป้นพิมพ์ขึ้นมาเอง)
    requestAnimationFrame(() => { const el = inputRef.current; if (el && document.activeElement === el && el.value === text) el.setSelectionRange(pos, pos); });
  };
  const askBad = askCustomer && value.trim() ? engraveAskInfo(value, specials).bad.length > 0 : false;
  const err = value.trim() && !askBad ? engraveTextError(value, specials) : null;
  const n = engraveCharCount(value);
  const over = !!countLimit && n > countLimit;
  const countEl = showCount && n > 0 ? (
    <span className={`shrink-0 text-xs ${over ? "font-medium text-amber-700" : "text-slate-500"}`}>
      {over && <Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />}
      {t(`${n} ตัวอักษร (นับช่องว่าง)`, `${n} characters (incl. spaces)`)}
      {countLimit ? t(` · รุ่นนี้รับไม่เกิน ${countLimit}`, ` · max ${countLimit} for this model`) : ""}
    </span>
  ) : null;
  return (
    <div>
      <Field label={label}>
        <input ref={inputRef} value={value} onChange={(e) => { keepSel(e); onChange(e.target.value); }} onSelect={keepSel} maxLength={maxLength} placeholder={t("เช่น Pitchayapa", "e.g. Pitchayapa")} className={`${inputCls} ${err || askBad ? "border-rose-400 focus:border-rose-500" : ""}`} />
      </Field>
      {askBad ? (
        <>
          <EngraveAskPanel value={value} specials={specials} onChange={onChange} onEdit={() => { inputRef.current?.focus(); inputRef.current?.select(); }} />
          {countEl && <div className="mt-1 flex justify-end">{countEl}</div>}
        </>
      ) : value.trim() ? (
        <div className="mt-1 flex flex-wrap items-start justify-between gap-x-2 gap-y-0.5">
          {err ? <p className="text-xs text-rose-600"><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />{err} — {fixHint ?? t("แก้ก่อนบันทึก", "fix before saving")}</p>
            : <p className="text-xs text-emerald-700"><Icon name="check" className="mr-1 inline h-3.5 w-3.5" />{t("สลักได้ทุกตัว", "All characters can be engraved")}</p>}
          {countEl}
        </div>
      ) : null}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <span className="text-xs text-slate-500">{t("ตัวพิเศษ:", "Special characters:")}</span>
        {specials.map((c) => <button key={c} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c)} title={t(`ใส่ ${c} ตรงเคอร์เซอร์`, `Insert ${c} at the cursor`)} className="min-h-[40px] min-w-[40px] rounded-md border border-slate-200 px-1.5 py-0.5 text-base hover:bg-slate-50 sm:min-h-0 sm:min-w-[30px] sm:text-sm">{c}</button>)}
        {!specials.length && <span className="text-xs text-slate-400">{t("ยังไม่ได้ตั้ง", "None set")}</span>}
        {onManage && <button type="button" onClick={onManage} className="ml-1 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="settings" className="h-3 w-3" /> {t("จัดการ", "Manage")}</button>}
      </div>
    </div>
  );
}

export type OptionRow = { id: string; kind: "instruction_command" | "repair_topic" | "engrave_special" | "engrave_font" | "engrave_sku_type" | "engrave_sku_pos" | "command_choice" | "command_phrase" | "special_wrap" | "card_phrase" | "repair_resolution" | "return_type" | "return_reason" | "wait_phrase"; label: string; /** ชื่ออังกฤษ (ว่าง = ใช้ไทย) */ label_en?: string | null; value?: string | null; sort_order: number; is_active: boolean; extra?: { sku_id?: string; sku_code?: string | null; template_group?: string; /** ไอคอนการ์ดชนิดงาน (คำสั่ง) — ว่าง = เดาจากชื่อ */ icon?: string } | null };

/** ชื่อตัวเลือกตามภาษา (ชื่ออังกฤษว่าง = ใช้ไทย) — เรียกในคอมโพเนนต์ที่มี useT() จะสลับภาษาตาม */
export const optText = (o: Pick<OptionRow, "label" | "label_en"> | null | undefined, fallback = ""): string => (o ? tr(o.label, o.label_en || o.label) : fallback);
/** ชื่อที่แสดงจากชื่อไทยที่เก็บไว้ (คำสั่ง · ตัวเลือก) — ไม่เจอในตัวเลือก = ชื่อเดิม */
export function labelText(options: OptionRow[], kind: OptionRow["kind"] | OptionRow["kind"][], label: string): string {
  const ks: string[] = Array.isArray(kind) ? kind : [kind];
  const o = options.find((x) => ks.includes(x.kind) && x.label === label);
  return o ? optText(o) : label;
}

export function useOpsOptions() {
  const [options, setOptions] = useState<OptionRow[]>([]);
  const [platforms, setPlatforms] = useState<string[]>([]);
  const load = useCallback(async () => {
    try { const r = await opsJson<{ options: OptionRow[]; platforms?: string[] }>("/api/order-ops?t=options"); setOptions(r.options); setPlatforms(r.platforms ?? []); } catch { /* ใช้ค่าว่าง */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { options, platforms, reload: load };
}

/** ชื่อป๊อปจัดการตัวเลือกต่อชนิด [ไทย, อังกฤษ] */
const OPTION_TITLE: Partial<Record<OptionRow["kind"], [string, string]>> = {
  instruction_command: ["จัดการคำสั่ง", "Manage commands"], repair_topic: ["จัดการหัวข้อซ่อม", "Manage repair topics"], repair_resolution: ["จัดการวิธีแก้", "Manage fixes"],
  return_type: ["จัดการชนิดของคืน", "Manage return types"], return_reason: ["จัดการเหตุผลคืน", "Manage return reasons"], wait_phrase: ["จัดการข้อความลัดรอของ", "Manage waiting shortcuts"],
};
/** ชนิดกล่องของคำสั่ง (อังกฤษ) — คู่กับ COMMAND_BOX_LABEL */
const COMMAND_BOX_LABEL_EN: Record<CommandBox, string> = { choice: "Pick from a list", card: "Card (message + template)", swap: "Swap product (pick SKU)", phrase: "Shortcut text (with numbers)", text: "Text box", none: "No box" };
const boxLabel = (b: CommandBox) => tr(COMMAND_BOX_LABEL[b], COMMAND_BOX_LABEL_EN[b]);

/**
 * ปุ่มตัวเลือก (แทนดรอปดาวน์) จากตัวเลือกที่ตั้งค่าได้ — กดซ้ำ = เอาออก · หัวหน้ามีปุ่ม "ตั้งค่า" เพิ่ม/แก้/เรียง/ซ่อน (เจ้าของสั่ง 2026-11-25 ข้อ 4)
 * multi = ปุ่มลัดเติมข้อความ (onPick) แทนการเลือกค่าเดียว
 */
export function OptionChips({ kind, options, value, onChange, onChanged, label, required, emptyLabel }: {
  kind: OptionRow["kind"]; options: OptionRow[]; value: string; onChange: (v: string) => void; onChanged: () => void;
  label: string; required?: boolean; emptyLabel?: string;
}) {
  const t = useT();
  const canManage = usePermission("order_ops.manage");
  const [manage, setManage] = useState(false);
  const list = options.filter((o) => o.kind === kind && (o.is_active || o.label === value)).map((o) => o.label);
  if (value && !list.includes(value)) list.push(value);   // ค่าเก่าที่ไม่มีในรายการแล้ว ยังโชว์
  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-600">
        <span>{label}{required ? " *" : ""}</span>
        {canManage && <button type="button" onClick={() => setManage(true)} className="inline-flex items-center gap-0.5 text-[11px] font-normal text-sky-700 hover:underline"><Icon name="settings" className="h-3 w-3" /> {t("ตั้งค่า", "Settings")}</button>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {list.map((l) => (
          <button key={l} type="button" onClick={() => onChange(value === l && !required ? "" : l)}
            className={`rounded-full border px-3 py-1 text-xs ${value === l ? "border-sky-400 bg-sky-50 font-medium text-sky-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{labelText(options, kind, l)}</button>
        ))}
        {!list.length && <span className="text-[11px] text-slate-400">{emptyLabel ?? t("ยังไม่มีตัวเลือก", "No options yet")}{canManage ? t(" — กด ตั้งค่า เพื่อเพิ่ม", " — use Settings to add") : ""}</span>}
      </div>
      {manage && <OptionsManager open onClose={() => setManage(false)} kind={kind} options={options} onChanged={onChanged} />}
    </div>
  );
}

export type OrderEntryValue = { order_no: string; platform: string; customer_name: string; sku: string; platform_order_id: string | null };
/**
 * ออเดอร์ก่อน (ฟอร์มรอของ/ซ่อม/คืน · เจ้าของสั่ง 2026-11-25 ข้อ 1-3)
 *   พิมพ์/สแกน หรือ "เลือกออเดอร์" → เจอในศูนย์ออเดอร์ = ช่องทาง/ลูกค้าอ่านอย่างเดียว + กดเลือกสินค้าจากรูปในออเดอร์
 *   ไม่มีออเดอร์ = ช่องทางเลือกจากร้านในระบบ · ลูกค้าพิมพ์เอง · สินค้าใช้ตัวเลือกสินค้ากลาง (SkuPicker)
 */
export function OrderEntry({ value, onChange, platforms, required, autoFocus, existingLabel, onOrder, skuLabel }: {
  value: OrderEntryValue; onChange: (p: Partial<OrderEntryValue>) => void; platforms: string[];
  required?: boolean; autoFocus?: boolean; existingLabel?: string; skuLabel?: string;
  /** เจอ/ไม่เจอออเดอร์ (ไว้เติมหมายเหตุ/ที่อยู่) */
  onOrder?: (o: OrderHit | null) => void;
}) {
  const t = useT();
  skuLabel = skuLabel ?? t("สินค้า", "Product");
  const [items, setItems] = useState<OrderHit["items"]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const vRef = useRef(value); vRef.current = value;
  const linked = !!value.platform_order_id && items.length > 0;
  const found = (o: OrderHit | null) => {
    setItems(o?.items ?? []);
    onOrder?.(o);
    if (!o) { if (vRef.current.platform_order_id) onChange({ platform_order_id: null }); return; }
    const cur = vRef.current;
    onChange({
      platform_order_id: o.id, platform: o.platform || cur.platform, customer_name: o.customer_name || cur.customer_name,
      sku: cur.sku && o.items.some((i) => i.sku === cur.sku) ? cur.sku : o.items.length === 1 ? o.items[0].sku ?? "" : cur.sku,
    });
  };
  const plats = [...new Set([...platforms, ...(value.platform ? [value.platform] : [])])];
  return (
    <div className="space-y-3">
      <Field label={`${t("เลขออเดอร์", "Order number")}${required ? " *" : t(" (ถ้ามี)", " (if any)")}`}>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><OrderNoField value={value.order_no} onChange={(v) => onChange({ order_no: v })} onFound={(o) => found(o)} autoFocus={autoFocus} /></div>
          <button type="button" onClick={() => setPickerOpen(true)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50"><Icon name="list" className="h-4 w-4" /> {t("เลือกออเดอร์", "Pick order")}</button>
        </div>
      </Field>
      {linked ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            {([[t("ช่องทาง", "Channel"), value.platform], [t("ลูกค้า", "Customer"), value.customer_name]] as const).map(([l, v], i) => (
              <div key={l}>
                <div className="mb-1 text-xs text-slate-500">{l}</div>
                <div title={t("มาจากศูนย์ออเดอร์ — แก้ไม่ได้", "From the order center — can't be edited")} className="flex h-9 items-center gap-1.5 truncate rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"><Icon name="lock" className="h-3.5 w-3.5 shrink-0 text-slate-400" />{i === 0 && v && <PlatformIcon name={v} size={16} title={false} />}<span className="truncate">{v || "-"}</span></div>
              </div>
            ))}
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">{skuLabel} — {t("กดเลือกจากออเดอร์", "pick from the order")}</div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {items.map((it, i) => {
                const on = !!it.sku && value.sku === it.sku;
                const url = r2ImageUrl(it.image_key ?? null, 200);
                return (
                  <button key={i} type="button" onClick={() => onChange({ sku: on ? "" : it.sku ?? "" })} className={`flex items-center gap-2 rounded-lg border p-1.5 text-left ${on ? "border-sky-400 bg-sky-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {url ? <img src={url} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400"><Icon name="photo" className="h-4 w-4" /></span>}
                    <span className="min-w-0 flex-1"><span className="block font-mono text-xs font-medium">{it.sku ?? "?"} <span className="font-sans text-slate-500">×{it.qty}</span></span>{it.name && <span className="block truncate text-[11px] text-slate-500">{it.name}</span>}</span>
                    {on && <Icon name="check" className="h-4 w-4 shrink-0 text-sky-600" />}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t("ช่องทาง", "Channel")}>
              <select value={value.platform} onChange={(e) => onChange({ platform: e.target.value })} className={inputCls}>
                <option value="">-</option>{plats.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </Field>
            <Field label={t("ชื่อลูกค้า", "Customer name")}><input value={value.customer_name} onChange={(e) => onChange({ customer_name: e.target.value })} className={inputCls} /></Field>
          </div>
          <Field label={skuLabel}>
            <SkuPicker value={value.sku ? ({ id: value.sku, code: value.sku, name: value.sku } as SkuPickerValue) : null} onChange={(v) => onChange({ sku: v?.code ?? "" })} placeholder={t("ค้นรหัส / ชื่อสินค้า", "Search code / product name")} />
          </Field>
        </>
      )}
      <PlatformOrderPicker open={pickerOpen} onClose={() => setPickerOpen(false)} existingLabel={existingLabel}
        onPick={(o) => onChange({ order_no: o.order_no, platform_order_id: null, sku: "" })} />
    </div>
  );
}

/** ป๊อปจัดการตัวเลือก (เพิ่ม · แก้ชื่อ · เรียง · ซ่อน/เปิด) — ไม่มีลบจริง กันรายการเก่าที่ใช้อยู่พัง */
export function OptionsManager({ open, onClose, kind, options, onChanged }: {
  open: boolean; onClose: () => void; kind: OptionRow["kind"]; options: OptionRow[]; onChanged: () => void;
}) {
  const toast = useToast();
  const t = useT();
  const [label, setLabel] = useState("");
  const [choiceFor, setChoiceFor] = useState<string | null>(null);
  const [phraseFor, setPhraseFor] = useState<string | null>(null);
  const [cardPhrases, setCardPhrases] = useState(false);
  const [tplGroups, setTplGroups] = useState<string[]>([]);
  useEffect(() => {
    if (!open || kind !== "instruction_command") return;
    opsJson<{ templates: { group?: string | null }[] }>("/api/order-gift-cards?view=templates").then((r) => setTplGroups([...new Set(r.templates.map((t) => (t.group ?? "").trim()).filter(Boolean))])).catch(() => {});
  }, [open, kind]);
  const rows = options.filter((o) => o.kind === kind);
  const ttl = OPTION_TITLE[kind];
  const title = ttl ? t(ttl[0], ttl[1]) : t("จัดการตัวเลือก", "Manage options");

  const add = async () => {
    if (!label.trim()) return;
    try { await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind, label, sort_order: rows.length + 1 }) }); setLabel(""); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const patch = async (o: OptionRow, p: Partial<OptionRow>) => {
    try { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: p }) }); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const rename = async (o: OptionRow) => {
    const v = window.prompt(t("แก้ชื่อตัวเลือก", "Rename option"), o.label);
    if (v && v.trim() && v.trim() !== o.label) await patch(o, { label: v.trim() });
  };
  const renameEn = (o: OptionRow) => editOptionEn(o, patch, (m, f) => toast.undo(m, f));
  const move = async (i: number, d: -1 | 1) => {
    const a = rows[i], b = rows[i + d];
    if (!a || !b) return;
    await patch(a, { sort_order: b.sort_order });
    await patch(b, { sort_order: a.sort_order === b.sort_order ? a.sort_order + d : a.sort_order });
  };

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="md" defaultExpanded={false} storageKey="order-ops-options">
      <div className="space-y-2">
        <div className="flex gap-2">
          <input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={t("เพิ่มตัวเลือกใหม่…", "Add a new option…")} className={inputCls} />
          <button onClick={add} className="shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700">{t("เพิ่ม", "Add")}</button>
        </div>
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {rows.map((o, i) => (
            <li key={o.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              {kind === "instruction_command" && <CommandIconButton o={o} patch={patch} />}
              <OptionName o={o} />
              {kind === "instruction_command" && (
                <>
                  <select value={isCommandBox(o.value) ? o.value : ""} onChange={(e) => void patch(o, { value: e.target.value || null })} title={t("กดชิปคำสั่งนี้แล้วโชว์กล่องแบบไหน", "Which box shows when this command is picked")} className="h-7 rounded border border-slate-200 bg-white px-1 text-xs text-slate-600">
                    <option value="">{t("กล่อง: เดาจากชื่อ", "Box: guess from name")} ({boxLabel(guessCommandBox(o.label))})</option>
                    {(Object.keys(COMMAND_BOX_LABEL) as CommandBox[]).map((b) => <option key={b} value={b}>{t("กล่อง:", "Box:")} {boxLabel(b)}</option>)}
                  </select>
                  {commandBoxOf(o.label, o.value) === "phrase" && <button onClick={() => setPhraseFor(o.label)} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-sky-700 hover:bg-slate-50">{t("ข้อความลัด", "Shortcuts")} ({options.filter((x) => x.kind === "command_phrase" && x.value === o.label).length})</button>}
                  {commandBoxOf(o.label, o.value) === "card" && <button onClick={() => setCardPhrases(true)} title={t("ข้อความการ์ดสำเร็จรูป (ใช้ร่วมทุกคำสั่งการ์ด)", "Ready-made card messages (shared by all card commands)")} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-sky-700 hover:bg-slate-50">{t("ข้อความสำเร็จรูป", "Ready-made messages")} ({options.filter((x) => x.kind === "card_phrase").length})</button>}
                  {commandBoxOf(o.label, o.value) === "card" && (
                    <input defaultValue={o.extra?.template_group ?? ""} list="cmd-tpl-groups" onBlur={(e) => { const v = e.target.value.trim(); if (v !== (o.extra?.template_group ?? "")) void patch(o, { extra: { ...(o.extra ?? {}), template_group: v } } as Partial<OptionRow>); }}
                      placeholder={t("กลุ่มแม่แบบ (ว่าง = เดา)", "Template group (blank = guess)")} title={t("การ์ดของคำสั่งนี้เปิดกลุ่มแม่แบบไหนก่อน", "Which template group this command's card opens first")} className="h-7 w-36 rounded border border-slate-200 px-1.5 text-xs" />
                  )}
                  {commandBoxOf(o.label, o.value) === "choice" && <button onClick={() => setChoiceFor(o.label)} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-sky-700 hover:bg-slate-50">{t("ตัวเลือก", "Choices")} ({options.filter((x) => x.kind === "command_choice" && String(x.value ?? "").split("|")[0] === o.label).length})</button>}
                </>
              )}
              <button title={t("เลื่อนขึ้น", "Move up")} onClick={() => move(i, -1)} className="text-slate-400 hover:text-slate-700"><Icon name="chevron-up" className="h-4 w-4" /></button>
              <button title={t("เลื่อนลง", "Move down")} onClick={() => move(i, 1)} className="text-slate-400 hover:text-slate-700"><Icon name="chevron-down" className="h-4 w-4" /></button>
              <button title={t("แก้ชื่อ", "Rename")} onClick={() => rename(o)} className="text-slate-400 hover:text-slate-700"><Icon name="edit" className="h-4 w-4" /></button>
              <EnButton o={o} onClick={() => void renameEn(o)} />
              <button onClick={() => patch(o, { is_active: !o.is_active })} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
            </li>
          ))}
          {!rows.length && <li className="px-3 py-4 text-center text-xs text-slate-400">{t("ยังไม่มีตัวเลือก", "No options yet")}</li>}
        </ul>
        <p className="text-[11px] text-slate-400">{t("ซ่อนแล้วจะไม่โผล่ให้เลือกในรายการใหม่ แต่รายการเก่าที่เลือกไว้ยังอยู่ครบ · EN = ชื่ออังกฤษ (ว่าง = ใช้ชื่อไทย)", "Hidden options don't show for new items, old items keep them · EN = English name (blank = Thai name)")}</p>
      </div>
      {choiceFor && <CommandChoiceManager command={choiceFor} options={options} onChanged={onChanged} onClose={() => setChoiceFor(null)} />}
      {phraseFor && <CommandChoiceManager command={phraseFor} options={options} onChanged={onChanged} onClose={() => setPhraseFor(null)} phrase />}
      {cardPhrases && <CardPhraseManager options={options} onChanged={onChanged} onClose={() => setCardPhrases(false)} />}
      <datalist id="cmd-tpl-groups">{tplGroups.map((g) => <option key={g} value={g} />)}</datalist>
    </ERPModal>
  );
}

// ตัวเลือกไอคอนกลาง (โหลดตอนกดเท่านั้น — หน้าอื่นที่ใช้ไฟล์นี้ไม่หนักขึ้น)
const IconPickerModal = nextDynamic(() => import("@/components/icon/icon-picker-modal").then((m) => m.IconPickerModal), { ssr: false });
/** ปุ่มไอคอนของคำสั่ง (โชว์บนการ์ดชนิดงานหน้าคำสั่งพิเศษ · เจ้าของเลือก 2026-12-17 ข้อ 5) — ไม่เลือก = เดาจากชื่อ · เปลี่ยนแล้วกดย้อนกลับได้ */
function CommandIconButton({ o, patch }: { o: OptionRow; patch: (o: OptionRow, p: Partial<OptionRow>) => Promise<void> }) {
  const t = useT();
  const toast = useToast();
  const settings = useIconSettings();
  const [open, setOpen] = useState(false);
  const guess = `i:${guessCommandIcon(o.label)}`;
  const cur = o.extra?.icon || null;
  const save = async (v: string | null) => {
    const { icon: _old, ...rest } = o.extra ?? {};
    void _old;
    await patch(o, { extra: v ? { ...rest, icon: v } : rest });
    toast.undo(t("เปลี่ยนไอคอนแล้ว", "Icon changed"), () => patch({ ...o, extra: v ? { ...rest, icon: v } : rest }, { extra: cur ? { ...rest, icon: cur } : rest }));
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title={t("ไอคอนบนการ์ดชนิดงาน (ไม่เลือก = เดาจากชื่อ)", "Icon on the job-type card (none = guess from name)")} aria-label={t("เลือกไอคอน", "Choose icon")}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-slate-600 hover:bg-slate-50 ${cur ? "border-sky-300 bg-sky-50" : "border-dashed border-slate-300"}`}>
        <Icon value={cur || guess} />
      </button>
      {open && <IconPickerModal open onClose={() => setOpen(false)} title={t(`ไอคอนของ "${o.label}"`, `Icon for "${o.label_en || o.label}"`)} value={cur} defaultValue={guess} settings={settings}
        onPick={(v) => { setOpen(false); const next = v && v !== guess ? v : null; if (next !== cur) void save(next); }} />}
    </>
  );
}

/** ชื่อตัวเลือก + ชื่ออังกฤษตัวเล็ก (ซ่อน = ขีดฆ่า) */
function OptionName({ o }: { o: OptionRow }) {
  return (
    <span className={`min-w-0 flex-1 ${o.is_active ? "" : "text-slate-400 line-through"}`}>
      {o.label}{o.label_en && <span className="ml-1.5 text-xs text-slate-400">· {o.label_en}</span>}
    </span>
  );
}
/** ปุ่ม EN = ตั้งชื่ออังกฤษ (มีแล้วเป็นสีฟ้า) */
function EnButton({ o, onClick }: { o: OptionRow; onClick: () => void }) {
  const t = useT();
  return <button type="button" onClick={onClick} title={t("ชื่ออังกฤษ (ว่าง = ใช้ชื่อไทย)", "English name (blank = Thai name)")} aria-label={t("ตั้งชื่ออังกฤษ", "Set English name")}
    className={`rounded border px-1 text-[10px] font-semibold ${o.label_en ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-400 hover:text-slate-700"}`}>EN</button>;
}
/** ตั้งชื่ออังกฤษของตัวเลือก 1 ข้อ — แจ้งผลมุมจอมีปุ่มย้อนกลับ (คืนชื่อเดิม) */
async function editOptionEn(o: OptionRow, patch: (o: OptionRow, p: Partial<OptionRow>) => Promise<void>, undo: (msg: string, fn: () => void | Promise<void>) => void) {
  const v = await askText({ title: tr(`ชื่ออังกฤษของ "${o.label}"`, `English name of "${o.label}"`), message: tr("ว่าง = ใช้ชื่อไทย", "Blank = use the Thai name"), initial: o.label_en ?? "", confirmText: tr("บันทึก", "Save") });
  if (v == null) return;
  const next = v.trim() || null;
  if (next === (o.label_en ?? null)) return;
  const before = o.label_en ?? null;
  await patch(o, { label_en: next });
  undo(tr("บันทึกชื่ออังกฤษแล้ว", "English name saved"), () => patch({ ...o, label_en: next }, { label_en: before }));
}

/** ตัวเลือกของคำสั่ง 1 ข้อ (เช่น ห่อ › กระดาษ / ริบบิ้น) — เพิ่ม · แก้ชื่อ · ซ่อน/เปิด (ไม่ลบจริง) · kind command_choice value "<คำสั่ง>|<กลุ่ม>" */
/** ข้อความการ์ดสำเร็จรูป (kind card_phrase · value = กลุ่ม) — เพิ่ม · แก้ · เปลี่ยนกลุ่ม · เรียง · ซ่อน/เปิด (ไม่ลบจริง)
 *  inline = วางในหน้าตั้งค่า (หัวข้อ #phrases · สเปก 1.7) · ไม่ใส่ = ป๊อป (จากจัดการคำสั่ง) · บันทึกผ่าน API ที่ต้องมีสิทธิ์ order_ops.manage · ทุกการแก้ย้อนได้ */
export function CardPhraseManager({ options, onChanged, onClose, inline = false }: { options: OptionRow[]; onChanged: () => void; onClose?: () => void; inline?: boolean }) {
  const toast = useToast();
  const t = useT();
  const rows = options.filter((o) => o.kind === "card_phrase").sort((a, b) => a.sort_order - b.sort_order);
  const groups = [...new Set(rows.map((o) => o.value || "ทั่วไป"))];
  const [group, setGroup] = useState("");
  const [label, setLabel] = useState("");
  const [q, setQ] = useState("");
  const send = (method: "POST" | "PATCH", body: Record<string, unknown>) => opsJson<{ row?: OptionRow; id?: string }>("/api/order-ops", { method, body: JSON.stringify({ t: "options", ...body }) });
  const add = async () => {
    const text = label.trim();
    if (!text) return;
    try {
      const r = await send("POST", { kind: "card_phrase", label: text, value: group.trim() || groups[0] || "ทั่วไป", sort_order: (rows.at(-1)?.sort_order ?? 0) + 1 });
      setLabel(""); onChanged();
      const id = (r.row as OptionRow | undefined)?.id ?? r.id;
      if (id) toast.undo(t(`เพิ่ม "${text}" แล้ว`, `Added "${text}"`), async () => { await send("PATCH", { id, patch: { is_active: false } }); onChanged(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  /** แก้ 1 ข้อ — undo = คืนค่าเดิมของช่องที่แก้ */
  const patch = async (o: OptionRow, p: Partial<OptionRow>, msg?: string) => {
    try {
      await send("PATCH", { id: o.id, patch: p });
      onChanged();
      if (msg) {
        const back = Object.fromEntries(Object.keys(p).map((k) => [k, (o as Record<string, unknown>)[k] ?? null]));
        toast.undo(msg, async () => { await send("PATCH", { id: o.id, patch: back }); onChanged(); });
      }
    } catch (e) { toast.error((e as Error).message); }
  };
  const move = async (list: OptionRow[], i: number, d: -1 | 1) => {
    const a = list[i], b = list[i + d];
    if (!a || !b) return;
    const sa = a.sort_order, sb = b.sort_order === a.sort_order ? a.sort_order + d : b.sort_order;
    try {
      await send("PATCH", { id: a.id, patch: { sort_order: sb } });
      await send("PATCH", { id: b.id, patch: { sort_order: sa } });
      onChanged();
      toast.undo(t("เลื่อนลำดับแล้ว", "Order changed"), async () => { await send("PATCH", { id: a.id, patch: { sort_order: sa } }); await send("PATCH", { id: b.id, patch: { sort_order: b.sort_order } }); onChanged(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const edit = async (o: OptionRow) => {
    const v = (await askText({ title: t("แก้ข้อความสำเร็จรูป", "Edit ready-made message"), message: t("ใส่ {ชื่อลูกค้า} ได้ — ตอนเลือกใช้ระบบเติมชื่อลูกค้าให้", "You can use {ชื่อลูกค้า} — it's replaced with the customer's name"), initial: o.label, required: true, rows: 3, confirmText: t("บันทึก", "Save") }))?.trim();
    if (v && v !== o.label) void patch(o, { label: v }, t("แก้ข้อความแล้ว", "Message updated"));
  };
  const regroup = async (o: OptionRow) => {
    const v = (await askText({ title: t("ย้ายไปกลุ่ม", "Move to group"), message: groups.length ? t(`กลุ่มที่มี: ${groups.join(" · ")}`, `Groups: ${groups.join(" · ")}`) : t("ชื่อกลุ่ม", "Group name"), initial: o.value ?? "", required: true, confirmText: t("ย้าย", "Move") }))?.trim();
    if (v && v !== (o.value ?? "")) void patch(o, { value: v }, t(`ย้ายไปกลุ่ม ${v} แล้ว`, `Moved to ${v}`));
  };
  const qq = q.trim().toLowerCase();
  const body = (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={group} onChange={(e) => setGroup(e.target.value)} list="card-phrase-groups" placeholder={groups[0] ? t(`กลุ่ม (เช่น ${groups[0]})`, `Group (e.g. ${groups[0]})`) : t("กลุ่ม", "Group")} className={`${inputCls} sm:w-36`} />
        <datalist id="card-phrase-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
        <input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={t("ข้อความใหม่ เช่น สุขสันต์วันเกิดนะ {ชื่อลูกค้า}", "New message, e.g. Happy birthday {ชื่อลูกค้า}")} className={inputCls} />
        <button type="button" onClick={add} className="h-9 shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700">{t("เพิ่ม", "Add")}</button>
      </div>
      {rows.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นข้อความ…", "Search messages…")} className={inputCls} />}
      {groups.map((g) => {
        const all = rows.filter((o) => (o.value || "ทั่วไป") === g);
        const list = qq ? all.filter((o) => o.label.toLowerCase().includes(qq)) : all;
        if (!list.length) return null;
        return (
          <div key={g}>
            <div className="mb-1 text-xs font-medium text-slate-500">{g === "ทั่วไป" ? t("ทั่วไป", "General") : g} <span className="text-slate-400">· {all.length}</span></div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {list.map((o) => {
                const i = all.indexOf(o);
                return (
                  <li key={o.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className={`min-w-0 flex-1 break-words ${o.is_active ? "" : "text-slate-400 line-through"}`}>{o.label}</span>
                    {!qq && <>
                      <button type="button" title={t("เลื่อนขึ้น", "Move up")} aria-label={t("เลื่อนขึ้น", "Move up")} disabled={i === 0} onClick={() => void move(all, i, -1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-up" /></button>
                      <button type="button" title={t("เลื่อนลง", "Move down")} aria-label={t("เลื่อนลง", "Move down")} disabled={i === all.length - 1} onClick={() => void move(all, i, 1)} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-down" /></button>
                    </>}
                    <button type="button" title={t("แก้ข้อความ", "Edit message")} aria-label={t("แก้ข้อความ", "Edit message")} onClick={() => void edit(o)} className="text-slate-400 hover:text-slate-700"><Icon value="i:edit" /></button>
                    <button type="button" title={t("ย้ายกลุ่ม", "Move group")} aria-label={t("ย้ายกลุ่ม", "Move group")} onClick={() => void regroup(o)} className="text-slate-400 hover:text-slate-700"><Icon value="i:folder" /></button>
                    <button type="button" onClick={() => void patch(o, { is_active: !o.is_active }, o.is_active ? t(`ซ่อน "${o.label}" แล้ว`, `Hid "${o.label}"`) : t("เปิดใช้แล้ว", "Shown again"))} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {!rows.length && <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">{t("ยังไม่มีข้อความสำเร็จรูป", "No ready-made messages yet")}</p>}
      <p className="text-[11px] text-slate-400">{t("ใช้ร่วมทุกคำสั่งการ์ด + การ์ดไม่ผูกออเดอร์ · ใส่ {ชื่อลูกค้า} ได้ · ซ่อน = ไม่โผล่ให้เลือก (การ์ดเก่าไม่เปลี่ยน) · ทุกการแก้ลงประวัติ ย้อนได้", "Shared by all card commands + cards without an order · {ชื่อลูกค้า} works · hidden = not offered (old cards keep it) · every change is logged and can be undone")}</p>
    </div>
  );
  if (inline) return body;
  return <ERPModal open onClose={() => onClose?.()} title={t("ข้อความการ์ดสำเร็จรูป", "Ready-made card messages")} size="sm" defaultExpanded={false} storageKey="order-ops-card-phrases" zIndex={70}>{body}</ERPModal>;
}

function CommandChoiceManager({ command, options, onChanged, onClose, phrase = false }: { command: string; options: OptionRow[]; onChanged: () => void; onClose: () => void; /** ข้อความลัด (kind command_phrase) แทนตัวเลือก */ phrase?: boolean }) {
  const toast = useToast();
  const t = useT();
  const [group, setGroup] = useState("");
  const [label, setLabel] = useState("");
  const [linkFor, setLinkFor] = useState<string | null>(null);
  const kindKey = phrase ? "command_phrase" : "command_choice";
  const rows = options.filter((o) => o.kind === kindKey && String(o.value ?? "").split("|")[0] === command);
  const groupOf = (o: OptionRow) => (phrase ? "ข้อความลัด" : String(o.value ?? "").split("|")[1] || "แบบ");
  const groups = [...new Set(rows.map(groupOf))];
  const add = async () => {
    if (!label.trim()) return;
    const g = phrase ? "" : group.trim() || groups[0] || "";
    try { await opsJson("/api/order-ops", { method: "POST", body: JSON.stringify({ t: "options", kind: kindKey, label, value: g && g !== "แบบ" ? `${command}|${g}` : command, sort_order: rows.length + 1 }) }); setLabel(""); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  const link = async (o: OptionRow, v: { id: string; code?: string | null } | null) => {
    const before = o.extra ?? {};
    try {
      await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: { extra: v ? { ...before, sku_id: v.id, sku_code: v.code ?? "" } : {} } }) });
      setLinkFor(null); onChanged();
      toast.undo(v ? t(`ผูก "${o.label}" กับ ${v.code ?? "SKU"} แล้ว`, `Linked "${o.label}" to ${v.code ?? "SKU"}`) : t("เอา SKU ออกแล้ว", "SKU removed"), async () => { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: { extra: before } }) }); onChanged(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const patch = async (o: OptionRow, p: Partial<OptionRow>) => {
    try { await opsJson("/api/order-ops", { method: "PATCH", body: JSON.stringify({ t: "options", id: o.id, patch: p }) }); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
  };
  return (
    <ERPModal open onClose={onClose} title={phrase ? t(`ข้อความลัดของคำสั่ง "${labelText(options, "instruction_command", command)}"`, `Shortcuts for "${labelText(options, "instruction_command", command)}"`) : t(`ตัวเลือกของคำสั่ง "${labelText(options, "instruction_command", command)}"`, `Choices for "${labelText(options, "instruction_command", command)}"`)} size="sm" defaultExpanded={false} storageKey="order-ops-command-choices" zIndex={70}>
      <div className="space-y-2">
        <div className="flex gap-2">
          {!phrase && <input value={group} onChange={(e) => setGroup(e.target.value)} list="cmd-choice-groups" placeholder={groups[0] ? t(`กลุ่ม (เช่น ${groups[0]})`, `Group (e.g. ${groups[0]})`) : t("กลุ่ม (เช่น กระดาษ) ว่างได้", "Group (e.g. paper), optional")} className={`${inputCls} w-36`} />}
          <datalist id="cmd-choice-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
          <input value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={phrase ? t("เช่น ตัดสายให้สั้นลง {n} {u}", "e.g. Shorten the strap by {n} {u}") : t("ตัวเลือกใหม่ เช่น ลายดอก", "New choice, e.g. floral")} className={inputCls} />
          <button onClick={add} className="shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700">{t("เพิ่ม", "Add")}</button>
        </div>
        {groups.map((g) => (
          <div key={g}>
            <div className="mb-1 text-xs font-medium text-slate-500">{g === "แบบ" ? t("แบบ", "Style") : g === "ข้อความลัด" ? t("ข้อความลัด", "Shortcuts") : g}</div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {rows.filter((o) => groupOf(o) === g).map((o) => (
                <li key={o.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <OptionName o={o} />
                  {!phrase && (o.extra?.sku_id
                    ? <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 text-[11px] text-emerald-700" title={t("คงเหลือดึงจากสต๊อกกลางของ SKU นี้", "Stock comes from this SKU in central stock")}>{o.extra.sku_code ?? "SKU"}<button onClick={() => void link(o, null)} className="text-emerald-800" aria-label={t("เอา SKU ออก", "Remove SKU")}>×</button></span>
                    : <button onClick={() => setLinkFor(o.id)} className="rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-sky-700 hover:bg-slate-50" title={t("ผูกกับ SKU วัสดุ เพื่อโชว์คงเหลือ", "Link to a material SKU to show stock")}>{t("ผูก SKU", "Link SKU")}</button>)}
                  <button title={t("แก้ชื่อ", "Rename")} onClick={() => { const v = window.prompt(t("แก้ชื่อตัวเลือก", "Rename option"), o.label); if (v && v.trim() && v.trim() !== o.label) void patch(o, { label: v.trim() }); }} className="text-slate-400 hover:text-slate-700"><Icon name="edit" className="h-4 w-4" /></button>
                  <EnButton o={o} onClick={() => void editOptionEn(o, patch, (m, f) => toast.undo(m, f))} />
                  <button onClick={() => void patch(o, { is_active: !o.is_active })} className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50">{o.is_active ? t("ซ่อน", "Hide") : t("เปิดใช้", "Show")}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!rows.length && <p className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">{phrase ? t("ยังไม่มีข้อความลัด", "No shortcuts yet") : t("ยังไม่มีตัวเลือก", "No choices yet")}</p>}
        {phrase && <p className="text-[11px] text-slate-400">{t("{n} = ช่องใส่ตัวเลข · {u} = เลือกหน่วย นิ้ว/ซม. · ซ่อน = ไม่โผล่ในป๊อป (รายการเก่าไม่หาย)", "{n} = number box · {u} = unit (inch/cm) · hidden = not in the popup (old items stay)")}</p>}
        {!phrase && <p className="text-[11px] text-slate-400">{t("ผูก SKU วัสดุ (เช่น กระดาษห่อ) → ป๊อปโชว์คงเหลือจากสต๊อกกลาง เหลือไม่เกิน 5 = เตือนใกล้หมด", "Link a material SKU (e.g. wrapping paper) → the popup shows central stock · 5 or fewer = running-low warning")}</p>}
        {linkFor && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-2">
            <div className="mb-1 text-xs text-sky-800">{t("เลือก SKU วัสดุของ", "Pick the material SKU for")} &quot;{rows.find((x) => x.id === linkFor)?.label}&quot;</div>
            <SkuPicker value={null} onChange={(v) => { const o = rows.find((x) => x.id === linkFor); if (o && v) void link(o, v); }} placeholder={t("ค้นรหัส/ชื่อ SKU วัสดุ...", "Search material SKU code/name...")} />
            <button onClick={() => setLinkFor(null)} className="mt-1 text-xs text-slate-500 underline">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
      </div>
    </ERPModal>
  );
}

type Log = { id: string; action: string; metadata: Record<string, unknown> | null; created_at: string };
const ACTION_TH: Record<string, [string, string]> = { create: ["สร้าง", "created"], update: ["แก้ไข", "edited"], delete: ["ย้ายลงถังขยะ", "moved to trash"], restore: ["กู้คืน", "restored"], print: ["พิมพ์ใบสลักชื่อ", "printed the engrave sheet"], hard_delete: ["ลบถาวร", "deleted permanently"] };
const FIELD_TH: Record<string, [string, string]> = { status: ["สถานะ", "Status"], reship_tracking_no: ["เลขพัสดุส่งกลับ", "Return tracking"], ship_back_method: ["ส่งแบบไม่มีเลขพัสดุ", "Sent without tracking"] };
const dateLocale = () => tr("th-TH", "en-GB");

/** ประวัติว่าใครทำอะไร (อ่านจาก audit_logs ผ่าน API ?id=) */
export function HistoryList({ logs }: { logs: Log[] }) {
  const t = useT();
  if (!logs.length) return <p className="text-xs text-slate-400">{t("ยังไม่มีประวัติ", "No history yet")}</p>;
  return (
    <ul className="space-y-1.5">
      {logs.map((l) => {
        const m = l.metadata ?? {};
        const changes = Array.isArray(m.changes) ? (m.changes as { field: string; old: unknown; new: unknown }[]) : [];
        return (
          <li key={l.id} className="text-xs text-slate-600">
            <span className="text-slate-400">{new Date(l.created_at).toLocaleString(dateLocale(), { dateStyle: "short", timeStyle: "short" })}</span>
            {" · "}<b className="font-medium">{String(m.actor ?? t("ไม่ทราบชื่อ", "Unknown"))}</b> {ACTION_TH[l.action] ? t(...ACTION_TH[l.action]) : l.action}
            {changes.length > 0 && <span className="text-slate-400"> — {changes.map((c) => `${FIELD_TH[c.field] ? t(...FIELD_TH[c.field]) : c.field}: ${fmt(c.old)} → ${fmt(c.new)}`).join(" · ")}</span>}
          </li>
        );
      })}
    </ul>
  );
}
function fmt(v: unknown) {
  if (v === null || v === undefined || v === "") return tr("ว่าง", "blank");
  if (Array.isArray(v)) return v.join(", ") || tr("ว่าง", "blank");
  if (typeof v === "boolean") return v ? tr("ใช่", "yes") : tr("ไม่", "no");
  return String(v).slice(0, 40);
}

/** ปุ่มสลับดูถังขยะ */
export function TrashToggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  const t = useT();
  return (
    <button onClick={() => onChange(!on)} className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${on ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
      <Icon name="trash" className="h-3.5 w-3.5" /> {on ? t("กำลังดูถังขยะ", "Viewing trash") : t("ถังขยะ", "Trash")}
    </button>
  );
}

export function fmtDate(v: unknown) {
  if (!v) return "-";
  return new Date(String(v)).toLocaleString(dateLocale(), { dateStyle: "short", timeStyle: "short" });
}
