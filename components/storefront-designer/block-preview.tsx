"use client";
/**
 * 🏪 บล็อกในหน้าร้านจำลอง (ของกลางภายในตัวแต่งร้าน)
 * รูป · สินค้าจาก ERP · ข้อความ 2 ภาษา · ป้ายร้านเลือกเอง · ร้านไม่มี = จาง + "ข้าม"
 * ขยับได้จริง (เฟส 2): แบนเนอร์เลื่อนเอง + จุด · จุดกดบนรูป (ของกลาง ImageRegions) · แถบสลับ · แผงพับได้ · นับถอยหลังเดินจริง · เล่นวิดีโอ (VideoSegmentPlayer / ไฟล์วิดีโอ)
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { ImageRegions } from "@/components/image-regions";
import { VideoSegmentPlayer } from "@/components/video-segment";
import { parseShotLink } from "@/lib/video-shot";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import type { BlockFallback } from "@/lib/storefront-plan";
import { blockDef, blockImages, suggestAlt, slotName, type StorefrontBlock, type StorefrontPlatform } from "@/lib/storefront-blocks";

const Img = ({ k, w = 600, className = "" }: { k: string | null | undefined; w?: number; className?: string }) => {
  const src = r2ImageUrl(k ?? null, w);
  return src
    ? <img src={src} alt="" draggable={false} className={`block h-full w-full object-cover ${className}`} />
    : <div className={`flex h-full w-full items-center justify-center bg-slate-100 text-slate-300 ${className}`}><Icon value="i:photo" /></div>;
};

/** เวลาที่เหลือถึงวันจบ (สิ้นวันเวลาไทย) → มิลลิวินาที · null = ไม่ได้ตั้ง */
function msLeft(end: string | null | undefined): number | null {
  if (!end) return null;
  const d = Date.parse(`${end.slice(0, 10)}T23:59:59+07:00`);
  if (Number.isNaN(d)) return null;
  return Math.max(0, d - Date.now());
}

/** นับถอยหลังเดินทุกวินาที */
function Countdown({ end }: { end: string | null | undefined }) {
  const t = useT();
  const [, tick] = useState(0);
  useEffect(() => { const h = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(h); }, []);
  const ms = msLeft(end);
  if (ms == null) return <>{t("ตั้งวันจบ", "set end date")}</>;
  const s = Math.floor(ms / 1000);
  const dd = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return <>{dd > 0 ? t(`${dd} วัน `, `${dd}d `) : ""}{p(hh)}:{p(mm)}:{p(ss)}</>;
}

/** แบนเนอร์เลื่อนเองทุก 3 วิ + จุดกดเลือก (ชี้ค้าง = หยุด) */
function Carousel({ imgs, aspect = "aspect-[2/1]" }: { imgs: string[]; aspect?: string }) {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const n = Math.max(imgs.length, 1);
  useEffect(() => {
    if (n < 2 || hold) return;
    const h = setInterval(() => setI((x) => (x + 1) % n), 3000);
    return () => clearInterval(h);
  }, [n, hold]);
  const cur = Math.min(i, n - 1);
  return (
    <div className="relative overflow-hidden" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div className="flex transition-transform duration-500" style={{ transform: `translateX(-${cur * 100}%)` }}>
        {(imgs.length ? imgs : [null]).map((k, j) => <div key={j} className={`${aspect} w-full shrink-0`}><Img k={k} /></div>)}
      </div>
      <div className="absolute bottom-1.5 left-0 right-0 flex justify-center gap-1">
        {(imgs.length ? imgs : [null, null, null]).map((_, j) => (
          <button key={j} type="button" aria-label={`${j + 1}`} onClick={(e) => { e.stopPropagation(); setI(j); }}
            className={`h-1.5 rounded-full transition-all ${j === cur ? "w-3 bg-white" : "w-1.5 bg-white/50"}`} />
        ))}
      </div>
    </div>
  );
}

