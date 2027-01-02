"use client";
/**
 * 🏪 แท็บ "จากแผน" (ซ้ายของตัวแต่งร้าน) — แผนคอนเทนต์ที่ลงร้าน กด + = เป็นบล็อกในหน้าร้านจำลอง
 * อยู่ในเวอร์ชันนี้แล้ว = ป้าย "ใส่แล้ว" (กดไปที่บล็อก) · อยู่ในเวอร์ชันอื่นแล้ว = ป้ายเตือน แต่ยังดึงซ้ำได้
 * ข้อมูล: /api/storefront-designs/plan-items · แปลงเป็นบล็อก = lib/storefront-plan
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { r2ImageUrl } from "@/lib/r2-image";
import { blockDef, type StorefrontBlock } from "@/lib/storefront-blocks";
import { planBlockKind, type StorefrontPlanItem } from "@/lib/storefront-plan";
import { storefrontName } from "./api";

/** ลิงก์เปิดแผนในปฏิทินคอนเทนต์ */
export const planHref = (contentId: string) => `/tasks/content-calendar?content=${contentId}`;

export function PlanLibrary({ items, error, onRetry, blocks, designId, onAdd, onShow, disabled }: {
  /** null = กำลังโหลด */
  items: StorefrontPlanItem[] | null;
  error?: string | null;
  onRetry: () => void;
  blocks: StorefrontBlock[];
  designId: string;
  onAdd: (item: StorefrontPlanItem) => void;
  onShow: (blockId: string) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  if (error) return <ErrorState title={error} onRetry={onRetry} />;
  if (!items) return <LoadingState rows={3} />;
  if (!items.length) {
    return <EmptyState title={t("ยังไม่มีแผนที่ลงร้าน", "No shop plans yet")}
      hint={t("วางแผนในปฏิทินคอนเทนต์ แล้วเลือกช่องทาง Shopee / Lazada / TikTok Shop หรือประเภทงาน “แบนเนอร์หน้าร้าน”", "Plan one in the content calendar with Shopee / Lazada / TikTok Shop, or the “Shop banner” job type")}
      action={{ label: t("เปิดปฏิทินคอนเทนต์", "Open content calendar"), onClick: () => window.open("/tasks/content-calendar", "_blank", "noopener") }} />;
  }
  const s = q.trim().toLowerCase();
  const shown = s ? items.filter((x) => [x.title, x.content_no, x.campaign_label, ...x.products.map((p) => p.code)].some((v) => (v ?? "").toLowerCase().includes(s))) : items;
  return (
    <div className="space-y-1.5">
      {items.length > 6 && (
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นแผน", "Search plans")} aria-label={t("ค้นแผน", "Search plans")}
          className="h-8 w-full rounded-lg border border-slate-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-violet-100" />
      )}
      {!shown.length && <p className="py-6 text-center text-xs text-slate-400">{t("ไม่พบแผนที่ค้นหา", "No plans match")}</p>}
      {shown.map((x) => {
        const def = blockDef(planBlockKind(x));
        const here = blocks.find((b) => b.plan_content_id === x.id);
        const others = x.used_in.filter((u) => u.design_id !== designId);
        const real = x.images[0] ?? Object.values(x.shop_images)[0]?.[0];
        const isRef = !real && !!x.ref_images[0];
        const src = r2ImageUrl(real ?? x.ref_images[0] ?? x.products[0]?.image_key ?? null, 80);
        return (
          <div key={x.id} className="flex items-start gap-2 rounded-md border border-slate-100 p-1.5 hover:border-violet-200">
            {src ? <img src={src} alt="" title={isRef ? t("รูปอ้างอิง ยังไม่มีรูปจริง", "Reference — no real image yet") : undefined} className={`h-10 w-10 shrink-0 rounded object-cover ${isRef ? "border border-dashed border-amber-400 opacity-80" : ""}`} /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-300"><Icon value="i:photo" /></span>}
            <div className="min-w-0 flex-1">
              <a href={planHref(x.id)} target="_blank" rel="noreferrer" title={`${x.title} — ${t("เปิดแผนนี้ (แท็บใหม่)", "Open this plan (new tab)")}`}
                className="block truncate text-[12px] font-medium text-slate-800 hover:text-violet-700 hover:underline">{x.title || x.content_no}</a>
              <div className="truncate text-[11px] text-slate-500">{def ? t(def.th, def.en) : ""}{x.date ? ` · ${new Date(x.date).toLocaleDateString(t("th-TH", "en-GB"), { day: "numeric", month: "short", timeZone: "Asia/Bangkok" })}` : ""}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                {x.shops.map((p) => <PlatformIcon key={p} code={p} size={14} />)}
                {others.length > 0 && (
                  <span title={others.map((u) => storefrontName(t, u)).join(" · ")} className="rounded-full border border-amber-200 bg-amber-50 px-1.5 text-[10px] text-amber-700">
                    {t("ใช้ในหน้าร้านแล้ว", "Already in a shop page")}{others.length > 1 ? ` ${others.length}` : ""}
                  </span>
                )}
              </div>
            </div>
            {here ? (
              <button type="button" onClick={() => onShow(here.id)} title={t("ไปที่บล็อกนี้", "Go to this block")}
                className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-full border border-emerald-200 bg-emerald-50 px-2 text-[10.5px] font-medium text-emerald-700"><Icon value="i:check" />{t("ใส่แล้ว", "Added")}</button>
            ) : (
              <button type="button" disabled={disabled} onClick={() => onAdd(x)} aria-label={t(`ใส่ "${x.title}" เข้าหน้าร้าน`, `Add "${x.title}" to the shop page`)} title={t("ใส่เข้าหน้าร้าน", "Add to the shop page")}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-violet-200 text-violet-700 hover:bg-violet-50 disabled:opacity-40"><Icon value="i:plus" /></button>
            )}
          </div>
        );
      })}
    </div>
  );
}
