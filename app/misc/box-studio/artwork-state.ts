"use client";
/**
 * 🎨 Box Studio — สถานะโหมด "ใส่ลาย" (ใช้ร่วมระหว่างแบบคลี่ลาย ArtworkCanvas กับแผงเครื่องมือ ArtworkTools)
 *   ทุกการแก้ลายผ่าน change() ของตัวแก้เดิม → ย้อนกลับ/ทำซ้ำ (Ctrl+Z/Y) และบันทึกเวอร์ชันได้เหมือนการแก้ขนาด
 *   ลาก/ย่อ/หมุน = เก็บเป็น draft ระหว่างลาก แล้วลงประวัติครั้งเดียวตอนปล่อย (ไม่ให้ย้อนกลับทีละพิกเซล)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { BoxDoc, Generated } from "@/lib/box-studio";
import {
  checkArtwork, copyPanelArt, defaultItemSize, emptyArtwork, newArtId, textFontMm, textLines, TEXT_LINE, DEFAULT_BLEED, DEFAULT_SAFE,
  type ArtIssue, type ArtItem, type ArtPanel, type ArtSheet, type BoxArtwork, type ImageSizes, type PanelArt, type SheetArt, type SnapGuide,
} from "@/lib/box-artwork";
import { artFontCss, ensureArtFonts, loadArtImage } from "@/lib/box-artwork-render";
import { artSheets, coverNotes } from "./artwork-glue";

/** ทิ้งด้านที่ว่าง · ไม่มีลายเลย = undefined */
function tidy(a: BoxArtwork): BoxArtwork | undefined {
  const panels: Record<string, PanelArt> = {};
  for (const [k, p] of Object.entries(a.panels)) if (p.items.length || p.bg) panels[k] = p;
  const out = { ...a, panels };
  const custom = out.bleed !== DEFAULT_BLEED || out.safe !== DEFAULT_SAFE;
  return Object.keys(panels).length || out.sheet || custom ? out : undefined;
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** กรอบข้อความ (มม.) ที่ขนาดตัวอักษร fontMm */
export function measureText(text: string, font: string, bold: boolean, fontMm: number): { w: number; h: number } {
  if (!measureCtx && typeof document !== "undefined") measureCtx = document.createElement("canvas").getContext("2d");
  const lines = textLines(text);
  let wide = 0;
  if (measureCtx) {
    measureCtx.font = artFontCss({ font, bold }, 100);
    for (const ln of lines) wide = Math.max(wide, measureCtx.measureText(ln || " ").width);
  } else wide = Math.max(...lines.map((l) => l.length)) * 55;
  return { w: Math.max(2, Math.round((wide / 100) * fontMm * 1.04 * 10) / 10), h: Math.round(lines.length * fontMm * TEXT_LINE * 10) / 10 };
}

export type ArtEditor = ReturnType<typeof useArtworkEditor>;

export function useArtworkEditor({ doc, g, change, readOnly, extPanel }: {
  doc: BoxDoc; g: Generated; readOnly: boolean;
  change: (fn: (d: BoxDoc) => BoxDoc) => void;
  /** แผงที่ถูกคลิกใน 3D/2D (id ของตัวกล่อง) */
  extPanel?: string | null;
}) {
  const art = doc.artwork ?? emptyArtwork();
  const sheets: ArtSheet[] = useMemo(() => artSheets(doc, g), [doc, g]);
  const panels: ArtPanel[] = useMemo(() => sheets.flatMap((s) => s.panels), [sheets]);
  const [selKey, setSelKey] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ key: string; item: ArtItem } | null>(null);
  const [guides, setGuides] = useState({ bleed: true, safe: true });
  const [snap, setSnap] = useState(true);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [sizes, setSizes] = useState<ImageSizes>({});

  // แผงเริ่มต้น = ผนังหน้าที่ไม่ถูกบัง (ถ้ามี) · แผงที่เลือกหายไป (เปลี่ยนแบบ) → เลือกใหม่
  useEffect(() => {
    if (selKey && panels.some((p) => p.key === selKey)) return;
    const hidden = doc.templateId === "lid-box" || doc.templateId === "grid-tray" ? {} : coverNotes(doc);   // ด้านที่ชิ้นเสริมบังทั้งด้าน ไม่เลือกเป็นค่าเริ่ม (ฝาบังแค่ขอบบน)
    const open = panels.filter((p) => !hidden[p.key]);
    const pick = (ps: typeof panels) => ps.find((p) => p.id === "front") ?? ps.find((p) => p.id === "back");
    setSelKey((pick(open) ?? pick(panels) ?? panels[0])?.key ?? null);
    setSelId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- เลือกใหม่เฉพาะตอนแผงเปลี่ยน
  }, [panels, selKey]);
  useEffect(() => {
    if (!extPanel) return;
    const pn = panels.find((p) => p.id === extPanel && p.partCode === "body") ?? panels.find((p) => p.id === extPanel);
    if (pn) { setSelKey(pn.key); setSelId(null); }
  }, [extPanel, panels]);

  // ขนาดรูปจริง (ตรวจความละเอียด)
  const imageKeys = useMemo(() => {
    const s = new Set<string>();
    for (const p of Object.values(art.panels)) for (const it of p.items) if (it.kind === "image") s.add(it.key);
    if (art.sheet) s.add(art.sheet.key);
    return [...s].sort().join("|");
  }, [art]);
  useEffect(() => {
    let alive = true;
    for (const k of imageKeys ? imageKeys.split("|") : []) {
      void loadArtImage(k).then((im) => { if (alive && im) setSizes((s) => (s[k] ? s : { ...s, [k]: { w: im.naturalWidth, h: im.naturalHeight } })); });
    }
    return () => { alive = false; };
  }, [imageKeys]);
  // ฟอนต์ที่ใช้อยู่
  const fontsKey = useMemo(() => [...new Set(Object.values(art.panels).flatMap((p) => p.items.filter((i) => i.kind === "text").map((i) => (i as { font: string }).font)))].join("|"), [art]);
  useEffect(() => { if (fontsKey) void ensureArtFonts(fontsKey.split("|")); }, [fontsKey]);

  const covers = useMemo(() => coverNotes(doc), [doc]);
  const issues: ArtIssue[] = useMemo(() => [
    ...checkArtwork(doc.artwork, sheets, sizes),
    ...Object.entries(covers).filter(([k]) => doc.artwork?.panels[k]).map(([k, n]) => ({ level: "warning" as const, panelKey: k, th: n.th, en: n.en })),
  ], [doc.artwork, sheets, sizes, covers]);
  const selPanel = panels.find((p) => p.key === selKey) ?? null;
  const panelArt = (key: string | null): PanelArt => (key && art.panels[key]) || { bg: null, items: [] };
  const storedItem = selKey && selId ? panelArt(selKey).items.find((i) => i.id === selId) ?? null : null;
  const selItem = draft && draft.key === selKey && draft.item.id === selId ? draft.item : storedItem;

  const commitArt = useCallback((fn: (a: BoxArtwork) => BoxArtwork) => {
    if (readOnly) return;
    change((d) => ({ ...d, artwork: tidy(fn(d.artwork ?? emptyArtwork())) }));
  }, [change, readOnly]);
  const editPanel = useCallback((key: string, fn: (p: PanelArt) => PanelArt) => commitArt((a) => ({ ...a, panels: { ...a.panels, [key]: fn(a.panels[key] ?? { bg: null, items: [] }) } })), [commitArt]);

  const addItem = (item: ArtItem, key = selKey) => { if (!key) return; editPanel(key, (p) => ({ ...p, items: [...p.items, item] })); setSelKey(key); setSelId(item.id); };
  const updateItem = (id: string, patch: Partial<ArtItem>, key = selKey) => {
    if (!key) return;
    editPanel(key, (p) => ({ ...p, items: p.items.map((i) => (i.id === id ? ({ ...i, ...patch } as ArtItem) : i)) }));
  };
  const removeItem = (id: string, key = selKey) => { if (!key) return; editPanel(key, (p) => ({ ...p, items: p.items.filter((i) => i.id !== id) })); if (id === selId) setSelId(null); };
  const duplicateItem = (id: string, key = selKey) => {
    if (!key) return;
    const src = panelArt(key).items.find((i) => i.id === id);
    if (!src) return;
    addItem({ ...src, id: newArtId(), x: src.x + 5, y: src.y + 5 }, key);
  };
  const moveLayer = (id: string, dir: -1 | 1, key = selKey) => {
    if (!key) return;
    editPanel(key, (p) => {
      const i = p.items.findIndex((x) => x.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= p.items.length) return p;
      const items = [...p.items]; [items[i], items[j]] = [items[j], items[i]];
      return { ...p, items };
    });
  };
  const setBg = (bg: string | null, key = selKey) => { if (key) editPanel(key, (p) => ({ ...p, bg })); };
  const clearPanel = (key = selKey) => { if (key) { commitArt((a) => { const panels = { ...a.panels }; delete panels[key]; return { ...a, panels }; }); setSelId(null); } };
  const copyTo = (keys: string[]) => {
    if (!selPanel) return;
    const to = panels.filter((p) => keys.includes(p.key));
    commitArt((a) => copyPanelArt(a, selPanel, to));
  };
  const setSheet = (s: SheetArt | null) => commitArt((a) => ({ ...a, sheet: s }));
  const setLimits = (bleed: number, safe: number) => commitArt((a) => ({ ...a, bleed, safe }));

  // ── สร้างชิ้นใหม่บนด้านที่เลือก ──
  const addImages = (keys: string[]) => {
    if (!selPanel || !keys.length) return;
    keys.forEach((key, i) => {
      void loadArtImage(key).then((im) => {
        const aspect = im ? im.naturalWidth / im.naturalHeight : 1;
        const { w, h } = defaultItemSize(selPanel, aspect, 0.5);
        addItem({ id: newArtId(), kind: "image", key, x: i * 6, y: i * 6, w, h, rot: 0, opacity: 1 });
      });
    });
  };
  const addText = (text = "ข้อความ · Text", font = "Sarabun") => {
    if (!selPanel) return;
    const fontMm = Math.max(4, Math.min(selPanel.frameH * 0.12, selPanel.frameW * 0.08));
    const { w, h } = measureText(text, font, true, fontMm);
    addItem({ id: newArtId(), kind: "text", text, font, color: "#1f2937", bold: true, align: "center", x: 0, y: 0, w, h, rot: 0 });
    void ensureArtFonts([font]);
  };
  const addCode = (format: "qr" | "code128", value = "https://") => {
    if (!selPanel) return;
    const s = format === "qr" ? Math.max(20, Math.min(30, selPanel.frameW * 0.3, selPanel.frameH * 0.5)) : 0;
    const w = format === "qr" ? s : Math.min(selPanel.frameW * 0.8, 50), h = format === "qr" ? s : Math.min(selPanel.frameH * 0.4, 22);
    addItem({ id: newArtId(), kind: "code", format, value, color: "#000000", x: 0, y: 0, w: Math.round(w), h: Math.round(h), rot: 0 });
  };
  /** แก้ข้อความ/ฟอนต์/ตัวหนา → วัดกรอบใหม่ที่ขนาดตัวอักษรเดิม */
  const updateText = (id: string, patch: { text?: string; font?: string; bold?: boolean; fontMm?: number }) => {
    const cur = panelArt(selKey).items.find((i) => i.id === id);
    if (!cur || cur.kind !== "text") return;
    const text = patch.text ?? cur.text, font = patch.font ?? cur.font, bold = patch.bold ?? cur.bold;
    const fontMm = patch.fontMm ?? textFontMm(cur);
    const box = measureText(text || " ", font, bold, fontMm);
    updateItem(id, { text, font, bold, ...box });
    if (patch.font) void ensureArtFonts([patch.font]).then(() => { const b2 = measureText(text || " ", font, bold, fontMm); if (Math.abs(b2.w - box.w) > 0.2) updateItem(id, b2); });
  };

  const usedImages = useMemo(() => (imageKeys ? imageKeys.split("|") : []), [imageKeys]);

  return {
    doc, g, art, sheets, panels, readOnly, issues, sizes, usedImages, covers,
    selKey, setSelKey, selId, setSelId, selPanel, selItem, panelArt,
    draft, setDraft, guides, setGuides, snap, setSnap, snapGuides, setSnapGuides,
    commitArt, addItem, updateItem, removeItem, duplicateItem, moveLayer, setBg, clearPanel, copyTo, setSheet, setLimits,
    addImages, addText, addCode, updateText,
  };
}
