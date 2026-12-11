"use client";
/**
 * ของกลาง — แผงข้างแบบพับได้ (SideDock) · ยกมาจากแผงขวาหน้าเวกเตอร์ (2026-12-11 เจ้าของเลือกให้หน้าจัดผังคลัง 3D ใช้แบบเดียวกัน)
 *   แต่ละแผง: พับ/กาง (▾/▸) · ลาก ⋮⋮ สลับลำดับ · × ซ่อน (เปิดกลับที่เมนู "แผง ▾")
 *   ย่อทั้งแถบเหลือแถบไอคอน 44px (») — กดไอคอน = เปิดแผงนั้น · « = ขยายกลับ · + = เปิดแผงที่ซ่อน
 *   ชุดแผงสำเร็จรูป (presets) เช่น จัดผัง / นับสต็อก / แสงไฟ — กดทีเดียวโชว์เฉพาะแผงที่ใช้กับงานนั้น
 *   มือถือ (frame="plain"): แถวชิปเปิด/ปิดแผง + การ์ดพับได้เรียงลงมา
 *   ลำดับ/เปิด/โชว์/โหมดไอคอน จำต่อผู้ใช้ — หน้าเป็นคนเก็บด้วย useUserPref (ไฟล์นี้รับ layout + setLayout · parseSideDock อ่านค่าที่จำไว้แบบปลอดภัย)
 *
 * ใช้เมื่อ: หน้าที่มีแผงข้างหลายเรื่อง ผู้ใช้อยากเลือกเฉพาะบางแผง/จัดลำดับเอง
 * ห้ามใช้เมื่อ: แผงเดียว (ใช้การ์ดธรรมดา) · แท็บสลับหน้า (ใช้ ScrollTabs) · กระโดดไปหัวข้อในหน้ายาว (ใช้ SectionJumpNav)
 * ใช้ที่: components/vector-editor/editor-dock.tsx (หน้าเวกเตอร์ frame="aside") · app/inventory/layout (จัดผังคลัง 3D frame="plain")
 * คู่มือ: docs/side-dock.md
 */
import { useRef, useState, type ReactNode } from "react";
import { SplitHandle, type SplitWidth } from "@/components/split-handle";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { useT } from "@/components/i18n";

export type SideDockDef<Id extends string = string> = {
  id: Id; title: string; icon: string; key?: string;
  /** false = ยังใช้ไม่ได้ (ไม่โชว์ในแถบ) · ไม่ใส่ = ใช้ได้ */
  enabled?: boolean;
  defaultShown: boolean; defaultOpen: boolean;
};
export type SideDockLayout<Id extends string = string> = { order: Id[]; shown: Record<Id, boolean>; open: Record<Id, boolean>; icons: boolean };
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
  return { order: [...new Set(order)], shown: pick(r.shown, def.shown), open: pick(r.open, def.open), icons: r.icons === true };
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
  /** aside = แถบขวาเต็มสูง ความกว้างคงที่ (หน้าเวกเตอร์) · plain = การ์ดเรียงในคอลัมน์ของหน้า + ชิปมือถือ */
  frame?: "aside" | "plain";
  /** aside: ลากขอบซ้ายปรับความกว้าง (หน้าเป็นคนถือ useSplitWidth) */
  split?: SplitWidth;
  presets?: SideDockPreset<Id>[];
  /** ค่าเริ่มของปุ่ม "คืนค่าแผงเริ่มต้น" (ไม่ใส่ = ตาม defs) */
  defaultLayout?: SideDockLayout<Id>;
  /** ข้อความตอนซ่อนทุกแผง (ไม่ใส่ = ค่ากลาง) */
  emptyText?: string;
};
export const SIDE_DOCK_W = { def: 280, min: 240, max: 480 } as const;

export function SideDock<Id extends string>({ defs, layout, setLayout, panels, frame = "aside", split, presets = [], defaultLayout, emptyText }: Props<Id>) {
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
export function SideDockMenu<Id extends string>({ defs, layout, setLayout, close, presets = [], defaultLayout }: {
  defs: SideDockDef<Id>[]; layout: SideDockLayout<Id>; setLayout: (l: SideDockLayout<Id>) => void; close: () => void; presets?: SideDockPreset<Id>[]; defaultLayout?: SideDockLayout<Id>;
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
      <div className="my-1 border-t border-[#EEEDE9]" />
      <button type="button" onClick={() => { setLayout({ ...def, order: [...def.order] }); close(); }} className="flex h-8 w-full items-center gap-2 px-3 text-left text-[#4A4A46] hover:bg-[#F6F6F4]">
        <span className="w-4" /><Icon name="refresh" /> {t("คืนค่าแผงเริ่มต้น", "Reset panels")}
      </button>
    </div>
  );
}
