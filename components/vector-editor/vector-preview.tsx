"use client";
/**
 * Vector Editor — ภาพตัวอย่างของหน้าที่เปิด (เซสชัน 1 = ดูอย่างเดียว · ผ้าใบแก้ได้มาในเซสชัน 2)
 *   แสดง SVG ที่ผ่านตัวกรองความปลอดภัยแล้ว (lib/vector-editor/import-svg sanitize) + รูปฝังเป็น blob URL ในเครื่อง
 *   ไฮไลต์ชิ้นที่เลือกจากต้นไม้ (data-vid) · DXF: วงจุดที่เส้นไม่เชื่อม
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useId, useMemo } from "react";
import { resolveImageRefs } from "@/lib/vector-editor/import-svg";
import type { VPage } from "@/lib/vector-editor/import";

type Props = {
  page: VPage;
  urls: Map<string, string>;
  selected: string | null;
  zoom: number;
  gapPoints?: { x: number; y: number }[];
  showGaps?: boolean;
};

export function VectorPreview({ page, urls, selected, zoom, gapPoints, showGaps }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const html = useMemo(() => resolveImageRefs(page.svg, (id) => urls.get(id)), [page.svg, urls]);
  // ขนาดบนจอ: กว้างพื้นฐาน 720px (มือถือหดตามจอ) × ซูม · คงสัดส่วนหน้า
  const ratio = page.width > 0 && page.height > 0 ? page.height / page.width : 1;
  const sel = selected ? selected.replace(/[^\w-]/g, "") : null;
  const css = `#vp-${uid} svg{display:block;width:100%;height:auto}`
    + (sel ? `#vp-${uid} [data-vid="${sel}"],#vp-${uid} [data-vid="${sel}"] *{outline:none;stroke:#e11d48!important;stroke-opacity:1!important}`
      + `#vp-${uid} [data-vid="${sel}"] image,#vp-${uid} image[data-vid="${sel}"]{outline:3px solid #e11d48}` : "");
  const r = Math.max(page.width, page.height) / 120;
  return (
    <div className="relative bg-white shadow-md" style={{ width: `min(${720 * zoom}px, ${92 * zoom}vw)` }}>
      <style>{css}</style>
      <div id={`vp-${uid}`} style={{ aspectRatio: `${1} / ${ratio}` }} dangerouslySetInnerHTML={{ __html: html }} />
      {showGaps && !!gapPoints?.length && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${page.width} ${page.height}`} preserveAspectRatio="xMidYMid meet" aria-label="จุดที่เส้นไม่เชื่อม">
          {gapPoints.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={r} fill="rgba(245,158,11,.25)" stroke="#d97706" strokeWidth={r / 4} />)}
        </svg>
      )}
    </div>
  );
}
