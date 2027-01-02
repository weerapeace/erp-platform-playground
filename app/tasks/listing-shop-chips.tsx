"use client";

// ============================================================
// ป้ายร้านของชุด ② "ลงแพลตฟอร์ม" ในลิ้นชักงาน (เจ้าของเลือก 2027-01-02 แบบ A1 + ข้อ 1, 2, 3, 5)
//  • ร้านที่ค้าง → กดป้ายเปิดเมนู: ไม่ต้องอัปเดต (งานนี้) · เปิดไปแก้ · ไม่ลงร้านนี้ (ทุกงานของสินค้า · ถามยืนยันก่อน)
//  • ร้านที่กดผ่านไว้ → กากบาทเล็กท้ายป้าย = ยกเลิก · ชี้ค้าง/แตะป้าย = ใครกด เมื่อไร กดแล้วเกิดอะไร
//  • ตัวบันทึกอยู่ที่ task-readiness-bar · กติกา = lib/task-listing-check
// ============================================================
import { useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { HoverCardWrap } from "@/components/hover-card";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useLang, useT } from "@/components/i18n";
import { useCanHover } from "@/lib/use-can-hover";
import { waiveLabel, type ListingShopItem } from "@/lib/task-listing-check";

const CHIP = "inline-flex min-h-7 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-left";
const MENU = "flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-[12.5px] text-slate-700 hover:bg-slate-50";

