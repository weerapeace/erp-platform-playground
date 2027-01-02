"use client";

/**
 * 🎯 ชั้นกด/ลากบนภาพของตัวแก้เทมเพลต: กดรูป คำ ตัวหนังสือแต่ง หรือชิ้นส่วน = เลือกชิ้นนั้น
 *   ชิ้นส่วนและตัวหนังสือแต่ง ลากย้าย/ลากมุมย่อขยายได้ (ชิ้นส่วนหมุนได้ด้วย) · ใกล้กึ่งกลางแผ่น = ดูดเข้า
 *   ชี้เมาส์ = เส้นบางรอบชิ้นนั้น + ป้ายชื่อ (เจ้าของเลือกแบบ B 2027-01-02)
 *   ชิ้นส่วนที่อยู่หน้ารูปวาดตรงนี้เลย (ลากลื่น) · ที่อยู่หลังรูปอยู่ในผืนภาพ โผล่ตรงนี้เฉพาะตอนลาก
 */
import { useMemo, useRef, useState } from "react";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useT } from "@/components/i18n";
import type { Rect01 } from "@/lib/studio-lettering";
import type { PreviewDoc, TplSize } from "@/lib/studio-psd-templates";
import { arrange, pieceAnchor, pieceRows, shiftQuad, type PieceLooks } from "@/lib/studio-tpl-pieces";
import { growBox } from "@/lib/studio-tpl-fx";
import type { FxArt } from "./fx-art";
import { PieceArt } from "./piece-panel";
import { photoBoxKey, type TextBoxAt } from "./preview-render";
import { cleanPos, elementName, elementUrl, rotateTo, scaleBy, type ElementPos, type JobElement, type Pt } from "@/lib/studio-tpl-elements";

export type Sel = { t: "photo" | "text" | "el" | "piece" | "swatch"; id: string } | { t: "letter"; id: "letter" } | null;
/** กรอบกดได้ หน่วย = สัดส่วนของแผ่น */
type Hit = { sel: NonNullable<Sel>; name: string; pos: ElementPos; /** สูง (สัดส่วนของความสูงแผ่น) */ h: number; drag: boolean; /** ชิ้นของแบบ: จุดยึดตอนย่อขยาย + ชิ้นต้นทาง */ pin?: Pt; src?: string; /** รูปที่ลากไปสลับกับช่องอื่นได้ */ swap?: boolean };
type Drag = { hit: Hit; mode: "move" | "size" | "rot"; from: Pt; /** จุดกดบนจอ: พอเลือกชิ้น แผงขวาเปิดแล้วภาพเลื่อน ระยะลากจึงต้องนับจากจอ ไม่ใช่จากภาพ */ sx: number; sy: number; c: Pt; moved: boolean };
const SNAP = 6;

