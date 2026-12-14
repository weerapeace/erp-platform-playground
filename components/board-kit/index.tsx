"use client";
/**
 * 🧰 ชุดกระดานแก้งาน (ของกลาง) — เจ้าของขอ 2026-11-26 (กล่องเครื่องมือแบบ A + ปุ่มลัด + เต็มจอ)
 *   ⚠️ 2026-11-28 เจ้าของสั่ง "เอาระบบล็อกกระดานออกทั้งระบบ" → ไม่มีปุ่มกุญแจ/ฟองเตือน/คีย์ L แล้ว แก้งานได้ทันที
 *   ลูกกลิ้งบนกระดาน = เลื่อนหน้าเว็บ (หรือเลื่อนภาพในกรอบที่ซูมอยู่) · Ctrl/⌘ + ลูกกลิ้ง = ซูม — lib/board-kit wheelAction
 *   BoardToolbox     = กล่องเครื่องมือลอยข้างซ้าย (แบบ A): ไอคอน + ชื่อ + ปุ่มลัด · ลากย้ายได้ · พับเหลือไอคอนได้ · จำตำแหน่งต่อคน
 *                      มือถือ = แถบล่างของกระดาน
 *   BoardShortcuts   = ป๊อปปุ่มลัดทั้งหมด (กด ?)
 *   ปุ่มขยายเต็มจอ = BoardFullscreenButton คู่ของกลางเดิม FullscreenStage (useFullscreenStage(..., { phoneAlways: false }))
 * ใช้:
 *   <div className="relative">            ← กรอบกระดาน
 *     <MyCanvas />
 *     <BoardToolbox prefKey="embroidery_toolbox" groups={[{ key: "edit", label: "แก้งาน", tools: [...] }]} />
 *   </div>
 * doc: docs/board-kit.md
 */
import { tr } from "@/lib/lang";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useUserPref } from "@/lib/use-user-pref";
import { clampToolboxPos, DEFAULT_TOOLBOX_POS, hotkeyCode, isTypingTarget, parseToolboxPos, type ToolboxPos } from "@/lib/board-kit";

export type BoardTool = {
  key: string;
  /** ไอคอน "i:<ชื่อ>" (ทะเบียน lib/erp-icons) */
  icon: string;
  label: string;
  /** ปุ่มลัดตัวอักษรเดียว (เช่น "V") — ชุดกลางผูกให้เอง (แป้นไทยก็ได้) */
  hotkey?: string;
  /** ปุ่มลัดที่หน้าผูกเอง แค่โชว์ (เช่น "Ctrl+Z") */
  hint?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
};
export type BoardToolGroup = { key: string; label?: string; tools: BoardTool[] };

function useIsPhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const apply = () => setPhone(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);
  return phone;
}

/**
 * กล่องเครื่องมือลอย (แบบ A) — วางเป็นลูกของกรอบกระดานที่เป็น relative
 *   PC: ลอยมุมซ้ายบน · ลากที่หัวกล่องเพื่อย้าย · ปุ่ม "ย่อ" = เหลือไอคอน · จำตำแหน่ง/ย่อต่อคน (prefKey)
 *   มือถือ: แถบล่างของกระดาน (ไอคอน + ชื่อสั้น) · ปุ่ม ? = ปุ่มลัดทั้งหมด
 */
