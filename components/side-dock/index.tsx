"use client";
/**
 * ของกลาง — แผงข้างแบบพับได้ (SideDock) · ยกมาจากแผงขวาหน้าเวกเตอร์ (2026-12-11 เจ้าของเลือกให้หน้าจัดผังคลัง 3D ใช้แบบเดียวกัน)
 *   แต่ละแผง: พับ/กาง (▾/▸) · ลาก ⋮⋮ สลับลำดับ · × ซ่อน (เปิดกลับที่เมนู "แผง ▾")
 *   ย่อทั้งแถบเหลือแถบไอคอน 44px (») — กดไอคอน = เปิดแผงนั้น · « = ขยายกลับ · + = เปิดแผงที่ซ่อน
 *   ชุดแผงสำเร็จรูป (presets) เช่น จัดผัง / นับสต็อก / แสงไฟ — กดทีเดียวโชว์เฉพาะแผงที่ใช้กับงานนั้น
 *   frame="rail" + floatKey: ปุ่ม ↗ บนหัวเมนู = แยกแผงนั้นออกมาเป็นหน้าต่างลอย ลากไปไหนก็ได้ (FloatingPanel · จำตำแหน่ง/ขนาดรายคน)
 *     ปิดหน้าต่างลอย = กลับเข้าแถบ · มือถือ (<1024px) ไม่ลอย ใช้แผ่นล่างตามเดิม · เพิ่ม 2026-12-17 (เจ้าของเลือกแบบ B)
 *   มือถือ (frame="plain"): แถวชิปเปิด/ปิดแผง + การ์ดพับได้เรียงลงมา
 *   ลำดับ/เปิด/โชว์/โหมดไอคอน จำต่อผู้ใช้ — หน้าเป็นคนเก็บด้วย useUserPref (ไฟล์นี้รับ layout + setLayout · parseSideDock อ่านค่าที่จำไว้แบบปลอดภัย)
 *
 * ใช้เมื่อ: หน้าที่มีแผงข้างหลายเรื่อง ผู้ใช้อยากเลือกเฉพาะบางแผง/จัดลำดับเอง
 * ห้ามใช้เมื่อ: แผงเดียว (ใช้การ์ดธรรมดา) · แท็บสลับหน้า (ใช้ ScrollTabs) · กระโดดไปหัวข้อในหน้ายาว (ใช้ SectionJumpNav)
 * ใช้ที่: components/vector-editor/editor-dock.tsx (หน้าเวกเตอร์ frame="aside") · app/inventory/layout (จัดผังคลัง 3D frame="plain")
 * คู่มือ: docs/side-dock.md
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SplitHandle, type SplitWidth } from "@/components/split-handle";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useT } from "@/components/i18n";
import { FloatingPanel } from "@/components/floating-panel";

export type SideDockDef<Id extends string = string> = {
  id: Id; title: string; icon: string; key?: string;
  /** false = ยังใช้ไม่ได้ (ไม่โชว์ในแถบ) · ไม่ใส่ = ใช้ได้ */
  enabled?: boolean;
  defaultShown: boolean; defaultOpen: boolean;
};
export type SideDockLayout<Id extends string = string> = { order: Id[]; shown: Record<Id, boolean>; open: Record<Id, boolean>; icons: boolean;
  /** frame="rail": เมนูที่เปิดอยู่ (ทีละเมนู · จำเมนูล่าสุด) */ active?: Id | null;
  /** frame="rail": true = เปิดเมนูแบบดันภาพแคบลง · ไม่ใส่ = ลอยทับภาพ */ push?: boolean;
  /** frame="rail" + floatKey: แผงที่แยกออกมาเป็นหน้าต่างลอย (จอคอม) */ floating?: Id[];
  /** frame="rail": ฝั่งของแถบไอคอนบนจอคอม · ไม่ใส่ = ซ้าย (หน้าที่ใช้ต้องสลับลำดับคอลัมน์เองตามค่านี้) */ side?: "left" | "right" };
export type SideDockPanel = { content: ReactNode; badge?: ReactNode; grow?: boolean; actions?: ReactNode };
/** ชุดแผงสำเร็จรูป: shown = แผงที่โชว์ (ที่เหลือซ่อน) · ลำดับตาม shown · open ไม่ใส่ = กางทุกแผงที่โชว์ */
export type SideDockPreset<Id extends string = string> = { key: string; label: string; icon?: string; shown: Id[]; open?: Id[] };

