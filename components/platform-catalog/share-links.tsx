"use client";
/**
 * 🔗 ลิงก์สินค้าไว้ส่งต่อ (เต็ม + ย่อ) — ของกลางคู่กับ ListingLinks (ปุ่มเปิดหน้าร้าน/หลังร้าน)
 *
 *   <ShareLinkRows full={url} short={shortMap[url]} hint={hint} />      แถว "ย่อ / เต็ม" + คัดลอกแยก + เปิด (การ์ดร้าน)
 *   <AllShareLinksButton items={[...]} label="PIX51" sourceId={parentId} webParentId={parentId} />
 *        ปุ่ม "ลิงก์ทุกร้าน" → แผงลอยรวมทุกร้าน (+ หน้าเว็บของเรา) · คัดลอกทั้งหมด (ย่อ/เต็ม) · QR ต่อร้าน
 *
 * ลิงก์หน้าร้าน = lib/platform-links (listingLinks) · ลิงก์ย่อ = ของกลาง lib/short-links-client (ensureShortLinks — ใช้ลิงก์เดิมซ้ำ ไม่สร้างใหม่ทุกครั้ง)
 * QR = ลิงก์ย่อ + ?q=1 (นับคลิกจาก QR แยกได้ เหมือนหน้า /tasks/short-links)
 * เจ้าของเลือก 2026-12-14 (แท็บแพลตฟอร์มของ Parent SKU): ตามตัวอย่าง + ข้อ 1 คัดลอกทั้งหมด · 2 รวมหน้าเว็บ · 3 ป้ายบอกสิ่งที่ต้องตั้ง · 4 QR
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { CopyButton, copyText } from "@/components/copy-button";
import { Popover } from "@/components/popover";
import { QrCode } from "@/components/qr-code";
import { PlatformIcon } from "@/components/platform-icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { ensureShortLinks } from "@/lib/short-links-client";
import { isShortenableShopUrl } from "@/lib/short-links";

export type ShareLinkItem = {
  key: string;
  name: string;
  /** โค้ดแพลตฟอร์ม (โลโก้) · ว่าง = ไอคอนลูกโลก (หน้าเว็บ) */
  platformCode?: string | null;
  iconKey?: string | null;
  /** ลิงก์หน้าสินค้าที่ลูกค้าเห็น · null = ทำลิงก์ไม่ได้ (ดู hint) */
  full: string | null;
  hint?: string | null;
};

const noProto = (u: string) => u.replace(/^https?:\/\//, "");
const ICON_BTN = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-violet-700";

/** แถว "ย่อ / เต็ม" ของลิงก์เดียว · short: ข้อความ = ลิงก์ย่อ · null = กำลังย่อ · undefined = ไม่โชว์แถวย่อ (ไม่มีสิทธิ์ย่อ/ปิดย่ออัตโนมัติ) — คัดลอกแยก + เปิดลิงก์ · ทำลิงก์ไม่ได้ = ป้ายบอกว่าต้องตั้งอะไร */
export function ShareLinkRows({ full, short, hint, className = "" }: { full: string | null; short?: string | null; hint?: string | null; className?: string }) {
  const t = useT();
  if (!full) {
    return hint ? (
      <p className={`flex items-start gap-1 rounded-md bg-amber-50 px-2 py-1 text-[11px] leading-snug text-amber-800 ${className}`}>
        <Icon name="info" size={12} className="mt-px shrink-0" />
        <span className="min-w-0">{t("ยังทำลิงก์ไม่ได้ — ", "No link yet — ")}{hint}</span>
      </p>
    ) : null;
  }
  const Row = ({ tag, url, open }: { tag: string; url: string; open?: boolean }) => (
    <div className="flex min-w-0 items-center gap-1.5 py-0.5 text-[11px]">
      <span className="w-7 shrink-0 text-slate-400">{tag}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-slate-600" title={url}>{noProto(url)}</span>
      <span className={ICON_BTN}><CopyButton value={url} title={t(`คัดลอกลิงก์${tag}`, `Copy ${tag === "ย่อ" ? "short" : "full"} link`)} className="!h-full !w-full" /></span>
      {open && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={ICON_BTN} title={t("เปิดลิงก์", "Open link")} aria-label={t("เปิดลิงก์", "Open link")}>
          <Icon name="external-link" size={12} />
        </a>
      )}
    </div>
  );
  return (
    <div className={`min-w-0 ${className}`}>
      {short === undefined || !isShortenableShopUrl(full) ? null : short
        ? <Row tag={t("ย่อ", "Short")} url={short} />
        : <div className="flex items-center gap-1.5 py-0.5 text-[11px] text-slate-400"><span className="w-7 shrink-0">{t("ย่อ", "Short")}</span>{t("กำลังย่อ…", "Shortening…")}</div>}
      <Row tag={t("เต็ม", "Full")} url={full} open />
    </div>
  );
}

type WebShop = { shopName: string; published: boolean; productUrl: string | null; isDefault?: boolean };

