"use client";
/**
 * Vector Editor เซสชัน 11 — "ส่งให้ลูกค้าตรวจ": สร้างลิงก์อนุมัติ (รูปตัวอย่างจากหน้าที่เปิดอยู่) · คัดลอกลิงก์ · ส่งทางไลน์บริษัท (ยืนยันก่อน) · ดูผลลูกค้า · ยกเลิกลิงก์ (ย้อนได้)
 *   ข้อมูล: lib/vector-editor/approval.ts · หน้าลูกค้า: app/approve-design/[token]
 */
import { useCallback, useEffect, useState } from "react";
import { BottomSheet, ConfirmDialog, ERPModal } from "@/components/modal";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import {
  VECTOR_APPROVAL_STATUS, approvalExpired, cancelVectorApproval, createVectorApproval, listVectorApprovals, sendVectorApprovalLine, type VectorApprovalRow,
} from "@/lib/vector-editor/approval";

type Props = {
  open: boolean; phone: boolean; onClose: () => void;
  fileId: string; fileName: string; versionId: string | null; canEdit: boolean;
  /** ทำรูปตัวอย่างของหน้าที่เปิดอยู่แล้วอัปเป็นไฟล์ส่งออก → ชื่อไฟล์ */
  makeMockup: () => Promise<string>;
  /** ผลลูกค้าเปลี่ยนสถานะงานของไฟล์ → ให้หน้าโหลดไฟล์ใหม่ */
  onChanged?: () => void;
};

