"use client";
/**
 * 🧰 ชุดกระดานแก้งาน (ของกลาง) — เจ้าของขอ 2026-11-26 (กล่องเครื่องมือแบบ A + ปุ่มลัด + เต็มจอ)
 *   ⚠️ 2026-11-28 เจ้าของสั่ง "เอาระบบล็อกกระดานออกทั้งระบบ" → ไม่มีปุ่มกุญแจ/ฟองเตือน/คีย์ L แล้ว แก้งานได้ทันที
 *   ลูกกลิ้งบนกระดาน = เลื่อนหน้าเว็บ (หรือเลื่อนภาพในกรอบที่ซูมอยู่) · Ctrl/⌘ + ลูกกลิ้ง = ซูม — lib/board-kit wheelAction
 *   BoardToolbox     = แถบเครื่องมือแบบ Photoshop (2026-12-14): ไอคอนแถวเดียว · กลุ่มย่อย (stack) · ลากออกเป็นแผงลอย · ปุ่ม … ซ่อน/เรียง · จำต่อคน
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
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useUserPref } from "@/lib/use-user-pref";
import { clampToolboxPos, DEFAULT_TOOLBOX_POS, EMPTY_TOOLBOX_CFG, hotkeyCode, isTypingTarget, moveToolSlot, parseToolboxCfg, parseToolboxPos, toolboxSlots, toolSlotId, type ToolboxCfg, type ToolboxPos } from "@/lib/board-kit";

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
  /** ใช้ที่นี่/ตอนนี้ไม่ได้เพราะอะไร — ปุ่มเป็นสีเทาแต่อยู่ที่เดิม กดแล้วบอกเหตุผล (ปุ่มลัดไม่ทำงาน ปล่อยให้หน้าใช้ต่อได้) */
  why?: string;
  /** กลุ่มย่อย: เครื่องมือ stack เดียวกัน = ปุ่มเดียวบนแถบ (กดสามเหลี่ยม/คลิกขวา = เลือกตัวอื่น) เช่น พอดีจอ+ซูมเข้า+ซูมออก */
  stack?: string;
  /** ป๊อปตัวเลือกของเครื่องมือนี้ (เช่น แบบผนัง) — คลิกปุ่มแล้วเด้งใต้ปุ่ม · close = ปิดป๊อป (เพิ่ม 2026-12-18 ผังโกดัง) */
  panel?: ReactNode | ((close: () => void) => ReactNode);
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
 * กล่องเครื่องมือลอย — แบบ Photoshop (เจ้าของเลือก 2026-12-14 ข้อ 1-4 · ใช้ทุกกระดาน)
 *   PC: แถบไอคอนแถวเดียว · เครื่องมือ stack เดียวกัน = ปุ่มเดียว (สามเหลี่ยมมุมขวาล่าง)
 *       คลิก = ใช้เครื่องมือที่โชว์อยู่ · คลิกสามเหลี่ยม / คลิกขวา / กดค้าง = เลือกตัวอื่นในกลุ่ม (จำตัวที่ใช้ล่าสุด)
 *       ลากปุ่มออกนอกแถบ = แผงลอย (ลากย้ายได้ · กด × = เก็บกลับ) · ปุ่ม … = ซ่อน/โชว์/เรียง/คืนค่าเดิม (จำต่อคน `<prefKey>_cfg`)
 *       ยาวเกินกระดาน = เลื่อนในแถบ (ไม่ล้นจอ) · layout="float" ลากหัวแถบย้ายได้ · layout="rail" ชิดซ้ายบนคงที่
 *   มือถือ: แถบล่างของกระดาน (ไอคอน + ชื่อสั้น) · ปุ่มกลุ่ม = แตะแล้วเลือกตัวในกลุ่ม · ปุ่ม ? = ปุ่มลัดทั้งหมด
 *   เครื่องมือที่ซ่อนยังใช้ปุ่มลัดได้
 */
