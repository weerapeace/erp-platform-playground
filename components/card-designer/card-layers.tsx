"use client";
/**
 * 🗂️ วาดชั้นการ์ดบนจอตามลำดับแบบ Photoshop (รอบ 4 ข้อ 15) — ใช้ทั้ง CardPreview และตัวออกแบบเต็ม
 *   ลำดับ/ใครโดนแต่ง = lib/card-stack buildStack (สูตรเดียวกับใบพิมพ์ cardHtml)
 *   ชั้นปรับ = กล่องเต็มการ์ดที่ครอบชิ้นใต้มันแล้วใส่ฟิลเตอร์ทั้งก้อน
 *   มาสก์ตัด = รูปชั้นฐาน (lib/gift-card-png cardClipMask · โหลดตัวทำรูปเฉพาะการ์ดที่มีชั้นตัด) ใส่เป็น mask-image
 *     ระหว่างรอรูปมาสก์ = ชั้นที่ตัดยังไม่โชว์ (ไม่โชว์ล้นกรอบให้กระพริบ)
 */
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { buildStack, clipBases, type StackNode } from "@/lib/card-stack";
import { clipMaskKey, drawnLook, hasClipLayers, resolveSrc, type CardDoc, type CardEl, type ClipMaskFn } from "@/lib/gift-card-design";
import { fxDefsSvg, renderLook } from "@/lib/photo-fx";
import { r2ImageUrl } from "@/lib/r2-image";

const r2Url = (k: string) => r2ImageUrl(k);
/** ความละเอียดรูปมาสก์บนจอ (px ต่อ มม.) — ขยายตามกล่องด้วย mask-size 100% */
const SCREEN_MASK_PX = 6;
const FULL: CSSProperties = { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" };

/** รูปมาสก์ตัดของการ์ดบนจอ — ทำใหม่เมื่อรูปทรงชั้นฐานเปลี่ยน (หน่วง 250ms ระหว่างลาก/พิมพ์) */
export function useClipMasks(doc: Pick<CardDoc, "w" | "h" | "els">): ClipMaskFn {
  const bases = useMemo(() => clipBases(buildStack(doc.els)), [doc.els]);
  const sig = useMemo(() => bases.map((b) => clipMaskKey(b)).join("\n"), [bases]);
  const [got, setGot] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    if (!bases.length) return;
    let off = false;
    const tm = setTimeout(() => {
      void import("@/lib/gift-card-png").then(async ({ cardClipMask }) => {
        const next = new Map<string, string>();
        await Promise.all(bases.map(async (b) => { try { next.set(clipMaskKey(b), await cardClipMask(doc, b, SCREEN_MASK_PX)); } catch { /* ชุดนี้ไม่โชว์ */ } }));
        if (!off) setGot(next);
      });
    }, 250);
    return () => { off = true; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sig = รูปทรงชั้นฐาน + ขนาดการ์ด
  }, [sig, doc.w, doc.h]);
  return (base) => got.get(clipMaskKey(base)) ?? null;
}

/**
 * ชั้นการ์ดทั้งหมด (รวมพื้น) · renderEl = วาดชิ้นเดียว (ตัวออกแบบห่อด้วยกล่องรับคลิก) · null = ข้ามชิ้น (เช่นกำลังพิมพ์)
 * plainId = ชั้นปรับที่กำลังกดค้างดูต้นฉบับ (ไม่แต่งชั่วคราว)
 */
export function CardLayers({ doc, k, renderEl, bgPointer = true, plainId = null }: {
  doc: CardDoc; k: number; renderEl: (e: CardEl) => ReactNode;
  /** false = พื้นการ์ดไม่รับเมาส์ (ตัวออกแบบ) */
  bgPointer?: boolean;
  plainId?: string | null;
}) {
  const clipMask = useClipMasks(doc);
  const stack = useMemo(() => buildStack(doc.els, { bg: true }), [doc.els]);
  const bg = resolveSrc(doc.bg.image, r2Url);
  const node = (n: StackNode<CardEl>, i: number): ReactNode => {
    if (n.t === "bg")
      // eslint-disable-next-line @next/next/no-img-element
      return bg ? <img key="bg" src={bg} alt="" draggable={false} style={{ ...FULL, objectFit: doc.bg.fit, ...(bgPointer ? {} : { pointerEvents: "none" }) }} /> : null;
    if (n.t === "el") return n.e.hidden ? null : <Fragment key={n.e.id}>{renderEl(n.e)}</Fragment>;
    if (n.t === "adj") {
      const kids = n.kids.map(node);
      const look = drawnLook(n.e);
      const fx = plainId !== n.e.id && look ? renderLook(look, n.e.id, k, { sizePx: { w: doc.w * k, h: doc.h * k }, maskHref: (m) => resolveSrc(m.src, r2Url) }) : null;
      if (!fx?.filter) return <Fragment key={n.e.id}>{kids}</Fragment>;
      return (
        <div key={n.e.id} data-adjust-layer={n.e.id} style={{ ...FULL, filter: fx.filter, pointerEvents: "none" }}>
          {fx.defs && <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: fxDefsSvg(fx.defs) }} />}
          {n.kids.some((x) => x.t === "bg") && <div style={{ ...FULL, background: doc.bg.color }} />}
          <div style={{ ...FULL, pointerEvents: "auto" }}>{kids}</div>
        </div>
      );
    }
    if (n.base.hidden) return null;
    const m = clipMask(n.base, doc);
    const mask: CSSProperties = m
      ? { WebkitMaskImage: `url("${m}")`, maskImage: `url("${m}")`, WebkitMaskSize: "100% 100%", maskSize: "100% 100%", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat" }
      : { visibility: "hidden" };
    return (
      <Fragment key={`c${n.base.id}${i}`}>
        {renderEl(n.base)}
        <div data-clip-of={n.base.id} style={{ ...FULL, ...mask, pointerEvents: "none" }}>
          {n.kids.filter((x) => !x.hidden).map((x) => <div key={x.id} style={{ display: "contents", pointerEvents: "auto" }}>{renderEl(x)}</div>)}
        </div>
      </Fragment>
    );
  };
  return <>{stack.map(node)}</>;
}

/** หน้าพิมพ์: ทำรูปมาสก์ตัดของทุกใบไว้ก่อน (ละเอียด 12 px/มม. ≈ 300 dpi) · undefined = ยังไม่มีชั้นตัด/ยังทำไม่เสร็จ · ready = พิมพ์ได้แล้ว */
export function usePrintClipMasks(docs: readonly CardDoc[]): { clipMask: ClipMaskFn | undefined; ready: boolean } {
  const need = useMemo(() => hasClipLayers(docs), [docs]);
  const [st, setSt] = useState<{ docs: readonly CardDoc[]; fn: ClipMaskFn } | null>(null);
  useEffect(() => {
    if (!need) return;
    let off = false;
    void import("@/lib/gift-card-png").then((m) => m.cardClipMasks(docs, 12)).then((fn) => { if (!off) setSt({ docs, fn }); }, () => { /* ชั้นที่ตัดไม่โชว์ */ });
    return () => { off = true; };
  }, [docs, need]);
  if (!need) return { clipMask: undefined, ready: true };
  return { clipMask: st?.fn, ready: st?.docs === docs };
}
