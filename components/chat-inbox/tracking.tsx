"use client";
/**
 * ห้องแชทรวม — แจ้งเลขพัสดุทางแชท (เจ้าของเลือกแบบ A: ได้เลขแล้ว "รอส่ง" → พนักงานกดส่งเอง · ระบบไม่ส่งเอง)
 *   TrackingNoticeActions = ปุ่มในแผงลูกค้า (ออเดอร์ที่สร้างจากแชท) · TrackingQueueModal = คิวรวมทุกห้อง (ปุ่ม "เลขพัสดุรอส่ง")
 *   ส่ง = ถามยืนยันก่อนเสมอ (ส่งถึงลูกค้าแล้วดึงกลับไม่ได้) · LINE นับโควตา 1 · Facebook/IG เกิน 24 ชม. = คัดลอกไปส่งเอง
 *   API: GET/POST /api/chat/tracking
 * ของกลาง: ERPModal · ConfirmDialog · CopyButton · state-views · useToast · Icon
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { CopyButton } from "@/components/copy-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { trackingOf } from "@/lib/parcel-tracking";
import { CHAT_CHANNEL_INFO, TRACKING_NOTICE_LABEL, carrierKeyOf, renderTrackingMessage, type TrackingNotice } from "@/lib/chat/rules";
import type { ChatChannel } from "@/lib/chat/types";
import { ChannelIcon, CustomerAvatar } from "./shared";

const NOTICE_CLASS: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800", sent: "bg-emerald-100 text-emerald-800", failed: "bg-rose-100 text-rose-700", skipped: "bg-slate-100 text-slate-600",
};

export function NoticeChip({ notice }: { notice: TrackingNotice | null | undefined }) {
  if (!notice) return null;
  return <span className={`rounded px-1.5 text-[11px] ${NOTICE_CLASS[notice.status] ?? NOTICE_CLASS.skipped}`}>{TRACKING_NOTICE_LABEL[notice.status] ?? notice.status}</span>;
}

/** เรียก POST /api/chat/tracking */
async function postNotice(orderId: string, action: "send" | "skip" | "reopen"): Promise<{ ok: boolean; error: string | null; via?: string | null }> {
  try {
    const r = await apiFetch("/api/chat/tracking", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ order_id: orderId, action }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string | null; via?: string | null };
    return { ok: !!j.ok, error: j.error ?? (j.ok ? null : "ทำรายการไม่สำเร็จ"), via: j.via };
  } catch { return { ok: false, error: "เชื่อมต่อไม่ได้ — เช็กอินเทอร์เน็ตแล้วลองใหม่" }; }
}

/** ข้อความแจ้งเลขพัสดุ (ใช้ร่วมกับหลังบ้าน — renderTrackingMessage) */
export const trackingMessageOf = (template: string, o: { order_no: string | null; carrier?: string | null; tracking_no: string | null }, customer: string | null) =>
  renderTrackingMessage(template, {
    customer, order_no: o.order_no, carrier: o.carrier ?? null, tracking: o.tracking_no,
    track_url: trackingOf(carrierKeyOf(o.carrier), o.tracking_no)?.url ?? null,
  });

/** ปุ่ม ส่ง / ไม่ส่ง / คัดลอก ของออเดอร์ 1 ใบ */
export function TrackingNoticeActions({ orderId, notice, message, channel, windowClosed, canSend, onDone }: {
  orderId: string; notice: TrackingNotice | null | undefined; message: string; channel: ChatChannel;
  /** Facebook/IG เกิน 24 ชม. = ส่งไม่ได้ */
  windowClosed?: boolean; canSend: boolean; onDone: () => void;
}) {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!notice) return null;
  const run = async (action: "send" | "skip" | "reopen") => {
    setBusy(true);
    const r = await postNotice(orderId, action);
    setBusy(false); setConfirm(false);
    if (!r.ok) { toast.error(r.error ?? "ทำรายการไม่สำเร็จ"); onDone(); return; }
    if (action === "send") toast.success(r.via === "push" ? "ส่งเลขพัสดุแล้ว · นับโควตา OA 1 ข้อความ" : "ส่งเลขพัสดุให้ลูกค้าแล้ว");
    else if (action === "skip") toast.undo("ไม่ส่งเลขพัสดุใบนี้แล้ว", async () => { await postNotice(orderId, "reopen"); onDone(); });
    onDone();
  };
  const open = notice.status === "pending" || notice.status === "failed";
  return (
    <div className="mt-1 space-y-1">
      <div className="flex flex-wrap items-center gap-1">
        <NoticeChip notice={notice} />
        {notice.status === "failed" && notice.error && <span className="text-[11px] text-rose-700">{notice.error}</span>}
        {notice.status === "sent" && notice.by && <span className="text-[11px] text-slate-400">โดย {notice.by}</span>}
      </div>
      {open && canSend && (
        <div className="flex flex-wrap items-center gap-1">
          {windowClosed
            ? <span className="text-[11px] text-amber-800">{CHAT_CHANNEL_INFO[channel].label} ส่งได้แค่ใน 24 ชม. หลังลูกค้าทักล่าสุด — คัดลอกไปส่งเอง</span>
            : <button type="button" disabled={busy} onClick={() => setConfirm(true)}
                className="inline-flex h-7 items-center gap-1 rounded-md bg-indigo-600 px-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50">
                <Icon value="i:truck-delivery" /> ส่งเลขพัสดุ
              </button>}
          <CopyButton value={message} label="คัดลอกข้อความ" />
          <button type="button" disabled={busy} onClick={() => void run("skip")} className="h-7 rounded-md px-2 text-xs text-slate-500 hover:bg-slate-100">ไม่ส่ง</button>
        </div>
      )}
      {notice.status === "skipped" && canSend && (
        <button type="button" disabled={busy} onClick={() => void run("reopen")} className="text-[11px] text-blue-700 hover:underline">กลับไปรอส่ง</button>
      )}
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void run("send")} loading={busy}
        title="ส่งเลขพัสดุให้ลูกค้า?" confirmText="ส่งเลย"
        message={<div className="space-y-2 text-sm">
          <p>ข้อความนี้จะส่งถึงลูกค้าทาง {CHAT_CHANNEL_INFO[channel].label} — <b>ส่งแล้วดึงกลับไม่ได้</b>{channel === "line" ? " · นับโควตา OA 1 ข้อความ" : ""}</p>
          <pre className="whitespace-pre-wrap rounded-md bg-slate-50 p-2 font-sans text-xs text-slate-700">{message}</pre>
        </div>} />
    </div>
  );
}