const isOn = <Id extends string>(d: SideDockDef<Id>) => d.enabled !== false;

export function dockDefaults<Id extends string>(defs: SideDockDef<Id>[]): SideDockLayout<Id> {
  const flags = (k: "defaultShown" | "defaultOpen") => Object.fromEntries(defs.map((p) => [p.id, isOn(p) && p[k]])) as Record<Id, boolean>;
  return { order: defs.map((p) => p.id), shown: flags("defaultShown"), open: flags("defaultOpen"), icons: false };
}

/** อ่านค่าที่จำไว้แบบปลอดภัย (ค่าเสีย/ของรุ่นเก่า = ใช้ค่าเริ่ม · แผงใหม่ที่ยังไม่อยู่ในลำดับ = ต่อท้าย) */
export function parseSideDock<Id extends string>(defs: SideDockDef<Id>[], raw: unknown, def: SideDockLayout<Id> = dockDefaults(defs)): SideDockLayout<Id> {
  if (!raw || typeof raw !== "object") return def;
  const ids = defs.map((p) => p.id);
  const r = raw as Partial<SideDockLayout<Id>>;
  const order = Array.isArray(r.order) ? r.order.filter((x): x is Id => ids.includes(x as Id)) : [];
  for (const id of ids) if (!order.includes(id)) order.push(id);
  const pick = (src: unknown, d: Record<Id, boolean>) => {
    const o = { ...d };
    if (src && typeof src === "object") for (const id of ids) { const v = (src as Record<string, unknown>)[id]; if (typeof v === "boolean") o[id] = v; }
    return o;
  };
  return { order: [...new Set(order)], shown: pick(r.shown, def.shown), open: pick(r.open, def.open), icons: r.icons === true,
    ...(r.active && ids.includes(r.active) ? { active: r.active } : {}), ...(r.push === true ? { push: true } : {}),
    ...(Array.isArray(r.floating) && r.floating.some((x) => ids.includes(x as Id)) ? { floating: [...new Set(r.floating.filter((x): x is Id => ids.includes(x as Id)))] } : {}),
    ...(r.side === "right" ? { side: "right" as const } : {}) };
}

/** เปิดแผง = ติดแถบ + กางออก · ถ้ายังไม่เปิดอยู่ ย้ายไปต่อท้ายแผงที่เปิดอยู่ (ซ้อนลงล่าง) · first = ย้ายขึ้นบนสุด */
export function openDockPanel<Id extends string>(defs: SideDockDef<Id>[], layout: SideDockLayout<Id>, id: Id, first = false): SideDockLayout<Id> {
  const enabled = new Set(defs.filter(isOn).map((p) => p.id));
  const order = layout.order.filter((x) => x !== id);
  if (first) order.unshift(id);
  else if (layout.shown[id]) order.splice(layout.order.indexOf(id), 0, id);
  else {
    let last = -1;
    order.forEach((x, i) => { if (layout.shown[x] && enabled.has(x)) last = i; });
    order.splice(last + 1, 0, id);
  }
  return { ...layout, icons: false, order, shown: { ...layout.shown, [id]: true }, open: { ...layout.open, [id]: true } };
}

/** ใช้ชุดแผงสำเร็จรูป: โชว์เฉพาะแผงในชุด เรียงตามชุด (แผงอื่นต่อท้ายแบบซ่อน) */
export function applyDockPreset<Id extends string>(defs: SideDockDef<Id>[], layout: SideDockLayout<Id>, preset: SideDockPreset<Id>): SideDockLayout<Id> {
  const ids = defs.map((p) => p.id);
  const order = [...preset.shown.filter((x) => ids.includes(x)), ...layout.order.filter((x) => !preset.shown.includes(x))];
  const shown = { ...layout.shown, ...Object.fromEntries(ids.map((id) => [id, preset.shown.includes(id)])) } as Record<Id, boolean>;
  const open = { ...layout.open };
  for (const id of preset.shown) open[id] = preset.open ? preset.open.includes(id) : true;
  return { ...layout, icons: false, order, shown, open };
}