export function BoardToolbox({ prefKey, groups, extraShortcuts = [], hotkeys = true, layout = "float", phone: phoneMode = "overlay", defaultFold = false }: {
  prefKey: string;
  groups: BoardToolGroup[];
  /** ปุ่มลัดเพิ่มในป๊อป ? (เช่น { keys: "Ctrl+S", label: "บันทึก" }) */
  extraShortcuts?: { keys: string; label: string }[];
  hotkeys?: boolean;
  /** float = กล่องลอยลากได้ (ค่าเดิม) · rail = แถบไอคอนผอมชิดซ้ายของกระดาน ชื่อ+ปุ่มลัดขึ้นตอนชี้ (ไม่บังลาย)
   *  · bar = แถบแนวนอนวางตามปกติ (ไม่ลอย) — ใช้วางใต้กระดานบนมือถือ (ชุด R หน้าแก้ลายปัก 2026-12-05) */
  layout?: "float" | "rail" | "bar";
  /** มือถือ: overlay = แถบทับขอบล่างกระดาน (ค่าเดิม) · hide = ไม่แสดงในกระดาน (หน้าวางแถบ layout="bar" ไว้ใต้กระดานเอง) */
  phone?: "overlay" | "hide";
  /** float: เริ่มแบบย่อเหลือไอคอน (ผู้ใช้ที่เคยกางเองยังจำค่าเดิม) */
  defaultFold?: boolean;
}) {
  const phone = useIsPhone();
  const [pos, setPos] = useUserPref<ToolboxPos>(prefKey, defaultFold ? { ...DEFAULT_TOOLBOX_POS, fold: true } : DEFAULT_TOOLBOX_POS, parseToolboxPos);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 160, h: 200 });

  // วัดขนาดกระดาน (พ่อ) + กล่อง → กันหลุดนอกกระดานตอนจอเปลี่ยน
  useEffect(() => {
    const el = boxRef.current, parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => { setArea({ w: parent.clientWidth, h: parent.clientHeight }); setBoxSize({ w: el.offsetWidth, h: el.offsetHeight }); });
    ro.observe(parent); ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);

  const run = useCallback((t: BoardTool) => {
    if (t.disabled) return;
    t.onClick();
  }, []);

  // ปุ่มลัดตัวอักษร + ? = ป๊อปปุ่มลัด
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  useEffect(() => {
    if (!hotkeys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if (e.key === "?" || (e.shiftKey && e.code === "Slash")) { e.preventDefault(); setHelpOpen((o) => !o); return; }
      if (e.shiftKey) return;
      for (const g of groupsRef.current) for (const t of g.tools) {
        if (t.hotkey && hotkeyCode(t.hotkey) === e.code) { e.preventDefault(); run(t); return; }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hotkeys, run]);

  // ลากย้าย (ที่หัวกล่อง)
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const onGripDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    start.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
  };
  const onGripMove = (e: ReactPointerEvent) => {
    const s = start.current; if (!s) return;
    const next = { x: s.x + e.clientX - s.px, y: s.y + e.clientY - s.py };
    setDrag(area ? clampToolboxPos(next, boxSize, area) : next);
  };
  const onGripUp = () => {
    if (start.current && drag) setPos({ ...pos, ...drag });
    start.current = null;
    setDrag(null);
  };

  const help = (
    <BoardShortcuts open={helpOpen} onClose={() => setHelpOpen(false)} groups={groups} extra={extraShortcuts} />
  );

  if (phone && phoneMode === "hide" && layout !== "bar") return help;
  if (phone || layout === "bar") {
    const all = groups.flatMap((g, gi) => g.tools.map((t, ti) => ({ t, sep: gi > 0 && ti === 0 })));
    return (
      <>
        <div ref={boxRef} className={`${layout === "bar" ? "relative" : "absolute inset-x-2 bottom-2 z-10 shadow-lg backdrop-blur"} flex items-stretch gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 p-1`} data-board-toolbox>
          {all.map(({ t, sep }) => (
            <div key={t.key} className="flex flex-shrink-0 items-stretch">
              {sep ? <span aria-hidden className="mx-0.5 w-px self-stretch bg-slate-200" /> : null}
              <button type="button" onClick={() => run(t)} disabled={t.disabled} aria-pressed={t.active}
                className={`flex min-w-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] leading-tight disabled:opacity-40 ${t.active ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>
                <Icon value={t.icon} size={18} />
                <span className="max-w-[4.5rem] truncate">{t.label}</span>
              </button>
            </div>
          ))}
        </div>
        {help}
      </>
    );
  }

  if (layout === "rail") {
    return (
      <>
        <div ref={boxRef} data-board-toolbox
          className="absolute left-2 top-2 z-10 flex max-h-[calc(100%-1rem)] flex-col items-center gap-0.5 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur">
          {groups.map((g, gi) => (
            <div key={g.key} className="flex flex-col items-center gap-0.5">
              {gi > 0 ? <div className="my-0.5 h-px w-6 bg-slate-200" /> : null}
              {g.tools.map((t) => {
                const keys = t.hotkey ?? t.hint;
                return (
                  <button key={t.key} type="button" onClick={() => run(t)} disabled={t.disabled} aria-pressed={t.active} aria-label={t.label}
                    className={`group relative flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 ${t.active ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" : "text-slate-600 hover:bg-slate-100"}`}>
                    <Icon value={t.icon} size={17} />
                    <RailTip label={t.label} keys={keys} />
                  </button>
                );
              })}
            </div>
          ))}
          <div className="my-0.5 h-px w-6 bg-slate-200" />
          <button type="button" onClick={() => setHelpOpen(true)} aria-label="ปุ่มลัดทั้งหมด"
            className="group relative flex h-7 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100">
            <Icon value="i:keyboard" size={15} />
            <RailTip label="ปุ่มลัดทั้งหมด" keys="?" />
          </button>
        </div>
        {help}
      </>
    );
  }

  const cur = drag ?? (area ? clampToolboxPos(pos, boxSize, area) : pos);
  const fold = pos.fold;
  return (
    <>
      <div ref={boxRef} data-board-toolbox
        className="absolute z-10 flex flex-col rounded-xl border border-slate-200 bg-white/95 p-1 text-sm shadow-lg backdrop-blur"
        style={{ left: cur.x, top: cur.y }}>
        <div onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
          className={`flex cursor-grab touch-none select-none items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] text-slate-400 hover:bg-slate-50 active:cursor-grabbing ${fold ? "justify-center" : ""}`}
          title="ลากเพื่อย้ายกล่องเครื่องมือ">
          <Icon value="i:grip-vertical" />{fold ? null : <span>เครื่องมือ</span>}
        </div>
        {groups.map((g, gi) => (
          <div key={g.key} className="flex flex-col">
            {gi > 0 ? <div className="mx-1 my-1 h-px bg-slate-100" /> : null}
            {!fold && g.label ? <div className="px-2 pb-0.5 pt-0.5 text-[10px] text-slate-400">{g.label}</div> : null}
            {g.tools.map((t) => {
              const keys = t.hotkey ?? t.hint;
              return (
                <button key={t.key} type="button" onClick={() => run(t)} disabled={t.disabled} aria-pressed={t.active}
                  title={`${t.label}${keys ? ` (${keys})` : ""}`}
                  className={`flex h-8 items-center gap-2 rounded-lg px-2 text-left disabled:opacity-40 ${fold ? "justify-center" : ""} ${t.active ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}>
                  <Icon value={t.icon} size={17} />
                  {fold ? null : <span className="flex-1 whitespace-nowrap">{t.label}</span>}
                  {!fold && keys ? <kbd className="rounded border border-slate-200 px-1 font-sans text-[10px] text-slate-400">{keys}</kbd> : null}
                </button>
              );
            })}
          </div>
        ))}
        <div className="mx-1 my-1 h-px bg-slate-100" />
        <div className={`flex ${fold ? "flex-col" : "items-center"} gap-0.5`}>
          <button type="button" onClick={() => setHelpOpen(true)} title="ปุ่มลัดทั้งหมด (?)"
            className="flex h-7 flex-1 items-center justify-center gap-1 rounded-lg px-2 text-[11px] text-slate-500 hover:bg-slate-50">
            <Icon value="i:keyboard" />{fold ? null : <span>ปุ่มลัด ?</span>}
          </button>
          <button type="button" onClick={() => setPos({ ...pos, fold: !fold })} title={fold ? "กางกล่อง (โชว์ชื่อ)" : "ย่อกล่อง (เหลือไอคอน)"}
            className="flex h-7 items-center justify-center rounded-lg px-2 text-slate-500 hover:bg-slate-50">
            <Icon value={fold ? "i:chevron-down" : "i:chevron-up"} />
          </button>
        </div>
      </div>
      {help}
    </>
  );
}

/** ป้ายชื่อเครื่องมือข้างแถบ rail (ขึ้นตอนชี้ — ปุ่มแม่ต้องมี class group relative) */
function RailTip({ label, keys }: { label: string; keys?: string }) {
  return (
    <span className="pointer-events-none absolute left-full top-1/2 z-20 ml-2 hidden -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-normal text-white shadow group-hover:flex group-focus-visible:flex">
      {label}{keys ? <kbd className="rounded bg-white/15 px-1 font-sans text-[10px]">{keys}</kbd> : null}
    </span>
  );
}

/** ป๊อปปุ่มลัดทั้งหมด (กด ?) */
export function BoardShortcuts({ open, onClose, groups, zoom = true, fullscreen = true, extra = [], title }: {
  open: boolean; onClose: () => void; groups: BoardToolGroup[]; zoom?: boolean; fullscreen?: boolean; extra?: { keys: string; label: string }[];
  /** หัวป๊อป (ไม่ใส่ = "ปุ่มลัดของกระดาน") */
  title?: string;
}) {
  const rows: { keys: string; label: string }[] = [];
  for (const g of groups) for (const t of g.tools) { const k = t.hotkey ?? t.hint; if (k) rows.push({ keys: k, label: t.label }); }
  const view: { keys: string; label: string }[] = [
    ...(zoom ? [{ keys: tr("Ctrl + ลูกกลิ้ง", "Ctrl + wheel"), label: tr("ซูม", "Zoom") }, { keys: tr("ลูกกลิ้ง", "Wheel"), label: tr("เลื่อนหน้าเว็บ (ซูมอยู่ = เลื่อนภาพ)", "Scroll the page (zoomed in = pan)") }] : []),
    ...(fullscreen ? [{ keys: "F", label: tr("ขยายกระดานเต็มจอ", "Full screen") }, { keys: "Esc", label: tr("ออกจากเต็มจอ", "Leave full screen") }] : []),
    ...(extra.some((r) => r.keys === "?") ? [] : [{ keys: "?", label: tr("เปิด/ปิดหน้านี้", "Open / close this page") }]),
  ];
  const Row = ({ r }: { r: { keys: string; label: string } }) => (
    <li className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-slate-700">{r.label}</span>
      <kbd className="whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-xs text-slate-600">{r.keys}</kbd>
    </li>
  );
  return (
    <ERPModal open={open} onClose={onClose} title={title ?? tr("ปุ่มลัดของกระดาน", "Board shortcuts")} size="sm">
      <div className="space-y-3">
        {rows.length + extra.length > 0 ? (
          <section>
            <div className="mb-1 text-xs font-medium text-slate-500">{tr("เครื่องมือ", "Tools")}</div>
            <ul className="divide-y divide-slate-100">{[...rows, ...extra].map((r) => <Row key={r.keys + r.label} r={r} />)}</ul>
          </section>
        ) : null}
        <section>
          <div className="mb-1 text-xs font-medium text-slate-500">{tr("มุมมอง", "View")}</div>
          <ul className="divide-y divide-slate-100">{view.map((r) => <Row key={r.keys + r.label} r={r} />)}</ul>
        </section>
      </div>
    </ERPModal>
  );
}

/** ปุ่มขยายเต็มจอขนาดเท่าปุ่มซูม (ใช้คู่ useFullscreenStage) */
export function BoardFullscreenButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={on} title={on ? "ออกจากเต็มจอ (Esc)" : "ขยายกระดานเต็มจอ (F)"} aria-label={on ? "ออกจากเต็มจอ" : "ขยายเต็มจอ"}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-sm shadow-sm ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
      <Icon value={on ? "i:minimize" : "i:maximize"} />
    </button>
  );
}
