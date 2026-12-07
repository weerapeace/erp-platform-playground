"use client";

/**
 * 🕘 ประวัติความจำ (หน้า ผู้ช่วยของฉัน · รอบ 8) — ใครสั่ง · ช่องทางไหน (Claude / ChatGPT / Codex / ไมค์ / LINE / หน้าเว็บ) · เมื่อไร
 *   HistoryTab  = ทั้งหมดที่เห็น (ของตัวเอง + ทีม + สิ่งที่ตัวเองทำ) รวมครั้งที่ระบบไม่ยอมบันทึก (บอกเหตุผล ไม่เก็บข้อความ)
 *   HistoryList = รายการประวัติ (ใช้ซ้ำในแถวความจำ "ประวัติ" พร้อมปุ่ม "ย้อนเป็นอันนี้")
 *   ความจำที่ลบจริงแล้ว = ข้อความถูกล้าง เหลือ ใคร/ช่องทาง/เวลา · API /api/assistant/memories/history
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { categoryLabel, isMemoryCategory, MEMORY_SOURCE_LABEL, type MemoryHistoryRow } from "@/lib/assistant-memory";
import { SENSITIVE_LABEL, type SensitiveKind } from "@/lib/assistant-memory-guard";

export const MEMORY_ACTION_LABEL: Record<string, { label: string; icon: string; tone: string }> = {
  create: { label: "จำใหม่", icon: "i:plus", tone: "text-emerald-700" },
  update: { label: "แก้", icon: "i:pencil", tone: "text-sky-700" },
  forget: { label: "สั่งลืม/ลบ", icon: "i:trash", tone: "text-rose-700" },
  restore: { label: "ย้อนกลับมา", icon: "i:arrow-back-up", tone: "text-emerald-700" },
  delete: { label: "ลบจริง", icon: "i:trash-x", tone: "text-rose-700" },
  disable: { label: "ปิดไว้", icon: "i:eye-off", tone: "text-slate-600" },
  enable: { label: "เปิดใช้", icon: "i:eye", tone: "text-slate-600" },
  "assistant.memory_rejected": { label: "ไม่บันทึก", icon: "i:shield-lock", tone: "text-amber-700" },
  "assistant.memory_purged": { label: "ลบจริงอัตโนมัติ (ครบ 24 ชม.)", icon: "i:trash-x", tone: "text-rose-700" },
};
const FIELD_LABEL: Record<string, string> = { text: "ข้อความ", category: "หมวด", brand_id: "แบรนด์", scope: "ใครเห็น", archived_at: "ลืม", disabled_at: "ปิดไว้" };

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const showVal = (field: string, v: unknown) => {
  if (v == null || v === "") return "—";
  if (field === "category" && isMemoryCategory(v)) return categoryLabel(v);
  if (field === "scope") return v === "team" ? "ทั้งทีม" : "ของฉัน";
  if (field === "brand_id") return "แบรนด์อื่น";
  return String(v);
};
function reasonText(h: MemoryHistoryRow) {
  if (h.reason === "sensitive") {
    const kinds = (h.kinds ?? []).map((k) => SENSITIVE_LABEL[k as SensitiveKind]?.th ?? k).join(" · ");
    return `มีข้อมูลอ่อนไหว${kinds ? ` (${kinds})` : ""}`;
  }
  if (h.reason === "instruction") return "เป็นคำสั่งให้ข้ามการยืนยัน/ความปลอดภัย";
  return h.reason ?? "";
}

export function HistoryList({ rows, compact = false, canRevert, onRevert }: {
  rows: MemoryHistoryRow[]; compact?: boolean; canRevert?: (h: MemoryHistoryRow) => boolean; onRevert?: (h: MemoryHistoryRow) => void;
}) {
  if (!rows.length) return <div className="px-2 py-3 text-center text-xs text-slate-400">ยังไม่มีประวัติ</div>;
  return (
    <ul className={compact ? "space-y-1.5" : "divide-y divide-slate-100"}>
      {rows.map((h) => {
        const a = MEMORY_ACTION_LABEL[h.action] ?? { label: h.action, icon: "i:history", tone: "text-slate-600" };
        const channel = h.via || (h.source ? MEMORY_SOURCE_LABEL[h.source] : null);
        const textChanges = h.changes.filter((c) => c.field !== "archived_at" && c.field !== "disabled_at");
        return (
          <li key={h.id} className={compact ? "text-xs" : "px-3 py-2.5 text-sm"}>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`inline-flex items-center gap-1 font-medium ${a.tone}`}><Icon value={a.icon} /> {a.label}</span>
              <span className="text-slate-500">{h.actor ?? "ระบบ"}{channel ? ` · ผ่าน ${channel}` : ""} · {fmtTime(h.at)}</span>
              {canRevert?.(h) && onRevert && (
                <button type="button" onClick={() => onRevert(h)} className="ml-auto rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-violet-700">
                  <Icon value="i:arrow-back-up" /> ย้อนเป็นอันนี้
                </button>
              )}
            </div>
            {h.action === "assistant.memory_rejected" ? (
              <div className="mt-0.5 text-slate-600">เหตุผล: {reasonText(h)} — ระบบไม่เก็บข้อความนี้</div>
            ) : h.text_removed ? (
              <div className="mt-0.5 italic text-slate-400">ข้อความถูกล้างแล้ว (ลบจริง)</div>
            ) : h.action === "update" && textChanges.length ? (
              <div className="mt-0.5 space-y-0.5 text-slate-600">
                {textChanges.map((c) => (
                  <div key={c.field} className="[overflow-wrap:anywhere]">
                    <span className="text-slate-400">{FIELD_LABEL[c.field] ?? c.field}:</span> <s className="text-slate-400">{showVal(c.field, c.old)}</s> → {showVal(c.field, c.new)}
                  </div>
                ))}
              </div>
            ) : h.text ? (
              <div className="mt-0.5 text-slate-700 [overflow-wrap:anywhere]">{h.text}</div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function HistoryTab() {
  const [rows, setRows] = useState<MemoryHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch("/api/assistant/memories/history");
      const j = (await r.json().catch(() => ({}))) as { data?: MemoryHistoryRow[]; error?: string };
      if (!r.ok) throw new Error(j.error || "โหลดประวัติไม่สำเร็จ");
      setRows(j.data ?? []);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (error) return <ErrorState title="โหลดประวัติไม่สำเร็จ" hint={error} onRetry={() => void load()} />;
  if (!rows) return <LoadingState rows={5} />;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">ทุกครั้งที่มีการจำ แก้ ปิด ลืม หรือลบ — ใครสั่ง ผ่านช่องทางไหน เมื่อไร · ครั้งที่ระบบไม่ยอมบันทึก (เช่น มีเลขบัญชี/รหัสผ่าน) จะบอกเหตุผลโดยไม่เก็บข้อความ</p>
      {rows.length === 0
        ? <EmptyState icon={<Icon value="i:history" />} title="ยังไม่มีประวัติ" />
        : <div className="rounded-xl border border-slate-200 bg-white"><HistoryList rows={rows} /></div>}
    </div>
  );
}
