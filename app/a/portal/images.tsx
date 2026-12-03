"use client";
// พอร์ทัลลูกค้า — ส่วน "รูปสินค้า" · หลังบ้าน lib/customer-portal/images-server.ts · props ดู ./types.ts · คู่มือ docs/customer-portal-images.md
// เจ้าของเลือก 2026-12-03: การ์ดรุ่น (มือถือ 3 คอลัมน์ / PC 6) → กดรุ่น = รูปทั้งหมด + ชิป ทั้งรุ่น/แต่ละสี/รายละเอียด (ข้อ 1)
//   → กดรูป = จอเต็มกลาง ImageLightbox (ปัด/ซูม) + ปุ่มบันทึก · แชร์ (ข้อ 2) · คำแนะนำเมื่ออยู่ในไลน์ (ข้อ 3) · ป้าย "ใหม่" 30 วัน + เรียงใหม่ก่อน (ข้อ 5)
// ส่วนนี้ดูอย่างเดียว (ไม่มีปุ่มแก้ข้อมูล) — โหมดดูแทน (readOnly) จึงเหมือนลูกค้าทุกอย่าง
import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ImageLightbox } from "@/components/image-lightbox";
import { ScrollTabs } from "@/components/scroll-tabs";
import {
  matchPortalProduct, PORTAL_IMAGES_NEW_DAYS, type PortalImage, type PortalImageGroup, type PortalImageProduct,
} from "@/lib/customer-portal/images-rules";
import { Box, Skeleton } from "../liff-parts";
import { canShareImageFiles, imageFileName, isLineInApp, openImageOutside, saveImage, shareImage } from "./images-save";
import type { PortalSectionProps } from "./types";

type ListData = { ready: true; no_brand: boolean; products: PortalImageProduct[] };
type Detail = { id: string; code: string; name: string; brand: string; groups: PortalImageGroup[]; images: PortalImage[] };

const ALL = "__all";

