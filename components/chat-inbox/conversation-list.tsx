"use client";
/**
 * ห้องแชทรวม — ช่องซ้าย: รายการห้อง (ป้ายช่องทาง · ยังไม่ตอบ · ตัวนับยังไม่อ่าน · คนรับผิดชอบ · ป้ายลูกค้า)
 *   ติ๊กหลายห้อง = ตัวเลือกหลายรายการกลาง (select-mode): ติ๊กห้องแรก = เข้าโหมดเลือก · Shift = เลือกช่วง · มือถือกดค้าง
 *   ในโหมดเลือก กดแถว = ติ๊ก (ไม่เปิดห้อง) · คำสั่งหลายห้องอยู่ที่แถบล่าง (components/chat-inbox/index)
 * ของกลาง: state-views (โหลด/ว่าง/ผิดพลาด) · Icon · ป้าย (components/chat-inbox/tags)
 */
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { isUnanswered, waitingText } from "@/lib/chat/rules";
import type { ChatConversation, ChatTagDef } from "@/lib/chat/types";
import { ChannelIcon, CustomerAvatar, customerLabel, timeShort } from "./shared";
import { TagChips } from "./tags";

/** ตัวจัดการโหมดเลือก (useSelectMode) ที่รายการใช้ */
type SelectHandle = {
  mode: boolean;
  pick: (key: string, e?: { shiftKey?: boolean }) => void;
  pressProps: (key: string) => Record<string, unknown>;
};

export function ConversationList({ rows, selectedId, onSelect, loading, error, onRetry, emptyHint, tagDefs = [], picked, sm }: {
  rows: ChatConversation[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  emptyHint: string;
  tagDefs?: ChatTagDef[];
  /** ห้องที่ติ๊กอยู่ (ไม่ส่ง = ไม่มีช่องติ๊ก) */
  picked?: ReadonlySet<string>;
  sm?: SelectHandle;
}) {
  if (error && !rows) return <ErrorState title="โหลดรายการแชทไม่สำเร็จ" hint={error} onRetry={onRetry} className="m-3" />;
  if (!rows) return loading ? <LoadingState label="กำลังโหลดแชท…" className="py-10" /> : null;
  if (rows.length === 0) return <EmptyState icon={<Icon name="chat" />} title="ไม่มีห้องแชท" hint={emptyHint} className="m-3" />;
  const now = Date.now();
  const selectable = !!sm && !!picked;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((c) => {
        const waiting = isUnanswered(c);
        const on = c.id === selectedId;
        const ticked = !!picked?.has(c.id);
        return (
          <li key={c.id} className="flex">
            {selectable && (
              <span role="checkbox" aria-checked={ticked} aria-label={`เลือก ${customerLabel(c)}`} tabIndex={0}
                onClick={(e) => { e.stopPropagation(); sm!.pick(c.id, e); }}
                onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); sm!.pick(c.id); } }}
                className={`flex w-8 shrink-0 cursor-pointer items-center justify-center ${ticked ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
                <input type="checkbox" checked={ticked} readOnly tabIndex={-1} className="pointer-events-none h-4 w-4 accent-indigo-600" />
              </span>
            )}
            <button type="button" onClick={(e) => (sm?.mode ? sm.pick(c.id, e) : onSelect(c.id))} {...(sm ? sm.pressProps(c.id) : {})}
              className={`flex w-full min-w-0 gap-2.5 py-2.5 pr-3 text-left ${selectable ? "pl-1" : "pl-3"} ${ticked ? "bg-indigo-50" : on ? "bg-indigo-50" : "hover:bg-slate-50"} ${sm?.mode ? "select-none" : ""}`}>
              <div className="relative">
                <CustomerAvatar name={c.customer_name} src={c.customer_avatar} size={40} />
                <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-white p-[1px]"><ChannelIcon channel={c.channel} size={14} /></span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className={`truncate text-sm ${c.unread_count > 0 ? "font-semibold text-slate-900" : "text-slate-800"}`}>{customerLabel(c)}</span>
                  <span className="ml-auto shrink-0 text-[11px] text-slate-400">{timeShort(c.last_message_at)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`truncate text-xs ${c.unread_count > 0 ? "text-slate-700" : "text-slate-500"}`}>
                    {c.last_direction === "out" ? "คุณ: " : ""}{c.last_preview || "—"}
                  </span>
                  {c.unread_count > 0 && (
                    <span className="ml-auto shrink-0 rounded-full bg-rose-500 px-1.5 text-[10px] font-semibold leading-4 text-white">{c.unread_count > 99 ? "99+" : c.unread_count}</span>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px]">
                  {waiting && <span className="rounded bg-amber-100 px-1.5 text-amber-800">{waitingText(c.waiting_since, now)}</span>}
                  {c.status === "done" && <span className="rounded bg-emerald-100 px-1.5 text-emerald-800">จบแล้ว</span>}
                  <TagChips tags={c.tags ?? []} defs={tagDefs} />
                  {c.brand_name && <span className="truncate rounded bg-slate-100 px-1.5 text-slate-600">{c.brand_name}</span>}
                  {c.assigned_name && <span className="truncate text-slate-400"><Icon value="i:user" /> {c.assigned_name}</span>}
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
