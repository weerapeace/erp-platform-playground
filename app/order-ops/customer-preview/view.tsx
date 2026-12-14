"use client";
// ============================================================
// 🪄 ทำตัวอย่างให้ลูกค้า — /order-ops/customer-preview (เมนูใต้ คำสั่งพิเศษ & การ์ด) · ไฟล์นี้ = เนื้อหาหน้า
// เจ้าของสั่ง 2026-12-13 (widget แบบ ข แยกแท็บ + ข้อเสนอ 1-5):
//   ลูกค้ายังไม่สั่ง แต่อยากดูก่อน → แท็บ "สลักชื่อ" (รุ่น · สี · ชื่อ · แบบ 1/ทั้ง 3) + แท็บ "การ์ด" → บันทึก/คัดลอกรูปส่งในแชต
//   ข้อ 4 จำตัวอย่างล่าสุด 10 อันในเครื่องนี้ (บันทึกเองอัตโนมัติ · เปิดแก้ต่อ/ลบ/ย้อนกลับได้ · ไม่ลงฐานข้อมูล)
//   ข้อ 5 ลูกค้าสั่งแล้ว → ฟอร์มคำสั่งพิเศษ (InstructionForm) เติมชื่อ/แบบ/ตำแหน่ง/ฟอนต์/การ์ดให้ · เลือกออเดอร์แล้วกดบันทึกเอง
//   ยังไม่มีลิงก์ให้ลูกค้าเปิดเอง (เจ้าของบอกยังไม่จำเป็น)
// กติกา/ชนิดข้อมูล = lib/customer-preview · รูปจริง = components/engrave-look · การ์ด = components/card-designer/preview
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePermission } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { BrandSelect } from "@/components/brand-select";
import { EngraveSetupModal } from "@/components/engrave-look";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, todayBangkok } from "@/lib/date";
import { commandBoxOf, type CommandDetail } from "@/lib/order-ops";
import { RECENT_KEYS, loadRecent, pushRecent, pushRecentMany, removeRecent } from "@/lib/recent-picks";
import {
  PREVIEW_DRAFT_LIMIT, draftHasContent, draftLabel, emptyDraft, normalizeDraft, previewFileName,
  type PreviewCard, type PreviewDraft, type PreviewEngrave, type PreviewTab,
} from "@/lib/customer-preview";
import { inputCls, useOpsOptions } from "../shared";
import type { InsPrefill } from "../instruction-form";
import { EngraveTab, type PreviewBrand } from "./engrave-tab";
import { CardTab } from "./card-tab";
import type { CardSettingsTab } from "./card-settings";

// ฟอร์มคำสั่งพิเศษหนัก — โหลดเฉพาะตอนกด "ลูกค้าสั่งแล้ว"
const InstructionForm = dynamic(() => import("../instruction-form").then((m) => m.InstructionForm), { ssr: false, loading: () => <LoadingState /> });

const KEY = RECENT_KEYS.customerPreviews;
const HEADER_KEY = "erp.customerPreview.header";
/** ค่าที่เก็บในช่องโน้ตแชตของคำสั่งพิเศษ (ข้อมูลในฐาน = ไทย) */
const CHAT_NOTE = "ทำตัวอย่างให้ลูกค้าดูก่อนสั่ง";

