"use client";
/**
 * ห้องแชทรวม — ป้ายลูกค้า: ชิปป้าย · ตัวแก้ป้ายในแผงลูกค้า (ติด/เอาออก + ย้อนกลับ) · ตัวเลือกกรองตามป้าย
 *   ป้ายระบบ "ลูกค้าใหม่/ลูกค้าเก่า" ระบบติดเอง (เจอออเดอร์ = เก่า) · ป้ายอื่นตั้งที่ ⚙️ ตั้งค่าแชท › ป้ายลูกค้า
 * ของกลาง: ERPSelect · useToast (undo) · Icon
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { ERPSelect } from "@/components/form";
import { useToast } from "@/components/toast";
import { AUTO_TAGS, isAutoTag, tagView } from "@/lib/chat/rules";
import type { ChatTagColor, ChatTagDef } from "@/lib/chat/types";

export const TAG_COLOR_CLASS: Record<ChatTagColor, string> = {
  slate: "bg-slate-100 text-slate-700", blue: "bg-sky-100 text-sky-800", green: "bg-emerald-100 text-emerald-800",
  amber: "bg-amber-100 text-amber-800", rose: "bg-rose-100 text-rose-800", violet: "bg-violet-100 text-violet-800", teal: "bg-teal-100 text-teal-800",
};

export function TagChip({ tag, defs, onRemove }: { tag: string; defs: ChatTagDef[]; onRemove?: () => void }) {
  const v = tagView(tag, defs);
  if (!v) return null;
  return (
    <span className={`inline-flex max-w-full items-center gap-0.5 rounded-full px-1.5 text-[11px] leading-5 ${TAG_COLOR_CLASS[v.color]}`}>
      <span className="truncate">{v.label}</span>
      {onRemove && (
        <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(); }} title={`เอาป้าย ${v.label} ออก`} className="opacity-60 hover:opacity-100">
          <Icon value="i:x" size={11} />
        </button>
      )}
    </span>
  );
}

/** ป้ายในรายการห้อง (ย่อเหลือ 2 ตัว + "+N" · อยู่ในปุ่มแถว จึงไม่มีปุ่มซ้อน — กางดูครบในแผงลูกค้า) */
export function TagChips({ tags, defs, max = 2 }: { tags: string[]; defs: ChatTagDef[]; max?: number }) {
  const shown = tags.filter((t) => tagView(t, defs));
  if (!shown.length) return null;
  const rest = shown.length - max;
  return (
    <>
      {(rest > 1 ? shown.slice(0, max) : shown).map((t) => <TagChip key={t} tag={t} defs={defs} />)}
      {rest > 1 && <span className="text-[11px] text-slate-400" title={shown.slice(max).map((t) => tagView(t, defs)?.label).join(", ")}>+{rest}</span>}
    </>
  );
}

/** ตัวเลือก "ทุกป้าย / ลูกค้าใหม่ / ลูกค้าเก่า / ป้ายที่ตั้งเอง" (กรองรายการห้อง) */
export function TagFilterSelect({ value, onChange, defs }: { value: string; onChange: (v: string) => void; defs: ChatTagDef[] }) {
  return (
    <ERPSelect value={value} onChange={(e) => onChange(e.target.value)}
      options={[{ value: "", label: "ทุกป้าย" }, ...Object.entries(AUTO_TAGS).map(([k, v]) => ({ value: k, label: v.label })), ...defs.map((d) => ({ value: d.key, label: d.label }))]} />
  );
}

/** แก้ป้ายของห้อง 1 ห้อง (แผงลูกค้า) — ติด/เอาออกแล้วบันทึกทันที + ปุ่มย้อนกลับในแจ้งผลมุมจอ */
export function TagEditor({ conversationId, tags, defs, canEdit, onChanged }: {
  conversationId: string; tags: string[]; defs: ChatTagDef[]; canEdit: boolean; onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async (next: string[], msg: string, before: string[]) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/chat/conversations/${conversationId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "tags", tags: next }) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string | null };
      if (!j.ok) { toast.error(j.error || "บันทึกป้ายไม่สำเร็จ"); return; }
      onChanged();
      toast.undo(msg, async () => {
        await apiFetch(`/api/chat/conversations/${conversationId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "tags", tags: before }) });
        onChanged();
      });
    } catch { toast.error("บันทึกป้ายไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(false); }
  };
  const addable = [
    ...Object.keys(AUTO_TAGS).filter((k) => !tags.includes(k)).map((k) => ({ key: k, label: `เปลี่ยนเป็น ${AUTO_TAGS[k].label}` })),
    ...defs.filter((d) => !tags.includes(d.key)).map((d) => ({ key: d.key, label: d.label })),
  ];
  return (
    <div className="flex flex-wrap items-center gap-1">
      {tags.filter((t) => tagView(t, defs)).map((t) => (
        <TagChip key={t} tag={t} defs={defs}
          onRemove={canEdit && !isAutoTag(t) && !busy ? () => void save(tags.filter((x) => x !== t), `เอาป้าย ${tagView(t, defs)?.label} ออกแล้ว`, tags) : undefined} />
      ))}
      {canEdit && addable.length > 0 && (
        <select value="" disabled={busy} aria-label="เพิ่มป้าย"
          onChange={(e) => {
            const k = e.target.value; if (!k) return;
            const next = isAutoTag(k) ? [k, ...tags.filter((x) => !isAutoTag(x))] : [...tags, k];
            void save(next, `ติดป้าย ${tagView(k, defs)?.label} แล้ว`, tags);
          }}
          className="h-6 rounded-full border border-dashed border-slate-300 bg-white px-2 text-[11px] text-slate-600 hover:border-slate-400">
          <option value="">+ ป้าย</option>
          {addable.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}
        </select>
      )}
      {canEdit && defs.length === 0 && <span className="text-[11px] text-slate-400">ตั้งป้ายเพิ่มได้ที่ ⚙️ ตั้งค่าแชท</span>}
    </div>
  );
}
