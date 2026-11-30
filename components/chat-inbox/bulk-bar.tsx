"use client";
/**
 * ห้องแชทรวม — แถบคำสั่งเมื่อติ๊กหลายห้อง: ติดป้าย / เอาป้ายออก / มอบหมาย / จบห้อง / เปิดกลับ
 *   ทุกคำสั่งมี "ย้อนกลับ" ในแจ้งผลมุมจอ (คืนค่าเดิมของห้องที่เปลี่ยน) · API POST /api/chat/conversations/bulk
 * ของกลาง: BulkActionBar (inline) · SelectModeBar · ERPModal · UserPicker · useToast · Icon
 */
import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { BulkActionBar } from "@/components/bulk-action-bar";
import { SelectModeBar } from "@/components/select-mode";
import { ERPModal } from "@/components/modal";
import { UserPicker, type UserPickerValue } from "@/components/pickers";
import { useToast } from "@/components/toast";
import { AUTO_TAGS, tagView } from "@/lib/chat/rules";
import type { ChatTagDef } from "@/lib/chat/types";

type Prev = Record<string, unknown>;

async function bulk(body: Record<string, unknown>): Promise<{ ok: boolean; changed?: number; prev?: Prev[]; error?: string | null }> {
  try {
    const r = await apiFetch("/api/chat/conversations/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await r.json().catch(() => ({ ok: false, error: "ระบบตอบผิดพลาด" }))) as { ok: boolean; changed?: number; prev?: Prev[]; error?: string | null };
  } catch { return { ok: false, error: "เชื่อมต่อไม่ได้ — เช็กอินเทอร์เน็ตแล้วลองใหม่" }; }
}

export function ChatBulkBar({ ids, total, defs, canTag, canAssign, onAll, onClear, onDone }: {
  ids: string[]; total: number; defs: ChatTagDef[]; canTag: boolean; canAssign: boolean;
  onAll: () => void; onClear: () => void; onDone: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [who, setWho] = useState<UserPickerValue | null>(null);
  if (ids.length === 0) return null;

  const run = async (body: Record<string, unknown>, label: (n: number) => string) => {
    setBusy(true);
    const r = await bulk({ ids, ...body });
    setBusy(false);
    if (!r.ok) { toast.error(r.error || "ทำรายการไม่สำเร็จ"); return; }
    onDone();
    const prev = r.prev ?? [];
    if (!prev.length) { toast.info("ไม่มีห้องไหนต้องเปลี่ยน"); return; }
    toast.undo(label(prev.length), async () => {
      const u = await bulk({ action: "restore", prev });
      if (!u.ok) toast.error(u.error || "ย้อนกลับไม่สำเร็จ");
      onDone();
    });
  };

  const tagOptions = [...Object.entries(AUTO_TAGS).map(([k, v]) => ({ key: k, label: v.label })), ...defs.map((d) => ({ key: d.key, label: d.label }))];
  const sel = "h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <>
      <SelectModeBar count={ids.length} total={total} onAll={onAll} onClear={onClear} className="mx-2 mt-2" />
      <BulkActionBar count={ids.length} unit="ห้อง" onClear={onClear} placement="inline">
        {canTag && (
          <>
            <select value="" disabled={busy} aria-label="ติดป้ายห้องที่เลือก" className={sel}
              onChange={(e) => { const k = e.target.value; if (k) void run({ action: "tag_add", tag: k }, (n) => `ติดป้าย ${tagView(k, defs)?.label ?? k} ${n} ห้องแล้ว`); }}>
              <option value="">+ ติดป้าย</option>
              {tagOptions.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <select value="" disabled={busy} aria-label="เอาป้ายออกจากห้องที่เลือก" className={sel}
              onChange={(e) => { const k = e.target.value; if (k) void run({ action: "tag_remove", tag: k }, (n) => `เอาป้าย ${tagView(k, defs)?.label ?? k} ออก ${n} ห้องแล้ว`); }}>
              <option value="">− เอาป้ายออก</option>
              {tagOptions.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </>
        )}
        {canAssign && (
          <>
            <button type="button" disabled={busy} onClick={() => { setWho(null); setAssignOpen(true); }} className={sel}><Icon value="i:user" /> มอบหมาย</button>
            <button type="button" disabled={busy} onClick={() => void run({ action: "status", status: "done" }, (n) => `จบ ${n} ห้องแล้ว`)} className={sel}><Icon value="i:circle-check" /> จบห้อง</button>
            <button type="button" disabled={busy} onClick={() => void run({ action: "status", status: "open" }, (n) => `เปิดกลับ ${n} ห้องแล้ว`)} className={sel}><Icon value="i:refresh" /> เปิดกลับ</button>
          </>
        )}
      </BulkActionBar>

      <ERPModal open={assignOpen} onClose={() => setAssignOpen(false)} title={`มอบหมาย ${ids.length} ห้อง`} size="sm"
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setAssignOpen(false)} className="h-9 rounded-md border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
          <button type="button" disabled={busy} onClick={() => { setAssignOpen(false); void run({ action: "assign", user_id: who?.id ?? null }, (n) => who ? `มอบให้ ${who.name} ${n} ห้องแล้ว` : `เอาคนรับผิดชอบออก ${n} ห้องแล้ว`); }}
            className="h-9 rounded-md bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{who ? "มอบหมาย" : "เอาคนรับผิดชอบออก"}</button>
        </div>}>
        <UserPicker value={who} onChange={setWho} placeholder="เลือกคนรับผิดชอบ (ว่าง = เอาออก)" disableCreate />
      </ERPModal>
    </>
  );
}
