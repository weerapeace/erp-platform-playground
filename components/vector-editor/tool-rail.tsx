"use client";
/**
 * Vector Editor — แถบเครื่องมือซ้าย 52px แบบ Illustrator
 *   อ่านจากทะเบียนกลาง lib/vector-editor/registry (EDITOR_TOOLS + TOOL_GROUPS) · เครื่องมือกลุ่มเดียวกันซ้อนในปุ่มเดียว
 *   มุมล่างขวามีสามเหลี่ยม = กลุ่มเครื่องมือ: กดค้าง ~300ms (มือถือ = แตะค้าง) หรือคลิกสามเหลี่ยม = แผงย่อยแบบ Illustrator
 *   เลือกตัวในแผงย่อย = ตัวนั้นขึ้นเป็นหน้าปุ่มของกลุ่ม (จำต่อผู้ใช้) · คลิกสั้น = ใช้ตัวที่โชว์อยู่ (ไม่วนสลับ)
 *   ตัวที่ยังไม่มา = สีเทา + "มาในเซสชัน X"
 *   ปุ่มเลือกเครื่องมือที่ใช้ได้ = เปลี่ยนเครื่องมือ · ปุ่มคีย์บอร์ดล่างสุด = ป๊อปปุ่มลัด
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useRef } from "react";
import { Icon } from "@/components/icon";
import { useUserPref } from "@/lib/use-user-pref";
import { Popover } from "@/components/popover";
import { TOOL_GROUPS, soonLabel, toolsInGroup, type EditorTool, type EditorToolId } from "@/lib/vector-editor/registry";

type Props = { tool: string; onTool: (id: EditorToolId) => void; onHelp: () => void;
  /** เครื่องมือที่ล็อกค้างไว้ (Shift+คลิก / ดับเบิลคลิกปุ่ม) — วาดเสร็จไม่เด้งกลับเครื่องมือเลือก */
  locked?: string | null; onLock?: (id: EditorToolId) => void };

