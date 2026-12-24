"use client";
/**
 * 💌 วัด/ย่อข้อความการ์ดบนหน้าจอจริง (คู่กับกติกา lib/gift-card-fit) — ของกลาง · เจ้าของเลือก 2026-12-24
 *   fitDoc(doc)         ย่อข้อความลูกค้าให้พอดีช่อง (คืนตัวเดิมถ้าไม่ต้องย่อ)
 *   useFitTick()        เลขที่เปลี่ยนเมื่อฟอนต์โหลดเสร็จ → ใส่ใน deps แล้ววัดใหม่ (ก่อนฟอนต์มา = วัดด้วยฟอนต์สำรอง)
 *   CardFitNote         แถบบอก พอดี / ย่อแล้ว / ล้น + ปุ่ม "ย่อให้พอดีช่อง"
 *   askPrintOverflow    ถามยืนยันก่อนพิมพ์การ์ดที่ข้อความยังล้น (ConfirmDialog กลาง)
 * วัดด้วย textCss ตัวเดียวกับจอ/ใบพิมพ์/PNG ที่ขนาดจริง (96 dpi) → ตัดบรรทัดตรงกับตอนพิมพ์
 */
import { useMemo, useSyncExternalStore } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { askConfirm } from "@/components/modal/ask-dialog";
import { tr } from "@/lib/lang";
import { onBrandFontChange } from "@/lib/brand-font-loader";
import { textCss, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { fitDocWith, fitStateOf, type FitState } from "@/lib/gift-card-fit";

/** css ฟอนต์ Google โหลดเสร็จ (ยิงจาก useCardFonts) */
export const CARD_FONTS_CSS_EVENT = "gcd-fonts-css";
const K = 96 / 25.4;   // px ต่อ มม. ที่ขนาดจริง
const cache = new Map<string, boolean>();
let host: HTMLDivElement | null = null;
let tick = 0;
let wired = false;
const subs = new Set<() => void>();

function wire() {
  if (wired || typeof document === "undefined") return;
  wired = true;
  const changed = () => { cache.clear(); tick += 1; subs.forEach((s) => s()); };
  document.fonts?.addEventListener?.("loadingdone", changed);
  window.addEventListener(CARD_FONTS_CSS_EVENT, changed);
  onBrandFontChange(changed);   // ฟอนต์แบรนด์ลงทะเบียนตอนโหลดเสร็จแล้ว ไม่มี loadingdone
}
function measureHost(): HTMLDivElement {
  if (!host?.isConnected) {
    host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;contain:layout style;";
    host.appendChild(document.createElement("div"));
    document.body.appendChild(host);
  }
  return host;
}

function fits(e: CardEl, size: number): boolean {
  if (!e.style || typeof document === "undefined") return true;
  const s = { ...e.style, size };
  const key = `${e.w}|${e.h}|${size}|${s.font}|${s.bold}|${s.italic}|${s.lineHeight}|${s.letterSpacing}|${e.text ?? ""}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  wire();
  const box = measureHost().firstElementChild as HTMLDivElement;
  const css = textCss(s, K);
  box.style.cssText = "display:block;white-space:pre-wrap;overflow-wrap:anywhere;";
  box.style.width = `${e.w * K}px`;
  box.style.fontFamily = String(css.fontFamily);
  box.style.fontSize = `${css.fontSize}px`;
  box.style.lineHeight = String(css.lineHeight);
  box.style.letterSpacing = `${css.letterSpacing}px`;
  box.style.fontWeight = String(css.fontWeight);
  box.style.fontStyle = String(css.fontStyle);
  box.textContent = e.text ?? "";
  const ok = box.getBoundingClientRect().height <= e.h * K + 1;
  if (cache.size > 4000) cache.clear();
  cache.set(key, ok);
  return ok;
}

export const fitDoc = (doc: CardDoc): CardDoc => fitDocWith(doc, fits);
export const cardFitState = (doc: CardDoc): FitState | null => fitStateOf(doc, fits);

const subscribe = (cb: () => void) => { wire(); subs.add(cb); return () => { subs.delete(cb); }; };
export function useFitTick(): number {
  return useSyncExternalStore(subscribe, () => tick, () => 0);
}

/** แถบใต้ตัวอย่างการ์ด — ไม่มีข้อความลูกค้า = ไม่โชว์ · onFit ไม่ส่ง = ไม่มีปุ่ม */
export function CardFitNote({ doc, onFit, className = "" }: { doc: CardDoc; onFit?: () => void; className?: string }) {
  const t = useT();
  const v = useFitTick();
  const st = useMemo(() => cardFitState(doc), [doc, v]); // eslint-disable-line react-hooks/exhaustive-deps
  const over = st?.state === "over";
  const look = over ? "border-rose-200 bg-rose-50 text-rose-800" : st?.state === "shrunk" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return (
    <div role="status" className={className}>
      {st && (
        <div className={`flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-[12px] ${look}`}>
          <Icon value={over ? "i:alert-triangle" : "i:check"} size={14} className="shrink-0" />
          <span className="min-w-0 flex-1">
            {over
              ? st.atMin ? t(`ย่อเหลือ ${st.size} แล้วยังไม่พอ — ตัดข้อความให้สั้นลง หรือเลือกแม่แบบที่ช่องใหญ่กว่า`, `Still too long at size ${st.size} — shorten the message or pick a template with a bigger box`)
                : t("ข้อความล้นช่อง — ถ้าพิมพ์ตอนนี้อาจขาดหรือทับลาย", "The message is too long for its box — it may be cut off or cover the artwork")
              : st.state === "shrunk" ? t(`ย่อให้พอดีช่องแล้ว จาก ${st.from} เหลือ ${st.size}`, `Shrunk to fit: ${st.from} → ${st.size}`)
                : t(`ข้อความพอดีช่อง · ขนาด ${st.size}`, `The message fits · size ${st.size}`)}
          </span>
          {over && !st.atMin && onFit && (
            <button type="button" onClick={onFit} className="shrink-0 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-[12px] font-medium text-rose-700 hover:bg-rose-100">{t("ย่อให้พอดีช่อง", "Shrink to fit")}</button>
          )}
        </div>
      )}
    </div>
  );
}

/** ก่อนพิมพ์: มีการ์ดที่ข้อความล้น → ถามยืนยัน · true = พิมพ์ต่อ */
export async function askPrintOverflow(items: { label: string; doc: CardDoc }[]): Promise<boolean> {
  const bad = items.filter((x) => cardFitState(x.doc)?.state === "over");
  if (!bad.length) return true;
  const names = bad.slice(0, 5).map((x) => x.label).join(", ") + (bad.length > 5 ? " …" : "");
  return askConfirm({
    title: tr(`ข้อความล้นช่อง ${bad.length} ใบ`, `${bad.length} card(s) with text that doesn't fit`),
    message: tr(`การ์ด ${names} ข้อความยาวเกินช่อง พิมพ์แล้วอาจขาดหรือทับลาย — แก้ก่อนได้ที่หน้าเขียนการ์ด`, `The message on ${names} is too long for its box and may be cut off or cover the artwork. You can fix it on the card page first.`),
    confirmText: tr("พิมพ์ทั้งที่ล้น", "Print anyway"), cancelText: tr("กลับไปแก้", "Go back"),
  });
}