export function BoardToolbox({ prefKey, groups, extraShortcuts = [], hotkeys = true, layout = "float", phone: phoneMode = "overlay", wrap = false, size = "md", dir = "col", center = false }: {
  prefKey: string;
  groups: BoardToolGroup[];
  /** ปุ่มลัดเพิ่มในป๊อป ? (เช่น { keys: "Ctrl+S", label: "บันทึก" }) */
  extraShortcuts?: { keys: string; label: string }[];
  hotkeys?: boolean;
  /** float = แถบลอยลากได้ (ค่าเดิม) · rail = แถบชิดซ้ายบนคงที่ · bar = แถบแนวนอนวางตามปกติ (ไม่ลอย) — ใช้วางใต้กระดานบนมือถือ */
  layout?: "float" | "rail" | "bar";
  /** มือถือ: overlay = แถบทับขอบล่างกระดาน (ค่าเดิม) · hide = ไม่แสดงในกระดาน (หน้าวางแถบ layout="bar" ไว้ใต้กระดานเอง) */
  phone?: "overlay" | "hide";
  /** (เลิกใช้ 2026-12-14 — แถบเป็นไอคอนแถวเดียวเสมอ) คงไว้ให้หน้าเดิมส่งมาได้ */
  defaultFold?: boolean;
  /** แถบตั้ง (float/rail): ยาวเกินกระดาน = กางเป็นคอลัมน์ที่ 2, 3 ตามที่จำเป็น แทนการเลื่อนในแถบ (แคนวาส Workflow 2026-12-15) */
  wrap?: boolean;
  /** float: row = แถบนอนแนวยาว (เมนูกลุ่ม/ป้ายชื่อเปิดลงล่าง) · col = แถบตั้ง (ค่าเดิม) · เพิ่ม 2026-12-17 คลัง 3D */
  dir?: "col" | "row";
  /** float: ยังไม่เคยลากย้าย = วางกลางบนของกระดาน (ค่าเดิม = มุมซ้ายบน) */
  center?: boolean;
  /** lg = ปุ่ม/ไอคอนใหญ่ขึ้น (แถบตั้ง PC · แคนวาส Workflow 2026-12-16) · md = ขนาดเดิม */
  size?: "md" | "lg";
}) {
  const phone = useIsPhone();
  const big = size === "lg";
  const [pos, setPos] = useUserPref<ToolboxPos>(prefKey, center ? { ...DEFAULT_TOOLBOX_POS, x: -1 } : DEFAULT_TOOLBOX_POS, parseToolboxPos);
  const row = dir === "row" && layout === "float";
  const [cfg, setCfg] = useUserPref<ToolboxCfg>(`${prefKey}_cfg`, EMPTY_TOOLBOX_CFG, parseToolboxCfg);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [last, setLast] = useState<Record<string, string>>({});
  const [fly, setFly] = useState<{ id: string; x: number; y: number; up?: boolean; panel?: boolean } | null>(null);
  const [tip, setTip] = useState<{ label: string; keys?: string; x: number; y: number } | null>(null);
  const [tear, setTear] = useState<{ id: string; x: number; y: number } | null>(null);
  const [tornDrag, setTornDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const flyRef = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 44, h: 200 });

  // วัดขนาดกระดาน (พ่อ) + แถบ → กันหลุดนอกกระดานตอนจอเปลี่ยน
  useEffect(() => {
    const el = boxRef.current, parent = el?.parentElement;
    if (!el || !parent) return;
    const ro = new ResizeObserver(() => { setArea({ w: parent.clientWidth, h: parent.clientHeight }); setBoxSize({ w: el.offsetWidth, h: el.offsetHeight }); });
    ro.observe(parent); ro.observe(el);
    return () => ro.disconnect();
  }, [phone]);

  const toast = useToast();
  const run = useCallback((t: BoardTool, slot?: string) => {
    if (t.why) { toast.info(`${t.label} — ${t.why}`); return; }
    if (t.disabled) return;
    if (slot) setLast((m) => (m[slot] === t.key ? m : { ...m, [slot]: t.key }));
    t.onClick();
  }, [toast]);

  // ปุ่มลัดตัวอักษร + ? = ป๊อปปุ่มลัด (ใช้ได้ทุกเครื่องมือ รวมที่ซ่อนไว้)
  const groupsRef = useRef(groups);
  groupsRef.current = groups;
  useEffect(() => {
    if (!hotkeys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setFly(null); return; }
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if (e.key === "?" || (e.shiftKey && e.code === "Slash")) { e.preventDefault(); setHelpOpen((o) => !o); return; }
      if (e.shiftKey) return;
      for (const g of groupsRef.current) for (const t of g.tools) {
        if (t.hotkey && !t.why && hotkeyCode(t.hotkey) === e.code) { e.preventDefault(); run(t, toolSlotId(t)); return; }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hotkeys, run]);

  // กดนอกเมนูกลุ่ม = ปิด
  useEffect(() => {
    if (!fly) return;
    const onDown = (e: PointerEvent) => { if (!flyRef.current?.contains(e.target as Node)) setFly(null); };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [fly]);

  const slotGroups = toolboxSlots(groups, cfg);
  const tornIds = new Set(phone ? [] : cfg.torn.map((t) => t.id));
  const slotById = new Map(slotGroups.flatMap((g) => g.slots.map((s) => [s.id, s] as const)));
  const lead = (s: { id: string; tools: BoardTool[] }) => s.tools.find((t) => t.active) ?? s.tools.find((t) => t.key === last[s.id]) ?? s.tools[0];

  /** พิกัดในกรอบกระดาน (พ่อของแถบ) จากจุดบนจอ */
  const local = (cx: number, cy: number) => {
    const r = boxRef.current?.parentElement?.getBoundingClientRect();
    return r ? { x: cx - r.left, y: cy - r.top } : { x: cx, y: cy };
  };
  const openFly = (id: string, el: HTMLElement, up = false, panel = false) => {
    const r = el.getBoundingClientRect(), p = row && !up ? local(r.left, r.bottom + 6) : local(up ? r.left : r.right + 6, up ? r.top - 6 : r.top);
    setTip(null);
    setFly((f) => (f?.id === id && !!f.panel === panel ? null : { id, ...p, up, panel }));
  };
  const showTip = (t: BoardTool, el: HTMLElement, stacked: boolean) => {
    const r = el.getBoundingClientRect(), p = row ? local(r.left, r.bottom + 14) : local(r.right + 8, r.top + r.height / 2);
    setTip({ label: t.why && !stacked ? `${t.label} · ${t.why}` : stacked ? `${t.label} · ${tr("คลิกขวา = ตัวอื่นในกลุ่ม", "right-click = more in group")}` : t.label, keys: t.hotkey ?? t.hint, ...p });
  };

  // ลากย้ายแถบ (ที่หัวแถบ)
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const onGripDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const b = boxRef.current, par = b?.parentElement;
    start.current = { px: e.clientX, py: e.clientY, x: b && par ? b.getBoundingClientRect().left - par.getBoundingClientRect().left : pos.x, y: pos.y };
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

  // ปุ่มช่อง: กดค้าง = เมนูกลุ่ม · ลากออกนอกแถบ = แผงลอย
  const suppress = useRef(false);
  const press = useRef<{ id: string; px: number; py: number; timer: ReturnType<typeof setTimeout> | null; moved: boolean; long: boolean } | null>(null);
  const slotDown = (e: ReactPointerEvent<HTMLButtonElement>, id: string, stacked: boolean) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const timer = stacked ? setTimeout(() => { if (press.current && !press.current.moved) { press.current.long = true; openFly(id, el); } }, 450) : null;
    press.current = { id, px: e.clientX, py: e.clientY, timer, moved: false, long: false };
    if (!phone) el.setPointerCapture(e.pointerId);
  };
  const slotMove = (e: ReactPointerEvent) => {
    const p = press.current; if (!p || phone) return;
    if (!p.moved && Math.hypot(e.clientX - p.px, e.clientY - p.py) < 10) return;
    if (!p.moved) { p.moved = true; if (p.timer) clearTimeout(p.timer); setTip(null); setFly(null); }
    setTear({ id: p.id, ...local(e.clientX, e.clientY) });
  };
  const slotUp = (e: ReactPointerEvent) => {
    const p = press.current; press.current = null;
    if (p?.timer) clearTimeout(p.timer);
    if (p && (p.moved || p.long)) suppress.current = true;
    if (!p?.moved) return;
    setTear(null);
    const r = boxRef.current?.getBoundingClientRect();
    const inside = r && e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top && e.clientY <= r.bottom;
    if (inside) return;
    const q = local(e.clientX, e.clientY);
    setCfg({ ...cfg, torn: [...cfg.torn.filter((t) => t.id !== p.id), { id: p.id, x: Math.round(Math.max(0, q.x - 20)), y: Math.round(Math.max(0, q.y - 12)) }] });
  };
  const slotClick = (s: { id: string; tools: BoardTool[] }) => {
    if (suppress.current) { suppress.current = false; return; }
    if (phone && s.tools.length > 1) return false;   // มือถือ: ปุ่มกลุ่มเปิดเมนู (onClick ของปุ่มจัดการเอง)
    run(lead(s), s.id);
    return true;
  };
  const dock = (id: string) => setCfg({ ...cfg, torn: cfg.torn.filter((t) => t.id !== id) });

  // ลากแผงลอย
  const tornStart = useRef<{ id: string; px: number; py: number; x: number; y: number } | null>(null);
  const tornDown = (e: ReactPointerEvent, t: { id: string; x: number; y: number }) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    tornStart.current = { id: t.id, px: e.clientX, py: e.clientY, x: t.x, y: t.y };
  };
  const tornMove = (e: ReactPointerEvent) => {
    const s = tornStart.current; if (!s) return;
    setTornDrag({ id: s.id, x: Math.max(0, s.x + e.clientX - s.px), y: Math.max(0, s.y + e.clientY - s.py) });
  };
  const tornUp = () => {
    const s = tornStart.current; tornStart.current = null;
    if (s && tornDrag) setCfg({ ...cfg, torn: cfg.torn.map((t) => (t.id === s.id ? { ...t, x: Math.round(tornDrag.x), y: Math.round(tornDrag.y) } : t)) });
    setTornDrag(null);
  };

  const help = (<>
    <BoardShortcuts open={helpOpen} onClose={() => setHelpOpen(false)} groups={groups} extra={extraShortcuts} />
    <ToolboxEditor open={editOpen} onClose={() => setEditOpen(false)} groups={groups} cfg={cfg} setCfg={setCfg} />
  </>);

  // แผงล้นขอบขวาของกรอบ (มือถือ/ปุ่มท้ายแถบ) → เลื่อนเข้ามาให้เห็นครบ
  useLayoutEffect(() => {
    const el = flyRef.current; if (!fly || !el) return;
    el.style.marginLeft = "";
    const par = boxRef.current?.parentElement?.clientWidth ?? 0, over = Math.max(4, fly.x) + el.offsetWidth + 6 - par;
    if (par && over > 0) el.style.marginLeft = `-${Math.min(over, Math.max(0, fly.x - 4))}px`;
  }, [fly]);
  const flyTool = fly?.panel ? slotById.get(fly.id)?.tools.find((t) => t.panel && t.active) ?? slotById.get(fly.id)?.tools.find((t) => t.panel) : undefined;
  const flyPanel = fly && flyTool ? (
    <div ref={flyRef} role="dialog" aria-label={flyTool.label} data-board-toolbox
      className="absolute z-30 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 text-sm shadow-lg"
      style={fly.up ? { left: Math.max(4, fly.x), bottom: (area?.h ?? 0) - fly.y, maxHeight: Math.max(200, fly.y - 4) } : { left: fly.x, top: fly.y, maxHeight: area ? Math.max(200, area.h - fly.y - 4) : undefined }}
      onPointerDown={(e) => e.stopPropagation()}>
      {typeof flyTool.panel === "function" ? flyTool.panel(() => setFly(null)) : flyTool.panel}
    </div>
  ) : null;
  const flyMenu = fly?.panel ? flyPanel : fly && slotById.get(fly.id) ? (
    <div ref={flyRef} role="menu" data-board-toolbox
      className="absolute z-30 min-w-[11rem] rounded-xl border border-slate-200 bg-white p-1 text-sm shadow-lg"
      style={fly.up ? { left: Math.max(4, fly.x), bottom: (area?.h ?? 0) - fly.y } : { left: fly.x, top: fly.y }}
      onPointerDown={(e) => e.stopPropagation()}>
      {slotById.get(fly.id)!.tools.map((t) => {
        const keys = t.hotkey ?? t.hint;
        return (
          <button key={t.key} type="button" role="menuitem" disabled={t.disabled && !t.why} aria-disabled={!!t.why || undefined} onClick={() => { run(t, fly.id); setFly(null); }}
            className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left disabled:opacity-40 ${t.why ? "opacity-40" : ""} ${t.active ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-700 hover:bg-slate-50"}`}>
            <Icon value={t.icon} size={16} />
            <span className="flex-1 whitespace-nowrap">{t.label}</span>
            {keys ? <kbd className="rounded border border-slate-200 px-1 font-sans text-[10px] text-slate-400">{keys}</kbd> : null}
          </button>
        );
      })}
    </div>
  ) : null;

  if (phone && phoneMode === "hide" && layout !== "bar") return help;
  if (phone || layout === "bar") {
    return (
      <>
        <div ref={boxRef} className={`${layout === "bar" ? "relative" : "absolute inset-x-2 bottom-2 z-10 shadow-lg backdrop-blur"} flex items-stretch gap-0.5 overflow-x-auto rounded-xl border border-slate-200 bg-white/95 p-1`} data-board-toolbox>
          {slotGroups.map((g, gi) => g.slots.map((s, si) => {
            const t = lead(s), stacked = s.tools.length > 1;
            return (
              <div key={s.id} className="flex flex-shrink-0 items-stretch">
                {gi > 0 && si === 0 ? <span aria-hidden className="mx-0.5 w-px self-stretch bg-slate-200" /> : null}
                <button type="button" disabled={!stacked && t.disabled && !t.why} aria-disabled={(!stacked && !!t.why) || undefined} aria-pressed={t.active} aria-haspopup={stacked ? "menu" : undefined}
                  onClick={(e) => { if (stacked) { openFly(s.id, e.currentTarget, true); return; } run(t, s.id); if (t.panel && !t.why) openFly(s.id, e.currentTarget, true, true); }}
                  className={`relative flex min-w-[3.25rem] flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 py-1 text-[10px] leading-tight disabled:opacity-40 ${t.why && !stacked ? "opacity-40" : ""} ${t.active ? "bg-indigo-50 text-indigo-700" : "text-slate-600"}`}>
                  <Icon value={t.icon} size={big ? 22 : 18} />
                  <span className="max-w-[4.5rem] truncate">{t.label}</span>
                  {stacked ? <StackMark /> : null}
                </button>
              </div>
            );
          }))}
          <span aria-hidden className="mx-0.5 w-px self-stretch bg-slate-200" />
          <button type="button" onClick={() => setEditOpen(true)} className="flex min-w-[2.5rem] flex-shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1 text-[10px] text-slate-500">
            <Icon value="i:dots-vertical" size={18} /><span>{tr("จัดแถบ", "Edit")}</span>
          </button>
        </div>
        {flyMenu}
        {help}
      </>
    );
  }

  const float = layout === "float";
  const placed = pos.x < 0 && area ? { ...pos, x: Math.round((area.w - boxSize.w) / 2) } : pos;   // center: ยังไม่เคยย้าย = กลางบน
  const cur = float ? drag ?? (area ? clampToolboxPos(placed, boxSize, area) : placed) : { x: 8, y: 8 };
  const maxH = row ? undefined : area ? Math.max(120, area.h - cur.y - 8) : undefined;
  // wrap: จำนวนปุ่มต่อคอลัมน์ ตามความสูงที่เหลือ (หัวลาก + ปุ่มแก้แถบ ~60px · ปุ่มละ 34px)
  const wrapRows = wrap && maxH && !row ? Math.max(3, Math.floor((maxH - 64) / (big ? 42 : 34))) : 0;
  const railBtn = (s: { id: string; tools: BoardTool[] }) => {
    const t = lead(s), stacked = s.tools.length > 1;
    return (
      <button key={s.id} type="button" disabled={!stacked && t.disabled && !t.why} aria-disabled={(!stacked && !!t.why) || undefined} aria-pressed={t.active} aria-label={t.label} aria-haspopup={stacked ? "menu" : undefined}
        onPointerDown={(e) => slotDown(e, s.id, stacked)} onPointerMove={slotMove} onPointerUp={slotUp} onPointerCancel={() => { press.current = null; setTear(null); }}
        onClick={(e) => { const el = e.currentTarget; if (slotClick(s) && t.panel && !t.why) openFly(s.id, el, false, true); }}
        onContextMenu={(e) => { if (stacked) { e.preventDefault(); openFly(s.id, e.currentTarget); } }}
        onPointerEnter={(e) => { if (!fly) showTip(t, e.currentTarget, stacked); }} onPointerLeave={() => setTip(null)}
        className={`relative flex ${big ? "h-10 w-10" : "h-8 w-8"} flex-shrink-0 touch-none items-center justify-center rounded-lg disabled:opacity-40 ${t.why && !stacked ? "opacity-40" : ""} ${t.active ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" : "text-slate-600 hover:bg-slate-100"} ${tear?.id === s.id ? "opacity-40" : ""}`}>
        <Icon value={t.icon} size={big ? 22 : 17} />
        {stacked ? (
          <span role="button" aria-label={tr("เครื่องมืออื่นในกลุ่ม", "More tools in this group")}
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); openFly(s.id, (e.currentTarget.parentElement as HTMLElement)); }}
            className="absolute bottom-0 right-0 flex h-3.5 w-3.5 items-end justify-end"><StackMark /></span>
        ) : null}
      </button>
    );
  };
  return (
    <>
      <div ref={boxRef} data-board-toolbox
        className={`absolute z-10 flex ${row ? "h-11 flex-row" : `${wrapRows ? "" : big ? "w-[3.25rem]" : "w-11"} flex-col`} items-center rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur`}
        style={{ left: cur.x, top: cur.y, maxHeight: maxH, maxWidth: row && area ? Math.max(160, area.w - cur.x - 8) : undefined }}
        onPointerDown={(e) => e.stopPropagation()}>
        {float ? (
          <div onPointerDown={onGripDown} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}
            className={`flex ${row ? "h-8 w-4" : "h-4 w-8"} flex-shrink-0 cursor-grab touch-none select-none items-center justify-center rounded text-slate-300 hover:bg-slate-50 hover:text-slate-500 active:cursor-grabbing`}
            title={tr("ลากเพื่อย้ายแถบเครื่องมือ", "Drag to move the toolbar")}>
            <Icon value="i:grip-vertical" size={14} />
          </div>
        ) : null}
        {wrapRows ? (
          <div className="grid grid-flow-col justify-items-center gap-0.5" style={{ gridTemplateRows: `repeat(${Math.min(wrapRows, slotGroups.reduce((n, g) => n + g.slots.filter((s) => !tornIds.has(s.id)).length, 0))}, ${big ? "2.5rem" : "2rem"})` }}>
            {slotGroups.flatMap((g) => g.slots.filter((s) => !tornIds.has(s.id))).map(railBtn)}
          </div>
        ) : (
        <div className={row ? "flex min-w-0 flex-row items-center gap-0.5 overflow-x-auto overflow-y-hidden [scrollbar-width:thin]" : "flex min-h-0 flex-col items-center gap-0.5 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]"}>
          {slotGroups.map((g, gi) => {
            const shown = g.slots.filter((s) => !tornIds.has(s.id));
            if (!shown.length) return null;
            return (
              <div key={g.group} className={`flex ${row ? "flex-row" : "flex-col"} items-center gap-0.5`}>
                {gi > 0 ? <div className={row ? "mx-0.5 h-6 w-px bg-slate-200" : "my-0.5 h-px w-6 bg-slate-200"} /> : null}
                {shown.map(railBtn)}
              </div>
            );
          })}
        </div>
        )}
        <div className={row ? "mx-0.5 h-6 w-px flex-shrink-0 bg-slate-200" : "my-0.5 h-px w-6 flex-shrink-0 bg-slate-200"} />
        <button type="button" onClick={() => setEditOpen(true)} aria-label={tr("แก้แถบเครื่องมือ", "Edit toolbar")}
          onPointerEnter={(e) => setTip({ label: tr("แก้แถบเครื่องมือ (ซ่อน · เรียง · แผงลอย)", "Edit toolbar (hide · order · float)"), ...(row ? local(e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom + 14) : local(e.currentTarget.getBoundingClientRect().right + 8, e.currentTarget.getBoundingClientRect().top + 14)) })}
          onPointerLeave={() => setTip(null)}
          className="flex h-7 w-8 flex-shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100">
          <Icon value="i:dots-vertical" size={15} />
        </button>
        <button type="button" onClick={() => setHelpOpen(true)} aria-label={tr("ปุ่มลัดทั้งหมด", "All shortcuts")}
          onPointerEnter={(e) => setTip({ label: tr("ปุ่มลัดทั้งหมด", "All shortcuts"), keys: "?", ...(row ? local(e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom + 14) : local(e.currentTarget.getBoundingClientRect().right + 8, e.currentTarget.getBoundingClientRect().top + 14)) })}
          onPointerLeave={() => setTip(null)}
          className="flex h-7 w-8 flex-shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100">
          <Icon value="i:keyboard" size={15} />
        </button>
      </div>

      {/* แผงลอย (ช่องที่ลากออกมา) */}
      {cfg.torn.map((tp) => {
        const s = slotById.get(tp.id);
        if (!s) return null;
        const p = tornDrag?.id === tp.id ? tornDrag : tp;
        const x = area ? Math.min(p.x, Math.max(0, area.w - 40)) : p.x, y = area ? Math.min(p.y, Math.max(0, area.h - 40)) : p.y;
        return (
          <div key={tp.id} data-board-toolbox className="absolute z-10 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-md backdrop-blur" style={{ left: x, top: y }}
            onPointerDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 pb-0.5">
              <div onPointerDown={(e) => tornDown(e, tp)} onPointerMove={tornMove} onPointerUp={tornUp} onPointerCancel={tornUp}
                className="flex h-4 flex-1 cursor-grab touch-none items-center justify-center rounded text-slate-300 hover:bg-slate-50 hover:text-slate-500" title={tr("ลากเพื่อย้ายแผง", "Drag to move")}>
                <Icon value="i:grip-vertical" size={14} />
              </div>
              <button type="button" onClick={() => dock(tp.id)} title={tr("เก็บกลับเข้าแถบ", "Put back in the toolbar")} aria-label={tr("เก็บกลับเข้าแถบ", "Put back in the toolbar")}
                className="flex h-4 w-4 items-center justify-center rounded text-slate-400 hover:text-slate-700"><Icon value="i:x" size={11} /></button>
            </div>
            <div className="flex gap-0.5">
              {s.tools.map((t) => (
                <button key={t.key} type="button" disabled={t.disabled && !t.why} aria-disabled={!!t.why || undefined} aria-pressed={t.active} aria-label={t.label} onClick={() => run(t, s.id)}
                  onPointerEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ label: t.label, keys: t.hotkey ?? t.hint, ...local(r.left, r.bottom + 6) }); }}
                  onPointerLeave={() => setTip(null)}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-40 ${t.why ? "opacity-40" : ""} ${t.active ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200" : "text-slate-600 hover:bg-slate-100"}`}>
                  <Icon value={t.icon} size={17} />
                </button>
              ))}
            </div>
          </div>
        );
      })}

      {/* ตัวที่กำลังลากออก */}
      {tear && slotById.get(tear.id) ? (
        <div className="pointer-events-none absolute z-30 flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-300 bg-white text-indigo-700 shadow-lg" style={{ left: tear.x - 16, top: tear.y - 16 }}>
          <Icon value={lead(slotById.get(tear.id)!).icon} size={17} />
        </div>
      ) : null}

      {tip && !fly && !tear ? (
        <span className="pointer-events-none absolute z-30 flex -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] text-white shadow" style={{ left: tip.x, top: tip.y }}>
          {tip.label}{tip.keys ? <kbd className="rounded bg-white/15 px-1 font-sans text-[10px]">{tip.keys}</kbd> : null}
        </span>
      ) : null}
      {flyMenu}
      {help}
    </>
  );
}

