"use client";
/**
 * ชิ้นอิสระแบบ Canva — หน้าจอ (เจ้าของเลือก 2026-12-16 · เรื่อง ง + ข้อเสนอ 1-6)
 *   ElementRail      = แผงซ้าย: แถบไอคอน (เทมเพลต · ข้อความ · รูปทรง · สติกเกอร์ · ป้าย · รูป · แบรนด์ · ของฉัน) + ช่องค้นของแต่ง
 *   ElementsOverlay  = กรอบบนจอ: แตะเลือก · ลากย้าย (ดูดเข้าเส้นกลาง) · มุมขวาล่างลากย่อ/ขยาย · คลิกขวา = เมนูกลาง (ContextMenu)
 *   ElementInspector = แผงขวาเมื่อเลือกชิ้น: ข้อความ (TextStyleControl) · สี (ColorInput + สีแบรนด์) · สติกเกอร์ (IconField) · รูป (AssetPicker)
 *                      ขนาด/หมุน/จาง/เงา/ขอบ · ท่าโผล่ · จัดวาง · ชั้น · ทำซ้ำ · ลบ
 *   LayersPanel      = รายการชั้นของฉาก: เลือก · ขึ้น/ลง · ซ่อน · ล็อก · ลบ
 *   ข้อมูล/ตัววาด: lib/promo-video/elements.ts · การแก้ทั้งหมดย้อนกลับได้ (Ctrl+Z ในหน้าแก้ + แจ้งเตือนย้อนกลับตอนลบ)
 */
import { useEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { TextStyleControl } from "@/components/text-style-control";
import { ColorInput } from "@/components/color-picker";
import { AssetPicker } from "@/components/asset-picker";
import { ScrollTabRow } from "@/components/scroll-tabs";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { useBrandSwatches } from "@/lib/brand-swatches";
import { r2ImageUrl } from "@/lib/r2-image";
import {
  EL_ANIMS, EL_ANIM_LABEL, EL_LOOPS, EL_LOOP_LABEL, EL_KIND_LABEL, EL_PRESETS, EL_SHAPES, EL_SHAPE_LABEL, drawElements, measureText, searchPresets,
  type AlignCmd, type ElPreset, type MyElementSet, type PromoElement,
} from "@/lib/promo-video/elements";
import type { PromoItem } from "@/lib/promo-video/types";
import type { LibItem } from "@/lib/promo-video/element-library";
import { LibrarySearch, LibrarySection } from "./element-library";

type T = (th: string, en: string) => string;
export type RailTab = "tpl" | "create" | "text" | "shape" | "sticker" | "badge" | "frame" | "image" | "brand" | "mine";
const RAIL: { key: RailTab; icon: string; th: string; en: string }[] = [
  { key: "tpl", icon: "layout-grid", th: "เทมเพลต", en: "Templates" },
  { key: "create", icon: "wand", th: "สร้าง", en: "Create" },
  { key: "text", icon: "typography", th: "ข้อความ", en: "Text" },
  { key: "shape", icon: "square", th: "รูปทรง", en: "Shapes" },
  { key: "sticker", icon: "sparkles", th: "สติกเกอร์", en: "Stickers" },
  { key: "badge", icon: "tag", th: "ป้าย", en: "Badges" },
  { key: "frame", icon: "square-rounded", th: "กรอบ+พื้นหลัง", en: "Frames" },
  { key: "image", icon: "photo", th: "รูป", en: "Images" },
  { key: "brand", icon: "palette", th: "แบรนด์", en: "Brand" },
  { key: "mine", icon: "bookmark", th: "ของฉัน", en: "Mine" },
];

/* ───────── ภาพย่อของชิ้น (วาดด้วยตัววาดเดียวกับวิดีโอ) ───────── */
function PresetThumb({ el, font, size = 84 }: { el: Omit<PromoElement, "id">; font: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    c.width = size * dpr; c.height = size * dpr;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.scale(dpr, dpr); ctx.clearRect(0, 0, size, size);
    const ratio = el.h / Math.max(0.01, el.w);
    const w = el.kind === "text" ? 0.94 : Math.min(0.86, 0.86 / Math.max(1, ratio));
    const one: PromoElement = { ...el, id: "thumb", x: 0.5, y: 0.5, w, h: el.kind === "text" ? 0.5 : w * ratio, anim: "none", rot: el.kind === "badge" ? el.rot : 0,
      fs: el.fs ? Math.min(0.2, el.fs * 2.2) : undefined };
    drawElements(ctx, size, size, 99, [one], font);
  }, [el, font, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="block" />;
}

/* ───────── แผงซ้าย ───────── */
export function ElementRail({ tab, onTab, templates, onAdd, items, brand, font, canEdit, mine, create, onEditWithClaude, compact = false }: {
  tab: RailTab; onTab: (t: RailTab) => void;
  /** ของในแท็บเทมเพลต (กล่อง AI · ชุดเทศกาล · เทมเพลต — พับได้) */
  templates: ReactNode;
  onAdd: (el: Omit<PromoElement, "id">) => void;
  items: PromoItem[];
  brand: { name: string; color: string | null; logo_key: string | null } | null;
  font: string; canEdit: boolean;
  /** แท็บ "ของฉัน" (ชุดที่บันทึกไว้) */
  mine: ReactNode;
  /** แท็บ "สร้าง" (Claude วาด · Gemini/ChatGPT · แยกชิ้น — create-tab.tsx) */
  create: ReactNode;
  /** คลังของแต่ง: คลิกขวาชิ้น → แก้ต่อด้วย Claude (หน้าแก้สลับไปแท็บสร้าง) */
  onEditWithClaude: (it: LibItem) => void;
  /** มือถือ = แท็บแนวนอนด้านบน */
  compact?: boolean;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [lib, setLib] = useState(false);
  const found = useMemo(() => searchPresets(q), [q]);
  const grid = (list: ElPreset[]) => (
    <div className="grid grid-cols-3 gap-1.5">
      {list.map((p) => (
        <button key={p.key} disabled={!canEdit} onClick={() => onAdd(p.make())} title={t(p.label[0], p.label[1])}
          className="flex flex-col items-center gap-0.5 rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-1 hover:border-[var(--ui-accent)] disabled:opacity-50">
          <PresetThumb el={p.make()} font={font} size={compact ? 64 : 58} />
          <span className="w-full truncate text-center text-[10.5px] text-[var(--ui-text-2)]">{t(p.label[0], p.label[1])}</span>
        </button>
      ))}
    </div>
  );
  const addImage = (key: string) => onAdd({ kind: "image", image_key: key, x: 0.5, y: 0.5, w: 0.5, h: 0.3, anim: "pop", at: 0.2 });
  const body = (() => {
    if (q.trim()) return (
      <div className="space-y-2">
        <LibrarySearch q={q} canEdit={canEdit} onAdd={onAdd} />
        {found.length ? grid(found) : <div className="text-[12px] text-[var(--ui-muted)]">{t("ไม่พบของแต่งสำเร็จรูปที่ตรงคำค้น", "No ready-made elements match")}</div>}
      </div>
    );
    if (tab === "tpl") return templates;
    if (tab === "mine") return mine;
    if (tab === "create") return create;
    if (tab === "image") return (
      <div className="space-y-2">
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("แตะรูปสินค้าในงาน = วางเป็นรูปอิสระ (ย้าย/ย่อ/หมุนได้)", "Tap a product photo to place it freely")}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {items.filter((i) => i.cutout_key || i.image_key).map((i) => (
            <button key={i.sku_id} disabled={!canEdit} onClick={() => addImage((i.cutout_key || i.image_key)!)} title={i.code}
              className="aspect-square overflow-hidden rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-page)] hover:border-[var(--ui-accent)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(i.cutout_key || i.image_key, 160) ?? ""} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
        {canEdit && <button className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] text-[12px] hover:bg-[var(--ui-page)]" onClick={() => setLib(true)}><Icon name="folder" /> {t("เลือกจากคลังไฟล์", "From the library")}</button>}
        {lib && <AssetPicker open onClose={() => setLib(false)} typeFilter="image" title={t("รูปสำหรับวิดีโอ", "Image for the video")}
          onSelect={(a) => { setLib(false); if (a[0]?.r2_key) addImage(a[0].r2_key); }} />}
      </div>
    );
    if (tab === "brand") {
      if (!brand) return <div className="text-[12px] text-[var(--ui-muted)]">{t("เลือกแบรนด์ที่แถบบนก่อน แล้วโลโก้ สี และชื่อแบรนด์จะมาอยู่ตรงนี้", "Pick a brand in the top bar first — its logo, color and name show up here")}</div>;
      const c = brand.color && /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : "#111111";
      return (
        <div className="space-y-2">
          <div className="text-[12.5px] font-semibold text-[var(--ui-text)]">{brand.name}</div>
          {brand.logo_key && (
            <button disabled={!canEdit} onClick={() => onAdd({ kind: "image", image_key: brand.logo_key!, name: t("โลโก้", "Logo"), x: 0.5, y: 0.1, w: 0.3, h: 0.08, anim: "fade", at: 0 })}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] p-1.5 text-left text-[12px] hover:border-[var(--ui-accent)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(brand.logo_key, 120) ?? ""} alt="" className="h-8 w-12 object-contain" /> {t("ใส่โลโก้", "Add logo")}
            </button>
          )}
          {grid([
            { key: "brand:name", tab: "text", label: ["ชื่อแบรนด์", "Brand name"], kw: "", make: () => ({ kind: "text", text: brand.name, fs: 0.07, style: { bold: true, color: c, align: "center" }, x: 0.5, y: 0.12, w: 0.8, h: 0.08, anim: "fade", at: 0 }) },
            { key: "brand:bar", tab: "shape", label: ["แถบสีแบรนด์", "Brand bar"], kw: "", make: () => ({ kind: "shape", shape: "rect", fill: c, x: 0.5, y: 0.94, w: 1, h: 0.08, anim: "up", at: 0 }) },
            { key: "brand:badge", tab: "badge", label: ["ป้ายสีแบรนด์", "Brand badge"], kw: "", make: () => ({ kind: "badge", shape: "round", fill: c, text: brand.name, style: { color: "#FFFFFF", bold: true }, fs: 0.045, x: 0.5, y: 0.85, w: 0.5, h: 0.07, anim: "pop", at: 0.3 }) },
          ])}
        </div>
      );
    }
    const presets = EL_PRESETS.filter((p) => p.tab === tab);
    return (
      <div className="space-y-2">
        <LibrarySection tab={tab} canEdit={canEdit} onAdd={onAdd} onEditWithClaude={onEditWithClaude} compact={compact} />
        {presets.length > 0 && <>{tab !== "shape" && <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("สำเร็จรูป", "Ready-made")}</div>}{grid(presets)}</>}
      </div>
    );
  })();

  const search = (
    <div className="relative">
      <Icon name="search" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--ui-muted)]" />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นของแต่ง เช่น ลดราคา", "Search, e.g. sale")}
        className="h-8 w-full rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] pl-7 pr-2 text-[12.5px]" aria-label={t("ค้นของแต่ง", "Search elements")} />
    </div>
  );
  if (compact) return (
    <div className="space-y-2">
      <ScrollTabRow activeKey={tab} ariaLabel={t("ของแต่ง", "Elements")}>
        {RAIL.map((r) => (
          <button key={r.key} data-tab-key={r.key} onClick={() => { onTab(r.key); setQ(""); }} aria-pressed={tab === r.key}
            className={`flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[12px] ${tab === r.key ? "border-[var(--ui-info-text)] bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-text-2)]"}`}>
            <Icon name={r.icon} /> {t(r.th, r.en)}
          </button>
        ))}
      </ScrollTabRow>
      {tab !== "tpl" && search}
      {body}
    </div>
  );
  return (
    <div className="flex h-full min-h-0 gap-2">
      <nav className="flex w-12 shrink-0 flex-col gap-1" aria-label={t("ของแต่ง", "Elements")}>
        {RAIL.map((r) => (
          <button key={r.key} onClick={() => { onTab(r.key); setQ(""); }} aria-pressed={tab === r.key} title={t(r.th, r.en)}
            className={`flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] leading-tight ${tab === r.key ? "bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "text-[var(--ui-text-2)] hover:bg-[var(--ui-page)]"}`}>
            <Icon name={r.icon} size={18} />
            <span className="max-w-full truncate px-0.5">{t(r.th, r.en)}</span>
          </button>
        ))}
      </nav>
      <div className="min-h-0 min-w-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1">
        {tab !== "tpl" && search}
        {body}
      </div>
    </div>
  );
}

