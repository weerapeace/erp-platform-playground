"use client";
/**
 * ป๊อปดูตัวอย่างลิงก์อ้างอิงในหน้า (เจ้าของเลือก 2027-01-02) — เปิดจากช่อง Ref กลาง BriefRefSlots ทุกที่
 *   Pinterest / TikTok / Instagram (รวมลิงก์สั้น) = ตัวฝังทางการ SocialEmbedFrame (ตัวเดียวกับกระดาน) · YouTube = refEmbedUrl
 *   เว็บอื่น = รูป + ชื่อหน้า · ฝังไม่ได้/ส่วนตัว = ยังมีปุ่ม "เปิดลิงก์" เสมอ
 */
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SocialEmbedFrame } from "@/components/canvas-sketch/social-embed-frame";
import { parseSocialLink } from "@/lib/social-embed";
import { REF_PROVIDER_META, refEmbedUrl, refProvider } from "@/lib/content-album-refs";

export default function RefLinkPreview({ url, title, image, note, onClose }: { url: string; title?: string | null; image?: string | null; note?: string | null; onClose: () => void }) {
  const t = useT();
  const social = parseSocialLink(url);
  const embed = social ? null : refEmbedUrl(url);
  return (
    <ERPModal open onClose={onClose} size="sm" defaultExpanded={false} title={title || REF_PROVIDER_META[refProvider(url)].label}
      footer={<>
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:external-link" className="mr-1" />{t("เปิดลิงก์", "Open link")}</a>
      </>}>
      {social ? (
        <SocialBox link={social} />
      ) : embed ? (
        <div className={`relative mx-auto w-full overflow-hidden rounded-lg bg-black ${embed.ratio < 1 ? "max-w-[320px]" : ""}`} style={{ aspectRatio: String(embed.ratio) }}>
          <iframe src={embed.src} title={title || url} className="absolute inset-0 h-full w-full" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />
        </div>
      ) : image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt={title ?? ""} referrerPolicy="no-referrer" className="mx-auto max-h-[60vh] rounded-lg object-contain" />
      ) : (
        <p className="py-8 text-center text-sm text-slate-500">{t("เว็บนี้ไม่มีตัวอย่างให้ดูในหน้านี้ กดเปิดลิงก์เพื่อดู", "This site has no preview here. Open the link to view it.")}</p>
      )}
      {note && <p className="mt-3 text-sm text-slate-700"><Icon value="i:message" className="mr-1 text-slate-400" />{note}</p>}
      <p className="mt-2 truncate text-xs text-slate-400" title={url}>{url}</p>
    </ERPModal>
  );
}

/** กล่องฝังโพสต์ — วัดขนาดจริงทันทีที่กล่องเกิด (มือถือแคบกว่า 340 ตัวฝังต้องย่อตาม ไม่งั้นโดนตัดขอบขวา) */
function SocialBox({ link }: { link: ComponentProps<typeof SocialEmbedFrame>["link"] }) {
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current; if (!el) return;
    const measure = () => setSize((s) => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={boxRef} className="relative mx-auto h-[min(600px,62vh)] w-full max-w-[340px] overflow-hidden rounded-lg bg-slate-50">
      <p className="absolute inset-0 grid place-items-center text-sm text-slate-400">{t("กำลังโหลดโพสต์…", "Loading the post…")}</p>
      <div className="relative h-full w-full [&>iframe]:h-full [&>iframe]:w-full">{size && <SocialEmbedFrame link={link} width={size.w} height={size.h} />}</div>
    </div>
  );
}
