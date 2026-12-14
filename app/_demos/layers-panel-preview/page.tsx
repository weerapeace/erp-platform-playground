"use client";

// ตัวอย่างของกลาง LayersPanel (แผงชั้น: ลากสลับ · เลือกหลายชั้น · กลุ่ม) — components/layers-panel · ตรรกะ lib/layer-tree · คู่มือ docs/layers-panel.md
import { useCallback, useRef, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { LayersPanel, useLayerActions, type LayerInfo, type LayerPatch } from "@/components/layers-panel";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";

type Piece = { id: string; kind: "text" | "shape" | "image"; label: string; label_en: string; color: string; x: number; y: number; w: number; h: number; name?: string; hidden?: boolean; locked?: boolean; group?: string; groupName?: string };

const START: Piece[] = [
  { id: "bg", kind: "shape", label: "พื้นสีครีม", label_en: "Cream background", color: "#fdf2e9", x: 0, y: 0, w: 320, h: 200, locked: true },
  { id: "leaf1", kind: "shape", label: "ใบไม้ซ้าย", label_en: "Left leaf", color: "#86efac", x: 18, y: 120, w: 60, h: 60, group: "gDecor", groupName: "ลายตกแต่ง" },
  { id: "leaf2", kind: "shape", label: "ใบไม้ขวา", label_en: "Right leaf", color: "#4ade80", x: 242, y: 18, w: 60, h: 60, group: "gDecor", groupName: "ลายตกแต่ง" },
  { id: "photo", kind: "image", label: "รูปสินค้า", label_en: "Product photo", color: "#c4b5fd", x: 110, y: 40, w: 100, h: 100 },
  { id: "title", kind: "text", label: "สุขสันต์วันเกิด", label_en: "Happy birthday", color: "#be185d", x: 70, y: 150, w: 180, h: 28 },
  { id: "msg", kind: "text", label: "ข้อความจากลูกค้า", label_en: "Customer message", color: "#475569", x: 70, y: 176, w: 180, h: 18 },
];

export default function LayersPanelPreviewPage() {
  const t = useT();
  const [items, setItems] = useState<Piece[]>(START);
  const [selected, setSelected] = useState<string[]>([]);
  const [hover, setHover] = useState<string[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const past = useRef<Piece[][]>([]);
  const commit = useCallback((next: Piece[], kind: string) => {
    past.current = [...past.current.slice(-40), items];
    setItems(next);
    setLog((l) => [`${new Date().toLocaleTimeString()} · ${kind}`, ...l].slice(0, 8));
  }, [items]);
  const undo = () => { const p = past.current.pop(); if (p) setItems(p); };

  const info = useCallback((p: Piece): LayerInfo => ({
    id: p.id, name: p.name ?? null, autoName: t(p.label, p.label_en),
    icon: p.kind === "text" ? "i:typography" : p.kind === "image" ? "i:photo" : "i:square",
    swatch: p.kind === "text" ? null : p.color,
    badge: p.id === "msg" ? t("ช่องลูกค้า", "Customer slot") : null,
    hidden: !!p.hidden, locked: !!p.locked, groupId: p.group ?? null, groupName: p.groupName ?? null,
  }), [t]);
  const patch = useCallback((p: Piece, c: LayerPatch): Piece => {
    const n: Piece = { ...p };
    if ("hidden" in c) n.hidden = !!c.hidden;
    if ("locked" in c) n.locked = !!c.locked;
    if ("name" in c) n.name = c.name ?? undefined;
    if ("groupId" in c) { n.group = c.groupId ?? undefined; if (!c.groupId) n.groupName = undefined; }
    if ("groupName" in c) n.groupName = n.group ? (c.groupName ?? undefined) : undefined;
    return n;
  }, []);
  const layers = useLayerActions<Piece>({ items, info, patch, onChange: commit, selected, onSelect: setSelected });

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-5xl space-y-4 p-4" tabIndex={-1} onKeyDown={(e) => { if (layers.hotkey(e)) e.preventDefault(); }}>
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{t("แผงชั้นกลาง (LayersPanel)", "Shared layers panel (LayersPanel)")}</h1>
          <p className="text-sm text-slate-500">{t("ลากแถวสลับชั้น · Ctrl/Shift+คลิก หรือกดวงกลม = เลือกหลายชั้น · Ctrl+G จัดกลุ่ม · Ctrl+Shift+G แยกกลุ่ม · ดับเบิลคลิกชื่อ = เปลี่ยนชื่อ · ชี้แถว = ไฮไลต์บนผืน", "Drag rows to reorder · Ctrl/Shift+click or tap the circle to multi-select · Ctrl+G groups · Ctrl+Shift+G ungroups · double-click a name to rename · hover a row to highlight it on the canvas")}</p>
        </div>
        <div className="flex flex-col gap-4 md:flex-row">
          <div className="flex-1 rounded-xl bg-slate-100 p-4">
            <div className="relative mx-auto overflow-hidden rounded shadow ring-1 ring-black/10" style={{ width: 320, height: 200, background: "#fff" }}>
              {items.map((p) => !p.hidden && (
                <div key={p.id} onClick={() => setSelected(p.group ? items.filter((x) => x.group === p.group).map((x) => x.id) : [p.id])}
                  className={`absolute grid cursor-pointer place-items-center overflow-hidden rounded text-[11px] ${selected.includes(p.id) ? "outline outline-2 outline-violet-500" : hover.includes(p.id) ? "outline outline-2 outline-sky-400" : ""}`}
                  style={{ left: p.x, top: p.y, width: p.w, height: p.h, background: p.kind === "text" ? "transparent" : p.color, color: p.color, fontWeight: p.kind === "text" ? 600 : 400 }}>
                  {p.kind === "text" ? t(p.label, p.label_en) : p.kind === "image" ? <Icon value="i:photo" size={28} /> : null}
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center justify-center gap-2 text-xs">
              <button type="button" onClick={undo} disabled={!past.current.length} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 disabled:opacity-40"><Icon value="i:arrow-back-up" /> {t("ย้อน (ทีละขั้น)", "Undo (one step)")}</button>
              <button type="button" onClick={() => { setItems(START); setSelected([]); past.current = []; }} className="inline-flex h-8 items-center rounded-md border border-slate-200 bg-white px-2">{t("เริ่มใหม่", "Reset")}</button>
            </div>
          </div>
          <div className="w-full shrink-0 rounded-xl border border-slate-200 bg-white p-3 md:w-80">
            <LayersPanel<Piece> items={items} info={info} patch={patch} onChange={commit} actions={layers}
              selected={selected} onSelect={setSelected} onHover={(ids) => setHover(ids ?? [])} collapseKey="demo" />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
          <p className="mb-1 font-medium text-slate-800">{t("คำสั่งล่าสุด (แต่ละอันเก็บประวัติ 1 ขั้น)", "Recent commands (one history step each)")}</p>
          {log.length ? log.map((l, i) => <div key={i} className="tabular-nums">{l}</div>) : <span className="text-slate-400">{t("ยังไม่มี — ลองลากแถวดู", "None yet — try dragging a row")}</span>}
        </div>
      </div>
    </PlaygroundShell>
  );
}