/** สามเหลี่ยมมุมขวาล่าง = ปุ่มนี้มีเครื่องมืออื่นในกลุ่ม (แบบ Photoshop) */
function StackMark() {
  return <span aria-hidden className="pointer-events-none absolute bottom-0.5 right-0.5 h-0 w-0 border-b-[5px] border-l-[5px] border-b-slate-400 border-l-transparent" />;
}

/** ป๊อป "แก้แถบเครื่องมือ" — ซ่อน/โชว์ · เลื่อนขึ้นลง · แผงลอย · คืนค่าเดิม (จำต่อคน) */
function ToolboxEditor({ open, onClose, groups, cfg, setCfg }: { open: boolean; onClose: () => void; groups: BoardToolGroup[]; cfg: ToolboxCfg; setCfg: (c: ToolboxCfg) => void }) {
  const all = toolboxSlots(groups, cfg, { includeHidden: true });
  const hidden = new Set(cfg.hidden), torn = new Set(cfg.torn.map((t) => t.id));
  const label = (key: string) => groups.find((g) => g.key === key)?.label;
  const toggleTool = (k: string) => setCfg({ ...cfg, hidden: hidden.has(k) ? cfg.hidden.filter((x) => x !== k) : [...cfg.hidden, k] });
  const toggleTorn = (id: string, i: number) => setCfg({ ...cfg, torn: torn.has(id) ? cfg.torn.filter((t) => t.id !== id) : [...cfg.torn, { id, x: 64, y: 8 + i * 52 }] });
  const changed = cfg.hidden.length + cfg.order.length + cfg.torn.length > 0;
  return (
    <ERPModal open={open} onClose={onClose} title={tr("แก้แถบเครื่องมือ", "Edit toolbar")} size="sm">
      <div className="space-y-3 text-sm">
        <p className="text-xs text-slate-500">{tr("ติ๊กออก = ซ่อนจากแถบ (ปุ่มลัดยังใช้ได้) · ลูกศร = เลื่อนลำดับ · แผงลอย = ย้ายกลุ่มนั้นออกมาวางเองบนกระดาน · จำแยกต่อคน", "Untick = hide from the toolbar (shortcuts still work) · arrows = reorder · float = pull that group out onto the board · saved per person")}</p>
        {all.map((g) => (
          <section key={g.group}>
            {label(g.group) ? <div className="mb-1 text-xs font-medium text-slate-500">{label(g.group)}</div> : null}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {g.slots.map((s, si) => (
                <li key={s.id} className="flex items-start gap-2 px-2 py-1.5">
                  <div className="flex flex-col">
                    <button type="button" disabled={si === 0} onClick={() => setCfg({ ...cfg, order: moveToolSlot(all, s.id, -1) })} aria-label={tr("เลื่อนขึ้น", "Move up")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-up" size={13} /></button>
                    <button type="button" disabled={si === g.slots.length - 1} onClick={() => setCfg({ ...cfg, order: moveToolSlot(all, s.id, 1) })} aria-label={tr("เลื่อนลง", "Move down")} className="text-slate-400 hover:text-slate-700 disabled:opacity-30"><Icon value="i:chevron-down" size={13} /></button>
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {s.tools.map((t) => (
                      <label key={t.key} className="flex cursor-pointer items-center gap-2">
                        <input type="checkbox" checked={!hidden.has(t.key)} onChange={() => toggleTool(t.key)} className="accent-indigo-600" />
                        <Icon value={t.icon} size={15} />
                        <span className={`truncate ${hidden.has(t.key) ? "text-slate-400" : "text-slate-700"}`}>{t.label}</span>
                        {t.hotkey ?? t.hint ? <kbd className="ml-auto rounded border border-slate-200 px-1 font-sans text-[10px] text-slate-400">{t.hotkey ?? t.hint}</kbd> : null}
                      </label>
                    ))}
                  </div>
                  <button type="button" onClick={() => toggleTorn(s.id, si)} aria-pressed={torn.has(s.id)}
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] ${torn.has(s.id) ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                    {torn.has(s.id) ? tr("แผงลอย ✓", "Floating ✓") : tr("แผงลอย", "Float")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div className="flex justify-end">
          <button type="button" disabled={!changed} onClick={() => setCfg(EMPTY_TOOLBOX_CFG)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-40">
            <Icon value="i:refresh" size={13} />{tr("คืนค่าเดิม", "Reset")}
          </button>
        </div>
      </div>
    </ERPModal>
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
    <button type="button" onClick={onToggle} aria-pressed={on} title={on ? tr("ออกจากเต็มจอ (Esc)", "Leave full screen (Esc)") : tr("ขยายกระดานเต็มจอ (F)", "Full screen (F)")} aria-label={on ? tr("ออกจากเต็มจอ", "Leave full screen") : tr("ขยายเต็มจอ", "Full screen")}
      className={`flex h-8 w-8 items-center justify-center rounded-lg border text-sm shadow-sm ${on ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
      <Icon value={on ? "i:minimize" : "i:maximize"} />
    </button>
  );
}