/** แถบสลับ: กดหัวแถบ = เปลี่ยนรูป */
function Tabs({ imgs, labels }: { imgs: string[]; labels: string[] }) {
  const t = useT();
  const [i, setI] = useState(0);
  const list = imgs.length ? imgs : [null, null, null];
  const cur = Math.min(i, list.length - 1);
  return (<>
    <div className="flex gap-3 overflow-x-auto border-b border-slate-100 px-2 pt-1.5 text-[11px]">
      {list.map((_, j) => (
        <button key={j} type="button" onClick={(e) => { e.stopPropagation(); setI(j); }}
          className={`shrink-0 whitespace-nowrap pb-1 ${j === cur ? "border-b-2 border-orange-500 font-semibold text-slate-800" : "text-slate-400"}`}>{labels[j] || `${t("แถบ", "Tab")} ${j + 1}`}</button>
      ))}
    </div>
    <div className="aspect-[2/1] p-1"><Img k={list[cur]} className="rounded" /></div>
  </>);
}

/** แผงพับได้: กดหัว = กาง/พับ (เปิดทีละอัน) */
function Accordion({ imgs, labels }: { imgs: string[]; labels: string[] }) {
  const t = useT();
  const [open, setOpen] = useState(0);
  const list = imgs.length ? imgs : [null, null];
  return (
    <div className="divide-y divide-slate-100">
      {list.map((k, j) => (
        <div key={j}>
          <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(open === j ? -1 : j); }}
            className="flex w-full items-center justify-between px-2 py-1.5 text-left text-[12px] font-medium text-slate-700">
            {labels[j] || `${t("แผง", "Panel")} ${j + 1}`}<Icon value={open === j ? "i:chevron-up" : "i:chevron-down"} className="text-slate-400" />
          </button>
          {open === j && <div className="aspect-[2/1] px-1 pb-1"><Img k={k} className="rounded" /></div>}
        </div>
      ))}
    </div>
  );
}

/** วิดีโอ: ลิงก์ YouTube/TikTok = ตัวเล่นกลาง · ไฟล์วิดีโอ = <video> · ไม่มีลิงก์ = ภาพปก + ปุ่มเล่น */
function VideoBox({ url, cover }: { url?: string; cover?: string | null }) {
  const thumb = r2ImageUrl(cover ?? null, 600);
  if (url && /\.(mp4|webm|mov)(\?|$)/i.test(url)) return <video src={url} poster={thumb ?? undefined} controls playsInline className="aspect-video w-full bg-black" onClick={(e) => e.stopPropagation()} />;
  if (url && parseShotLink(url)) return <div onClick={(e) => e.stopPropagation()}><VideoSegmentPlayer url={url} thumb={thumb} className="aspect-video w-full" /></div>;
  return (
    <div className="relative aspect-video bg-slate-900">
      {cover && <Img k={cover} className="opacity-70" />}
      <span className="absolute inset-0 flex items-center justify-center text-3xl text-white"><Icon value="i:player-play" /></span>
    </div>
  );
}