export function StageOverlay({ doc, size, W, H, elements, lettering, sel, onSel, canEdit, onElement, onLetter, boxes, onText, gone, art, looks, onPiece, pieceMenu, photos, onSwap, canSwap }: {
  /** รูปที่ใส่แล้ว · ลากรูปไปทับอีกช่อง = สลับกัน */ photos: Record<string, string>; onSwap: (a: string, b: string) => void; canSwap: (a: string, b: string) => boolean;
  /** ชิ้นตกแต่งของแบบที่ย้าย/ซ่อนไว้ */ looks: PieceLooks | undefined; onPiece: (id: string, d: { dx: number; dy: number; k: number }) => void; pieceMenu: (id: string) => ContextMenuItem[];
  /** รูปที่แต่งแล้ว (แทนรูปเดิม เผื่อขอบเงาไว้) */ art: FxArt;
  doc: PreviewDoc | null; size: TplSize; /** ขนาดที่เห็นบนจอ (px) */ W: number; H: number; elements: JobElement[]; lettering: Rect01 | null; sel: Sel; onSel: (s: Sel) => void; canEdit: boolean;
  /** คำที่ลบออกจากขนาดนี้ */ gone: ReadonlySet<string>; /** กรอบจริงของคำที่ตั้งหน้าตาเอง */ boxes: Record<string, TextBoxAt>; onText: (id: string, d: { dx: number; dy: number; k: number; rot: number }) => void;
  onElement: (id: string, p: ElementPos) => void; /** เลื่อน (ส่วนของแผ่น) และย่อขยาย (เท่า) */ onLetter: (d: { dx: number; dy: number; k: number }) => void;
}) {
  const t = useT(), menu = useContextMenu(), root = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null);
  const [live, setLive] = useState<{ id: string; p: ElementPos; k: number } | null>(null), [guide, setGuide] = useState({ x: false, y: false });

  const [onto, setOnto] = useState<string | null>(null), [over, setOver] = useState<string | null>(null), keyOf = (h: Hit) => `${h.sel.t}:${h.sel.id}`;
  const hits = useMemo(() => {
    const out: Hit[] = [];
    if (doc) {
      const seen = new Set<string>();
      const rows = new Map(pieceRows(size.pieces, looks ?? {}).map((r) => [r.id, r])), done = new Set<string>(), big: Hit[] = [];
      for (const { l, m, id } of arrange(doc.layers, size.pieces, looks)) {
        // ชิ้นตกแต่งของแบบ: กรอบอยู่ใต้รูปที่อยู่ในกรอบของมัน · ชิ้นใหญ่ (ขอบกระดาษ โต๊ะ) อยู่ล่างสุด จะได้ไม่บังการกดรูป
        const r = id && !done.has(id) ? rows.get(id) : undefined;
        if (r) { done.add(r.id); const [x, y, w, h] = r.at; (w * h > 0.2 ? big : out).push({ sel: { t: "piece", id: r.id }, name: t(r.th, r.en), drag: canEdit, h, pos: { x: x + w / 2, y: y + h / 2, w, rot: 0 }, pin: pieceAnchor(r, r.look), src: r.src }); }
        if (l.t !== "photo" || l.shadow != null || seen.has(l.slot)) continue;
        seen.add(l.slot);
        const b = boxes[photoBoxKey(l.slot)], q = shiftQuad(m, l.quad, doc.w, doc.h), s = size.slots.find((x) => x.n === l.slot);
        out.push({ sel: { t: "photo", id: l.slot }, name: t(s?.th ?? `รูป ${l.slot}`, s?.en ?? `Photo ${l.slot}`), drag: false, swap: canEdit && size.slots.length > 1 && !!photos[l.slot], h: b ? b.h : Math.hypot(q[6] - q[0], q[7] - q[1]) / doc.h, pos: b ? { x: b.x, y: b.y, w: b.w, rot: 0 } : { x: (q[2] + q[6]) / 2 / doc.w, y: (q[3] + q[7]) / 2 / doc.h, w: Math.hypot(q[2] - q[0], q[3] - q[1]) / doc.w, rot: (Math.atan2(q[3] - q[1], q[2] - q[0]) * 180) / Math.PI } });
      }
      out.unshift(...big);
      // เพชรสี: กรอบกดไม่เล็กกว่า 14 px
      for (const l of doc.layers) if (l.t === "swatch") { const s = size.swatches?.find((x) => x.id === l.id); if (s) out.push({ sel: { t: "swatch", id: s.id }, name: t(s.th, s.en), drag: false, h: Math.max(l.h / doc.h, 14 / H), pos: { x: (l.x + l.w / 2) / doc.w, y: (l.y + l.h / 2) / doc.h, w: Math.max(l.w / doc.w, 14 / W), rot: 0 } }); }
    }
    const el = (e: JobElement): Hit => ({ sel: { t: "el", id: e.id }, name: elementName(e, t("th", "en") === "en"), drag: canEdit, h: (e.w * size.w) / e.ratio / size.h, pos: e });
    out.push(...elements.filter((e) => e.back).map(el));
    if (doc) {
      const seen = new Set<string>(), texts: Hit[] = [];
      for (const l of doc.layers) {
        if (l.t === "swatch") continue;
        const x = l.t === "art" ? l.text : l.mask?.text, tx = x && size.texts.find((y) => y.id === x.id);
        if (!x || !tx || seen.has(x.id) || gone.has(x.id) || (lettering && /หัวเรื่อง|คำกลาง/.test(x.id))) continue;
        seen.add(x.id);
        const [bx, by, bw, bh] = x.box, b = boxes[x.id];
        texts.push({ sel: { t: "text", id: x.id }, name: t(tx.label, tx.label_en || tx.label), drag: canEdit, h: b ? b.h + 6 / doc.h : (bh + 6) / doc.h, pos: b ? { x: b.x, y: b.y, w: b.w + 6 / doc.w, rot: b.rot } : { x: (bx + bw / 2) / doc.w, y: (by + bh / 2) / doc.h, w: (bw + 6) / doc.w, rot: 0 } });
      }
      // คำชิ้นเล็กอยู่บนสุด จะได้กดโดนแม้ทับกับหัวเรื่องใหญ่
      out.push(...texts.sort((a, b) => b.h * b.pos.w - a.h * a.pos.w));
    }
    if (lettering) out.push({ sel: { t: "letter", id: "letter" }, name: t("ตัวหนังสือแต่ง", "Lettering"), drag: canEdit, h: lettering.h, pos: { x: lettering.x + lettering.w / 2, y: lettering.y + lettering.h / 2, w: lettering.w, rot: 0 } });
    out.push(...elements.filter((e) => !e.back).map(el));
    return out;
  }, [doc, size, elements, lettering, canEdit, boxes, gone, looks, t, photos, W, H]);

  const at = (e: React.PointerEvent): Pt => { const r = root.current?.getBoundingClientRect(); return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) }; };
  const down = (hit: Hit, mode: Drag["mode"]) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation(); onSel(hit.sel);
    // กดบนภาพ = เลิกพิมพ์ในช่องซ้าย/ขวา ไม่งั้นปุ่ม Delete และลูกศรยังไปลงที่ช่องนั้น
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (!hit.drag && !hit.swap) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ไม่มี pointer จริง */ }
    drag.current = { hit, mode, from: at(e), sx: e.clientX, sy: e.clientY, c: { x: (hit.pin ?? hit.pos).x * W, y: (hit.pin ?? hit.pos).y * H }, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = at(e), dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    d.moved = true;
    const o = d.hit.pos;
    if (d.hit.swap) {
      const to = hits.filter((h) => h.sel.t === "photo" && h.sel.id !== d.hit.sel.id && canSwap(d.hit.sel.id, h.sel.id) && Math.abs(p.x / W - h.pos.x) < h.pos.w / 2 && Math.abs(p.y / H - h.pos.y) < h.h / 2).pop();
      setOnto(to?.sel.id ?? null); setLive({ id: d.hit.sel.id, k: 1, p: { ...o, x: o.x + dx / W, y: o.y + dy / H } }); return;
    }
    if (d.mode === "rot") { setLive({ id: d.hit.sel.id, k: 1, p: { ...o, rot: rotateTo(d.c, p) } }); return; }
    if (d.mode === "size") { const k = Math.max(0.05, scaleBy(d.c, d.from, p)), next = d.hit.sel.t === "el" ? cleanPos({ ...o, w: o.w * k }).w : o.w * k; setLive({ id: d.hit.sel.id, k: next / o.w, p: { ...o, w: next, ...(d.hit.pin ? { x: d.hit.pin.x + (o.x - d.hit.pin.x) * (next / o.w), y: d.hit.pin.y + (o.y - d.hit.pin.y) * (next / o.w) } : {}) } }); return; }
    let x = o.x * W + dx, y = o.y * H + dy;
    const gx = Math.abs(x - W / 2) < SNAP, gy = Math.abs(y - H / 2) < SNAP;
    if (gx) x = W / 2; if (gy) y = H / 2;
    setGuide((g) => (g.x === gx && g.y === gy ? g : { x: gx, y: gy }));
    setLive({ id: d.hit.sel.id, k: 1, p: { ...o, x: x / W, y: y / H } });
  };
  const up = () => {
    const d = drag.current; drag.current = null; setGuide({ x: false, y: false });
    if (d?.hit.swap) { if (d.moved && onto) onSwap(d.hit.sel.id, onto); setOnto(null); setLive(null); return; }
    if (d?.moved && live) { if (d.hit.sel.t === "el") onElement(d.hit.sel.id, cleanPos(live.p)); else if (d.hit.sel.t === "piece") onPiece(d.hit.sel.id, d.mode === "size" ? { dx: 0, dy: 0, k: live.k } : { dx: live.p.x - d.hit.pos.x, dy: live.p.y - d.hit.pos.y, k: 1 }); else if (d.hit.sel.t === "text") onText(d.hit.sel.id, { dx: live.p.x - d.hit.pos.x, dy: live.p.y - d.hit.pos.y, k: live.k, rot: live.p.rot - d.hit.pos.rot }); else onLetter({ dx: live.p.x - d.hit.pos.x, dy: live.p.y - d.hit.pos.y, k: live.k }); }
    setLive(null);
  };
  const grab = { onPointerMove: move, onPointerUp: up, onPointerCancel: () => { drag.current = null; setLive(null); setOnto(null); setGuide({ x: false, y: false }); } };
  const box = (p: ElementPos, h: number): React.CSSProperties => ({ left: p.x * W, top: p.y * H, width: p.w * W, height: h * H, transform: `translate(-50%,-50%) rotate(${p.rot}deg)` });

  return (
    <div ref={root} className="absolute inset-0 select-none" onPointerDown={(e) => { if (e.target === e.currentTarget && e.button === 0) onSel(null); }}>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {elements.map((e) => { const l = live?.id === e.id ? live.p : null; if (e.back && !l) return null; const a = art[`e:${e.id}`], p = growBox({ ...(l ?? e), ratio: e.ratio }, a?.pad ?? 0); return (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={e.id} src={a?.url ?? (elementUrl(e.key, 1200) || undefined)} alt="" draggable={false} className="absolute max-w-none" style={{ ...box(p, (p.w * W) / p.ratio / H), opacity: (e.opacity / 100) * (e.back ? 0.6 : 1), transform: `translate(-50%,-50%) rotate(${p.rot}deg)${e.flip ? " scaleX(-1)" : ""}` }} />
        ); })}
        {/* ชิ้นของแบบอยู่ในผืนภาพ ตอนลากโชว์เป็นเงาจางตามมือ ปล่อยแล้วภาพจริงย้ายตาม */}
        {live && doc && hits.filter((h) => h.src && h.sel.id === live.id).map((h) => <div key="ghost" className="absolute opacity-70" style={box(live.p, h.h * live.k)}><PieceArt doc={doc} size={size} id={h.src as string} /></div>)}
      </div>
      {live && hits.filter((h) => h.swap && sel?.t === "photo" && h.sel.id === live.id).map((h) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key="swap" src={photos[h.sel.id]} alt="" draggable={false} className="pointer-events-none absolute z-10 object-contain opacity-80" style={box(live.p, h.h)} />
      ))}
      {live && hits.filter((h) => h.sel.t === "photo" && h.sel.id === onto).map((h) => <div key="onto" className="pointer-events-none absolute z-10 bg-violet-600/20 outline outline-2 outline-violet-600" style={box(h.pos, h.h)}><span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-violet-600 px-2 py-0.5 text-[12px] text-white">{t("ปล่อยเพื่อสลับรูป", "Drop to swap")}</span></div>)}
      {guide.x && <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-violet-500" />}
      {guide.y && <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-violet-500" />}
      {hits.map((h) => {
        const on = sel?.t === h.sel.t && sel.id === h.sel.id, l = on && live ? live : null, hh = h.h * (l?.k ?? 1), ctx = h.src && canEdit ? menu.bind(() => { onSel(h.sel); return pieceMenu(h.sel.id); }, { title: h.name }) : null;
        return (
          <div key={`${h.sel.t}:${h.sel.id}`} role="button" tabIndex={-1} aria-label={h.name} aria-pressed={on} {...ctx} onPointerDown={(e) => { ctx?.onPointerDown(e); down(h, "move")(e); }} {...grab} onPointerMove={(e) => { ctx?.onPointerMove(e); move(e); }} onPointerUp={() => { ctx?.onPointerUp(); up(); }}
            onPointerEnter={(e) => { if (e.pointerType === "mouse") setOver(keyOf(h)); }} onPointerLeave={() => setOver((k) => (k === keyOf(h) ? null : k))}
            className={`absolute outline-offset-1 ${h.drag ? "cursor-move touch-none" : h.swap ? "cursor-grab touch-none" : "cursor-pointer"} ${on ? "outline outline-2 outline-violet-600" : ""}`} style={box(l?.p ?? h.pos, hh)}>
            {on && !h.drag && h.sel.t !== "swatch" && <span className="pointer-events-none absolute left-0 top-0 max-w-full truncate bg-violet-600 px-1.5 py-0.5 text-[11px] text-white">{h.name}</span>}
          </div>
        );
      })}
      {/* เส้นบาง + ป้ายชื่อของชิ้นที่ชี้ อยู่บนสุดแต่ไม่บังการกด · เส้นขาวซ้อนให้เห็นบนรูปเข้ม */}
      {!live && hits.filter((h) => keyOf(h) === over && !(sel?.t === h.sel.t && sel.id === h.sel.id)).map((h) => (
        <div key="over" aria-hidden className="pointer-events-none absolute" style={{ ...box(h.pos, h.h), outline: "1px solid #7c3aed", boxShadow: "0 0 0 2px rgba(255,255,255,.75)" }}>
          <span className={`absolute left-0 max-w-[220px] truncate whitespace-nowrap rounded bg-violet-600 px-1.5 py-0.5 text-[11px] text-white ${(h.pos.y - h.h / 2) * H > 24 ? "bottom-full mb-1" : "top-1 ml-1"}`}>{h.name}</span>
        </div>
      ))}
      {/* จุดจับของชิ้นที่เลือก อยู่บนสุดเสมอ ไม่โดนชิ้นอื่นบัง */}
      {hits.filter((h) => h.drag && sel?.t === h.sel.t && sel.id === h.sel.id).map((h) => (
        <div key="grip" className="pointer-events-none absolute" style={box(live?.p ?? h.pos, h.h * (live?.k ?? 1))}>
          {["-left-2 -top-2 cursor-nwse-resize", "-right-2 -top-2 cursor-nesw-resize", "-bottom-2 -left-2 cursor-nesw-resize", "-bottom-2 -right-2 cursor-nwse-resize"].map((c) => <span key={c} title={t("ลากเพื่อย่อขยาย", "Drag to resize")} onPointerDown={down(h, "size")} {...grab} className={`pointer-events-auto absolute h-4 w-4 touch-none rounded-full border-2 border-violet-600 ${c}`} style={{ background: "#fff" }} />)}
          {h.sel.t !== "letter" && h.sel.t !== "piece" && <span title={t("ลากเพื่อหมุน", "Drag to rotate")} onPointerDown={down(h, "rot")} {...grab} className="pointer-events-auto absolute -top-9 left-1/2 h-5 w-5 -translate-x-1/2 cursor-grab touch-none rounded-full border-2 border-violet-600 bg-violet-100" />}
        </div>
      ))}
      {menu.element}
    </div>
  );
}