/** ชุดไหนตรงกับที่โชว์อยู่ตอนนี้ (ไว้ไฮไลต์ชิป) */
export function activeDockPreset<Id extends string>(layout: SideDockLayout<Id>, presets: SideDockPreset<Id>[], defs?: SideDockDef<Id>[]): string | null {
  const ids = new Set(defs ? defs.map((d) => d.id) : layout.order);
  for (const p of presets) {
    const on = layout.order.filter((id) => layout.shown[id] && ids.has(id));
    const want = p.shown.filter((id) => ids.has(id));
    if (on.length === want.length && want.every((id) => layout.shown[id])) return p.key;
  }
  return null;
}

type Props<Id extends string> = {
  defs: SideDockDef<Id>[];
  layout: SideDockLayout<Id>;
  setLayout: (next: SideDockLayout<Id>) => void;
  /** เนื้อหาแผงที่มีตอนนี้ (แผงที่ไม่มีเนื้อหา = ไม่โชว์ เช่น "แก้ชิ้นที่เลือก" ตอนยังไม่ได้เลือก) */
  panels: Partial<Record<Id, SideDockPanel>>;
  /** aside = แถบขวาเต็มสูง ความกว้างคงที่ (หน้าเวกเตอร์) · plain = การ์ดเรียงในคอลัมน์ของหน้า + ชิปมือถือ
   *  rail = แถบไอคอนแนวตั้ง กดแล้วเปิดทีละเมนู (ลอยทับภาพ หรือดันภาพ ตาม layout.push) · มือถือ = แถบไอคอนแนวนอน + แผ่นเลื่อนขึ้นจากล่าง */
  frame?: "aside" | "plain" | "rail";
  /** frame="rail": ความกว้างเมนูที่เปิด (px · ไม่ใส่ = 340) */
  sheetWidth?: number;
  /** aside: ลากขอบซ้ายปรับความกว้าง (หน้าเป็นคนถือ useSplitWidth) */
  split?: SplitWidth;
  presets?: SideDockPreset<Id>[];
  /** ค่าเริ่มของปุ่ม "คืนค่าแผงเริ่มต้น" (ไม่ใส่ = ตาม defs) */
  defaultLayout?: SideDockLayout<Id>;
  /** ข้อความตอนซ่อนทุกแผง (ไม่ใส่ = ค่ากลาง) */
  emptyText?: string;
  /** frame="rail": ใส่ = แยกแผงออกมาลอยได้ · ใช้เป็นชื่อจำตำแหน่งหน้าต่างลอยรายคน (เช่น "warehouse3d") */
  floatKey?: string;
};
export const SIDE_DOCK_W = { def: 280, min: 240, max: 480 } as const;

