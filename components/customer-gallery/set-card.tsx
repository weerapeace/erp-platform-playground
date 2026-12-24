"use client";
/**
 * SetCard — การ์ด 1 ชุดบนหน้าลูกค้า: รูปเดียว วางเมาส์ = รูปที่ 2 (โหลดตอนวางครั้งแรก) · จอสัมผัส = สลับเมื่อเลื่อนมากลางจอ
 *   + ป้ายสถานะ · ชื่อ/รหัส · นัดส่ง · แถบ 4 ขั้น · หัวใจ
 */
import { memo, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { ToneChip } from "@/components/tone-chip";
import type { CardStage } from "@/lib/sample-cards";
import { SAMPLE_STEPS, SAMPLE_STEPS_EN } from "@/lib/customer-portal/samples-shared";
import type { GalleryItem } from "@/lib/sample-gallery";
import { photoUrl } from "./photo-url";

export function StageSteps({ stage, labels = false }: { stage: CardStage; labels?: boolean }) {
  const t = useT();
  return (
    <ol className="cg-steps" aria-label={t(`ขั้นที่ ${stage.step} จาก 4: ${SAMPLE_STEPS[stage.step - 1]}`, `Step ${stage.step} of 4: ${SAMPLE_STEPS_EN[stage.step - 1]}`)}>
      {SAMPLE_STEPS.map((s, i) => <li key={s} data-on={i < stage.step || undefined} aria-current={i + 1 === stage.step ? "step" : undefined}>{labels && <span>{t(s, SAMPLE_STEPS_EN[i])}</span>}</li>)}
    </ol>
  );
}

export const SetCard = memo(function SetCard({ item, eager, name, due, liked, wide, onOpen, onLike }: {
  item: GalleryItem; name: string;
  /** การ์ดแรก ๆ โหลดรูปทันที · ที่เหลือรอให้หยุดอยู่ใกล้จอก่อน (ลากเรือผ่านเร็ว ๆ ไม่ดึงรูปทั้งหมด) */
  eager: boolean;
  /** วันนัดส่งที่จัดรูปแล้ว */
  due: string | null;
  liked: number;
  /** ใบใหญ่คั่นจังหวะ กว้าง 2 ช่อง: pair = 2 รูปคู่กัน · solo = รูปเดียวเต็มแถว (มือถือ) */
  wide: "pair" | "solo" | null;
  onOpen: (ref: string) => void;
  onLike: (ref: string, el: Element) => void;
}) {
  const t = useT();
  const box = useRef<HTMLButtonElement>(null), card = useRef<HTMLElement>(null);
  const [second, setSecond] = useState({ load: false, show: false });
  const [a, b] = item.photos;
  const [near, setNear] = useState(eager);
  useEffect(() => {
    const el = card.current;
    if (!el || near) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => { window.clearTimeout(timer); if (e.isIntersecting) timer = window.setTimeout(() => setNear(true), 140); }, { rootMargin: "700px 0px" });
    io.observe(el);
    return () => { window.clearTimeout(timer); io.disconnect(); };
  }, [near]);
  useEffect(() => {
    const el = box.current;
    if (!el || !b || window.matchMedia("(hover:hover)").matches) return;
    const io = new IntersectionObserver(([e]) => setSecond((s) => (e.isIntersecting ? { load: true, show: true } : s.show ? { ...s, show: false } : s)), { rootMargin: "-46% 0px -46% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [b]);
  // ค่อย ๆ ปรากฏครั้งแรกที่เลื่อนถึง
  useEffect(() => {
    const el = card.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.dataset.in = ""; io.disconnect(); } }, { rootMargin: "0px 0px -5% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const hover = (show: boolean) => (e: { pointerType: string }) => { if (b && e.pointerType === "mouse") setSecond((s) => ({ load: s.load || show, show })); };
  return (
    <article ref={card} className="cg-item" data-wide={wide || undefined}>
      <div className="relative">
        <button ref={box} type="button" className="cg-open" data-two={(wide === "pair" && !!b) || undefined} onClick={() => onOpen(item.ref)} onPointerEnter={hover(true)} onPointerLeave={hover(false)} aria-label={t(`เปิดดู ${name} ${item.total} รูป`, `Open ${name}, ${item.total} photos`)}>
          {near && <img src={photoUrl(a, 640)} alt="" loading="lazy" decoding="async" />}
          {near && (second.load || wide === "pair") && b && <img src={photoUrl(b, 640)} alt="" loading="lazy" decoding="async" className="cg-second" data-show={second.show || undefined} />}
        </button>
        {item.stage && <ToneChip tone={item.stage.tone} className="pointer-events-none absolute bottom-2.5 left-2.5 max-w-[calc(100%-20px)] shadow-sm">{t(item.stage.label, item.stage.label_en)}</ToneChip>}
        <button type="button" className="cg-heart" aria-pressed={liked > 0} aria-label={t(`ถูกใจ ${name}`, `Like ${name}`)} onClick={(e) => onLike(item.ref, e.currentTarget)}>{liked ? "♥" : "♡"}{liked > 1 && <span className="text-[14px] font-semibold">{liked}</span>}</button>
      </div>
      <div className="cg-info">
        <h2 className="cg-name" title={name}>{name}</h2>
        <p className="text-[13px] text-[var(--cg-sub)]">{[item.customer_code, t(`${item.total} รูป`, `${item.total} photos`)].filter(Boolean).join(" · ")}</p>
        {due && <p className="text-[13px] text-[var(--cg-sub)]">{t(`นัดส่ง ${due}`, `Due ${due}`)}</p>}
        {item.stage && <StageSteps stage={item.stage} />}
      </div>
    </article>
  );
});