/** กล่องพับได้ (ชุดเทศกาล / เทมเพลต ในแท็บเทมเพลต) */
export function Fold({ title, children, defaultOpen = true }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg border border-[var(--ui-border-soft)]">
      <button className="flex w-full items-center justify-between px-2 py-1.5 text-[12.5px] font-semibold text-[var(--ui-text)]" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {title}<Icon name="chevron-down" className={open ? "rotate-180" : ""} />
      </button>
      {open && <div className="space-y-2 px-2 pb-2">{children}</div>}
    </div>
  );
}

/* ───────── กรอบบนจอ ───────── */
let measureCtx: CanvasRenderingContext2D | null = null;
/** ความสูงจริงของชิ้น (สัดส่วนความสูงจอ) — ข้อความคิดจากจำนวนบรรทัด */
export function elBoxH(el: PromoElement, W: number, H: number, font: string): number {
  if (el.kind !== "text") return el.h;
  if (typeof document === "undefined") return el.h;
  measureCtx ??= document.createElement("canvas").getContext("2d");
  return measureCtx ? measureText(measureCtx, el, W, font).h / H : el.h;
}

const SNAP = 0.012;
export function ElementsOverlay({ width, height, frameW, frameH, els, sels, font, canEdit, onSelect, onChange, onBeginChange, menuFor }: {
  width: number; height: number; frameW: number; frameH: number; els: PromoElement[];
  /** ชิ้นที่เลือกอยู่ (หลายชิ้นได้ · Shift/Ctrl+คลิก = เพิ่ม/เอาออก) */
  sels: string[]; font: string; canEdit: boolean;
  onSelect: (id: string | null, add?: boolean) => void;
  /** แก้ระหว่างลาก (ลงประวัติ Ctrl+Z ครั้งเดียวตอนเริ่ม — onBeginChange) · ลากชิ้นที่เลือกไว้หลายชิ้น = ย้ายไปด้วยกัน */
  onChange: (patches: Record<string, Partial<PromoElement>>) => void;
  onBeginChange: () => void;
  menuFor: (el: PromoElement) => ContextMenuItem[];
}) {
  const t = useT();
  const ctx = useContextMenu();
  const drag = useRef<{ id: string; mode: "move" | "size"; sx: number; sy: number; ox: number; oy: number; ow: number; oh: number; ofs?: number; began: boolean; group: { id: string; x: number; y: number }[] } | null>(null);
  const [snap, setSnap] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const r3 = (v: number) => Math.round(v * 1000) / 1000;

  const down = (e: RPointerEvent, el: PromoElement, mode: "move" | "size") => {
    e.stopPropagation();
    if (e.button === 2) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey) { onSelect(el.id, true); return; }
    const inGroup = sels.includes(el.id) && sels.length > 1 && mode === "move";
    if (!inGroup) onSelect(el.id);
    if (!canEdit || el.locked) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const group = inGroup ? els.filter((x) => sels.includes(x.id) && !x.locked).map((x) => ({ id: x.id, x: x.x, y: x.y })) : [{ id: el.id, x: el.x, y: el.y }];
    drag.current = { id: el.id, mode, sx: e.clientX, sy: e.clientY, ox: el.x, oy: el.y, ow: el.w, oh: el.h, ofs: el.fs, began: false, group };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current; if (!d) return;
    const dx = (e.clientX - d.sx) / width, dy = (e.clientY - d.sy) / height;
    if (!d.began) { if (Math.abs(dx) + Math.abs(dy) < 0.004) return; d.began = true; onBeginChange(); }
    if (d.mode === "move") {
      let x = d.ox + dx, y = d.oy + dy;
      const sx = d.group.length === 1 && Math.abs(x - 0.5) < SNAP, sy = d.group.length === 1 && Math.abs(y - 0.5) < SNAP;
      if (sx) x = 0.5; if (sy) y = 0.5;
      setSnap({ x: sx, y: sy });
      const mx = x - d.ox, my = y - d.oy;
      onChange(Object.fromEntries(d.group.map((g) => [g.id, { x: r3(g.x + mx), y: r3(g.y + my) }])));
    } else {
      const k = Math.max(0.15, (d.ow + dx * 2) / d.ow);   // ลากมุม = ขยายรอบจุดกลาง
      const patch: Partial<PromoElement> = { w: r3(d.ow * k), h: r3(d.oh * k) };
      if (d.ofs) patch.fs = r3(Math.min(0.4, d.ofs * k));
      onChange({ [d.id]: patch });
    }
  };
  const up = () => { drag.current = null; setSnap({ x: false, y: false }); };

  return (
    <div className="pointer-events-none absolute inset-0 select-none" style={{ width, height }}>
      {snap.x && <div className="absolute inset-y-0 left-1/2 w-px bg-fuchsia-500" />}
      {snap.y && <div className="absolute inset-x-0 top-1/2 h-px bg-fuchsia-500" />}
      {els.map((el) => {
        if (el.hidden) return null;
        const bh = elBoxH(el, frameW, frameH, font);
        const on = sels.includes(el.id);
        return (
          <div key={el.id} data-el-box="1"
            className={`pointer-events-auto absolute ${on ? "outline outline-2 outline-[var(--ui-accent)]" : "outline-dashed outline-1 outline-transparent hover:outline-[var(--ui-accent)]"} ${el.locked ? "cursor-default" : canEdit ? "cursor-move" : ""}`}
            style={{ left: (el.x - el.w / 2) * width, top: (el.y - bh / 2) * height, width: el.w * width, height: Math.max(8, bh * height), transform: el.rot ? `rotate(${el.rot}deg)` : undefined, touchAction: "none" }}
            onPointerDown={(e) => down(e, el, "move")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); if (!sels.includes(el.id)) onSelect(el.id); ctx.open(e, menuFor(el), { title: el.name || t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1]) }); }}
            title={el.name || t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1])}>
            {on && el.locked && <span className="absolute -top-5 left-0 rounded bg-[var(--ui-accent)] px-1 text-[10px] text-white"><Icon name="lock" /></span>}
            {on && sels.length === 1 && canEdit && !el.locked && (
              <span className="absolute -bottom-2 -right-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-[var(--ui-accent)]"
                onPointerDown={(e) => down(e, el, "size")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-label={t("ย่อ/ขยาย", "Resize")} />
            )}
          </div>
        );
      })}
      {ctx.element}
    </div>
  );
}

