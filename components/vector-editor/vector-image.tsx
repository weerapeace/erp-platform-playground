"use client";
/**
 * รูปของไฟล์ Vector (ภาพตัวอย่าง / ตัวไฟล์) — โหลดผ่าน apiFetch (แนบการล็อกอิน) แล้วแสดงเป็น blob URL
 *   ทำไม: /api/vector-files/[id]/file ต้องล็อกอิน (ไฟล์ลูกค้าเป็นความลับ) แต่ <img src> ธรรมดาไม่ส่ง Authorization → โดนปฏิเสธ
 *   จำผลไว้ในหน้า (Map) — เปิดซ้ำไม่โหลดใหม่ · โหลดเมื่อเลื่อนมาเห็น (IntersectionObserver)
 *   raw โหลดไม่ได้ → ลองภาพตัวอย่างต่อ · ไม่มีทั้งคู่ → แสดง fallback
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { VECTOR_INLINE_KINDS, VECTOR_INLINE_MAX_BYTES } from "@/lib/vector-editor/shared";
import { vectorRawUrl, vectorThumbUrl } from "@/lib/vector-editor/client";

/** ภาพในตาราง: SVG/PNG/JPG เล็ก = ตัวไฟล์เลย (ไม่ต้องรอ Drive ทำภาพตัวอย่าง) · อื่น ๆ = ภาพตัวอย่าง Drive */
export function thumbSrcs(r: { id: string; file_kind: string; size_bytes: number | null }, w: number): string[] {
  const inline = (VECTOR_INLINE_KINDS as string[]).includes(r.file_kind) && (r.size_bytes ?? 0) <= VECTOR_INLINE_MAX_BYTES;
  return inline ? [vectorRawUrl(r.id), vectorThumbUrl(r.id, w)] : [vectorThumbUrl(r.id, w)];
}

const cache = new Map<string, Promise<string | null>>();

function loadBlobUrl(url: string): Promise<string | null> {
  let p = cache.get(url);
  if (!p) {
    p = apiFetch(url).then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null)).catch(() => null);
    p.then((v) => { if (!v) cache.delete(url); });   // ไม่สำเร็จ = ลองใหม่ได้ครั้งหน้า
    cache.set(url, p);
  }
  return p;
}

export function VectorImage({ srcs, alt = "", className, fallback = null, eager = false }: {
  /** ลองตามลำดับ เช่น [raw, thumb] */
  srcs: string[];
  alt?: string;
  className?: string;
  fallback?: ReactNode;
  eager?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(eager);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const key = srcs.join("|");

  useEffect(() => {
    if (visible || !ref.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setUrl(null); setFailed(false);
    (async () => {
      for (const s of key.split("|").filter(Boolean)) {
        const u = await loadBlobUrl(s);
        if (!alive) return;
        if (u) { setUrl(u); return; }
      }
      if (alive) setFailed(true);
    })();
    return () => { alive = false; };
  }, [visible, key]);

  if (failed) return <>{fallback}</>;
  return (
    <span ref={ref} className="flex h-full w-full items-center justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt={alt} className={className} /> : <span className="block h-full w-full animate-pulse rounded bg-slate-200/60" />}
    </span>
  );
}
