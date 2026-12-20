"use client";
/**
 * 🎨 Box Studio — แบบคลี่โหมด "ใส่ลาย" (มองจากด้านพิมพ์ = ด้านนอกกล่อง)
 *   คลิกด้าน = เลือกด้าน · ลากชิ้น = ย้าย · มุมขวาล่าง = ย่อ/ขยาย · จุดบน = หมุน · 2 นิ้วบนชิ้น = ย่อ+หมุน (มือถือ)
 *   ลูกศร = ขยับ 1 มม. (Shift 10) · Delete = ลบชิ้น · ดูดเข้ากึ่งกลาง/ขอบปลอดภัย (ปิดได้ในแผงเครื่องมือ)
 *   เส้นประแดง = ขอบเผื่อตัดตก · เส้นประฟ้า = ระยะปลอดภัย · ลูกศรเทาในแผงว่าง = ทิศ "ขึ้น" เมื่อพับเสร็จ
 */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { isTypingTarget } from "@/lib/board-kit";
import { itemPlacement, sheetToFrame, snapItem, textFontMm, textLines, type ArtCode, type ArtItem, type ArtPanel, type ArtSheet } from "@/lib/box-artwork";
import { codeDataUrl } from "@/lib/box-artwork-render";
import type { Pt } from "@/lib/box-studio";
import { PanZoom } from "./flat-view";
import type { ArtEditor } from "./artwork-state";

const pts = (p: Pt[]) => p.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

function useCodeUrl(it: ArtCode) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let alive = true; void codeDataUrl(it).then((u) => { if (alive) setUrl(u); }); return () => { alive = false; }; }, [it.format, it.value, it.color]);   // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}
function CodeShape({ it }: { it: ArtCode }) {
  const url = useCodeUrl(it);
  const s = it.format === "qr" ? Math.min(it.w, it.h) : 0;
  if (!url) return <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill="#e2e8f0" />;
  return it.format === "qr"
    ? <image href={url} x={-s / 2} y={-s / 2} width={s} height={s} preserveAspectRatio="none" />
    : <image href={url} x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} preserveAspectRatio="none" />;
}
function ItemShape({ it }: { it: ArtItem }) {
  if (it.kind === "image") return <image href={r2ImageUrl(it.key, 1200) ?? ""} x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} preserveAspectRatio="none" opacity={it.opacity} />;
  if (it.kind === "code") return <CodeShape it={it} />;
  const fs = textFontMm(it);
  const x = it.align === "left" ? -it.w / 2 : it.align === "right" ? it.w / 2 : 0;
  const anchor = it.align === "left" ? "start" : it.align === "right" ? "end" : "middle";
  return (
    <text fontFamily={`"${it.font}", Sarabun, sans-serif`} fontWeight={it.bold ? 700 : 400} fontSize={fs} fill={it.color} textAnchor={anchor} dominantBaseline="central">
      {textLines(it.text).map((ln, i) => <tspan key={i} x={x} y={-it.h / 2 + fs * 1.25 * (i + 0.5)}>{ln || " "}</tspan>)}
    </text>
  );
}

type Gesture =
  | { mode: "move"; key: string; item: ArtItem; start: Pt; moved: boolean }
  | { mode: "scale"; key: string; item: ArtItem; c: Pt; d0: number }
  | { mode: "rotate"; key: string; item: ArtItem; c: Pt; a0: number }
  | { mode: "pinch"; key: string; item: ArtItem; d0: number; a0: number };