/* ───────── ชั้น (ข้อเสนอ 1) ───────── */
export function LayersPanel({ els, sels, canEdit, onSelect, onPatch, onLayer, onDelete }: {
  els: PromoElement[]; sels: string[]; canEdit: boolean;
  onSelect: (id: string, add?: boolean) => void; onPatch: (id: string, p: Partial<PromoElement>) => void;
  onLayer: (id: string, to: 1 | -1) => void; onDelete: (id: string) => void;
}) {
  const t = useT();
  if (!els.length) return <div className="text-[11.5px] text-[var(--ui-muted)]">{t("ยังไม่มีชิ้นในฉากนี้ — กดของแต่งจากแผงซ้ายเพื่อใส่", "No elements in this scene yet — add some from the left panel")}</div>;
  const ib = "flex h-6 w-6 items-center justify-center rounded text-[var(--ui-text-2)] hover:bg-[var(--ui-page)] disabled:opacity-30";
  return (
    <ul className="space-y-0.5">
      {[...els].reverse().map((el, ri) => {
        const i = els.length - 1 - ri;
        const label = el.name || (el.kind === "text" || el.kind === "badge" ? (el.text || "").split("\n")[0].slice(0, 24) : "") || t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1]);
        return (
          <li key={el.id} className={`flex items-center gap-1 rounded-md px-1 ${sels.includes(el.id) ? "bg-[var(--ui-info-bg)]" : "hover:bg-[var(--ui-page)]"}`}>
            <button className={`min-w-0 flex-1 truncate py-1 text-left text-[12px] ${el.hidden ? "text-[var(--ui-muted)] line-through" : "text-[var(--ui-text)]"}`} onClick={(e) => onSelect(el.id, e.shiftKey || e.ctrlKey || e.metaKey)}>
              <span className="mr-1 text-[10.5px] text-[var(--ui-muted)]">{t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1])}</span>{label}
            </button>
            <button className={ib} disabled={!canEdit || i === els.length - 1} onClick={() => onLayer(el.id, 1)} title={t("ขึ้นชั้นบน", "Bring forward")}><Icon name="chevron-up" /></button>
            <button className={ib} disabled={!canEdit || i === 0} onClick={() => onLayer(el.id, -1)} title={t("ลงชั้นล่าง", "Send backward")}><Icon name="chevron-down" /></button>
            <button className={ib} disabled={!canEdit} onClick={() => onPatch(el.id, { hidden: !el.hidden })} title={el.hidden ? t("แสดง", "Show") : t("ซ่อน", "Hide")}><Icon name={el.hidden ? "eye-off" : "eye"} /></button>
            <button className={ib} disabled={!canEdit} onClick={() => onPatch(el.id, { locked: !el.locked })} title={el.locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")}><Icon name={el.locked ? "lock" : "lock-open"} /></button>
            <button className={ib + " hover:text-[var(--ui-danger-text)]"} disabled={!canEdit} onClick={() => onDelete(el.id)} title={t("ลบ", "Delete")}><Icon name="trash" /></button>
          </li>
        );
      })}
    </ul>
  );
}

