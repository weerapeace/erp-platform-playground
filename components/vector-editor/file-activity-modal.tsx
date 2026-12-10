"use client";
/**
 * Vector Editor เซสชัน 10 — คอมเมนต์ + ประวัติของไฟล์ (ใครทำอะไร เมื่อไหร่) + ส่งออก CSV
 *   ใช้ของกลางทั้งหมด: CommentThread (คอมเมนต์ต่อรายการ) · ActivityFeed + /api/audit-logs (ประวัติกลาง แปลภาษาคนแล้ว) · exportTable (CSV + audit การส่งออก)
 *   entity = erp_vector_files / รหัสไฟล์ (ตัวเดียวกับที่ API ของไฟล์ Vector เขียน audit)
 */
import { useCallback, useEffect, useState } from "react";
import { BottomSheet, ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { CommentThread } from "@/components/comment-thread";
import { ActivityFeed, type ActivityEntry } from "@/components/activity-feed";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { exportTable } from "@/lib/export";

type Props = { open: boolean; phone: boolean; onClose: () => void; fileId: string; fileName: string };

export function FileActivityModal({ open, phone, onClose, fileId, fileName }: Props) {
  const toast = useToast();
  const [tab, setTab] = useState("comments");
  const [rows, setRows] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/audit-logs?entity_type=erp_vector_files&entity_id=${fileId}&limit=200`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "โหลดประวัติไม่สำเร็จ");
      setRows(j.data ?? []);
    } catch (e) { toast.error((e as Error).message); setRows([]); } finally { setLoading(false); }
  }, [fileId, toast]);
  useEffect(() => { if (open && tab === "history") void load(); }, [open, tab, load]);

  const verb = (r: ActivityEntry) => r.view?.verb ?? r.action;
  const detail = (r: ActivityEntry) => [...(r.view?.changes ?? []).map((c) => c.label), ...(r.view?.extras ?? []).filter((x) => !x.hidden).map((x) => `${x.label} ${x.value}`)].join(" · ");
  const text = (r: ActivityEntry) => `${verb(r)} ${r.actor_name} ${detail(r)} ${JSON.stringify(r.metadata ?? {})}`.toLowerCase();
  const shown = q.trim() ? rows.filter((r) => text(r).includes(q.trim().toLowerCase())) : rows;
  const csv = async () => {
    await exportTable({
      format: "csv", filename: `ประวัติไฟล์-${fileName}`.slice(0, 80),
      rows: shown.map((r) => ({ at: new Date(r.created_at).toLocaleString("th-TH"), actor: r.actor_name, action: verb(r), detail: detail(r) })),
      columns: [{ key: "at", header: "เวลา" }, { key: "actor", header: "ผู้ทำ" }, { key: "action", header: "การกระทำ" }, { key: "detail", header: "รายละเอียด" }],
      context: { entityType: "erp_vector_files", mode: q.trim() ? "visible" : "filtered_all", totalRows: shown.length, filterDesc: q.trim() ? `ค้นหา: ${q.trim()}` : `ไฟล์ ${fileName}` },
    }).catch((e: Error) => toast.error(e.message));
  };

  const body = (
    <div className="space-y-3">
      <ScrollTabs activeKey={tab} onChange={setTab} items={[{ key: "comments", label: "คอมเมนต์", icon: "message-circle" }, { key: "history", label: "ประวัติไฟล์", icon: "history" }]} />
      {tab === "comments" ? <CommentThread entityType="erp_vector_files" entityId={fileId} maxHeight={phone ? 420 : 460} /> : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา เช่น ชื่อคน · บันทึก · ส่งออก" className="h-8 min-w-0 flex-1 rounded-md border border-[#D9D8D3] px-2 text-[13px]" />
            <button type="button" onClick={() => void csv()} disabled={!shown.length} className="inline-flex h-8 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[12px] disabled:opacity-40"><Icon name="download" />CSV</button>
          </div>
          <div className="max-h-[460px] overflow-auto"><ActivityFeed entries={shown} loading={loading} compact emptyMessage={q ? "ไม่พบประวัติที่ตรงคำค้น" : "ยังไม่มีประวัติ"} /></div>
        </div>
      )}
    </div>
  );
  const t = `คอมเมนต์ · ประวัติ — ${fileName}`;
  return phone ? <BottomSheet open={open} onClose={onClose} title={t}>{body}</BottomSheet> : <ERPModal open={open} onClose={onClose} title={t} size="md">{body}</ERPModal>;
}