export function ListingShopChips({ mode, shops, productCodes, busy, canNotSold, onWaive, onNotSold, onUndo, onOpen }: {
  mode: string;
  shops: ListingShopItem[];
  /** รหัสสินค้าของงาน (โชว์ในหน้าถามยืนยัน) */
  productCodes: (it: ListingShopItem) => string;
  busy: boolean;
  /** ตั้ง "ไม่ลงร้านนี้" ได้ไหม (รู้จักร้านนี้ในระบบลงสินค้า) */
  canNotSold: (it: ListingShopItem) => boolean;
  onWaive: (items: ListingShopItem[]) => void;
  onNotSold: (it: ListingShopItem) => Promise<void>;
  onUndo: (it: ListingShopItem) => void;
  onOpen: (it: ListingShopItem) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const canHover = useCanHover();   // เมาส์ = ชี้ค้าง · จอสัมผัส = แตะป้าย
  const [ask, setAsk] = useState<ListingShopItem | null>(null);
  const w = waiveLabel(mode);
  const open = shops.filter((s) => s.state === "missing" || s.state === "pending");

  const when = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const details = (it: ListingShopItem) => {
    const waived = it.mark?.kind === "waived";
    return (
      <div className="space-y-1 text-[12px] leading-relaxed text-slate-600">
        <p className="font-medium text-slate-800">{it.label} · {t(it.detail, it.detail_en)}</p>
        {(it.mark?.by || it.mark?.at) && <p>{t("กดโดย", "Set by")} {it.mark?.by || t("ไม่ทราบชื่อ", "unknown")}{it.mark?.at ? ` · ${when(it.mark.at)}` : ""}</p>}
        {waived && it.was && <p>{t("ตอนนี้บนร้าน", "On the shop now")}: {t(it.was, it.was_en || it.was)}</p>}
        <p className="text-slate-500">{waived
          ? t("นับว่าผ่านเฉพาะงานนี้ ไม่ได้แก้อะไรบนร้าน", "Counts as done for this task only. Nothing on the shop changed.")
          : t("ตั้งใจไม่ขายร้านนี้ มีผลกับทุกงานของสินค้า", "Not sold on this shop, for every task of this product.")}</p>
      </div>
    );
  };

  return (
    <>
      {shops.map((it) => {
        const label = `${it.label} · ${t(it.detail, it.detail_en)}`;
        if (it.state === "ok") return <span key={it.shop} className={`${CHIP} border-emerald-200 bg-emerald-50 text-emerald-700`}><Icon value="i:check" /> {label}</span>;
        if (it.state === "skipped") {
          const waived = it.mark?.kind === "waived";
          const cancel = t(`ยกเลิก "${it.detail}" ของ ${it.label}`, `Cancel "${it.detail_en}" for ${it.label}`);
          return (
            <HoverCardWrap key={it.shop} enabled details={() => details(it)} className="inline-flex">
              <span data-shop-chip={it.shop} className={`${CHIP} pr-0.5 ${waived ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
                {canHover ? <span className="inline-flex items-center gap-1"><Icon value={waived ? "i:check" : "i:ban"} /> {label}</span> : <Popover panelClassName="w-64 p-3" width={256} trigger={(toggle) => <button type="button" onClick={toggle} className="inline-flex items-center gap-1 text-left"><Icon value={waived ? "i:check" : "i:ban"} /> {label}</button>}>
                  {(close) => (
                    <div className="space-y-2">
                      {details(it)}
                      <button type="button" disabled={busy} onClick={() => { close(); onUndo(it); }} className="h-9 w-full rounded-md border border-slate-200 text-[12.5px] text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("ยกเลิก กลับมาเช็กตามปกติ", "Cancel and check again")}</button>
                    </div>
                  )}
                </Popover>}
                <button type="button" disabled={busy} onClick={() => onUndo(it)} aria-label={cancel}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full opacity-60 hover:bg-white hover:opacity-100 focus-visible:opacity-100 disabled:opacity-30 max-sm:h-8 max-sm:w-8"><Icon value="i:x" /></button>
              </span>
            </HoverCardWrap>
          );
        }
        const pending = it.state === "pending";
        return (
          <Popover key={it.shop} panelClassName="w-72 p-1" width={288}
            trigger={(toggle, on) => (
              <button type="button" data-shop-chip={it.shop} disabled={busy} onClick={toggle} aria-expanded={on} title={t("กดเพื่อเลือกว่าจะทำอะไรกับร้านนี้", "Click to choose what to do with this shop")}
                className={`${CHIP} disabled:opacity-50 ${pending ? "border-slate-200 text-slate-500 hover:bg-slate-50" : "border-violet-200 bg-violet-50 text-violet-800 hover:bg-violet-100"}`}>
                {pending ? "…" : <Icon value="i:x" />} {label} <Icon value="i:chevron-down" />
              </button>
            )}>
            {(close) => (
              <div>
                <button type="button" onClick={() => { close(); onWaive([it]); }} className={MENU}>
                  <Icon value="i:check" className="mt-0.5" /><span>{t(w.th, w.en)}<span className="block text-[11px] text-slate-400">{t("มีผลแค่งานนี้ ไม่แก้อะไรบนร้าน", "This task only. Nothing on the shop changes.")}</span></span>
                </button>
                <button type="button" onClick={() => { close(); onOpen(it); }} className={MENU}><Icon value="i:edit" className="mt-0.5" /><span>{t("เปิดไปแก้ที่แท็บร้าน", "Open the product's shops tab")}</span></button>
                {canNotSold(it) && (
                  <button type="button" onClick={() => { close(); setAsk(it); }} className={`${MENU} border-t border-slate-100`}>
                    <Icon value="i:ban" className="mt-0.5" /><span>{t("ไม่ลงร้านนี้", "Not listed here")}<span className="block text-[11px] text-slate-400">{t("มีผลกับทุกงานของสินค้านี้", "Applies to every task of this product")}</span></span>
                  </button>
                )}
              </div>
            )}
          </Popover>
        );
      })}
      {open.length > 0 && (
        <button type="button" data-waive-all disabled={busy} onClick={() => onWaive(open)}
          title={t("ร้านที่ยังค้างนับว่าผ่านทั้งหมด เฉพาะงานนี้ ไม่แก้อะไรบนร้าน ยกเลิกได้", "All remaining shops count as done for this task only. Nothing on the shops changes. Can be undone.")}
          className="min-h-7 rounded-full border border-emerald-300 bg-white px-2.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50">
          {mode === "edit_color" ? t(`ไม่ต้องอัปเดตทุกร้าน (${open.length})`, `No update needed on all shops (${open.length})`) : t(`ผ่านทุกร้าน เฉพาะงานนี้ (${open.length})`, `Pass all shops for this task (${open.length})`)}
        </button>
      )}
      {ask && (
        <ConfirmDialog open onClose={() => setAsk(null)} loading={busy}
          title={t(`ไม่ลง ${ask.label} ใช่ไหม`, `Don't list on ${ask.label}?`)}
          message={t(`${productCodes(ask)} จะถูกตั้งว่าไม่ขายบน ${ask.label} มีผลกับทุกงานของสินค้านี้ ถ้าแค่ไม่อยากแก้ข้อมูลเก่าในงานนี้ ให้ใช้ "${w.th}" แทน`, `${productCodes(ask)} will be marked as not sold on ${ask.label}, for every task of this product. If you only want to skip it in this task, use "${w.en}" instead.`)}
          confirmText={t("ใช่ ไม่ลงร้านนี้", "Yes, don't list here")} cancelText={t("กลับ", "Back")}
          onConfirm={async () => { const it = ask; await onNotSold(it); setAsk(null); }} />
      )}
    </>
  );
}
