"use client";
/**
 * ทำทีละหลายคลิป (ระยะ 6 · ตามบอร์ด) — งานนี้ 1 แบบ × สินค้า N ชิ้น = N คลิป (คลิปละ 1 สินค้า)
 *   ใช้ฉาก/ข้อความ/สี/เพลง/ท่า ของงานนี้ทั้งหมด · ติ๊ก "ราคาจาก ERP ทุกคลิป" = เปลี่ยนราคาในแต่ละคลิปเป็นราคาของสินค้านั้น
 *   ข้ามสินค้าหมดสต๊อกได้ · ทำทุกขนาดที่เลือกไว้ในหน้าต่างส่งออก · ปลายทาง = ดาวน์โหลด และ/หรือ อัลบั้มที่ผูกกับงาน
 *   ⚠️ อัดในเบราว์เซอร์ทีละคลิป (เว็บจริงอยู่บน Vercel ซึ่งอัดวิดีโอไม่ได้) — ต้องเปิดหน้านี้ไว้จนเสร็จ
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuth } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { SkuMultiPickerModal } from "@/components/sku-multi-picker";
import { r2ImageUrl } from "@/lib/r2-image";
import { startAlbumUploadTask } from "@/components/asset-library/contents/data";
import { getSkuPrices, getSkuStock, type SkuLive } from "@/lib/promo-video/client";
import { downloadBlob } from "@/lib/promo-video/media";
import { buildScenes, loadProjectItems, type MotionMap } from "@/lib/promo-video/scenes";
import { videoDuration } from "@/lib/promo-video/render";
import type { PromoAspect, PromoItem, PromoProject, PromoTemplate } from "@/lib/promo-video/types";
import { recordPromo, type ExportFile } from "./export-modal";
import { baht } from "./panels";

const btnLine = "h-9 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-panel)] px-3 text-[13px] text-[var(--ui-text)] hover:bg-[var(--ui-page)] disabled:opacity-40";
const btnMain = "h-9 rounded-lg bg-[var(--ui-accent)] px-3 text-[13px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";

export function BatchModal({ open, onClose, project, templates, font, motions, sizes, albumId, albumName }: {
  open: boolean; onClose: () => void; project: PromoProject; templates: PromoTemplate[]; font: string; motions: MotionMap;
  sizes: PromoAspect[]; albumId: string | null; albumName: string;
}) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const [list, setList] = useState<PromoItem[]>([]);
  const [prices, setPrices] = useState<Record<string, SkuLive>>({});
  const [stock, setStock] = useState<Record<string, { available: number }>>({});
  const [useErp, setUseErp] = useState(true);
  const [skipOut, setSkipOut] = useState(true);
  const [allSizes, setAllSizes] = useState(true);
  const [download, setDownload] = useState(true);
  const [toAlbum, setToAlbum] = useState(!!albumId);
  const [pickOpen, setPickOpen] = useState(false);
  const [run, setRun] = useState<{ i: number; n: number; p: number; label: string } | null>(null);
  const [done, setDone] = useState(0);
  const abort = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const canAlbum = can("assets.upload") && !!albumId;

  useEffect(() => { if (open) { setList(project.items); setDone(0); setRun(null); setToAlbum(!!albumId); } }, [open, project.items, albumId]);
  const key = list.map((i) => i.sku_id).join(",");
  useEffect(() => {
    if (!open || !list.length) return;
    getSkuPrices(list.map((i) => i.code)).then(setPrices).catch(() => {});
    getSkuStock(list.map((i) => i.sku_id)).then(setStock).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  const isOut = (it: PromoItem) => { const s = stock[it.sku_id]; return !!s && s.available <= 0; };
  /** ฉากของคลิป 1 สินค้า: ฉาก "ชิ้นละฉาก" ที่ต่อกันหลายฉาก → เหลือฉากเดียว (ไม่งั้นสินค้าเดิมซ้ำหลายรอบ คลิปยาวขึ้นหลายเท่า) */
  const clipScenes = project.scenes.filter((s, i, all) => !(s.item_ids?.length === 1 && all[i - 1]?.item_ids?.length === 1 && all[i - 1].template_key === s.template_key))
    .map((s) => ({ ...s, item_ids: null, timing: undefined }));
  const todo = list.filter((it) => !(skipOut && isOut(it)));
  const outN = list.length - todo.length;
  const sizeList: PromoAspect[] = allSizes && sizes.length ? sizes : [project.aspect];
  const clipLen = videoDuration(buildScenes({ ...project, items: list.slice(0, 1), scenes: clipScenes }, templates, {}, font, motions));

  const start = async () => {
    const c = canvasRef.current; if (!c || !todo.length) return;
    abort.current = new AbortController();
    const made: ExportFile[] = [];
    try {
      for (let i = 0; i < todo.length; i++) {
        const it = todo[i];
        const pr = prices[it.code];
        // ราคาจาก ERP ทุกคลิป: ชิ้นที่ไม่มีราคาใน ERP = ไม่โชว์ราคา (กันใช้ราคาของสินค้าอื่นที่พิมพ์ไว้ในงาน)
        const texts = !useErp ? project.texts : pr?.list_price ? { ...project.texts, price: baht(pr.list_price), old_price: pr.fake_price ? baht(pr.fake_price) : "" } : { ...project.texts, price: "", old_price: "" };
        const one: PromoProject = { ...project, items: [it], texts, scenes: clipScenes };
        setRun({ i, n: todo.length, p: 0, label: it.code });
        const byId = await loadProjectItems(one);
        const scenes = buildScenes(one, templates, byId, font, motions);
        for (let k = 0; k < sizeList.length; k++) {
          const f = await recordPromo(c, scenes, sizeList[k], `${project.name}-${it.code}`, project.options.music, {
            signal: abort.current.signal, onProgress: (p) => setRun({ i, n: todo.length, p: (k + p) / sizeList.length, label: `${it.code} · ${sizeList[k]}` }),
          });
          made.push(f);
          if (download) downloadBlob(f.file, f.file.name);
        }
        setDone(i + 1);
      }
      if (toAlbum && canAlbum && albumId && made.length) startAlbumUploadTask({ albumId, albumName, files: made.map((f) => f.file), existingKeys: [] });
      toast.success(t(`ทำเสร็จ ${todo.length} คลิป (${made.length} ไฟล์)`, `Made ${todo.length} clips (${made.length} files)`));
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.error(t("ทำคลิปไม่สำเร็จ", "Couldn't make the clips"), { details: (e as Error).message });
      else if (made.length && toAlbum && canAlbum && albumId) startAlbumUploadTask({ albumId, albumName, files: made.map((f) => f.file), existingKeys: [] });
    } finally { setRun(null); }
  };
  const addSkus = (skus: { id: string; code: string; name: string; image_key?: string | null; color?: string | null }[]) => {
    const have = new Set(list.map((i) => i.sku_id));
    setList([...list, ...skus.filter((s) => !have.has(s.id)).map((s) => ({ sku_id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, color: s.color ?? null }))].slice(0, 30));
  };
  const pct = run ? Math.round(((run.i + run.p) / run.n) * 100) : 0;

  return (
    <>
      <ERPModal open={open && !pickOpen} onClose={() => { abort.current?.abort(); onClose(); }} title={t("ทำทีละหลายคลิป", "Make many clips")} size="md" closeOnBackdrop={!run}
        footer={run ? <button className={btnLine} onClick={() => abort.current?.abort()}>{t("หยุด", "Stop")}</button>
          : <><button className={btnLine} onClick={onClose}>{t("ปิด", "Close")}</button>
            <button className={btnMain} disabled={!todo.length || (!download && !(toAlbum && canAlbum))} onClick={start}>{t(`ทำ ${todo.length} คลิป`, `Make ${todo.length} clips`)}</button></>}>
        <div className="space-y-3 text-[13px]">
          <div className="rounded-lg bg-[var(--ui-page)] p-2.5">
            {t("งานนี้ (ฉาก ข้อความ สี เพลง ท่า เหมือนเดิม)", "This video (same scenes, text, colors, music, motion)")} × {t(`สินค้า ${list.length} ชิ้น`, `${list.length} products`)} = <b>{t(`${todo.length} คลิป`, `${todo.length} clips`)}</b> <span className="text-[var(--ui-text-3)]">{t("(คลิปละ 1 สินค้า)", "(1 product per clip)")}</span>
          </div>
          <div className="max-h-[240px] space-y-1 overflow-y-auto">
            {list.map((it) => {
              const out = isOut(it), pr = prices[it.code];
              return (
                <div key={it.sku_id} className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${out && skipOut ? "border-[var(--ui-danger-border)] bg-[var(--ui-danger-bg)] opacity-70" : "border-[var(--ui-border-soft)]"}`}>
                  {it.image_key
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={r2ImageUrl(it.cutout_key || it.image_key, 64) ?? ""} alt="" className="h-8 w-8 rounded object-contain" />
                    : <span className="h-8 w-8 rounded bg-[var(--ui-raised)]" />}
                  <span className="min-w-0 flex-1 truncate">{it.code} <span className="text-[var(--ui-muted)]">{it.name}</span></span>
                  {out && <span className="rounded bg-[var(--ui-danger-bg)] px-1.5 text-[11px] text-[var(--ui-danger-text)]">{t("หมด", "Out")}</span>}
                  <span className="w-16 text-right tabular-nums">{pr?.list_price ? baht(pr.list_price) : "-"}</span>
                  {!run && <button className="text-[var(--ui-muted)] hover:text-[var(--ui-danger-text)]" aria-label={t("เอาออก", "Remove")} onClick={() => setList(list.filter((x) => x.sku_id !== it.sku_id))}><Icon name="x" /></button>}
                </div>
              );
            })}
          </div>
          {!run && <button className={btnLine + " w-full"} onClick={() => setPickOpen(true)}><Icon name="plus" /> {t("เลือกสินค้าเพิ่ม (ตัวเลือกสินค้ากลาง)", "Add products (shared picker)")}</button>}
          <div className="space-y-1.5">
            <label className="flex items-center gap-2"><input type="checkbox" checked={useErp} onChange={(e) => setUseErp(e.target.checked)} />{t("ราคาจาก ERP ทุกคลิป (ราคาของสินค้าในคลิปนั้น)", "ERP price in every clip (that clip's product)")}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={skipOut} onChange={(e) => setSkipOut(e.target.checked)} />{t(`ข้ามสินค้าที่หมดสต๊อก${outN ? ` (เหลือ ${todo.length} คลิป)` : ""}`, `Skip out-of-stock products${outN ? ` (${todo.length} clips left)` : ""}`)}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={allSizes} onChange={(e) => setAllSizes(e.target.checked)} />{t(`ทำทุกขนาดที่เลือกไว้ (${(sizes.length ? sizes : [project.aspect]).join(" · ")})`, `All selected sizes (${(sizes.length ? sizes : [project.aspect]).join(" · ")})`)}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={download} onChange={(e) => setDownload(e.target.checked)} />{t("ดาวน์โหลดลงเครื่อง", "Download to this device")}</label>
            {canAlbum
              ? <label className="flex items-center gap-2"><input type="checkbox" checked={toAlbum} onChange={(e) => setToAlbum(e.target.checked)} />{t(`เข้าอัลบั้มคอนเทนต์ "${albumName}" ทั้งหมด`, `Add all to the content album "${albumName}"`)}</label>
              : <div className="text-[11.5px] text-[var(--ui-muted)]">{t("อยากให้เข้าอัลบั้ม: เลือกอัลบั้มในหน้าต่างส่งออกก่อน", "To send to an album, pick one in the export window first")}</div>}
          </div>
          <div className="rounded-lg bg-[var(--ui-warn-bg)] p-2 text-[12px] text-[var(--ui-warn-text)]">
            {t(`ทำในเบราว์เซอร์นี้ทีละคลิป ประมาณ ${Math.ceil((clipLen * todo.length * sizeList.length) / 60)} นาที — เปิดหน้านี้ไว้จนเสร็จ (เว็บจริงอยู่บน Vercel ซึ่งอัดวิดีโอบนเซิร์ฟเวอร์ไม่ได้)`,
              `Made in this browser one by one, about ${Math.ceil((clipLen * todo.length * sizeList.length) / 60)} min — keep this page open (the live site runs on Vercel, which can't record video on the server)`)}
          </div>
          {run && (
            <div>
              <div className="mb-1 text-[var(--ui-text-2)]">{t(`กำลังทำคลิป ${run.i + 1}/${run.n} · ${run.label}`, `Making clip ${run.i + 1}/${run.n} · ${run.label}`)} {pct}%</div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--ui-raised)]"><div className="h-full bg-[var(--ui-accent)] transition-[width]" style={{ width: `${pct}%` }} /></div>
            </div>
          )}
          {!run && done > 0 && <div className="rounded-lg bg-[var(--ui-ok-bg)] p-2 text-[var(--ui-ok-text)]">{t(`เสร็จแล้ว ${done} คลิป`, `${done} clips done`)}</div>}
        </div>
        <canvas ref={canvasRef} className="hidden" />
      </ERPModal>
      <SkuMultiPickerModal open={pickOpen} onClose={() => setPickOpen(false)} excludeIds={list.map((i) => i.sku_id)}
        title={t("เลือกสินค้าที่จะทำคลิป", "Pick products to make clips for")} onConfirm={(skus) => { setPickOpen(false); addSkus(skus); }} />
    </>
  );
}
