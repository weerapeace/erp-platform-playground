"use client";
/**
 * 🏪 คลังบล็อก (ซ้ายของตัวแต่งร้าน) — แบ่งหมวด พับได้ (ค่าเริ่ม = เปิดหมวดแรก) · ปุ่มเปิด/พับทั้งหมด · กรอง "ใช้ได้ทุกร้าน"
 * ใต้ชื่อบล็อก = โลโก้ 3 ร้าน (มี = สี · ไม่มี = จาง + ขีดฆ่า) · โควต้า n/max ของร้านที่ดูอยู่ (เต็ม = จาง + เตือน)
 * ร้านที่ดูอยู่ไม่มีบล็อกนี้ → บอกตัวแทนที่แนะนำ
 */
import { useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { PlatformDoneLogo } from "./version-list";
import {
  STOREFRONT_BLOCKS, STOREFRONT_PLATFORMS, PLATFORM_LABEL, blockCategories, isAllPlatforms, quotaUse, suggestAlt, slotName,
  type StorefrontBlock, type StorefrontBlockDef, type StorefrontPlatform,
} from "@/lib/storefront-blocks";

export function BlockLibrary({ blocks, platform, onAdd, disabled }: {
  blocks: StorefrontBlock[];
  platform: StorefrontPlatform;
  onAdd: (def: StorefrontBlockDef) => void;
  disabled?: boolean;
}) {
  const t = useT();
  const cats = blockCategories();
  const [open, setOpen] = useState<Set<string>>(() => new Set([cats[0].key]));
  const [allOnly, setAllOnly] = useState(false);
  const used = useMemo(() => quotaUse(blocks, platform), [blocks, platform]);
  const allOpen = open.size === cats.length;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setAllOnly((v) => !v)}
          className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] ${allOnly ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>
          <Icon value={allOnly ? "i:check" : "i:building-store"} />{t("ใช้ได้ทุกร้าน", "All shops")}
        </button>
        <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(cats.map((c) => c.key)))}
          className="ml-auto text-[11px] text-violet-700 hover:underline">{allOpen ? t("พับทั้งหมด", "Collapse all") : t("เปิดทั้งหมด", "Expand all")}</button>
      </div>
      {cats.map((c) => {
        const list = STOREFRONT_BLOCKS.filter((b) => b.category === c.key && (!allOnly || isAllPlatforms(b)))
          // ใช้ได้ทุกร้านขึ้นก่อน (เจ้าของเลือก "เลือกบล็อกที่ใช้ได้ทุกร้านก่อน")
          .sort((a, b) => Number(isAllPlatforms(b)) - Number(isAllPlatforms(a)));
        if (!list.length) return null;
        const isOpen = open.has(c.key);
        return (
          <div key={c.key} className="rounded-lg border border-slate-200">
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n; })}
              className="flex w-full items-center gap-1.5 px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50">
              <Icon value={c.icon} className="text-slate-500" />{c.label}<span className="font-normal text-slate-400">· {list.length}</span>
              <Icon value={isOpen ? "i:chevron-up" : "i:chevron-down"} className="ml-auto text-slate-400" />
            </button>
            {isOpen && (
              <div className="space-y-1 border-t border-slate-100 p-1.5">
                {list.map((b) => {
                  const slot = b.platforms[platform];
                  const q = used.get(b.kind);
                  const n = q?.used ?? 0;
                  const full = !!slot && n >= slot.max;
                  const alt = !slot ? suggestAlt(b.kind, platform) : null;
                  return (
                    <button key={b.kind} type="button" disabled={disabled} onClick={() => onAdd(b)}
                      title={`${t(b.hint_th, b.hint_en)}${full ? t(" · โควต้าร้านนี้เต็มแล้ว", " · this shop's quota is full") : ""}`}
                      className={`group w-full rounded-md border px-2 py-1.5 text-left transition-colors ${full || !slot ? "border-slate-100 bg-slate-50/60 opacity-60" : "border-slate-100 hover:border-violet-300 hover:bg-violet-50/50"}`}>
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-slate-800">{t(b.th, b.en)}</span>
                        {slot && <span className={`shrink-0 rounded px-1 text-[10px] tabular-nums ${full ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-500"}`}>{n}/{slot.max}</span>}
                        <Icon value="i:plus" className="shrink-0 text-slate-300 group-hover:text-violet-600" />
                      </div>
                      <div className="mt-0.5 flex items-center gap-1">
                        {STOREFRONT_PLATFORMS.map((p) => (
                          <PlatformDoneLogo key={p} code={p} size={14} done={!!b.platforms[p]}
                            title={b.platforms[p] ? `${PLATFORM_LABEL[p]}: ${slotName(b.platforms[p]!)}${b.platforms[p]!.unsure ? t(" (ชื่อรอยืนยัน)", " (name unconfirmed)") : ""} · max ${b.platforms[p]!.max}` : `${PLATFORM_LABEL[p]}: ${t("ไม่มีบล็อกนี้", "not available")}`} />
                        ))}
                        {b.smart && <span className="ml-1 text-[10px] text-amber-600">{t("ร้านเลือกเอง", "auto")}</span>}
                      </div>
                      {alt && <div className="mt-0.5 truncate text-[10px] text-violet-600">{PLATFORM_LABEL[platform]} {t("ไม่มี → ใช้", "lacks it → use")} {t(alt.th, alt.en)}</div>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