/** ปุ่ม "ลิงก์ทุกร้าน" + แผงลอย — ย่อลิงก์ตอนเปิดแผง · webParentId = ดึงลิงก์หน้าเว็บของเราด้วย */
export function AllShareLinksButton({ items, label, sourceId, webParentId }: {
  items: ShareLinkItem[];
  /** ชื่อกำกับลิงก์ย่อ (เช่น รหัสรุ่น) */
  label?: string | null;
  sourceId?: string | null;
  webParentId?: string | null;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [web, setWeb] = useState<ShareLinkItem[] | null>(null);
  const [shortMap, setShortMap] = useState<Record<string, string>>({});
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [copied, setCopied] = useState<"short" | "full" | null>(null);
  const [shortDone, setShortDone] = useState(false);   // ย่อเสร็จแล้ว (ตัวที่ยังไม่มี = ย่อไม่ได้/ไม่มีสิทธิ์ → ไม่โชว์แถวย่อ)

  // ลิงก์หน้าเว็บของเรา (ร้านที่เผยแพร่แล้ว) — โหลดตอนเปิดแผงครั้งแรก
  useEffect(() => {
    if (!open || !webParentId || web) return;
    let alive = true;
    apiFetch(`/api/parent-web-listings?parentId=${encodeURIComponent(webParentId)}`).then((r) => r.json()).then((j) => {
      if (!alive) return;
      const shops = ((j?.shops ?? []) as WebShop[]).filter((s) => s.published && s.productUrl);
      setWeb(shops.map((s) => ({ key: `web:${s.shopName}`, name: `${t("เว็บ", "Web")} ${s.shopName}`, full: s.productUrl })));
    }).catch(() => { if (alive) setWeb([]); });
    return () => { alive = false; };
  }, [open, webParentId, web, t]);

  const all = [...items, ...(web ?? [])];
  const urls = all.map((i) => i.full).filter((u): u is string => !!u);
  const urlKey = urls.join("\n");
  useEffect(() => {
    if (!open || !urlKey) return;
    let alive = true;
    void ensureShortLinks(urlKey.split("\n"), { label: label ?? null, sourceModule: "parent_sku", sourceId: sourceId ?? null })
      .then((m) => { if (alive) { setShortMap((p) => ({ ...p, ...m })); setShortDone(true); } });
    return () => { alive = false; };
  }, [open, urlKey, label, sourceId]);

  const copyAll = async (kind: "short" | "full") => {
    const lines = all.filter((i) => i.full).map((i) => `${i.name}: ${kind === "short" ? (shortMap[i.full!] ?? i.full) : i.full}`);
    if (lines.length && await copyText(lines.join("\n"))) { setCopied(kind); setTimeout(() => setCopied(null), 1200); }
  };
  const ready = all.filter((i) => i.full).length;

  return (
    <Popover align="right" panelClassName="w-[min(94vw,30rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
      trigger={(toggle) => (
        <button type="button" onClick={() => { setOpen(true); toggle(); }} title={t("ดู/คัดลอกลิงก์สินค้านี้ของทุกร้าน (เต็ม + ย่อ)", "View/copy this product's link on every shop (full + short)")}
          className="shrink-0 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-violet-700 border border-slate-200 rounded-lg px-2 py-1 hover:bg-violet-50">
          <Icon name="link" size={13} />{t("ลิงก์ทุกร้าน", "All shop links")}{items.length ? ` (${items.filter((i) => i.full).length})` : ""}
        </button>
      )}>
      {() => (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-auto text-[13px] font-medium text-slate-700">{t("ลิงก์สินค้านี้ทุกร้าน", "This product on every shop")}{label ? ` · ${label}` : ""}</span>
            <button type="button" disabled={!ready} onClick={() => void copyAll("short")}
              className="h-7 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">
              {copied === "short" ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกทั้งหมด (ย่อ)", "Copy all (short)")}
            </button>
            <button type="button" disabled={!ready} onClick={() => void copyAll("full")}
              className="h-7 rounded-md border border-slate-200 px-2 text-[11px] text-slate-600 hover:bg-slate-50 disabled:opacity-40">
              {copied === "full" ? t("คัดลอกแล้ว", "Copied") : t("คัดลอกทั้งหมด (เต็ม)", "Copy all (full)")}
            </button>
          </div>
          {all.length === 0 && <p className="py-3 text-center text-xs text-slate-400">{t("สินค้านี้ยังไม่ได้ลงขายร้านไหน", "This product isn't listed on any shop yet")}</p>}
          {all.map((i) => {
            const short = i.full ? (shortMap[i.full] ?? (shortDone ? undefined : null)) : undefined;
            return (
              <div key={i.key} className="border-t border-slate-100 pt-2">
                <div className="flex items-center gap-1.5">
                  {i.platformCode
                    ? <PlatformIcon code={i.platformCode} iconKey={i.iconKey ?? null} name={i.name} size={16} />
                    : <Icon name="world" size={15} className="text-slate-500" />}
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{i.name}</span>
                  {short && (
                    <button type="button" onClick={() => setQrFor((p) => (p === i.key ? null : i.key))} title={t("QR ของลิงก์ย่อ (นับคลิกจาก QR แยกได้)", "QR of the short link (QR scans counted separately)")}
                      className={`${ICON_BTN} ${qrFor === i.key ? "!border-violet-300 !text-violet-700" : ""}`} aria-label="QR"><Icon name="qrcode" size={13} /></button>
                  )}
                </div>
                <ShareLinkRows full={i.full} short={short} hint={i.hint} className="mt-0.5 pl-[22px]" />
                {qrFor === i.key && short && (
                  <div className="mt-1 flex items-center gap-2 pl-[22px]">
                    <QrCode text={`${short}?q=1`} size={120} alt={`QR ${i.name}`} />
                    <p className="text-[11px] text-slate-500">{t("คลิกขวาที่รูปเพื่อบันทึก · สแกนแล้วไปหน้าสินค้าบน", "Right-click to save · scans open the product on")} {i.name}</p>
                  </div>
                )}
              </div>
            );
          })}
          {webParentId && web === null && <p className="text-[11px] text-slate-400">{t("กำลังโหลดลิงก์หน้าเว็บ…", "Loading website links…")}</p>}
        </div>
      )}
    </Popover>
  );
}
