"use client";
/**
 * เปลี่ยนแบรนด์ของโพสต์จากป้ายบนหัวป๊อป (เจ้าของเลือกแบบ A · 2026-12-24) — คู่มือ docs/content-brand-change.md
 *   BrandChip         ป้ายแบรนด์ · PC ดับเบิลคลิก / จอสัมผัสแตะครั้งเดียว / คีย์บอร์ด Enter
 *   BrandChangeModal  เลือกแบรนด์ → ดูผล (เพจ · แคปชั่นก่อน/หลัง · อัลบั้ม) → ยืนยัน
 *   BrandMismatchBar  เตือนเมื่อแบรนด์โพสต์ไม่ตรงกับแบรนด์สินค้า
 * ใช้ของกลาง: ERPModal · BrandMark · PlatformIcon · Icon · lib/brand-text-swap
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { BrandMark } from "@/components/brand-mark";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { swapBrandText, swapBrandHashtags } from "@/lib/brand-text-swap";
import { getContentAlbum } from "@/components/asset-library/contents/api";
import { getMetaConnMap, type BrandOption, type ContentCaption, type MetaConnMap } from "../data";
import { platformLabel, platformMeta } from "../use-options";

export type BrandChangeAlbum = { id: string; brandId: string | null };
export type BrandChangeResult = { brandId: string; captions: ContentCaption[] | null; album: BrandChangeAlbum | null };

export function BrandChip({ brand, editable, lockedReason, onEdit }: {
  brand: BrandOption | null; editable: boolean; lockedReason?: string | null; onEdit: () => void;
}) {
  const t = useT();
  const pointer = useRef<string>("mouse");
  const cls = `inline-flex items-center gap-1 text-[11px] rounded-full px-2 py-0.5 border ${brand ? "bg-violet-50 text-violet-800 border-violet-200" : "text-slate-400 border-slate-200"}`;
  const inner = (<><span className="h-2 w-2 rounded-full" style={{ background: brand?.color || "#cbd5e1" }} />{brand?.name ?? t("ยังไม่ระบุแบรนด์", "No brand")}</>);
  if (!editable) return <span className={cls} title={lockedReason ?? t("แบรนด์", "Brand")}>{inner}</span>;
  return (
    <button type="button" title={t("ดับเบิลคลิกเพื่อเปลี่ยนแบรนด์ (มือถือแตะครั้งเดียว)", "Double-click to change brand (tap once on phone)")}
      onPointerDown={(e) => { pointer.current = e.pointerType; }}
      onClick={(e) => { if (e.detail === 0 || pointer.current === "touch" || pointer.current === "pen") onEdit(); }}
      onDoubleClick={() => { if (pointer.current === "mouse") onEdit(); }}
      className={`${cls} select-none touch-manipulation hover:border-violet-400 max-sm:min-h-8 max-sm:px-3`}>
      {inner}<Icon value="i:pencil" className="opacity-60" />
    </button>
  );
}

export function BrandMismatchBar({ postBrand, productBrand, editable, onUse }: {
  postBrand: BrandOption | null; productBrand: BrandOption | null; editable: boolean; onUse: () => void;
}) {
  const t = useT();
  if (!postBrand || !productBrand || postBrand.id === productBrand.id) return null;
  return (
    <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800 flex items-center gap-2 flex-wrap">
      <Icon value="i:alert-triangle" />
      <span className="min-w-0">{t(`โพสต์นี้เป็นแบรนด์ ${postBrand.name} แต่สินค้าที่ผูกเป็น ${productBrand.name}`, `This post is ${postBrand.name}, but the linked product is ${productBrand.name}`)}</span>
      {editable && <button type="button" onClick={onUse} className="font-medium text-violet-700 hover:underline max-sm:min-h-8">{t("ใช้แบรนด์ของสินค้า", "Use product brand")}</button>}
    </div>
  );
}

export function BrandChangeModal({ brands, current, initialPick, caps, postedPlatforms, albumId, canEditAlbum, queued, onClose, onConfirm }: {
  brands: BrandOption[]; current: string | null; initialPick?: string | null;
  caps: ContentCaption[]; postedPlatforms: string[]; albumId: string | null; canEditAlbum: boolean; queued: boolean;
  onClose: () => void; onConfirm: (r: BrandChangeResult) => Promise<void>;
}) {
  const t = useT();
  const [pick, setPick] = useState<string | null>(initialPick ?? null);
  const [conn, setConn] = useState<MetaConnMap | null>(null);
  const [album, setAlbum] = useState<(BrandChangeAlbum & { name: string }) | null>(null);
  const [swap, setSwap] = useState(true);
  const [withAlbum, setWithAlbum] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; getMetaConnMap().then((m) => { if (live) setConn(m); }); return () => { live = false; }; }, []);
  useEffect(() => {
    if (!albumId || !canEditAlbum) return;
    let live = true;
    getContentAlbum(albumId, true).then((a) => { if (live) setAlbum({ id: a.id, brandId: a.brand_id, name: a.name }); }).catch(() => { /* เปิดอัลบั้มไม่ได้ = ไม่โชว์ตัวเลือกนี้ */ });
    return () => { live = false; };
  }, [albumId, canEditAlbum]);

  const from = brands.find((b) => b.id === current) ?? null;
  const to = brands.find((b) => b.id === pick) ?? null;
  // แคปชั่นที่จะเปลี่ยน — แพลตฟอร์มที่โพสต์ไปแล้วไม่แตะ (ให้ตรงกับที่ลงจริง)
  const diffs = useMemo(() => (from && to ? caps.filter((c) => !postedPlatforms.includes(c.platform)).map((c) => ({
    before: c, after: { ...c, caption: swapBrandText(c.caption, from.name, to.name), hashtags: swapBrandHashtags(c.hashtags, from.name, to.name) },
  })).filter((x) => x.after.caption !== (x.before.caption ?? "") || x.after.hashtags !== (x.before.hashtags ?? "")) : []), [caps, from, to, postedPlatforms]);
  const showAlbum = !!album && !!to && album.brandId !== to.id;

  const connEl = (id: string) => {
    if (!conn) return null;
    const c = conn[id];
    if (!c?.facebook && !c?.instagram) return <span className="ml-auto text-[11px] text-slate-400 whitespace-nowrap">{t("ยังไม่เชื่อมเพจ", "Not connected")}</span>;
    return (
      <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-emerald-700 whitespace-nowrap">
        {(["facebook", "instagram"] as const).filter((p) => c[p]).map((p) => <PlatformIcon key={p} code={p} iconKey={platformMeta(p)?.icon_key ?? null} size={14} />)}{t("เชื่อมแล้ว", "Connected")}
      </span>
    );
  };
  // โชว์เฉพาะบรรทัดที่เปลี่ยน
  const lines = (a: string | null | undefined, b: string | null | undefined) => {
    const x = (a ?? "").split("\n"); const y = (b ?? "").split("\n");
    return x.map((s, i) => [s, y[i] ?? ""] as const).filter(([s, n]) => s !== n);
  };
  const submit = async () => {
    if (!to || busy) return;
    setBusy(true);
    const changed = new Map(diffs.map((x) => [x.before.platform, x.after]));
    try {
      await onConfirm({ brandId: to.id, captions: swap && changed.size ? caps.map((c) => changed.get(c.platform) ?? c) : null, album: showAlbum && withAlbum && album ? { id: album.id, brandId: album.brandId } : null });
    } finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} size="sm" title={to && !queued ? t("ยืนยันเปลี่ยนแบรนด์", "Confirm brand change") : t("เปลี่ยนแบรนด์ของโพสต์", "Change post brand")}
      footer={to && !queued ? (
        <div className="flex w-full justify-end gap-2 max-sm:flex-col-reverse">
          <button type="button" disabled={busy} onClick={() => setPick(null)} className="h-9 max-sm:h-11 px-4 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">{t("เลือกใหม่", "Back")}</button>
          <button type="button" disabled={busy} onClick={() => void submit()} className="h-9 max-sm:h-11 px-4 text-sm font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-60">{busy ? t("กำลังบันทึก...", "Saving...") : t("เปลี่ยนแบรนด์", "Change brand")}</button>
        </div>
      ) : undefined}>
      {queued ? (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">{t("โพสต์นี้ตั้งคิวโพสต์อัตโนมัติไว้แล้ว — ยกเลิกคิวก่อน แล้วค่อยเปลี่ยนแบรนด์ (กันไปลงผิดเพจ)", "This post is queued for auto-posting. Cancel the queue first, then change the brand (so it won't go to the wrong page).")}</p>
      ) : !to ? (
        brands.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">{t("ยังไม่มีรายชื่อแบรนด์", "No brands yet")}</p> : (
          <div className="space-y-0.5">
            {brands.map((b) => (
              <button key={b.id} type="button" aria-current={b.id === current} onClick={() => (b.id === current ? onClose() : setPick(b.id))}
                className={`w-full min-h-10 max-sm:min-h-11 px-2 rounded-lg flex items-center gap-2 text-left text-sm hover:bg-violet-50 ${b.id === current ? "bg-violet-50 font-medium text-violet-800" : "text-slate-700"}`}>
                <BrandMark brand={b} size={24} title={false} /><span className="truncate">{b.name}</span>{b.id === current && <Icon value="i:check" />}{connEl(b.id)}
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-3 text-sm text-slate-700">
          <div className="flex items-center gap-2 flex-wrap font-medium">
            {from ? <><BrandMark brand={from} size={24} title={false} />{from.name}</> : t("ยังไม่ระบุแบรนด์", "No brand")}
            <span aria-hidden="true" className="text-slate-400">→</span><BrandMark brand={to} size={24} title={false} />{to.name}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500"><span>{t(`เพจที่ใช้โพสต์จะเป็นของ ${to.name}`, `Posts will go to ${to.name}'s pages`)}</span>{connEl(to.id)}</div>
          {postedPlatforms.length > 0 && <p className="text-xs text-amber-800 bg-amber-50 rounded-lg p-2">{t(`โพสต์ไปแล้วที่ ${postedPlatforms.map((p) => platformLabel(p)).join(", ")} — โพสต์ที่ลงแล้วและแคปชั่นของช่องทางนี้จะไม่เปลี่ยน`, `Already posted on ${postedPlatforms.map((p) => platformLabel(p)).join(", ")} — that post and its caption won't change`)}</p>}
          {diffs.length > 0 && (
            <div className="rounded-lg border border-slate-200 p-2.5">
              <label className="flex items-start gap-2 cursor-pointer"><input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} className="mt-1" />
                <span>{t(`เปลี่ยนชื่อแบรนด์ในแคปชั่นและแฮชแท็ก ${diffs.length} ช่องทาง`, `Replace the brand name in captions and hashtags (${diffs.length} channel${diffs.length > 1 ? "s" : ""})`)}
                  <span className="block text-[11px] text-slate-400">{t("แก้เฉพาะชื่อ เนื้อหาอื่น ลิงก์ และ @บัญชี คงเดิม", "Only the name changes. Other text, links and @accounts stay.")}</span></span></label>
              {swap && diffs.map(({ before, after }) => (
                <div key={before.platform} className="mt-2 border-t border-slate-100 pt-2 text-xs space-y-1">
                  <div className="font-medium text-slate-500">{platformLabel(before.platform)}</div>
                  {[...lines(before.caption, after.caption), ...lines(before.hashtags, after.hashtags)].map(([a, b], i) => (
                    <div key={i} className="break-words"><div className="text-rose-600 line-through">{a}</div><div className="text-emerald-700">{b}</div></div>
                  ))}
                </div>
              ))}
            </div>
          )}
          {showAlbum && album && (
            <label className="flex items-start gap-2 cursor-pointer rounded-lg border border-slate-200 p-2.5"><input type="checkbox" checked={withAlbum} onChange={(e) => setWithAlbum(e.target.checked)} className="mt-1" />
              <span>{t(`เปลี่ยนแบรนด์ของอัลบั้ม “${album.name}” ด้วย`, `Also change the brand of album “${album.name}”`)}
                <span className="block text-[11px] text-slate-400">{t("ไฟล์เดิมใน Google Drive อยู่โฟลเดอร์เดิม ไม่ถูกย้าย", "Existing Google Drive files stay in their current folder.")}</span></span></label>
          )}
        </div>
      )}
    </ERPModal>
  );
}