export function BlockPreview({ block, platform, campaignEnd, fallback, onUseImage }: { block: StorefrontBlock; platform: StorefrontPlatform; campaignEnd?: string | null;
  /** รูปยืมจากแผน เมื่อบล็อกยังไม่มีรูป (lib/storefront-plan planFallbacks) — โชว์อย่างเดียว ไม่บันทึก */
  fallback?: BlockFallback | null;
  /** แผนมีรูปจริงแล้ว → ปุ่ม "ใส่รูปนี้" */
  onUseImage?: (f: BlockFallback) => void }) {
  const t = useT();
  const def = blockDef(block.kind);
  if (!def) return null;
  const slot = def.platforms[platform];
  const title = t(block.title || "", block.title_en || block.title || "");
  const text = t(block.text || "", block.text_en || block.text || "");
  const own = blockImages(block, platform);
  const borrowed = !own.length && slot ? fallback ?? null : null;
  const imgs = borrowed ? borrowed.keys : own;
  const prods = block.products ?? [];
  const labels = (block.captions ?? []).map((c) => t(c.th || "", c.en || c.th || ""));

  if (!slot) {
    const alt = suggestAlt(block.kind, platform);
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-3 text-center text-xs text-slate-400">
        <span className="font-medium text-slate-500">{t(def.th, def.en)}</span> · {t("ร้านนี้ไม่มีบล็อกนี้ — ข้าม", "Not available on this shop — skipped")}
        {alt && <div className="mt-0.5 text-violet-600">{t("แนะนำใช้แทน:", "Suggested instead:")} {t(alt.th, alt.en)} ({slotName(alt.platforms[platform]!)})</div>}
      </div>
    );
  }

  const head = title ? <div className="px-2 pt-2 text-[13px] font-semibold text-slate-800">{title}</div> : null;
  const smartTag = def.smart
    ? <div className="mx-2 mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700"><Icon value="i:sparkles" />{t("ร้านเลือกให้เอง หน้าจริงอาจต่าง", "Picked by the shop — the real page may differ")}</div>
    : null;

  const productRow = (list = prods, cols = 3) => (
    <div className={`grid gap-1.5 p-2 ${cols === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
      {(list.length ? list : [null, null, null]).slice(0, cols * 2).map((p, i) => (
        <div key={p?.parent_sku_id ?? i} className="overflow-hidden rounded-md border border-slate-100 bg-white">
          <div className="aspect-square"><Img k={p?.image_key} w={240} /></div>
          <div className="truncate px-1 py-0.5 text-[10px] text-slate-600">{p ? p.name || p.code : t("สินค้า", "Product")}</div>
        </div>
      ))}
    </div>
  );

  let body: React.ReactNode;
  switch (def.kind) {
    case "carousel":
    case "carousel_interactive":
      body = <Carousel imgs={imgs} />;
      break;
    case "tabs":
      body = <Tabs imgs={imgs} labels={labels} />;
      break;
    case "banner_group":
      body = <Accordion imgs={imgs} labels={labels} />;
      break;
    case "multi_image":
    case "category_list": {
      const list = imgs.length ? imgs : [null, null, null];
      body = (<>
        <div className={`grid gap-1 p-1 ${def.kind === "category_list" ? "grid-cols-4" : "grid-cols-3"}`}>
          {list.slice(0, 8).map((k, i) => (
            <div key={i}>
              <div className={`overflow-hidden ${def.kind === "category_list" ? "aspect-square rounded-full" : "aspect-[4/5] rounded"}`}><Img k={k} w={300} /></div>
              {def.kind === "category_list" && labels[i] && <div className="truncate text-center text-[10px] text-slate-600">{labels[i]}</div>}
            </div>
          ))}
        </div>
      </>);
      break;
    }
    case "hotspot":
    case "tagged_banner":
    {
      const src = r2ImageUrl(imgs[0] ?? null, 800);
      const regions = block.regions ?? [];
      const prodOf = (id?: string | null) => prods.find((p) => p.parent_sku_id === id) ?? null;
      body = src ? (
        <div className="relative" onClick={(e) => { if (regions.length) e.stopPropagation(); }}>
          <ImageRegions src={src} regions={regions} mode="view"
            renderTooltip={(r) => { const p = prodOf(r.parent_sku_id); return p ? <span className="text-[11px]"><b>{p.code}</b> {p.name}</span> : <span className="text-[11px]">{t("ยังไม่ผูกสินค้า", "No product linked")}</span>; }} />
          {regions.map((r, i) => (
            <span key={r.id} className="pointer-events-none absolute flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-orange-500 text-[9px] font-bold text-white shadow"
              style={{ left: `${r.x + r.w / 2}%`, top: `${r.y + r.h / 2}%` }}>{i + 1}</span>
          ))}
        </div>
      ) : <div className="aspect-square"><Img k={null} /></div>;
      break;
    }
    case "video":
    case "shoppable_video":
      body = (<>
        <VideoBox url={block.video_url} cover={imgs[0]} />
        {def.kind === "shoppable_video" && prods.length > 0 && productRow(prods, 3)}
      </>);
      break;
    case "text":
    case "announcement":
      body = <div className="whitespace-pre-wrap px-2 py-2 text-[12px] text-slate-700">{text || <span className="text-slate-300">{t("(ยังไม่ใส่ข้อความ)", "(no text yet)")}</span>}</div>;
      break;
    case "countdown":
    case "flash_sale": {
      body = (<>
        <div className="flex items-center justify-between bg-gradient-to-r from-orange-500 to-red-500 px-2 py-1.5 text-white">
          <span className="text-[12px] font-bold">{def.kind === "flash_sale" ? "Flash Sale" : t("นับถอยหลัง", "Countdown")}</span>
          <span className="rounded bg-black/25 px-1.5 text-[11px] tabular-nums"><Icon value="i:clock" className="mr-0.5" /><Countdown end={block.ends_at || campaignEnd} /></span>
        </div>
        {def.kind === "countdown" ? <div className="aspect-[3/1]"><Img k={imgs[0]} /></div> : productRow(prods, 3)}
      </>);
      break;
    }
    case "voucher":
    case "special_offer":
    case "membership":
    case "addon_deal":
    case "bundle":
      body = (
        <div className="flex gap-1.5 overflow-hidden p-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-12 min-w-[30%] flex-1 flex-col justify-center rounded-md border border-dashed border-orange-300 bg-orange-50 px-2">
              <span className="text-[11px] font-bold text-orange-600">{def.kind === "membership" ? t("สมาชิก", "Member") : def.kind === "bundle" ? t("ซื้อ 2 ลด 10%", "Buy 2, 10% off") : t("ลด ฿50", "฿50 off")}</span>
              <span className="text-[9px] text-orange-400">{t("ตัวอย่าง", "sample")}</span>
            </div>
          ))}
        </div>
      );
      break;
    case "single_image":
      body = <div className="aspect-[2/1]"><Img k={imgs[0]} /></div>;
      break;
    default: // สินค้า (ไฮไลต์ / ตามหมวด / ขายดี / ใหม่ / แนะนำ / คอลเล็คชั่น / AR)
      body = (<>
        {def.kind === "collection" && imgs[0] && <div className="aspect-[3/1]"><Img k={imgs[0]} /></div>}
        {productRow(prods, def.kind === "category_products" ? 2 : 3)}
      </>);
  }

  return (
    <div className="overflow-hidden rounded-lg bg-white">
      {head}
      {smartTag}
      {borrowed ? (
        <div className="relative">
          <div className={borrowed.real ? "" : "opacity-80"}>{body}</div>
          <span className="pointer-events-none absolute inset-0 rounded border-2 border-dashed border-amber-400" />
          <span title={borrowed.title} className="pointer-events-none absolute left-1.5 top-1.5 max-w-[85%] truncate rounded bg-amber-100 px-1.5 text-[10px] leading-5 text-amber-800">
            {borrowed.real ? t("รูปจริงจากแผน ยังไม่ได้ใส่", "Real image from the plan, not added yet") : t("อ้างอิง", "Reference")} · {borrowed.title}
          </span>
          {borrowed.real && onUseImage && (
            <button type="button" data-no-hold-drag onClick={(e) => { e.stopPropagation(); onUseImage(borrowed); }}
              className="absolute bottom-1.5 right-1.5 h-7 rounded-lg bg-violet-600 px-2.5 text-[11px] font-medium text-white shadow hover:bg-violet-700"><Icon value="i:plus" className="mr-1" />{t("ใส่รูปนี้", "Use this image")}</button>
          )}
        </div>
      ) : body}
      {text && !["text", "announcement"].includes(def.kind) && <div className="px-2 pb-2 text-[11px] text-slate-500">{text}</div>}
    </div>
  );
}