/* ───────── แผงแต่งชิ้น (แผงขวา) ───────── */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <label className="flex items-center gap-2 text-[12px] text-[var(--ui-text-2)]"><span className="w-16 shrink-0">{label}</span><span className="flex min-w-0 flex-1 items-center gap-2">{children}</span></label>;
}
export function Slider({ value, min, max, step, onChange, fmt }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return <><input type="range" className="min-w-0 flex-1" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} /><span className="w-10 text-right tabular-nums text-[11.5px]">{fmt ? fmt(value) : value}</span></>;
}

export function ElementInspector({ el, canEdit, sceneLen, onPatch, onBegin, onDuplicate, onDelete, onLayer, onAlign, onClose }: {
  el: PromoElement; canEdit: boolean; sceneLen: number;
  /** rec false = ไม่ลงประวัติ Ctrl+Z (แก้ต่อเนื่อง — ลงไว้แล้วตอน onBegin) */
  onPatch: (p: Partial<PromoElement>, rec?: boolean) => void;
  /** ก่อนแก้แบบต่อเนื่อง (ลากแถบเลื่อน) — ลงประวัติ Ctrl+Z ครั้งเดียว */
  onBegin: () => void;
  onDuplicate: () => void; onDelete: () => void; onLayer: (to: 1 | -1 | "top" | "bottom") => void; onAlign: (cmd: AlignCmd) => void; onClose: () => void;
}) {
  const t = useT();
  const swatches = useBrandSwatches();
  const [lib, setLib] = useState(false);
  const began = useRef(false);
  // แถบเลื่อน: ลงประวัติครั้งแรกที่ขยับ แล้วรอปล่อย
  const live = (p: Partial<PromoElement>) => { if (!began.current) { began.current = true; onBegin(); } onPatch(p, false); };
  useEffect(() => { const up = () => { began.current = false; }; window.addEventListener("pointerup", up); return () => window.removeEventListener("pointerup", up); }, []);
  const ro = !canEdit || !!el.locked;
  const hasText = el.kind === "text" || el.kind === "badge";
  const hasFill = el.kind === "shape" || el.kind === "badge";
  const tb = "flex h-7 min-w-7 items-center justify-center rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1.5 text-[12px] hover:bg-[var(--ui-page)] disabled:opacity-40";
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--ui-accent)]/40 bg-[var(--ui-panel)] p-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-[var(--ui-info-bg)] px-1.5 text-[11px] text-[var(--ui-info-text)]">{t(EL_KIND_LABEL[el.kind][0], EL_KIND_LABEL[el.kind][1])}</span>
        <input value={el.name ?? ""} disabled={!canEdit} onFocus={onBegin} onChange={(e) => onPatch({ name: e.target.value }, false)} placeholder={t("ตั้งชื่อชิ้น", "Name this piece")}
          className="h-7 min-w-0 flex-1 rounded-md border border-transparent px-1.5 text-[12.5px] hover:border-[var(--ui-border)] focus:border-[var(--ui-border)]" />
        <button className={tb} onClick={onClose} title={t("เลิกเลือก (Esc)", "Deselect (Esc)")} aria-label={t("เลิกเลือก", "Deselect")}><Icon name="x" /></button>
      </div>
      {el.locked && <div className="rounded-md bg-[var(--ui-warn-bg)] px-2 py-1 text-[11.5px] text-[var(--ui-warn-text)]">{t("ชิ้นนี้ล็อกอยู่ — ปลดล็อกก่อนแก้", "This piece is locked — unlock to edit")} <button className="underline" disabled={!canEdit} onClick={() => onPatch({ locked: false })}>{t("ปลดล็อก", "Unlock")}</button></div>}

      {hasText && (
        <div className="space-y-1.5">
          <textarea value={el.text ?? ""} disabled={ro} rows={2} onFocus={onBegin} onChange={(e) => onPatch({ text: e.target.value }, false)}
            className="w-full rounded-md border border-[var(--ui-border)] p-1.5 text-[13px]" aria-label={t("ข้อความ", "Text")} />
          <div className={ro ? "pointer-events-none opacity-50" : ""}>
            <TextStyleControl value={el.style ?? {}} onChange={(s) => onPatch({ style: s })} hide={{ font: true, size: true, list: true }} defaults={{ color: "#111111", align: "center" }} />
          </div>
          <Row label={t("ขนาดตัว", "Text size")}><Slider value={el.fs ?? 0.06} min={0.02} max={0.2} step={0.002} onChange={(v) => !ro && live({ fs: v })} fmt={(v) => String(Math.round(v * 720))} /></Row>
        </div>
      )}
      {hasFill && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap gap-1">
            {EL_SHAPES.map((s) => (
              <button key={s} disabled={ro} onClick={() => onPatch({ shape: s })} aria-pressed={el.shape === s}
                className={`h-7 rounded-md border px-2 text-[11.5px] ${el.shape === s ? "border-[var(--ui-info-text)] bg-[var(--ui-info-bg)] text-[var(--ui-info-text)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)]"}`}>{t(EL_SHAPE_LABEL[s][0], EL_SHAPE_LABEL[s][1])}</button>
            ))}
          </div>
          <Row label={t("สีพื้น", "Fill")}><ColorInput value={el.fill ?? "#E11D48"} swatches={swatches} onChange={(v) => !ro && onPatch({ fill: v })} /></Row>
        </div>
      )}
      {el.kind === "sticker" && (
        <Row label={t("สติกเกอร์", "Sticker")}>
          <IconField value={el.icon ?? ""} disabled={ro} allowClear={false} onChange={(v) => { if (v && v.startsWith("i:")) onPatch({ icon: v }); }} title={t("เลือกสติกเกอร์", "Pick a sticker")} />
          <span className="text-[11px] text-[var(--ui-muted)]">{t("เลือกสีได้ในตัวเลือก", "Color inside the picker")}</span>
        </Row>
      )}
      {el.kind === "image" && (
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {el.image_key && <img src={r2ImageUrl(el.image_key, 120) ?? ""} alt="" className="h-12 w-12 rounded border border-[var(--ui-border-soft)] object-contain" />}
          {canEdit && <button className={tb} disabled={ro} onClick={() => setLib(true)}><Icon name="photo" /> {t("เปลี่ยนรูป", "Change image")}</button>}
          {lib && <AssetPicker open onClose={() => setLib(false)} typeFilter="image" title={t("เปลี่ยนรูป", "Change image")} onSelect={(a) => { setLib(false); if (a[0]?.r2_key) onPatch({ image_key: a[0].r2_key }); }} />}
        </div>
      )}
      {(hasText || hasFill) && (
        <Row label={t("ขอบ", "Outline")}>
          <input type="checkbox" disabled={ro} checked={!!el.outline} onChange={(e) => onPatch({ outline: e.target.checked ? { color: "#FFFFFF", width: 0.006 } : null })} />
          {el.outline && <><ColorInput value={el.outline.color} swatches={swatches} onChange={(v) => !ro && onPatch({ outline: { ...el.outline!, color: v } })} />
            <Slider value={el.outline.width} min={0.001} max={0.03} step={0.001} onChange={(v) => !ro && live({ outline: { ...el.outline!, width: v } })} fmt={(v) => String(Math.round(v * 720))} /></>}
        </Row>
      )}

      <div className="space-y-1.5 border-t border-[var(--ui-border-soft)] pt-2">
        {el.kind !== "text" && <Row label={t("ขนาด", "Size")}><Slider value={el.w} min={0.03} max={1.5} step={0.005} onChange={(v) => !ro && live({ w: v, h: Math.round((el.h * v) / el.w * 1000) / 1000 })} fmt={pct} /></Row>}
        {el.kind === "text" && <Row label={t("กว้างบรรทัด", "Line width")}><Slider value={el.w} min={0.1} max={1} step={0.01} onChange={(v) => !ro && live({ w: v })} fmt={pct} /></Row>}
        <Row label={t("หมุน", "Rotate")}><Slider value={el.rot ?? 0} min={-180} max={180} step={1} onChange={(v) => !ro && live({ rot: v })} fmt={(v) => `${v}°`} /></Row>
        <Row label={t("ความเข้ม", "Opacity")}><Slider value={el.opacity ?? 1} min={0.05} max={1} step={0.05} onChange={(v) => !ro && live({ opacity: v })} fmt={pct} /></Row>
        <Row label={t("เงา", "Shadow")}><input type="checkbox" disabled={ro} checked={!!el.shadow} onChange={(e) => onPatch({ shadow: e.target.checked })} /></Row>
      </div>

      <div className="space-y-1.5 border-t border-[var(--ui-border-soft)] pt-2">
        <Row label={t("ท่าโผล่", "Entrance")}>
          <select disabled={ro} value={el.anim ?? "none"} onChange={(e) => onPatch({ anim: e.target.value as PromoElement["anim"] })} className="h-7 min-w-0 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1 text-[12px]">
            {EL_ANIMS.map((a) => <option key={a} value={a}>{t(EL_ANIM_LABEL[a][0], EL_ANIM_LABEL[a][1])}</option>)}
          </select>
        </Row>
        {(el.anim ?? "none") !== "none" && <>
          <Row label={t("เริ่มวินาที", "Starts at")}><Slider value={Math.min(el.at ?? 0, sceneLen)} min={0} max={Math.max(0.5, sceneLen)} step={0.05} onChange={(v) => !ro && live({ at: Math.round(v * 100) / 100 })} fmt={(v) => v.toFixed(2)} /></Row>
          <Row label={t("ยาว", "Length")}><Slider value={el.dur ?? 0.4} min={0.1} max={2} step={0.05} onChange={(v) => !ro && live({ dur: Math.round(v * 100) / 100 })} fmt={(v) => v.toFixed(2)} /></Row>
        </>}
        <Row label={t("ขยับวน", "Loop motion")}>
          <select disabled={ro} value={el.loop ?? "none"} onChange={(e) => onPatch({ loop: e.target.value === "none" ? undefined : e.target.value as PromoElement["loop"] })} className="h-7 min-w-0 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1 text-[12px]">
            {EL_LOOPS.map((a) => <option key={a} value={a}>{t(EL_LOOP_LABEL[a][0], EL_LOOP_LABEL[a][1])}</option>)}
          </select>
        </Row>
      </div>

      <div className="space-y-1.5 border-t border-[var(--ui-border-soft)] pt-2">
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("จัดวางเทียบจอ", "Align to the frame")}</div>
        <div className="flex flex-wrap gap-1">
          {([["left", "align-left", "ชิดซ้าย", "Left"], ["hcenter", "align-center", "กึ่งกลาง", "Center"], ["right", "align-right", "ชิดขวา", "Right"],
            ["top", "chevron-up", "ชิดบน", "Top"], ["vcenter", "align-center", "กลางแนวตั้ง", "Middle"], ["bottom", "chevron-down", "ชิดล่าง", "Bottom"]] as const).map(([cmd, ic, th, en]) => (
            <button key={cmd} className={tb} disabled={ro} onClick={() => onAlign(cmd)} title={t(th, en)} aria-label={t(th, en)}><Icon name={ic} /></button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          <button className={tb} disabled={!canEdit} onClick={() => onLayer("top")} title={t("ไว้บนสุด", "Bring to front")}><Icon name="stack" /> {t("บนสุด", "Front")}</button>
          <button className={tb} disabled={!canEdit} onClick={() => onLayer("bottom")} title={t("ไว้ล่างสุด", "Send to back")}><Icon name="layers-subtract" /> {t("ล่างสุด", "Back")}</button>
          <button className={tb} disabled={!canEdit} onClick={() => onPatch({ locked: !el.locked })}><Icon name={el.locked ? "lock-open" : "lock"} /> {el.locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock")}</button>
          <button className={tb} disabled={!canEdit} onClick={onDuplicate} title="Ctrl+D"><Icon name="copy" /> {t("ทำซ้ำ", "Duplicate")}</button>
          <button className={tb + " text-[var(--ui-danger-text)]"} disabled={!canEdit} onClick={onDelete} title="Delete"><Icon name="trash" /> {t("ลบ", "Delete")}</button>
        </div>
        <div className="text-[11px] text-[var(--ui-muted)]">{t("ปุ่มลัด: Ctrl+Z ย้อน · Ctrl+Y ทำซ้ำคำสั่ง · Ctrl+D ทำซ้ำชิ้น · Delete ลบ · ลูกศรขยับ (Shift = ทีละมาก) · Esc เลิกเลือก · คลิกขวาที่ชิ้น = เมนู",
          "Shortcuts: Ctrl+Z undo · Ctrl+Y redo · Ctrl+D duplicate · Delete · arrows nudge (Shift = more) · Esc deselect · right-click a piece for the menu")}</div>
      </div>
    </div>
  );
}

/** รายการเมนูคลิกขวาของชิ้น (ข้อเสนอ 5) */
export function elementMenu(t: T, el: PromoElement, canEdit: boolean, act: {
  duplicate: () => void; remove: () => void; layer: (to: 1 | -1 | "top" | "bottom") => void; patch: (p: Partial<PromoElement>) => void;
}): ContextMenuItem[] {
  const d = !canEdit;
  return [
    { key: "dup", label: t("ทำซ้ำ", "Duplicate"), icon: "copy", shortcut: "D", disabled: d, onSelect: act.duplicate },
    { key: "front", label: t("ขึ้นชั้นบน", "Bring forward"), icon: "chevron-up", disabled: d, onSelect: () => act.layer(1) },
    { key: "back", label: t("ลงชั้นล่าง", "Send backward"), icon: "chevron-down", disabled: d, onSelect: () => act.layer(-1) },
    { key: "top", label: t("ไว้บนสุด", "Bring to front"), icon: "stack", disabled: d, onSelect: () => act.layer("top") },
    { key: "bottom", label: t("ไว้ล่างสุด", "Send to back"), icon: "layers-subtract", disabled: d, onSelect: () => act.layer("bottom") },
    { type: "divider", key: "d1" },
    { key: "lock", label: el.locked ? t("ปลดล็อก", "Unlock") : t("ล็อก", "Lock"), icon: el.locked ? "lock-open" : "lock", shortcut: "L", disabled: d, onSelect: () => act.patch({ locked: !el.locked }) },
    { key: "hide", label: t("ซ่อน", "Hide"), icon: "eye-off", disabled: d, onSelect: () => act.patch({ hidden: true }) },
    { key: "del", label: t("ลบ", "Delete"), icon: "trash", danger: true, disabled: d, onSelect: act.remove },
  ];
}

/* ───────── ชุดของฉัน (ข้อเสนอ 3) ───────── */
export function MySetsPanel({ sets, curCount, canEdit, onSave, onApply, onRename, onDelete }: {
  sets: MyElementSet[]; curCount: number; canEdit: boolean;
  onSave: (name: string) => void; onApply: (s: MyElementSet) => void; onRename: (id: string, name: string) => void; onDelete: (s: MyElementSet) => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <div className="rounded-lg border border-[var(--ui-border-soft)] p-2">
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t(`บันทึกชิ้นทั้งหมดในฉากนี้ (${curCount} ชิ้น) เป็นชุดของฉัน — ใช้ซ้ำได้ทุกงาน`, `Save every piece in this scene (${curCount}) as my set — reuse it in any video`)}</div>
        <div className="mt-1.5 flex gap-1">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("ชื่อชุด เช่น ป้ายลดราคาแดง", "Set name, e.g. red sale badge")}
            className="h-8 min-w-0 flex-1 rounded-md border border-[var(--ui-border)] px-2 text-[12.5px]" />
          <button disabled={!canEdit || !curCount || !name.trim()} onClick={() => { onSave(name.trim()); setName(""); }}
            className="h-8 shrink-0 rounded-md bg-[var(--ui-accent)] px-2.5 text-[12px] text-white disabled:opacity-40"><Icon name="bookmark" /> {t("บันทึก", "Save")}</button>
        </div>
      </div>
      {!sets.length && <div className="text-[12px] text-[var(--ui-muted)]">{t("ยังไม่มีชุดที่บันทึกไว้", "No saved sets yet")}</div>}
      <ul className="space-y-1">
        {sets.map((s) => (
          <li key={s.id} className="flex items-center gap-1 rounded-md border border-[var(--ui-border-soft)] bg-[var(--ui-panel)] px-1.5 py-1">
            {edit === s.id ? (
              <input autoFocus defaultValue={s.name} className="h-7 min-w-0 flex-1 rounded border border-[var(--ui-border)] px-1.5 text-[12.5px]"
                onBlur={(e) => { setEdit(null); if (e.target.value.trim() && e.target.value.trim() !== s.name) onRename(s.id, e.target.value.trim()); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEdit(null); }} />
            ) : (
              <button className="min-w-0 flex-1 truncate text-left text-[12.5px]" disabled={!canEdit} onClick={() => onApply(s)} title={t("ใส่ชุดนี้ในฉาก", "Add this set to the scene")}>
                {s.name} <span className="text-[10.5px] text-[var(--ui-muted)]">· {t(`${s.elements.length} ชิ้น`, `${s.elements.length} pieces`)}</span>
              </button>
            )}
            <button className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--ui-page)]" onClick={() => setEdit(s.id)} title={t("เปลี่ยนชื่อ", "Rename")}><Icon name="edit" /></button>
            <button className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--ui-page)] hover:text-[var(--ui-danger-text)]" onClick={() => onDelete(s)} title={t("ลบชุด", "Delete set")}><Icon name="trash" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── แผงเมื่อเลือกหลายชิ้น ───────── */
export function MultiInspector({ count, canEdit, onAlign, onDistribute, onDuplicate, onDelete, onLock, onClear }: {
  count: number; canEdit: boolean;
  onAlign: (cmd: AlignCmd) => void; onDistribute: (axis: "x" | "y") => void;
  onDuplicate: () => void; onDelete: () => void; onLock: (on: boolean) => void; onClear: () => void;
}) {
  const t = useT();
  const tb = "flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1.5 text-[12px] hover:bg-[var(--ui-page)] disabled:opacity-40";
  const ALIGN = [["left", "align-left", "ชิดซ้ายเท่ากัน", "Align left"], ["hcenter", "align-center", "กึ่งกลางเท่ากัน", "Align centers"], ["right", "align-right", "ชิดขวาเท่ากัน", "Align right"],
    ["top", "chevron-up", "ชิดบนเท่ากัน", "Align top"], ["vcenter", "align-center", "กลางแนวตั้งเท่ากัน", "Align middles"], ["bottom", "chevron-down", "ชิดล่างเท่ากัน", "Align bottom"]] as const;
  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--ui-accent)]/40 bg-[var(--ui-panel)] p-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-[var(--ui-info-bg)] px-1.5 text-[11px] text-[var(--ui-info-text)]">{t(`เลือก ${count} ชิ้น`, `${count} selected`)}</span>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-[var(--ui-text-3)]">{t("ลากชิ้นใดก็ได้ = ย้ายไปด้วยกัน", "Drag any of them to move together")}</span>
        <button className={tb} onClick={onClear} title={t("เลิกเลือก (Esc)", "Deselect (Esc)")} aria-label={t("เลิกเลือก", "Deselect")}><Icon name="x" /></button>
      </div>
      <div className="space-y-1">
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("จัดแนวให้ตรงกัน", "Line them up")}</div>
        <div className="flex flex-wrap gap-1">
          {ALIGN.map(([cmd, ic, th, en]) => <button key={cmd} className={tb} disabled={!canEdit} onClick={() => onAlign(cmd)} title={t(th, en)} aria-label={t(th, en)}><Icon name={ic} /></button>)}
        </div>
      </div>
      <div className="space-y-1">
        <div className="text-[11.5px] text-[var(--ui-text-3)]">{t("เว้นระยะเท่ากัน (ตั้งแต่ 3 ชิ้น · ชิ้นหัว-ท้ายอยู่ที่เดิม)", "Space evenly (3+ pieces · first and last stay put)")}</div>
        <div className="flex flex-wrap gap-1">
          <button className={tb} disabled={!canEdit || count < 3} onClick={() => onDistribute("x")}><Icon name="columns" /> {t("แนวนอน", "Horizontal")}</button>
          <button className={tb} disabled={!canEdit || count < 3} onClick={() => onDistribute("y")}><Icon name="layout-list" /> {t("แนวตั้ง", "Vertical")}</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1 border-t border-[var(--ui-border-soft)] pt-2">
        <button className={tb} disabled={!canEdit} onClick={onDuplicate} title="Ctrl+D"><Icon name="copy" /> {t("ทำซ้ำทั้งหมด", "Duplicate all")}</button>
        <button className={tb} disabled={!canEdit} onClick={() => onLock(true)}><Icon name="lock" /> {t("ล็อก", "Lock")}</button>
        <button className={tb} disabled={!canEdit} onClick={() => onLock(false)}><Icon name="lock-open" /> {t("ปลดล็อก", "Unlock")}</button>
        <button className={tb + " text-[var(--ui-danger-text)]"} disabled={!canEdit} onClick={onDelete} title="Delete"><Icon name="trash" /> {t("ลบทั้งหมด", "Delete all")}</button>
      </div>
      <div className="text-[11px] text-[var(--ui-muted)]">{t("Shift/Ctrl+คลิก = เพิ่ม/เอาออกจากที่เลือก · Ctrl+A = เลือกทุกชิ้นในฉาก · ลูกศร = ขยับพร้อมกัน", "Shift/Ctrl+click adds or removes · Ctrl+A selects all in the scene · arrows nudge together")}</div>
    </div>
  );
}