type QueueRow = {
  order_id: string; order_no: string | null; tracking_no: string | null; carrier: string | null; notice: TrackingNotice | null;
  conversation: { id: string; channel: ChatChannel; customer_name: string | null; customer_avatar: string | null; brand_name: string | null } | null;
  message: string; window_closed: boolean;
};

/** คิวเลขพัสดุที่รอส่งให้ลูกค้า (ทุกห้อง) */
export function TrackingQueueModal({ open, onClose, canSend, onOpenChat, onChanged }: {
  open: boolean; onClose: () => void; canSend: boolean; onOpenChat: (convId: string) => void; onChanged?: () => void;
}) {
  const [view, setView] = useState<"open" | "sent">("open");
  const [rows, setRows] = useState<QueueRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await apiFetch(`/api/chat/tracking?status=${view}`);
      const j = (await r.json()) as { data?: QueueRow[]; error?: string | null };
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setRows(j.data ?? []);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [view]);
  useEffect(() => { if (open) { setRows(null); void load(); } }, [open, load]);

  return (
    <ERPModal open={open} onClose={onClose} title="เลขพัสดุรอส่งให้ลูกค้า" size="lg"
      description="ออเดอร์ที่สร้างจากแชท พอได้เลขพัสดุจะมารอที่นี่ — กดส่งทีละใบ (ระบบไม่ส่งเอง)">
      <div className="mb-3 flex gap-1">
        {([["open", "รอส่ง / ส่งไม่สำเร็จ"], ["sent", "ส่งแล้ว"]] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setView(k)}
            className={`rounded-full border px-3 py-1 text-xs ${view === k ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      {error && !rows ? <ErrorState title="โหลดคิวไม่สำเร็จ" hint={error} onRetry={() => void load()} />
        : !rows ? <LoadingState label="กำลังโหลด…" />
          : rows.length === 0 ? <EmptyState icon={<Icon value="i:truck-delivery" />} title={view === "open" ? "ไม่มีเลขพัสดุรอส่ง" : "ยังไม่มีที่ส่งแล้ว"} hint="ออเดอร์ต้องสร้างจากปุ่ม สร้างออเดอร์จากแชทนี้ ในห้องแชท" />
            : (
              <ul className="space-y-2">
                {rows.map((r) => (
                  <li key={r.order_id} className="rounded-lg border border-slate-200 p-2.5">
                    <div className="flex items-center gap-2">
                      {r.conversation && <CustomerAvatar name={r.conversation.customer_name} src={r.conversation.customer_avatar} size={32} />}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-sm text-slate-800">
                          {r.conversation && <ChannelIcon channel={r.conversation.channel} size={13} />}
                          <span className="truncate">{r.conversation?.customer_name ?? "ลูกค้า"}</span>
                          <span className="text-xs text-slate-400">· {r.conversation?.brand_name ?? ""}</span>
                        </div>
                        <div className="text-xs text-slate-500"><span className="font-mono">{r.order_no}</span> · {r.carrier ?? "ขนส่ง"} {r.tracking_no}</div>
                      </div>
                      {r.conversation && (
                        <button type="button" onClick={() => onOpenChat(r.conversation!.id)} className="shrink-0 rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">เปิดแชท</button>
                      )}
                    </div>
                    {r.conversation && (
                      <TrackingNoticeActions orderId={r.order_id} notice={r.notice} message={r.message} channel={r.conversation.channel}
                        windowClosed={r.window_closed} canSend={canSend} onDone={() => { void load(); onChanged?.(); }} />
                    )}
                  </li>
                ))}
              </ul>
            )}
    </ERPModal>
  );
}