export function ToolRail({ tool, onTool, onHelp, locked, onLock }: Props) {
  // ตัวที่เลือกล่าสุดในแต่ละกลุ่ม = หน้าปุ่มของกลุ่ม (แบบ Illustrator)
  const [front, setFront] = useUserPref<Record<string, string>>("vector_editor_tool_front", {}, (r) => (r && typeof r === "object" && !Array.isArray(r) ? (r as Record<string, string>) : {}));
  return (
    <nav className="flex w-[52px] shrink-0 flex-col items-center gap-0.5 overflow-y-auto overscroll-contain border-r border-[#E6E5E1] bg-white py-2 [scrollbar-width:none]" aria-label="เครื่องมือ">
      {TOOL_GROUPS.map((g) => {
        const tools = toolsInGroup(g.id);
        if (!tools.length) return null;
        const activeInGroup = tools.find((t) => t.id === tool);
        const remembered = tools.find((t) => t.id === front[g.id] && t.enabled);
        const shown = activeInGroup ?? remembered ?? tools.find((t) => t.enabled) ?? tools[0];
        const pickInGroup = (id: EditorToolId) => { if (!tools.find((t) => t.id === id)?.href && front[g.id] !== id) setFront({ ...front, [g.id]: id }); onTool(id); };
        return (
          <div key={g.id} className="contents">
            <ToolButton tools={tools} shown={shown} active={!!activeInGroup} onTool={pickInGroup} groupLabel={g.label} locked={!!activeInGroup && locked === shown.id} onLock={onLock} />
            {g.divider && <span className="my-1 h-px w-7 shrink-0 bg-[#EEEDE9]" />}
          </div>
        );
      })}
      <span className="flex-1" />
      <button type="button" onClick={onHelp} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[17px] text-[#6B6B66] hover:bg-[#F6F6F4]" title="ปุ่มลัดทั้งหมด (?)" aria-label="ปุ่มลัดทั้งหมด"><Icon name="keyboard" /></button>
    </nav>
  );
}

/** เครื่องมือแบบลิงก์ (href) = เปิดหน้าในแท็บใหม่ · ที่เหลือ = เปลี่ยนเครื่องมือบนผ้าใบ */
function pick(t: EditorTool, onTool: (id: EditorToolId) => void) {
  if (t.href) window.open(t.href, "_blank", "noopener");
  else onTool(t.id);
}

function tip(t: EditorTool) {
  return t.enabled ? `${t.label}${t.key ? ` (${t.key})` : ""}${t.hint ? ` — ${t.hint}` : ""}` : `${t.label} — ${soonLabel(t.session)}`;
}

function ToolButton({ tools, shown, active, onTool, groupLabel, locked, onLock }: { tools: EditorTool[]; shown: EditorTool; active: boolean; onTool: (id: EditorToolId) => void; groupLabel: string; locked?: boolean; onLock?: (id: EditorToolId) => void }) {
  const many = tools.length > 1;
  // กดค้าง ~300ms = เปิดแผงย่อย (เมาส์และนิ้ว) · เปิดแล้วไม่นับเป็นคลิก
  const hold = useRef<{ t: ReturnType<typeof setTimeout> | null; fired: boolean }>({ t: null, fired: false });
  const clearHold = () => { if (hold.current.t) clearTimeout(hold.current.t); hold.current.t = null; };
  return (
    <Popover align="left" panelClassName="w-72 py-1" trigger={(toggle) => (
      <div className="relative shrink-0">
        <button type="button" aria-pressed={active} aria-label={shown.label} aria-haspopup={many ? "menu" : undefined} title={many ? `${tip(shown)} · กดค้าง/สามเหลี่ยม = ดูเครื่องมือในกลุ่ม${groupLabel}` : tip(shown)}
          onPointerDown={(e) => { hold.current.fired = false; if (!many || e.button !== 0) return; clearHold(); hold.current.t = setTimeout(() => { hold.current.t = null; hold.current.fired = true; toggle(); }, 300); }}
          onPointerUp={clearHold} onPointerLeave={clearHold} onPointerCancel={clearHold}
          onClick={(e) => { if (hold.current.fired) { hold.current.fired = false; return; } if (!shown.enabled) { toggle(); return; } pick(shown, onTool); if (e.shiftKey && !shown.href) onLock?.(shown.id); }}
          onDoubleClick={() => { if (shown.enabled && !shown.href) onLock?.(shown.id); }}
          onContextMenu={(e) => { if (many) { e.preventDefault(); if (!hold.current.fired) toggle(); } }}
          className={`flex h-9 w-9 touch-manipulation select-none items-center justify-center rounded-md text-[18px] [-webkit-touch-callout:none] ${active ? "bg-[#1C1C1B] text-white" : shown.enabled ? "text-[#4A4A46] hover:bg-[#F6F6F4]" : "text-[#CFCEC8] hover:bg-[#F6F6F4]"}`}>
          <Icon name={shown.icon} />
        </button>
        {locked && <span className="pointer-events-none absolute left-0.5 top-0.5 text-[9px] text-white" title="ล็อกเครื่องมือค้างไว้"><Icon name="lock" /></span>}
        {many && (
          <button type="button" onClick={toggle} aria-label={`เครื่องมือในกลุ่ม${groupLabel}`} title={`เครื่องมือในกลุ่ม${groupLabel}`}
            className="absolute bottom-0 right-0 flex h-3.5 w-3.5 items-end justify-end p-[2px]">
            <span className={`block h-0 w-0 border-b-[5px] border-l-[5px] border-l-transparent ${active ? "border-b-white" : "border-b-[#8A8984]"}`} />
          </button>
        )}
      </div>
    )}>
      {(close) => (
        <div className="text-[13px]" role="menu" aria-label={groupLabel}>
          <div className="px-3 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8A8984]">{groupLabel}</div>
          {tools.map((t) => (
            <button key={t.id} type="button" role="menuitem" disabled={!t.enabled} onClick={() => { pick(t, onTool); close(); }}
              className={`flex min-h-8 w-full items-center gap-2 px-3 py-1 text-left ${t.enabled ? "hover:bg-[#F6F6F4]" : "cursor-not-allowed text-[#B5B4AE]"}`}>
              <span className="text-[15px]"><Icon name={t.icon} /></span>
              <span className="flex-1">{t.label}</span>
              <span className="text-[11px] text-[#A8A7A1]">{t.enabled ? t.key ?? "" : soonLabel(t.session)}</span>
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