/** เนื้อหาหน้า (page.tsx ห่อด้วยกรอบแอป + ด่านสิทธิ์) */
export function CustomerPreviewView() {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const router = useRouter();
  const canEdit = usePermission("order_ops.edit");
  const canDelete = usePermission("order_ops.delete");
  const canManage = usePermission("order_ops.manage");
  const [cardSettings, setCardSettings] = useState<CardSettingsTab | null>(null);
  const { options, reload: reloadOptions } = useOpsOptions();
  const [d, setD] = useState<PreviewDraft>(() => emptyDraft());
  const [recent, setRecent] = useState<PreviewDraft[]>([]);
  const [recentOpen, setRecentOpen] = useState(false);
  const [brands, setBrands] = useState<PreviewBrand[]>([]);
  const [showHeader, setShowHeaderState] = useState(true);
  const [orderOpen, setOrderOpen] = useState<InsPrefill | null>(null);
  const [setupCode, setSetupCode] = useState<string | null>(null);
  /** ผู้ใช้เลือกแบรนด์เองแล้ว = ไม่เดาทับ */
  const brandPicked = useRef(false);

  const readRecent = () => loadRecent<unknown>(KEY).map(normalizeDraft).filter((x): x is PreviewDraft => !!x);
  useEffect(() => {
    setRecent(readRecent());
    try { setShowHeaderState(localStorage.getItem(HEADER_KEY) !== "0"); } catch { /* ไม่มีที่เก็บ */ }
    apiFetch("/api/brands").then((r) => r.json()).then((j: { data?: PreviewBrand[] }) => setBrands(Array.isArray(j.data) ? j.data : [])).catch(() => {});
  }, []);
  const setShowHeader = (on: boolean) => { setShowHeaderState(on); try { localStorage.setItem(HEADER_KEY, on ? "1" : "0"); } catch { /* ignore */ } };

  // ข้อ 4: จำในเครื่องอัตโนมัติ (หยุดพิมพ์ครึ่งวินาที) — ยังไม่กรอกอะไร = ไม่เก็บ
  const save = useCallback((x: PreviewDraft) => {
    if (!draftHasContent(x)) return;
    setRecent(pushRecent(KEY, { ...x, at: Date.now() }, PREVIEW_DRAFT_LIMIT).map(normalizeDraft).filter((v): v is PreviewDraft => !!v));
  }, []);
  useEffect(() => {
    const h = setTimeout(() => save(d), 500);
    return () => clearTimeout(h);
  }, [d, save]);

  const patchEngrave = useCallback((p: Partial<PreviewEngrave>) => setD((x) => ({ ...x, engrave: { ...x.engrave, ...p } })), []);
  const patchCard = useCallback((p: Partial<PreviewCard>) => setD((x) => ({ ...x, card: { ...x.card, ...p } })), []);
  const onBrandGuess = useCallback((id: string) => { if (!brandPicked.current) setD((x) => (x.brandId ? x : { ...x, brandId: id })); }, []);
  const brand = brands.find((b) => b.id === d.brandId) ?? null;
  const specials = useMemo(() => options.filter((o) => o.kind === "engrave_special" && o.is_active).map((o) => o.label), [options]);
  const fonts = useMemo(() => options.filter((o) => o.kind === "engrave_font" && o.is_active).map((o) => o.label), [options]);
  const isTh = lang !== "en";
  const dateLabel = formatDate(todayBangkok());

  const startNew = () => {
    save(d);
    brandPicked.current = false;
    setD({ ...emptyDraft(), brandId: d.brandId, tab: d.tab });
  };
  const openDraft = (x: PreviewDraft) => {
    save(d);
    brandPicked.current = !!x.brandId;
    setD(x);
    setRecentOpen(false);
  };
  const removeDraft = (x: PreviewDraft) => {
    const before = readRecent();
    setRecent(removeRecent<PreviewDraft>(KEY, x.id).map(normalizeDraft).filter((v): v is PreviewDraft => !!v));
    const wasOpen = x.id === d.id;
    if (wasOpen) setD({ ...emptyDraft(), brandId: d.brandId, tab: d.tab });
    toast.undo(t(`ลบตัวอย่าง "${draftLabel(x)}" แล้ว`, `Deleted preview "${draftLabel(x)}"`), () => {
      setRecent(pushRecentMany(KEY, before, PREVIEW_DRAFT_LIMIT).map(normalizeDraft).filter((v): v is PreviewDraft => !!v));
      if (wasOpen) { brandPicked.current = !!x.brandId; setD(x); }
    });
  };

  // ข้อ 5: ลูกค้าสั่งแล้ว → ฟอร์มคำสั่งพิเศษ เติมค่าจากตัวอย่าง (ยังไม่บันทึกจนกดบันทึกในฟอร์ม)
  const openOrder = () => {
    const e = d.engrave, c = d.card;
    const regCard = options.find((o) => o.kind === "instruction_command" && o.is_active && commandBoxOf(o.label, o.value) === "card" && !/พิเศษ/.test(o.label))?.label ?? null;
    const card: Partial<InsPrefill> = c.message.trim() && regCard
      ? { commands: [regCard], command_details: { [regCard]: { message: c.message.trim(), ...(c.templateId ? { template_id: c.templateId } : {}) } as CommandDetail } }
      : {};
    setOrderOpen({
      via_chat: true, chat_note: d.title.trim() ? `${CHAT_NOTE} · ${d.title.trim()}` : CHAT_NOTE,
      ...(e.text.trim() ? { engrave: true, engrave_text: e.text.trim(), engrave_type: e.style === "all" ? "พิมพ์จม" : e.style, engrave_position: e.position, ...(e.font ? { engrave_font: e.font } : {}) } : {}),
      ...card,
    });
  };
  const canOrder = canEdit && (!!d.engrave.text.trim() || !!d.card.message.trim());

  const tabs = [
    { key: "engrave", label: t("สลักชื่อ", "Name engraving"), icon: "i:signature" },
    { key: "card", label: t("การ์ด", "Card"), icon: "i:gift-card" },
  ];
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs text-slate-500"><Link href="/order-ops/instructions" className="hover:underline">{t("คำสั่งพิเศษ & การ์ด", "Special orders & cards")}</Link> ›</div>
          <h1 className="text-xl font-bold text-slate-900">{t("ทำตัวอย่างให้ลูกค้า", "Customer preview")}</h1>
          <p className="max-w-[46rem] text-sm text-slate-500">{t("ลูกค้ายังไม่สั่ง แต่อยากเห็นก่อน — ลองสลักชื่อบนรูปสินค้าจริง หรือทำการ์ด แล้วบันทึก/คัดลอกรูปส่งในแชต · จำในเครื่องนี้ให้เอง 10 อันล่าสุด", "The customer hasn't ordered yet but wants to see it — try the name on the real product photo or make a card, then save/copy the picture into the chat · the last 10 are remembered on this computer")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRecentOpen(true)} className={btn}><Icon value="i:history" /> {t("ตัวอย่างล่าสุด", "Recent previews")}{recent.length ? ` (${recent.length})` : ""}</button>
          <button type="button" onClick={startNew} className={btn}><Icon value="i:plus" /> {t("ตัวอย่างใหม่", "New preview")}</button>
          {canEdit && (
            <button type="button" onClick={openOrder} disabled={!canOrder} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              title={canOrder ? t("เปิดฟอร์มคำสั่งพิเศษพร้อมชื่อ/แบบ/การ์ดจากตัวอย่างนี้ — เลือกออเดอร์แล้วกดบันทึก", "Open the special-order form filled from this preview — pick the order, then save") : t("ใส่ชื่อสลักหรือข้อความการ์ดก่อน", "Enter a name or a card message first")}>
              <Icon value="i:clipboard-check" /> {t("ลูกค้าสั่งแล้ว → สร้างคำสั่งพิเศษ", "Customer ordered → create special order")}
            </button>
          )}
        </div>
      </div>

      <div className="mb-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,260px)]">
        <label className="text-xs text-slate-500">{t("ลูกค้า / โน้ตไว้จำ (ไม่ขึ้นบนรูป)", "Customer / note to remember (not on the picture)")}
          <input value={d.title} onChange={(e) => setD((x) => ({ ...x, title: e.target.value }))} maxLength={120} className={`${inputCls} mt-1`} placeholder={t("เช่น คุณแอน LINE · กระเป๋าของขวัญวันเกิด", "e.g. Ann on LINE · birthday gift wallet")} />
        </label>
        <label className="text-xs text-slate-500">{t("แบรนด์ (หัวแผ่น + แม่แบบการ์ด)", "Brand (sheet header + card templates)")}
          <BrandSelect brands={brands.map((b) => ({ id: b.id, name: t(b.name, b.name_en || b.name) }))} value={d.brandId ?? ""} onChange={(id) => { brandPicked.current = true; setD((x) => ({ ...x, brandId: id || null })); }}
            emptyLabel={t("— ไม่ระบุ —", "— None —")} className="mt-1 h-9 w-full" />
        </label>
      </div>

      <div className="mb-3 flex items-center gap-2">
        <ScrollTabs items={tabs} activeKey={d.tab} onChange={(k) => setD((x) => ({ ...x, tab: k as PreviewTab }))} className="min-w-0 flex-1" ariaLabel={t("ชนิดตัวอย่าง", "Preview type")} />
        {d.tab === "card" && canManage && (
          <button type="button" onClick={() => setCardSettings("phrases")} className={`${btn} shrink-0`} title={t("ตั้งค่าข้อความสำเร็จรูปและแม่แบบการ์ด", "Ready-made messages and card templates")} aria-label={t("ตั้งค่าการ์ด", "Card settings")}>
            <Icon value="i:settings" /> <span className="max-sm:hidden">{t("ตั้งค่าการ์ด", "Card settings")}</span>
          </button>
        )}
      </div>

      {d.tab === "engrave" ? (
        <EngraveTab value={d.engrave} onChange={patchEngrave} brand={brand} onBrandGuess={onBrandGuess} specials={specials} fonts={fonts}
          dateLabel={dateLabel} fileName={previewFileName("engrave", d, isTh)} showHeader={showHeader} onShowHeader={setShowHeader}
          onExported={() => save(d)} onSetup={setSetupCode} />
      ) : (
        <CardTab value={d.card} onChange={patchCard} brandId={d.brandId} options={options} customerName={d.engrave.text.trim()}
          fileName={previewFileName("card", d, isTh)} onExported={() => save(d)}
          settings={cardSettings} onSettings={canManage ? setCardSettings : undefined} onOptionsChanged={reloadOptions} />
      )}

      {recentOpen && (
        <ERPModal open onClose={() => setRecentOpen(false)} title={t("ตัวอย่างล่าสุด (ในเครื่องนี้)", "Recent previews (this computer)")} size="md">
          {recent.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">{t("ยังไม่มีตัวอย่าง — เริ่มพิมพ์แล้วระบบจำให้เอง", "No previews yet — start typing and it's remembered automatically")}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {recent.map((x) => (
                <li key={x.id} className={`flex items-center gap-2 py-2 ${x.id === d.id ? "bg-sky-50/60" : ""}`}>
                  <Icon value={x.tab === "card" ? "i:gift-card" : "i:signature"} className="shrink-0 text-slate-400" />
                  <button type="button" onClick={() => openDraft(x)} className="min-w-0 flex-1 text-left">
                    <div className="truncate text-sm font-medium text-slate-800">{draftLabel(x)}</div>
                    <div className="text-[11px] text-slate-500">{x.at ? formatDateTime(new Date(x.at).toISOString()) : ""}{x.id === d.id ? ` · ${t("เปิดอยู่", "Open now")}` : ""}</div>
                  </button>
                  <button type="button" onClick={() => openDraft(x)} className="inline-flex h-8 items-center rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700 hover:bg-slate-50">{t("เปิดแก้ต่อ", "Open")}</button>
                  <button type="button" onClick={() => removeDraft(x)} aria-label={t("ลบตัวอย่างนี้", "Delete this preview")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Icon name="trash" className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11px] text-slate-400">{t(`จำ ${PREVIEW_DRAFT_LIMIT} อันล่าสุดในเครื่อง/เบราว์เซอร์นี้เท่านั้น · ไม่ขึ้นฐานข้อมูล · ลบแล้วกดย้อนกลับได้`, `Keeps the last ${PREVIEW_DRAFT_LIMIT} on this computer/browser only · not saved to the database · deleting can be undone`)}</p>
        </ERPModal>
      )}

      {orderOpen && (
        <InstructionForm row={null} prefill={orderOpen} options={options} onOptionsChanged={reloadOptions} readOnly={!canEdit} canDelete={canDelete}
          onClose={() => setOrderOpen(null)}
          onSaved={() => { setOrderOpen(null); toast.success(t("สร้างคำสั่งพิเศษแล้ว — ดูได้ที่ คำสั่งพิเศษ & การ์ด", "Special order created — see Special orders & cards")); }}
          onOpenExisting={(id) => { setOrderOpen(null); router.push(`/order-ops/instructions?s=orders&open=${id}`); }} />
      )}

      {setupCode && (
        <EngraveSetupModal open onClose={() => setSetupCode(null)} sku={setupCode} sample={d.engrave.text}
          type={d.engrave.style === "all" ? "พิมพ์จม" : d.engrave.style} position={d.engrave.position} />
      )}
    </>
  );
}