export function SideDock<Id extends string>({ defs, layout, setLayout, panels, frame = "aside", split, presets = [], defaultLayout, emptyText, sheetWidth = 340, floatKey }: Props<Id>) {
  const t = useT();
  const meta = Object.fromEntries(defs.map((d) => [d.id, d])) as Record<Id, SideDockDef<Id>>;
  const enabled = new Set(defs.filter(isOn).map((p) => p.id));
  const plain = frame === "plain";
  const addMenu = (btn: (toggle: () => void) => ReactNode) => (
    <Popover align="right" panelClassName="w-60 py-1" trigger={(toggle) => btn(toggle)}>
      {(close) => <SideDockMenu defs={defs} layout={layout} setLayout={setLayout} close={close} presets={presets} defaultLayout={defaultLayout} />}
    </Popover>
  );
  const [dropAt, setDropAt] = useState<{ id: Id; after: boolean } | null>(null);
  const dragId = useRef<Id | null>(null);
  const visible = layout.order.filter((id) => layout.shown[id] && enabled.has(id) && panels[id]);

  const hide = (id: Id) => setLayout({ ...layout, shown: { ...layout.shown, [id]: false } });
  const toggle = (id: Id) => setLayout({ ...layout, open: { ...layout.open, [id]: !layout.open[id] } });
  const reorder = (from: Id, to: Id, after: boolean) => {
    if (from === to) return;
    const o = layout.order.filter((x) => x !== from);
    o.splice(o.indexOf(to) + (after ? 1 : 0), 0, from);
    setLayout({ ...layout, order: o });
  };
  const presetOn = presets.length ? activeDockPreset(layout, presets, defs) : null;

  if (frame === "rail") return <DockRail defs={defs} layout={layout} setLayout={setLayout} panels={panels} presets={presets} defaultLayout={defaultLayout} sheetWidth={sheetWidth} floatKey={floatKey} />;

  if (layout.icons) {
    return (
      <div className={`relative flex w-11 shrink-0 flex-col items-center gap-1 ${plain ? "rounded-xl border border-slate-200" : "border-l border-[#E6E5E1]"} bg-white py-2`}>
        <button type="button" className="mb-1 flex h-7 w-7 items-center justify-center rounded-md text-[13px] text-[#6B6B66] hover:bg-[#F6F6F4]" title={t("ขยายแผง", "Expand panels")} aria-label={t("ขยายแผง", "Expand panels")}
          onClick={() => setLayout({ ...layout, icons: false })}>«</button>
        {layout.order.filter((id) => layout.shown[id] && enabled.has(id) && panels[id]).map((id) => (
          <button key={id} type="button" data-dock-icon title={meta[id].title} aria-label={meta[id].title}
            onClick={() => setLayout(openDockPanel(defs, layout, id))}
            className="relative flex h-9 w-9 items-center justify-center rounded-md text-[17px] text-[#4A4A46] hover:bg-[#F6F6F4]">
            <Icon name={meta[id].icon} />
            {panels[id]!.badge != null && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#2B55C8]" />}
          </button>
        ))}
        {addMenu((tg) => (
          <button type="button" className="mt-1 flex h-8 w-8 items-center justify-center rounded-md border border-dashed border-[#CFCEC8] text-[#8A8984] hover:bg-[#F6F6F4]" title={t("เปิดแผงอื่น", "Open another panel")} aria-label={t("เปิดแผงอื่น", "Open another panel")}
            onClick={tg}><Icon name="plus" /></button>
        ))}
      </div>
    );
  }

  const sections = visible.map((id) => {
    const m = meta[id], pn = panels[id]!, open = layout.open[id];
    return (
      <section key={id} data-dock-panel={id}
        className={plain ? "flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white" : `flex flex-col border-b border-[#EEEDE9] ${open && pn.grow ? "min-h-[240px] flex-1" : "shrink-0"}`}
        onDragOver={(e) => {
          if (!dragId.current || dragId.current === id) return;
          e.preventDefault();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const after = e.clientY > r.top + Math.min(r.height / 2, 40);
          if (dropAt?.id !== id || dropAt.after !== after) setDropAt({ id, after });
        }}
        onDrop={(e) => { e.preventDefault(); const from = dragId.current; if (from && dropAt) reorder(from, dropAt.id, dropAt.after); dragId.current = null; setDropAt(null); }}
        style={{ boxShadow: dropAt?.id === id ? (dropAt.after ? "inset 0 -2px 0 #2B55C8" : "inset 0 2px 0 #2B55C8") : undefined }}>
        <div className="group flex h-9 shrink-0 select-none items-center gap-1 px-1.5">
          <span draggable title={t("ลากเพื่อสลับลำดับแผง", "Drag to reorder")} aria-label={t("ลากเพื่อสลับลำดับแผง", "Drag to reorder")}
            onDragStart={(e) => { dragId.current = id; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", id); }}
            onDragEnd={() => { dragId.current = null; setDropAt(null); }}
            className="flex h-6 w-4 cursor-grab items-center justify-center text-[13px] text-[#BDBCB6] hover:text-[#6B6B66]"><Icon name="grip-vertical" /></span>
          <button type="button" onClick={() => toggle(id)} aria-expanded={open} className={`flex min-w-0 flex-1 items-center gap-1.5 text-left ${plain ? "text-[13px]" : "text-[12px]"} font-semibold text-[#1C1C1B]`}>
            <span className="text-[11px] text-[#8A8984]"><Icon name={open ? "chevron-down" : "chevron-right"} /></span>
            {plain && <span className="text-[#8A8984]"><Icon name={m.icon} /></span>}
            {plain ? <span className="truncate">{m.title}</span> : m.title}
            {pn.badge != null && <span className="font-normal text-[#8A8984]">{pn.badge}</span>}
          </button>
          {pn.actions}
          <button type="button" onClick={() => hide(id)} title={t(`ซ่อนแผง${m.title}`, `Hide ${m.title}`)} aria-label={t(`ซ่อนแผง${m.title}`, `Hide ${m.title}`)}
            className={plain ? "flex h-6 w-6 items-center justify-center rounded text-[12px] text-[#A8A7A1] hover:bg-[#F6F6F4] lg:text-transparent lg:group-hover:text-[#8A8984]" : "flex h-6 w-6 items-center justify-center rounded text-[12px] text-transparent hover:bg-[#F6F6F4] group-hover:text-[#8A8984]"}><Icon name="x" /></button>
        </div>
        {open && <div className={plain ? "border-t border-slate-100 p-2 [&>*+*]:mt-2 [&_.rounded-xl]:border-slate-100" : pn.grow ? "flex min-h-0 flex-1 flex-col" : "pb-2"}>{pn.content}</div>}
      </section>
    );
  });
  const empty = visible.length === 0 && (
    <div className="p-4 text-center text-[12px] text-[#8A8984]">
      {emptyText ?? t("ซ่อนทุกแผงอยู่ · เปิดได้ที่เมนู \"แผง\"", "All panels are hidden · open one from the \"Panels\" menu")}
      <div className="mt-2">{addMenu((tg) => <button type="button" className="text-[#2B55C8] hover:underline" onClick={tg}>{t("เปิดแผง", "Open panel")}</button>)}</div>
    </div>
  );

  if (plain) {
    const avail = defs.filter((d) => isOn(d) && panels[d.id]);
    return (
      <div className="space-y-2" data-side-dock>
        <div className="flex items-center gap-1">
          {addMenu((tg) => <button type="button" onClick={tg} className="flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50" title={t("เลือกแผงที่จะโชว์", "Choose panels to show")}><Icon name="layout-sidebar-right" />{t("แผง", "Panels")}<Icon name="chevron-down" /></button>)}
          {presets.length > 0 && <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {presets.map((p) => (
              <button key={p.key} type="button" onClick={() => setLayout(applyDockPreset(defs, layout, p))} aria-pressed={presetOn === p.key}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs ${presetOn === p.key ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
                {p.icon && <Icon name={p.icon} />}{p.label}
              </button>
            ))}
          </div>}
          <button type="button" className="ml-auto hidden h-7 w-7 items-center justify-center rounded-md text-[13px] text-slate-500 hover:bg-slate-100 lg:flex" title={t("ย่อเป็นแถบไอคอน (ภาพกว้างขึ้น)", "Collapse to icons (wider view)")} aria-label={t("ย่อเป็นแถบไอคอน", "Collapse to icons")}
            onClick={() => setLayout({ ...layout, icons: true })}>»</button>
        </div>
        {/* มือถือ: ชิปเปิด/ปิดแต่ละแผง */}
        <div className="flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden">
          {avail.map((d) => {
            const on = layout.shown[d.id];
            return (
              <button key={d.id} type="button" aria-pressed={on} onClick={() => setLayout(on ? { ...layout, shown: { ...layout.shown, [d.id]: false } } : openDockPanel(defs, layout, d.id))}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs ${on ? "border-slate-700 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600"}`}>
                <Icon name={d.icon} />{d.title}
              </button>
            );
          })}
        </div>
        {sections}
        {empty}
      </div>
    );
  }

  return (
    <>
    {split && <SplitHandle split={split} label={t("ปรับความกว้างแผงขวา", "Resize right panel")} className="relative z-20 -ml-[14px] hidden w-[14px] shrink-0 lg:flex" />}
    <aside className="flex shrink-0 flex-col border-l border-[#E6E5E1] bg-white" aria-label={t("แผงขวา", "Right panel")}
      style={{ width: Math.min(SIDE_DOCK_W.max, Math.max(SIDE_DOCK_W.min, split?.width ?? SIDE_DOCK_W.def)) }}>
      <div className="flex h-8 shrink-0 items-center justify-end gap-1 border-b border-[#EEEDE9] px-2">
        {addMenu((tg) => <button type="button" onClick={tg} className="mr-auto flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-[#6B6B66] hover:bg-[#F6F6F4]" title={t("เปิดแผงอื่น (ติดขวา ซ้อนต่อท้าย)", "Open another panel (docked below)")}><Icon name="plus" />{t("แผง", "Panel")}</button>)}
        <button type="button" className="flex h-6 w-6 items-center justify-center rounded text-[13px] text-[#6B6B66] hover:bg-[#F6F6F4]" title={t("ย่อเป็นแถบไอคอน", "Collapse to icons")} aria-label={t("ย่อเป็นแถบไอคอน", "Collapse to icons")}
          onClick={() => setLayout({ ...layout, icons: true })}>»</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
        {empty}
        {sections}
      </div>
    </aside>
    </>
  );
}

/** รายการในเมนู "แผง ▾" / "หน้าต่าง ▾" — ติ๊กแผงที่จะโชว์ + ชุดแผง + คืนค่าเริ่มต้น (วางใน Popover กลาง) */
export function SideDockMenu<Id extends string>({ defs, layout, setLayout, close, presets = [], defaultLayout, pushOption = false }: {
  defs: SideDockDef<Id>[]; layout: SideDockLayout<Id>; setLayout: (l: SideDockLayout<Id>) => void; close: () => void; presets?: SideDockPreset<Id>[]; defaultLayout?: SideDockLayout<Id>;
  /** แถบไอคอน (rail): ตัวเลือก ลอยทับภาพ / ดันภาพ */ pushOption?: boolean;
}) {
  const t = useT();
  const def = defaultLayout ?? dockDefaults(defs);
  return (
    <div role="menu" className="text-[13px]">
      {defs.map((d) => (
        <button key={d.id} type="button" role="menuitemcheckbox" aria-checked={layout.shown[d.id]}
          onClick={() => setLayout(layout.shown[d.id] ? { ...layout, shown: { ...layout.shown, [d.id]: false } } : openDockPanel(defs, layout, d.id))}
          className="flex h-8 w-full items-center gap-2 px-3 text-left hover:bg-[#F6F6F4]">
          <span className="w-4 text-[#2B55C8]">{layout.shown[d.id] ? "✓" : ""}</span>
          <span className="text-[#6B6B66]"><Icon name={d.icon} /></span>
          <span className="flex-1">{d.title}</span>
          {d.key && <span className="text-[11px] text-[#A8A7A1]">{d.key}</span>}
        </button>
      ))}
      {presets.length > 0 && <>
        <div className="my-1 border-t border-[#EEEDE9]" />
        <div className="px-3 pb-0.5 pt-1 text-[11px] text-[#8A8984]">{t("ชุดแผง", "Panel sets")}</div>
        {presets.map((p) => (
          <button key={p.key} type="button" onClick={() => { setLayout(applyDockPreset(defs, layout, p)); close(); }} className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
            <span className="w-4" />{p.icon && <Icon name={p.icon} />}{p.label}
          </button>
        ))}
      </>}
      {pushOption && <>
        <div className="my-1 border-t border-[#EEEDE9]" />
        <div className="px-3 pb-0.5 pt-1 text-[11px] text-[#8A8984]">{t("เปิดเมนูแบบ", "Open menus as")}</div>
        {([[false, t("ลอยทับภาพ (ภาพไม่กระตุก)", "Float over the view (no jump)")], [true, t("ดันภาพให้แคบลง", "Push the view narrower")]] as const).map(([v, label]) => (
          <button key={String(v)} type="button" role="menuitemradio" aria-checked={!!layout.push === v} onClick={() => { setLayout({ ...layout, push: v || undefined }); close(); }}
            className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
            <span className="w-4 text-[#2B55C8]">{!!layout.push === v ? "●" : ""}</span>{label}
          </button>
        ))}
        <div className="px-3 pb-0.5 pt-1 text-[11px] text-[#8A8984]">{t("แถบเมนูอยู่", "Menu bar side")}</div>
        {([["left", t("ซ้าย", "Left")], ["right", t("ขวา", "Right")]] as const).map(([v, label]) => (
          <button key={v} type="button" role="menuitemradio" aria-checked={(layout.side ?? "left") === v} onClick={() => { setLayout({ ...layout, side: v === "right" ? "right" : undefined }); close(); }}
            className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
            <span className="w-4 text-[#2B55C8]">{(layout.side ?? "left") === v ? "●" : ""}</span>{label}
          </button>
        ))}
      </>}
      <div className="my-1 border-t border-[#EEEDE9]" />
      <button type="button" onClick={() => { setLayout({ ...def, order: [...def.order] }); close(); }} className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
        <span className="w-4" /><Icon name="refresh" /> {t("คืนค่าแผงเริ่มต้น", "Reset panels")}
      </button>
    </div>
  );
}

/** แถบไอคอน + เมนูทีละอัน (frame="rail") — PC: แนวตั้งซ้าย เมนูลอยทับภาพ/ดันภาพ · มือถือ: แนวนอน + แผ่นเลื่อนขึ้นจากล่าง */
function DockRail<Id extends string>({ defs, layout, setLayout, panels, presets, defaultLayout, sheetWidth, floatKey }: {
  defs: SideDockDef<Id>[]; layout: SideDockLayout<Id>; setLayout: (l: SideDockLayout<Id>) => void; panels: Partial<Record<Id, SideDockPanel>>;
  presets: SideDockPreset<Id>[]; defaultLayout?: SideDockLayout<Id>; sheetWidth: number; floatKey?: string;
}) {
  const t = useT();
  const meta = Object.fromEntries(defs.map((d) => [d.id, d])) as Record<Id, SideDockDef<Id>>;
  const icons = layout.order.filter((id) => layout.shown[id] && meta[id] && isOn(meta[id]) && panels[id]);
  // หน้าต่างลอย: จอคอมเท่านั้น (มือถือ = แผ่นล่างตามเดิม)
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!floatKey || typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setWide(mq.matches); on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [floatKey]);
  const floats = floatKey && wide ? (layout.floating ?? []).filter((id) => meta[id] && isOn(meta[id])) : [];
  const act = layout.active && panels[layout.active] && meta[layout.active] && !floats.includes(layout.active) ? layout.active : null;
  const pick = (id: Id) => floats.includes(id)
    ? setLayout({ ...layout, floating: floats.filter((x) => x !== id), active: id })   // กดไอคอนของแผงที่ลอยอยู่ = ดึงกลับเข้าแถบ
    : setLayout({ ...layout, active: act === id ? null : id });
  const detach = (id: Id) => setLayout({ ...layout, floating: [...floats.filter((x) => x !== id), id], active: null });
  const dockBack = (id: Id) => setLayout({ ...layout, floating: floats.filter((x) => x !== id) });
  const close = () => setLayout({ ...layout, active: null });
  // Esc = ปิดเมนู (ไม่ทำงานตอนพิมพ์ในช่อง/ในป๊อปอัป)
  const closeRef = useRef(close); closeRef.current = close;
  useEffect(() => {
    if (!act) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.closest("input, textarea, select, [contenteditable=true]") || el.closest("[role=dialog]"))) return;
      closeRef.current();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [act]);
  const pn = act ? panels[act]! : null, m = act ? meta[act] : null;
  const right = layout.side === "right";
  const menu = (
    <Popover align="left" panelClassName="w-64 py-1" trigger={(tg) => (
      <button type="button" onClick={tg} title={t("เลือกเมนูที่โชว์ · ชุดเมนู · แบบเปิด", "Choose menus · sets · open style")} aria-label={t("ตั้งค่าเมนู", "Menu settings")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-slate-300 text-slate-500 hover:bg-slate-50"><Icon name="plus" /></button>
    )}>
      {(c) => <SideDockMenu defs={defs} layout={layout} setLayout={setLayout} close={c} presets={presets} defaultLayout={defaultLayout} pushOption />}
    </Popover>
  );
  return (
    <div className={`flex h-full min-h-0 flex-col gap-2 ${right ? "lg:flex-row-reverse" : "lg:flex-row"}`} data-side-dock="rail">
      <nav aria-label={t("เมนูแผง", "Panel menu")} className="flex shrink-0 items-center gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 [scrollbar-width:none] lg:w-11 lg:flex-col lg:overflow-visible lg:py-1.5 [&::-webkit-scrollbar]:hidden">
        {icons.map((id) => {
          const d = meta[id], on = act === id || floats.includes(id), p = panels[id]!;
          return (
            <button key={id} type="button" onClick={() => pick(id)} aria-pressed={on} aria-label={d.title} data-dock-icon={id}
              className={`group relative flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg px-2 text-[17px] lg:w-9 lg:px-0 ${on ? "bg-blue-50 text-blue-700 ring-1 ring-blue-300" : "text-slate-600 hover:bg-slate-100"}`}>
              <Icon name={d.icon} />
              <span className="text-xs lg:hidden">{d.title}</span>
              {p.badge != null && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#2B55C8]" />}
              <span role="tooltip" className={`pointer-events-none absolute ${right ? "right-full mr-2" : "left-full ml-2"} top-1/2 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-800 px-2 py-1 text-xs text-white opacity-0 shadow transition-opacity group-hover:opacity-100 lg:block`}>
                {d.title}{p.badge != null ? <span className="ml-1 text-slate-300">{p.badge}</span> : null}
              </span>
            </button>
          );
        })}
        <div className="lg:mt-1">{menu}</div>
        <button type="button" onClick={() => setLayout({ ...layout, side: right ? undefined : "right" })} title={right ? t("ย้ายแถบเมนูไปซ้าย", "Move the menu bar left") : t("ย้ายแถบเมนูไปขวา", "Move the menu bar right")} aria-label={t("สลับแถบเมนูซ้าย/ขวา", "Swap menu bar side")}
          className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:flex"><Icon name="arrows-exchange" /></button>
      </nav>
      {pn && m && (
        <section data-dock-sheet={act} aria-label={m.title}
          className={`flex min-h-0 flex-col overflow-hidden border border-slate-200 bg-white shadow-xl
            max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[62vh] max-lg:rounded-t-2xl
            lg:rounded-xl ${layout.push ? "lg:relative lg:shadow-none" : `lg:absolute lg:bottom-0 ${right ? "lg:right-[52px]" : "lg:left-[52px]"} lg:top-0 lg:z-30`}`}
          style={{ ["--dock-w" as string]: `${sheetWidth}px` }}>
          <div className="mx-auto mt-1.5 h-1 w-10 shrink-0 rounded-full bg-slate-300 lg:hidden" />
          <div className="flex h-10 shrink-0 items-center gap-1.5 border-b border-slate-100 px-2.5">
            <span className="text-slate-500"><Icon name={m.icon} /></span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{m.title}{pn.badge != null && <span className="ml-1 font-normal text-slate-400">{pn.badge}</span>}</span>
            {pn.actions}
            {floatKey && wide && act && (
              <button type="button" onClick={() => detach(act)} title={t("แยกออกมาเป็นหน้าต่างลอย ลากไปไหนก็ได้", "Pop out as a floating window you can drag anywhere")} aria-label={t("แยกออกมาลอย", "Pop out")}
                className="flex h-7 w-7 items-center justify-center rounded-md text-blue-600 hover:bg-blue-50"><Icon name="external-link" /></button>
            )}
            <button type="button" onClick={close} title={t("ปิด (Esc)", "Close (Esc)")} aria-label={t("ปิดเมนู", "Close menu")}
              className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"><Icon name="x" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 lg:w-[var(--dock-w)] [&>*+*]:mt-2 [&_.rounded-xl]:border-slate-100">{pn.content}</div>
        </section>
      )}
      {floats.map((id, i) => {
        const fp = panels[id]; if (!fp) return null;
        return (
          <FloatingPanel key={id} open onClose={() => dockBack(id)} closeOnEscape={false} title={meta[id].title} width={sheetWidth} height={Math.min(620, typeof window !== "undefined" ? Math.round(window.innerHeight * 0.7) : 620)}
            userPrefKey={`side_dock:${floatKey}:${id}`} initialPos={{ x: 80 + i * 28, y: 140 + i * 28 }}
            headerExtra={<>{fp.actions}
              <button type="button" onClick={() => setLayout({ ...layout, floating: floats.filter((x) => x !== id), active: id })} title={t("กลับเข้าแถบข้าง", "Dock back to the side bar")} aria-label={t("กลับเข้าแถบข้าง", "Dock back")}
                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200"><Icon name="layout-sidebar-right" /></button></>}>
            <div className="p-2 [&>*+*]:mt-2 [&_.rounded-xl]:border-slate-100">{fp.content}</div>
          </FloatingPanel>
        );
      })}
    </div>
  );
}