export function ArtworkCanvas({ a }: { a: ArtEditor }) {
  const t = useT();
  const sheet = a.sheets.find((s) => s.panels.some((p) => p.key === a.selKey)) ?? a.sheets[0];
  if (!sheet) return <div className="flex h-full items-center justify-center p-6 text-center text-sm text-slate-500">{t("แบบกล่องนี้ยังไม่มีด้านที่ใส่ลายได้", "This box has no printable panels yet")}</div>;
  const pad = (a.art.bleed || 3) + 12;
  return (
    <div className="flex h-full min-h-0 flex-col">
      {a.sheets.length > 1 && (
        <div className="flex gap-1 border-b border-slate-100 px-2 py-1">
          {a.sheets.map((s) => <button key={s.partCode} type="button" onClick={() => a.setSelKey(s.panels[0]?.key ?? null)} className={`rounded-md px-2 py-0.5 text-xs ${s === sheet ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{t(s.th, s.en)}</button>)}
        </div>
      )}
      {sheet.mirrored && <div className="flex items-center gap-1.5 bg-indigo-50 px-3 py-1 text-[11px] text-indigo-800"><Icon value="i:flip-vertical" />{t("มองจากด้านพิมพ์ (ด้านนอกกล่อง) — กลับซ้าย-ขวาจากแบบมีด", "Viewed from the print side (outside) — mirrored from the die view")}</div>}
      <div className="relative min-h-0 flex-1">
        <PanZoom key={sheet.partCode} w={sheet.bbox.w + 2 * pad} h={sheet.bbox.h + 2 * pad} pad={16}>
          {(k) => <SheetSvg a={a} sheet={sheet} k={k} ox={sheet.bbox.minX - pad} oy={sheet.bbox.minY - pad} />}
        </PanZoom>
      </div>
      <div className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-1 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="3 2" /></svg>{t(`ตัดตก ${a.art.bleed} มม.`, `Bleed ${a.art.bleed} mm`)}</span>
        <span className="flex items-center gap-1"><svg width="22" height="6"><line x1="0" y1="3" x2="22" y2="3" stroke="#3b82f6" strokeWidth="1.5" strokeDasharray="2 2" /></svg>{t(`ระยะปลอดภัย ${a.art.safe} มม.`, `Safe ${a.art.safe} mm`)}</span>
        <span className="ml-auto hidden sm:inline">{t("ลากชิ้น = ย้าย · มุม = ย่อ · จุดบน = หมุน · ลูกศร = ขยับ · Del = ลบ", "Drag = move · corner = resize · top dot = rotate · arrows = nudge · Del = delete")}</span>
      </div>
    </div>
  );
}

function SheetSvg({ a, sheet, k, ox, oy }: { a: ArtEditor; sheet: ArtSheet; k: number; ox: number; oy: number }) {
  const t = useT();
  const gRef = useRef<SVGGElement>(null);
  const gest = useRef<Gesture | null>(null);
  const touches = useRef(new Map<number, Pt>());
  const downAt = useRef<Pt | null>(null);
  const uid = `bxa-${sheet.partCode}`;
  const byKey = new Map(sheet.panels.map((p) => [p.key, p]));

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const g = gRef.current; const m = g?.getScreenCTM();
    if (!g || !m) return [0, 0];
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y];
  };
  const center = (pn: ArtPanel, it: ArtItem): Pt => { const pl = itemPlacement(pn, it); return [pl.x, pl.y]; };

  // คีย์ลัด: ลูกศร / Delete
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (a.readOnly || !a.selItem || isTypingTarget(e.target as HTMLElement)) return;
      const it = a.selItem;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); a.removeItem(it.id); return; }
      const step = e.shiftKey ? 10 : 1;
      const d: Record<string, Pt> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const v = d[e.key]; if (!v) return;
      e.preventDefault();
      a.updateItem(it.id, { x: Math.round((it.x + v[0]) * 10) / 10, y: Math.round((it.y + v[1]) * 10) / 10 });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [a]);

  const begin = (e: React.PointerEvent, g: Gesture) => {
    if (a.readOnly) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    gest.current = g;
    a.setSelKey(g.key); a.setSelId(g.item.id);
  };
  const onItemDown = (e: React.PointerEvent, pn: ArtPanel, it: ArtItem) => {
    if (a.readOnly) { a.setSelKey(pn.key); a.setSelId(it.id); return; }
    touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.current.size === 2 && gest.current) {
      const [p1, p2] = [...touches.current.values()];
      gest.current = { mode: "pinch", key: pn.key, item: a.selItem ?? it, d0: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), a0: Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) };
      e.stopPropagation();
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      return;
    }
    begin(e, { mode: "move", key: pn.key, item: it, start: local(e), moved: false });
  };
  const onMove = (e: React.PointerEvent) => {
    const g = gest.current; if (!g) return;
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, [e.clientX, e.clientY]);
    const pn = byKey.get(g.key); if (!pn) return;
    const p = local(e);
    let next: ArtItem = g.item;
    if (g.mode === "move") {
      const d0 = sheetToFrame(pn, g.start), d1 = sheetToFrame(pn, p);
      const nx = g.item.x + d1[0] - d0[0], ny = g.item.y + d1[1] - d0[1];
      if (Math.hypot(nx - g.item.x, ny - g.item.y) * k > 2) g.moved = true;
      if (!g.moved) return;
      const cand = { ...g.item, x: nx, y: ny };
      if (a.snap) { const s = snapItem(pn, cand, a.art.safe, 6 / k); next = { ...cand, x: s.x, y: s.y } as ArtItem; a.setSnapGuides(s.guides); }
      else next = cand as ArtItem;
      next = { ...next, x: Math.round(next.x * 10) / 10, y: Math.round(next.y * 10) / 10 } as ArtItem;
    } else if (g.mode === "scale") {
      const f = Math.max(0.05, Math.hypot(p[0] - g.c[0], p[1] - g.c[1]) / g.d0);
      next = { ...g.item, w: Math.max(2, Math.round(g.item.w * f * 10) / 10), h: Math.max(1, Math.round(g.item.h * f * 10) / 10) } as ArtItem;
    } else if (g.mode === "rotate") {
      let deg = g.item.rot + ((Math.atan2(p[1] - g.c[1], p[0] - g.c[0]) - g.a0) * 180) / Math.PI;
      deg = ((deg % 360) + 360) % 360;
      const near = Math.round(deg / 45) * 45;
      if (Math.abs(deg - near) < 4) deg = near % 360;
      next = { ...g.item, rot: Math.round(deg) } as ArtItem;
    } else if (g.mode === "pinch" && touches.current.size >= 2) {
      const [p1, p2] = [...touches.current.values()];
      const f = Math.max(0.05, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / g.d0);
      const da = ((Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) - g.a0) * 180) / Math.PI;
      next = { ...g.item, w: Math.max(2, Math.round(g.item.w * f * 10) / 10), h: Math.max(1, Math.round(g.item.h * f * 10) / 10), rot: Math.round(((g.item.rot + da) % 360 + 360) % 360) } as ArtItem;
    }
    a.setDraft({ key: g.key, item: next });
  };
  const onUp = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    const g = gest.current;
    if (g?.mode === "pinch" && touches.current.size > 0) return;
    gest.current = null;
    a.setSnapGuides([]);
    const d = a.draft;
    a.setDraft(null);
    if (!g || !d) return;
    const { id, ...rest } = d.item;
    a.updateItem(id, rest, d.key);
  };

  const fsz = Math.max(3, 11 / k);
  const hs = Math.max(2, 9 / k);   // ขนาดจุดจับ (ใหญ่พอแตะบนมือถือ)
  return (
    <g ref={gRef} transform={`translate(${-ox} ${-oy})`} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <defs>
        {sheet.panels.map((pn) => <clipPath key={pn.key} id={`${uid}-${pn.id}`}><polygon points={pts(pn.bleedPoly)} /></clipPath>)}
        <clipPath id={`${uid}-sheet`}><polygon points={pts(sheet.bleedOutline)} /></clipPath>
      </defs>
      {/* พื้นกระดาษ */}
      <polygon points={pts(sheet.outline)} fill="#ffffff" />
      {a.art.sheet && (() => {
        const xs = sheet.bleedOutline.map((p) => p[0]), ys = sheet.bleedOutline.map((p) => p[1]);
        const x = Math.min(...xs), y = Math.min(...ys);
        return <g clipPath={`url(#${uid}-sheet)`} pointerEvents="none"><image href={r2ImageUrl(a.art.sheet.key, 2000) ?? ""} x={x} y={y} width={Math.max(...xs) - x} height={Math.max(...ys) - y} preserveAspectRatio={a.art.sheet.fit === "cover" ? "xMidYMid slice" : "xMidYMid meet"} opacity={a.art.sheet.opacity} /></g>;
      })()}
      {/* แผง: พื้นที่คลิก + ลาย */}
      {sheet.panels.map((pn) => {
        const pa = a.panelArt(pn.key);
        const sel = pn.key === a.selKey;
        return (
          <g key={pn.key}>
            <polygon points={pts(pn.poly)} fill={pa.bg ?? "transparent"} stroke="none" style={{ cursor: "pointer" }}
              onPointerDown={(e) => { downAt.current = [e.clientX, e.clientY]; }}
              onClick={(e) => { const d = downAt.current; if (d && Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 5) return; a.setSelKey(pn.key); a.setSelId(null); }} />
            {pa.bg && <polygon points={pts(pn.bleedPoly)} fill={pa.bg} pointerEvents="none" clipPath={`url(#${uid}-sheet)`} opacity={0.999} />}
            <g clipPath={`url(#${uid}-${pn.id})`}>
              {pa.items.map((stored) => {
                const it = a.draft && a.draft.key === pn.key && a.draft.item.id === stored.id ? a.draft.item : stored;
                const pl = itemPlacement(pn, it);
                return (
                  <g key={it.id} data-hit transform={`translate(${pl.x} ${pl.y}) rotate(${pl.rot})`} style={{ cursor: a.readOnly ? "pointer" : "move" }} onPointerDown={(e) => onItemDown(e, pn, it)}>
                    <ItemShape it={it} />
                    <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill="transparent" />
                  </g>
                );
              })}
            </g>
            {!pa.items.length && !pa.bg && (
              <g transform={`translate(${pn.cx} ${pn.cy}) rotate(${pn.rot})`} pointerEvents="none" opacity={sel ? 0.9 : 0.5}>
                <path d={`M0 ${-fsz * 2.2} l${-fsz * 0.6} ${fsz * 0.8} h${fsz * 1.2} z`} fill="#94a3b8" />
                <text y={fsz * 0.4} fontSize={fsz} textAnchor="middle" fill="#64748b">{t(pn.th, pn.en)}</text>
              </g>
            )}
          </g>
        );
      })}
      {/* เส้นนำ */}
      {a.guides.bleed && <polygon points={pts(sheet.bleedOutline)} fill="none" stroke="#ef4444" strokeWidth={0.8 / k} strokeDasharray={`${4 / k} ${3 / k}`} pointerEvents="none" />}
      {a.guides.safe && sheet.panels.map((pn) => <polygon key={pn.key} points={pts(pn.safePoly)} fill="none" stroke="#3b82f6" strokeWidth={0.7 / k} strokeDasharray={`${2 / k} ${3 / k}`} pointerEvents="none" />)}
      {/* เส้นตัด/พับ */}
      <polygon points={pts(sheet.outline)} fill="none" stroke="#cf392c" strokeWidth={1.4 / k} pointerEvents="none" />
      {sheet.holes.map((h, i) => <polygon key={`h${i}`} points={pts(h)} fill="#e2e8f0" fillOpacity={0.85} stroke="#cf392c" strokeWidth={1.4 / k} pointerEvents="none" />)}
      {sheet.creases.map(([p, q], i) => <line key={i} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke="#1164bb" strokeWidth={1 / k} strokeDasharray={`${5 / k} ${3 / k}`} pointerEvents="none" />)}
      {/* แผงที่เลือก */}
      {(() => { const pn = byKey.get(a.selKey ?? ""); return pn ? <polygon points={pts(pn.poly)} fill="none" stroke="#6366f1" strokeWidth={2.2 / k} pointerEvents="none" /> : null; })()}
      {/* เส้นดูด */}
      {(() => {
        const pn = byKey.get(a.draft?.key ?? ""); if (!pn || !a.snapGuides.length) return null;
        return <g transform={`translate(${pn.cx} ${pn.cy}) rotate(${pn.rot})`} pointerEvents="none">
          {a.snapGuides.map((sg, i) => sg.axis === "x"
            ? <line key={i} x1={sg.at} y1={-pn.frameH / 2} x2={sg.at} y2={pn.frameH / 2} stroke="#d946ef" strokeWidth={0.8 / k} />
            : <line key={i} x1={-pn.frameW / 2} y1={sg.at} x2={pn.frameW / 2} y2={sg.at} stroke="#d946ef" strokeWidth={0.8 / k} />)}
        </g>;
      })()}
      {/* กรอบ + จุดจับของชิ้นที่เลือก */}
      {(() => {
        const pn = byKey.get(a.selKey ?? ""); const it = a.selItem;
        if (!pn || !it) return null;
        const pl = itemPlacement(pn, it);
        const c = center(pn, it);
        return (
          <g transform={`translate(${pl.x} ${pl.y}) rotate(${pl.rot})`}>
            <rect x={-it.w / 2} y={-it.h / 2} width={it.w} height={it.h} fill="none" stroke="#6366f1" strokeWidth={1 / k} strokeDasharray={`${4 / k} ${2 / k}`} pointerEvents="none" />
            {!a.readOnly && <>
              <line x1={0} y1={-it.h / 2} x2={0} y2={-it.h / 2 - 18 / k} stroke="#6366f1" strokeWidth={1 / k} pointerEvents="none" />
              <circle data-hit cx={0} cy={-it.h / 2 - 18 / k} r={hs * 0.7} fill="#fff" stroke="#6366f1" strokeWidth={1.4 / k} style={{ cursor: "grab" }}
                onPointerDown={(e) => { const p = local(e); begin(e, { mode: "rotate", key: pn.key, item: it, c, a0: Math.atan2(p[1] - c[1], p[0] - c[0]) }); }} />
              <rect data-hit x={it.w / 2 - hs / 2} y={it.h / 2 - hs / 2} width={hs} height={hs} fill="#6366f1" style={{ cursor: "nwse-resize" }}
                onPointerDown={(e) => { const p = local(e); begin(e, { mode: "scale", key: pn.key, item: it, c, d0: Math.max(0.1, Math.hypot(p[0] - c[0], p[1] - c[1])) }); }} />
            </>}
          </g>
        );
      })()}
    </g>
  );
}