const fmt = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ApprovalModal({ open, phone, onClose, fileId, fileName, versionId, canEdit, makeMockup, onChanged }: Props) {
  const toast = useToast();
  const [rows, setRows] = useState<VectorApprovalRow[] | null>(null);
  const [title, setTitle] = useState(fileName);
  const [note, setNote] = useState("");
  const [days, setDays] = useState(14);
  const [pin, setPin] = useState("");
  const [watermark, setWatermark] = useState(true);
  const [download, setDownload] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [lineAsk, setLineAsk] = useState<VectorApprovalRow | null>(null);

  const load = useCallback(async () => {
    try { setRows(await listVectorApprovals(fileId)); } catch (e) { toast.error((e as Error).message); setRows([]); }
  }, [fileId, toast]);
  useEffect(() => { if (open) { setTitle(fileName); void load(); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    setBusy("กำลังทำรูปตัวอย่าง…");
    try {
      const name = await makeMockup();
      setBusy("กำลังสร้างลิงก์…");
      const r = await createVectorApproval(fileId, { mockup_file_name: name, version_id: versionId, title, note, expires_days: days, pin: pin || undefined, watermark, allow_download: download });
      setRows((x) => [r, ...(x ?? [])]);
      setNote(""); setPin("");
      if (r.url) { await navigator.clipboard.writeText(r.url).catch(() => {}); toast.success("สร้างลิงก์แล้ว และคัดลอกให้แล้ว — วางส่งลูกค้าได้เลย"); }
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const cancel = async (r: VectorApprovalRow) => {
    try {
      const u = await cancelVectorApproval(fileId, r.id);
      setRows((x) => x?.map((y) => (y.id === r.id ? { ...y, ...u } : y)) ?? null);
      toast.undo("ยกเลิกลิงก์แล้ว — ลูกค้าเปิดไม่ได้อีก", async () => { await cancelVectorApproval(fileId, r.id, true); await load(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const sendLine = async (r: VectorApprovalRow) => {
    setBusy("กำลังส่งไลน์…");
    try { const x = await sendVectorApprovalLine(fileId, r.id); toast.success(`ส่งลิงก์ทางไลน์บริษัทแล้ว ${x.sent} คน`); await load(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); setLineAsk(null); }
  };

  const body = (
    <div className="space-y-4 text-[13px]">
      {canEdit && (
        <section className="space-y-2 rounded-lg border border-[#E6E5E1] p-3">
          <div className="font-medium">สร้างลิงก์ใหม่ (รูปตัวอย่าง = หน้าที่เปิดอยู่ตอนนี้)</div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ชื่องานที่ลูกค้าเห็น" className="h-9 w-full rounded-md border border-[#D9D8D3] px-2" />
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="ข้อความถึงลูกค้า (ไม่บังคับ) เช่น ขนาดจริง 8×5 ซม. สีทอง" className="w-full rounded-md border border-[#D9D8D3] p-2" />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[#6B6B66]">ใช้ได้</span>
            {[3, 7, 14, 30].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={`h-7 rounded-full border px-2.5 ${days === d ? "border-[#2B55C8] bg-[#EEF3FF] text-[#2B55C8]" : "border-[#E6E5E1]"}`}>{d} วัน</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5"><span className="text-[#6B6B66]">รหัสเปิดดู</span><input value={pin} onChange={(e) => setPin(e.target.value.replace(/\s/g, "").slice(0, 12))} placeholder="ไม่ใส่ก็ได้" className="h-8 w-28 rounded-md border border-[#D9D8D3] px-2" /></label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={watermark} onChange={(e) => setWatermark(e.target.checked)} />ลายน้ำ "ตัวอย่าง"</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={download} onChange={(e) => setDownload(e.target.checked)} />ให้ดาวน์โหลดรูปได้</label>
          </div>
          <button type="button" disabled={!!busy} onClick={() => void create()} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#1C1C1B] px-3 font-medium text-white disabled:opacity-50"><Icon name="link" />{busy ?? "สร้างลิงก์ + คัดลอก"}</button>
          <p className="text-[11px] text-[#8A8984]">สร้างลิงก์ = ยังไม่ส่งถึงลูกค้า · ส่งเองด้วยการวางลิงก์ หรือกด "ส่งทางไลน์" (ต้องยืนยันก่อน)</p>
        </section>
      )}
      <section className="space-y-2">
        <div className="font-medium">ลิงก์ที่ส่งแล้ว</div>
        {rows == null ? <p className="text-[#8A8984]">กำลังโหลด…</p> : !rows.length ? <p className="text-[#8A8984]">ยังไม่เคยส่งให้ลูกค้าตรวจ</p> : rows.map((r) => {
          const dead = !!r.cancelled_at || approvalExpired(r);
          const st = VECTOR_APPROVAL_STATUS[r.status];
          return (
            <div key={r.id} className={`space-y-1.5 rounded-lg border border-[#E6E5E1] p-2.5 ${dead && r.status === "pending" ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <ToneChip tone={r.cancelled_at ? "neutral" : st.tone} dot>{r.cancelled_at ? "ยกเลิกแล้ว" : approvalExpired(r) && r.status === "pending" ? "หมดอายุ" : st.label}</ToneChip>
                <span className="min-w-0 flex-1 truncate font-medium">{r.title || fileName}</span>
                <span className="text-[11px] text-[#8A8984]">{fmt(r.created_at)} · {r.created_by_name ?? "—"}</span>
              </div>
              <div className="text-[11px] text-[#6B6B66]">
                เปิดดู {r.view_count} ครั้ง{r.last_viewed_at ? ` (ล่าสุด ${fmt(r.last_viewed_at)})` : ""} · หมดอายุ {fmt(r.expires_at)}{r.has_pin ? " · มีรหัส" : ""}{r.sent_line_at ? ` · ส่งไลน์แล้ว ${fmt(r.sent_line_at)}` : ""}
              </div>
              {r.decided_at && <div className="rounded-md bg-[#FAFAF8] p-2 text-[12px]">{r.customer_name ? `${r.customer_name}: ` : "ลูกค้า: "}{r.customer_comment || (r.status === "approved" ? "อนุมัติ" : "ขอแก้")} <span className="text-[#8A8984]">· {fmt(r.decided_at)}</span></div>}
              {canEdit && !dead && r.url && (
                <div className="flex flex-wrap gap-1">
                  <button type="button" onClick={() => { void navigator.clipboard.writeText(r.url!).then(() => toast.success("คัดลอกลิงก์แล้ว")); }} className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[11px]"><Icon name="copy" />คัดลอกลิงก์</button>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[11px]"><Icon name="eye" />ดูแบบที่ลูกค้าเห็น</a>
                  {r.can_line && r.status === "pending" && <button type="button" disabled={!!busy} onClick={() => setLineAsk(r)} className="inline-flex h-7 items-center gap-1 rounded-md border border-[#BFDCC3] px-2 text-[11px] text-[#2F6B3A]"><Icon name="send" />ส่งทางไลน์ลูกค้า</button>}
                  <button type="button" onClick={() => void cancel(r)} className="inline-flex h-7 items-center gap-1 rounded-md border border-[#E6E5E1] px-2 text-[11px] text-[#9B2C20]"><Icon name="x" />ยกเลิกลิงก์</button>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <ConfirmDialog open={!!lineAsk} onClose={() => setLineAsk(null)} onConfirm={() => lineAsk && void sendLine(lineAsk)} loading={busy === "กำลังส่งไลน์…"}
        title="ส่งลิงก์ทางไลน์บริษัท?" confirmText="ส่งเลย"
        message={`ระบบจะส่งข้อความพร้อมลิงก์ "${lineAsk?.title || fileName}" ไปหาลูกค้าทุกคนที่ผูกไลน์กับร้านนี้ — ส่งแล้วดึงกลับไม่ได้ (ยกเลิกลิงก์ได้ภายหลัง ลูกค้าจะเปิดไม่ได้)`} />
    </div>
  );
  const t = "ส่งให้ลูกค้าตรวจ / อนุมัติ";
  return phone ? <BottomSheet open={open} onClose={onClose} title={t}>{body}</BottomSheet> : <ERPModal open={open} onClose={() => { onClose(); onChanged?.(); }} title={t} size="md">{body}</ERPModal>;
}