export function ImagesSection({ data, head, call }: PortalSectionProps) {
  const list = data as ListData;
  const products = useMemo(() => list?.products ?? [], [list]);
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState(ALL);
  const [open, setOpen] = useState<PortalImageProduct | null>(null);

  const brands = useMemo(() => [...new Set(products.map((p) => p.brand).filter(Boolean))], [products]);
  const shown = useMemo(() => products.filter((p) => (brand === ALL || p.brand === brand) && matchPortalProduct(p, q)), [products, brand, q]);
  const newCount = useMemo(() => products.filter((p) => p.is_new).length, [products]);

  if (open) return <ProductImages product={open} call={call} onBack={() => setOpen(null)} />;

  if (list?.no_brand) return <Box tone="muted" title="ยังไม่มีรูปสินค้าให้ดู" body="ร้านนี้ยังไม่ได้ผูกกับแบรนด์ — แจ้งพนักงานในแชตเพื่อเปิดให้เห็นรูปสินค้าของแบรนด์คุณ" />;
  if (!products.length) return <Box tone="muted" title="ยังไม่มีรูปสินค้า" body={`แบรนด์ ${head.brands.map((b) => b.name).join(", ")} ยังไม่มีรูปสินค้าในระบบ ต้องการรูปไหนพิมพ์ถามในแชตได้เลย`} />;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรหัส / ชื่อสินค้า" inputMode="search"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-9 text-sm outline-none focus:border-emerald-400" />
        {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น" className="absolute right-2 top-1/2 h-8 w-8 -translate-y-1/2 rounded-full text-slate-400">✕</button>}
      </div>
      {brands.length > 1 && (
        <ScrollTabs items={[{ key: ALL, label: "ทั้งหมด", count: products.length }, ...brands.map((b) => ({ key: b, label: b, count: products.filter((p) => p.brand === b).length }))]}
          activeKey={brand} onChange={setBrand} ariaLabel="แบรนด์" />
      )}
      <p className="text-xs text-slate-500">
        {shown.length.toLocaleString()} รุ่น{newCount > 0 && !q && brand === ALL ? ` · มีรูปใหม่ ${newCount} รุ่น (ใน ${PORTAL_IMAGES_NEW_DAYS} วัน)` : ""}
      </p>
      {shown.length === 0 ? (
        <Box tone="muted" title="ไม่พบสินค้า" body="ลองพิมพ์รหัสสั้นลง หรือเปลี่ยนคำค้น" />
      ) : (
        <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
          {shown.map((p) => (
            <button key={p.id} type="button" onClick={() => setOpen(p)} className="min-w-0 text-left">
              <div className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-white">
                {p.thumb_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={p.thumb_url} alt={p.code} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                  : <Icon name="image" size={28} className="absolute inset-0 m-auto text-slate-300" />}
                {p.is_new && <span className="absolute left-1 top-1 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">ใหม่</span>}
                <span className="absolute bottom-1 right-1 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] text-slate-600">{p.image_count} รูป</span>
              </div>
              <div className="mt-1 truncate text-xs font-semibold text-slate-800">{p.code}</div>
              <div className="truncate text-[11px] text-slate-500">{p.name || " "}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProductImages({ product, call, onBack }: { product: PortalImageProduct; call: PortalSectionProps["call"]; onBack: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [group, setGroup] = useState(ALL);
  const [view, setView] = useState(-1);   // index ใน detail.images (-1 = ปิดจอเต็ม)
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    setErr(null);
    call("get", { parent_id: product.id })
      .then((r) => { if (alive) setDetail((r as { product: Detail }).product); })
      .catch((e: unknown) => { if (alive) setErr(e instanceof Error ? e.message : "โหลดรูปไม่สำเร็จ"); });
    return () => { alive = false; };
  }, [call, product.id, tick]);

  useEffect(() => { window.scrollTo({ top: 0 }); }, []);

  const images = detail?.images ?? [];
  const shown = group === ALL ? images.map((im, i) => ({ im, i })) : images.map((im, i) => ({ im, i })).filter((x) => x.im.group === group);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700">
          <Icon name="back" size={16} /> กลับ
        </button>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-slate-900">{product.code}</div>
          <div className="truncate text-xs text-slate-500">{product.name}{detail ? ` · ${images.length} รูป` : ""}</div>
        </div>
      </div>

      {err ? <Box tone="danger" title="โหลดรูปไม่สำเร็จ" body={err} action={{ label: "ลองใหม่", onClick: () => setTick((t) => t + 1) }} />
        : !detail ? <Skeleton />
        : images.length === 0 ? <Box tone="muted" title="รุ่นนี้ยังไม่มีรูป" body="ต้องการรูปรุ่นนี้ พิมพ์ถามในแชตได้เลย" />
        : (
          <>
            {detail.groups.length > 1 && (
              <ScrollTabs items={[{ key: ALL, label: "ทั้งรุ่น", count: images.length }, ...detail.groups.map((g) => ({ key: g.key, label: g.label, count: g.count }))]}
                activeKey={group} onChange={setGroup} ariaLabel="กลุ่มรูป" />
            )}
            <div className="grid grid-cols-3 gap-2 md:grid-cols-6">
              {shown.map(({ im, i }) => (
                <button key={`${im.url}-${i}`} type="button" onClick={() => setView(i)} aria-label={`ดูรูป ${i + 1}`}
                  className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.thumb_url} alt={im.label} loading="lazy" decoding="async" className="h-full w-full object-contain" />
                </button>
              ))}
            </div>
            <p className="text-center text-[11px] text-slate-400">กดรูปเพื่อดูเต็มจอ · ปัดซ้าย/ขวาดูรูปถัดไป · บันทึก/แชร์ได้จากจอเต็ม</p>
          </>
        )}

      <ImageLightbox
        images={images.map((im) => ({ url: im.url, label: im.label, group: im.group, thumbUrl: im.thumb_url }))}
        index={view} onIndex={setView} onClose={() => setView(-1)}
        groups={detail && detail.groups.length > 1 ? detail.groups.map((g) => ({ key: g.key, label: g.label })) : undefined}
        footer={(i) => images[i] ? <SaveBar image={images[i]} name={imageFileName(images[i].label, i)} /> : null}
      />
    </div>
  );
}

/** ปุ่มใต้รูปในจอเต็ม: บันทึกรูป · แชร์ (มือถือ) · คำแนะนำเมื่ออยู่ในไลน์ */
function SaveBar({ image, name }: { image: PortalImage; name: string }) {
  const [busy, setBusy] = useState<"" | "save" | "share">("");
  const [msg, setMsg] = useState<string | null>(null);
  const inLine = useMemo(isLineInApp, []);
  const canShare = useMemo(canShareImageFiles, []);
  useEffect(() => { setMsg(null); }, [image.url]);

  const run = async (kind: "save" | "share") => {
    if (busy) return;
    setBusy(kind); setMsg(null);
    try {
      if (kind === "share") await shareImage(image.url, name);
      else { await saveImage(image.url, name); if (inLine) setMsg("ถ้าไม่เห็นไฟล์ในเครื่อง: กดค้างที่รูป → บันทึกรูป หรือกด \"เปิดในเบราว์เซอร์\""); }
    } catch {
      setMsg(inLine ? "ในไลน์บันทึกตรงไม่ได้ — กดค้างที่รูป → บันทึกรูป หรือกด \"เปิดในเบราว์เซอร์\"" : "บันทึกไม่สำเร็จ — ลองกด \"เปิดในเบราว์เซอร์\" แล้วกดค้าง/คลิกขวาที่รูป → บันทึก");
    } finally { setBusy(""); }
  };

  const btn = "flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium disabled:opacity-60";
  return (
    <div className="flex max-w-[92vw] flex-col items-center gap-2">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => void run("save")} disabled={!!busy} className={`${btn} bg-white text-slate-900`}>
          <Icon name="download" size={16} /> {busy === "save" ? "กำลังบันทึก…" : "บันทึกรูป"}
        </button>
        {canShare && (
          <button type="button" onClick={() => void run("share")} disabled={!!busy} className={`${btn} border border-white/50 text-white`}>
            <Icon name="open" size={16} /> {busy === "share" ? "กำลังเตรียม…" : "แชร์ / ส่งต่อ"}
          </button>
        )}
        {(inLine || msg) && (
          <button type="button" onClick={() => openImageOutside(image.url)} className={`${btn} border border-white/30 text-white/90`}>เปิดในเบราว์เซอร์</button>
        )}
      </div>
      {(msg || inLine) && <p className="max-w-xs text-center text-[11px] leading-snug text-white/75">{msg ?? "อยู่ในไลน์: ถ้าบันทึกไม่ได้ ให้กดค้างที่รูป → บันทึกรูป"}</p>}
    </div>
  );
}
