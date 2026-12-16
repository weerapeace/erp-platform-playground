"use client";
/**
 * เลือกรูปที่ใช้ในวิดีโอ จากทุกแหล่งของสินค้า (เรื่อง ค · เจ้าของเลือก 2026-12-16) — อยู่ในหน้าต่างสินค้า (item-modal)
 *   แหล่ง: สีนี้ · รูปรุ่น · สีอื่นในรุ่น · รูปคำอธิบาย · รูปบนเว็บ (แยกร้าน/โฟลเดอร์) — GET /api/promo-video/images
 *   + ปุ่ม "คลังไฟล์ทั้งหมด" = ของกลาง AssetPicker (ค้นด้วยรหัสสินค้า · อัลบั้ม · ใบออกแบบ · ทุกที่ในคลัง)
 *   เลือกแล้วเปลี่ยนแค่รูปในงานวิดีโอนี้ (image_key) — รูปสินค้าในระบบไม่เปลี่ยน · ย้อนกลับได้จากแจ้งเตือนมุมจอ
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { AssetPicker } from "@/components/asset-picker";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { r2ImageUrl } from "@/lib/r2-image";
import { listItemImages } from "@/lib/promo-video/client";
import { imageGroupSource, type ItemImagesData } from "@/lib/promo-video/image-sources";

type Filter = "all" | "system" | "web";

export function ItemImagePicker({ skuId, code, current, canEdit, onPick }: {
  skuId: string; code: string; current: string | null; canEdit: boolean; onPick: (key: string) => void;
}) {
  const t = useT();
  const { can } = useAuth();
  const [data, setData] = useState<ItemImagesData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [libOpen, setLibOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setData(null); setErr(null);
    listItemImages(skuId).then((d) => { if (alive) setData(d); }).catch((e) => { if (alive) setErr((e as Error).message); });
    return () => { alive = false; };
  }, [skuId]);

  const groups = (data?.groups ?? []).filter((g) => filter === "all" || imageGroupSource(g.key) === filter);
  const count = (f: Filter) => (data?.groups ?? []).filter((g) => f === "all" || imageGroupSource(g.key) === f).reduce((n, g) => n + g.images.length, 0);
  const chip = (f: Filter, label: string) => (
    <button key={f} data-tab-key={f} onClick={() => setFilter(f)} aria-pressed={filter === f}
      className={`h-7 shrink-0 rounded-full border px-2.5 text-[12px] ${filter === f ? "border-[var(--ui-info-text)] bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text-2)] hover:bg-[var(--ui-page)]"}`}>
      {label} {data ? <span className="tabular-nums opacity-70">{count(f)}</span> : null}
    </button>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="text-[13px] font-semibold text-[var(--ui-text)]">{t("เลือกรูปที่ใช้", "Choose the photo")}</div>
        <span className="text-[11.5px] text-[var(--ui-muted)]">{t("แตะรูป = ใช้ในวิดีโอนี้", "Tap a photo to use it")}</span>
        {canEdit && can("assets.view") && (
          <button className="ml-auto h-7 shrink-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-2 text-[12px] hover:bg-[var(--ui-page)]" onClick={() => setLibOpen(true)}>
            <Icon name="folder" /> {t("คลังไฟล์ทั้งหมด", "Whole library")}
          </button>
        )}
      </div>
      <ScrollTabRow activeKey={filter} ariaLabel={t("แหล่งรูป", "Photo source")}>
        {chip("all", t("ทั้งหมด", "All"))}
        {chip("system", t("รูปในระบบ", "In the ERP"))}
        {chip("web", t("รูปบนเว็บ", "On the website"))}
      </ScrollTabRow>
      <div className="max-h-[300px] space-y-2.5 overflow-y-auto overscroll-contain pr-1">
        {err && <div className="text-[12px] text-[var(--ui-danger-text)]">{t("โหลดรูปไม่สำเร็จ", "Couldn't load photos")} · {err}</div>}
        {!data && !err && <div className="text-[12px] text-[var(--ui-muted)]">{t("กำลังรวมรูปทุกแหล่ง…", "Gathering photos from every source…")}</div>}
        {data && groups.length === 0 && <div className="text-[12px] text-[var(--ui-muted)]">{filter === "web" ? t("รุ่นนี้ยังไม่มีรูปบนเว็บ", "No website photos for this model yet") : t("ยังไม่มีรูปในแหล่งนี้ — ลองคลังไฟล์ทั้งหมด", "No photos here yet — try the whole library")}</div>}
        {groups.map((g) => (
          <div key={g.key}>
            <div className="mb-1 text-[11.5px] font-medium text-[var(--ui-text-2)]">{t(g.label, g.label_en)} <span className="text-[var(--ui-muted)]">· {g.images.length}</span></div>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6">
              {g.images.map((im) => {
                const on = im.key === current;
                return (
                  <button key={im.key} disabled={!canEdit} onClick={() => { if (!on) onPick(im.key); }} title={im.title || im.key}
                    className={`relative aspect-square overflow-hidden rounded-lg border bg-[var(--ui-page)] ${on ? "border-[var(--ui-accent)] ring-2 ring-[var(--ui-accent)]/40" : "border-[var(--ui-border-soft)] hover:border-[var(--ui-border-strong)]"} disabled:cursor-default`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r2ImageUrl(im.key, 200) ?? ""} alt="" loading="lazy" className="h-full w-full object-contain" />
                    {on && <span className="absolute right-1 top-1 rounded-full bg-[var(--ui-accent)] px-1 text-[10px] text-white"><Icon name="check" /></span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {libOpen && (
        <AssetPicker open onClose={() => setLibOpen(false)} typeFilter="image" defaultSearch={code}
          title={t("เลือกรูปจากคลังไฟล์", "Pick from the library")} contextLabel={t(`ใช้ในวิดีโอ · ${code}`, `For the video · ${code}`)}
          onSelect={(assets) => { setLibOpen(false); const a = assets[0]; if (a?.r2_key) onPick(a.r2_key); }} />
      )}
    </div>
  );
}
