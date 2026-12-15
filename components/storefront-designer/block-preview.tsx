"use client";
/**
 * 🏪 บล็อกในหน้าร้านจำลอง (ของกลางภายในตัวแต่งร้าน)
 * เฟส 1 = ภาพนิ่ง (รูป · สินค้าจาก ERP · ข้อความ 2 ภาษา · ป้ายร้านเลือกเอง · ร้านไม่มี = จาง + "ข้าม")
 * เฟส 2 = ขยับได้จริง (เลื่อนเอง · จุดกด ImageRegions · แถบสลับ · พับ · นับถอยหลัง · เล่นวิดีโอ)
 */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { blockDef, blockImages, suggestAlt, slotName, type StorefrontBlock, type StorefrontPlatform } from "@/lib/storefront-blocks";

const Img = ({ k, w = 600, className = "" }: { k: string | null | undefined; w?: number; className?: string }) => {
  const src = r2ImageUrl(k ?? null, w);
  return src
    ? <img src={src} alt="" draggable={false} className={`block h-full w-full object-cover ${className}`} />
    : <div className={`flex h-full w-full items-center justify-center bg-slate-100 text-slate-300 ${className}`}><Icon value="i:photo" /></div>;
};

/** วันที่เหลือถึงวันจบ (นับถอยหลังแบบนิ่ง ๆ ในเฟส 1) */
function daysLeft(end: string | null | undefined): number | null {
  if (!end) return null;
  const d = Date.parse(`${end.slice(0, 10)}T23:59:59+07:00`);
  if (Number.isNaN(d)) return null;
  return Math.max(0, Math.ceil((d - Date.now()) / 86400000));
}

export function BlockPreview({ block, platform, campaignEnd }: { block: StorefrontBlock; platform: StorefrontPlatform; campaignEnd?: string | null }) {
  const t = useT();
  const def = blockDef(block.kind);
  if (!def) return null;
  const slot = def.platforms[platform];
  const title = t(block.title || "", block.title_en || block.title || "");
  const text = t(block.text || "", block.text_en || block.text || "");
  const imgs = blockImages(block, platform);
  const prods = block.products ?? [];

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
      body = (
        <div className="relative">
          <div className="aspect-[2/1]"><Img k={imgs[0]} /></div>
          <div className="absolute bottom-1.5 left-0 right-0 flex justify-center gap-1">
            {(imgs.length ? imgs : [null, null, null]).map((_, i) => <span key={i} className={`h-1.5 w-1.5 rounded-full ${i === 0 ? "bg-white" : "bg-white/50"}`} />)}
          </div>
        </div>
      );
      break;
    case "multi_image":
    case "category_list":
    case "banner_group":
    case "tabs": {
      const list = imgs.length ? imgs : [null, null, null];
      body = (<>
        {def.kind === "tabs" && <div className="flex gap-3 border-b border-slate-100 px-2 pt-1.5 text-[11px]">{list.slice(0, 3).map((_, i) => <span key={i} className={i === 0 ? "border-b-2 border-orange-500 pb-1 font-semibold text-slate-800" : "pb-1 text-slate-400"}>{t("แถบ", "Tab")} {i + 1}</span>)}</div>}
        <div className={`grid gap-1 p-1 ${def.kind === "category_list" ? "grid-cols-4" : def.kind === "tabs" ? "grid-cols-1" : "grid-cols-3"}`}>
          {list.slice(0, def.kind === "tabs" ? 1 : 8).map((k, i) => <div key={i} className={`overflow-hidden rounded ${def.kind === "category_list" ? "aspect-square rounded-full" : "aspect-[4/5]"} ${def.kind === "tabs" ? "aspect-[2/1]" : ""}`}><Img k={k} w={300} /></div>)}
        </div>
      </>);
      break;
    }
    case "hotspot":
    case "tagged_banner":
      body = (
        <div className="relative aspect-square">
          <Img k={imgs[0]} />
          {prods.slice(0, 5).map((p, i) => (
            <span key={p.parent_sku_id} className="absolute flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-orange-500 text-[9px] font-bold text-white shadow"
              style={{ left: `${18 + ((i * 29) % 64)}%`, top: `${20 + ((i * 37) % 60)}%` }}>{i + 1}</span>
          ))}
        </div>
      );
      break;
    case "video":
    case "shoppable_video":
      body = (<>
        <div className="relative aspect-video bg-slate-900">
          {imgs[0] && <Img k={imgs[0]} className="opacity-70" />}
          <span className="absolute inset-0 flex items-center justify-center text-3xl text-white"><Icon value="i:player-play" /></span>
        </div>
        {def.kind === "shoppable_video" && prods.length > 0 && productRow(prods, 3)}
      </>);
      break;
    case "text":
    case "announcement":
      body = <div className="whitespace-pre-wrap px-2 py-2 text-[12px] text-slate-700">{text || <span className="text-slate-300">{t("(ยังไม่ใส่ข้อความ)", "(no text yet)")}</span>}</div>;
      break;
    case "countdown":
    case "flash_sale": {
      const left = daysLeft(block.ends_at || campaignEnd);
      body = (<>
        <div className="flex items-center justify-between bg-gradient-to-r from-orange-500 to-red-500 px-2 py-1.5 text-white">
          <span className="text-[12px] font-bold">{def.kind === "flash_sale" ? "Flash Sale" : t("นับถอยหลัง", "Countdown")}</span>
          <span className="rounded bg-black/25 px-1.5 text-[11px] tabular-nums"><Icon value="i:clock" className="mr-0.5" />{left == null ? t("ตั้งวันจบ", "set end date") : t(`เหลือ ${left} วัน`, `${left} days left`)}</span>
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
      {body}
      {text && !["text", "announcement"].includes(def.kind) && <div className="px-2 pb-2 text-[11px] text-slate-500">{text}</div>}
    </div>
  );
}
