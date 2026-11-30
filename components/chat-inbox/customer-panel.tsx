"use client";
/**
 * ห้องแชทรวม — ช่องขวา: ลูกค้า · แบรนด์ · มอบหมาย (UserPicker กลาง) · จบห้อง/เปิดกลับ · สต็อกสินค้าที่คุย
 *   · ออเดอร์ของลูกค้า (ร้านค้าออนไลน์ · lib/chat/orders — ดูอย่างเดียว)
 * ของกลาง: UserPicker · Icon · useToast
 */
import { useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { UserPicker, type UserPickerValue } from "@/components/pickers";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { CHAT_CHANNEL_INFO, CHAT_TO_ORDER_CHANNEL, isUnanswered, replyWindowState, waitingText } from "@/lib/chat/rules";
import type { ChatTagDef } from "@/lib/chat/types";
import { ChannelIcon, CustomerAvatar, customerLabel, timeShort, type ChatDetail } from "./shared";
import { LineShopSection } from "./line-shop-section";
import { TagEditor } from "./tags";
import { TrackingNoticeActions, trackingMessageOf } from "./tracking";

// ฟอร์มสร้างออเดอร์ตัวเดียวกับศูนย์ออเดอร์ (โหลดเมื่อกดเท่านั้น)
const ManualOrderModal = dynamic(() => import("@/app/master/platform-orders/manual-order-modal").then((m) => m.ManualOrderModal), { ssr: false });

export function CustomerPanel({ detail, canAssign, canReply = false, onChanged, onClose, tagDefs = [], trackingTemplate = "", brands = [] }: {
  detail: ChatDetail;
  canAssign: boolean;
  /** ตอบแชตได้ = ยืนยันร้านให้ลูกค้าไลน์บริษัทได้ · ติดป้าย · ส่งเลขพัสดุ */
  canReply?: boolean;
  onChanged: () => void;
  onClose?: () => void;
  /** ป้ายที่ตั้งเอง (ค่าตั้งแชท) */
  tagDefs?: ChatTagDef[];
  /** ข้อความแจ้งเลขพัสดุที่ตั้งไว้ (ว่าง = มาตรฐาน) */
  trackingTemplate?: string;
  /** แบรนด์ (ฟอร์มสร้างออเดอร์) */
  brands?: { id: string; name: string }[];
}) {
  const c = detail.conversation;
  const toast = useToast();
  const canProblem = usePermission("order_ops.edit");
  const canCreateOrder = usePermission("platform_orders.manage");
  const orderChannel = CHAT_TO_ORDER_CHANNEL[c.channel];
  const [orderOpen, setOrderOpen] = useState(false);
  const windowClosed = replyWindowState(c.reply_until).state === "closed";
  const [busy, setBusy] = useState(false);

  const patch = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/chat/conversations/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string | null };
      if (j.ok) { toast.success(ok); onChanged(); } else toast.error(j.error || "บันทึกไม่สำเร็จ");
    } catch { toast.error("บันทึกไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(false); }
  };

  const assigned: UserPickerValue | null = c.assigned_to ? { id: c.assigned_to, code: null, name: c.assigned_name ?? "ผู้ใช้" } : null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto bg-white">
      <div className="flex items-start gap-3 border-b border-slate-100 p-4">
        <CustomerAvatar name={c.customer_name} src={c.customer_avatar} size={48} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold text-slate-800">{customerLabel(c)}</div>
          <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><ChannelIcon channel={c.channel} size={12} /> {CHAT_CHANNEL_INFO[c.channel].label}</div>
          <div className="text-xs text-slate-500">แบรนด์: {c.brand_name ?? "ยังไม่ระบุ"}</div>
          <div className="text-[11px] text-slate-400">ทักครั้งแรก {timeShort(c.created_at)}</div>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 xl:hidden" title="ปิด"><Icon value="i:x" /></button>
        )}
      </div>

      <section className="space-y-1.5 border-b border-slate-100 px-4 py-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">ป้ายลูกค้า</h3>
        <TagEditor conversationId={c.id} tags={c.tags ?? []} defs={tagDefs} canEdit={canReply} onChanged={onChanged} />
      </section>

      {c.channel === "line" && <LineShopSection conversationId={c.id} canDecide={canReply} />}

      <section className="space-y-2 border-b border-slate-100 p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">สถานะ</h3>
          {isUnanswered(c)
            ? <span className="rounded bg-amber-100 px-1.5 text-[11px] text-amber-800">{waitingText(c.waiting_since)}</span>
            : c.status === "done" ? <span className="rounded bg-emerald-100 px-1.5 text-[11px] text-emerald-800">จบแล้ว</span>
              : <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-600">ตอบแล้ว</span>}
        </div>
        {canAssign ? (
          <>
            <div>
              <div className="mb-1 text-xs text-slate-600">คนรับผิดชอบ</div>
              <UserPicker value={assigned} disabled={busy} placeholder="ยังไม่มีคนรับ — เลือก…" disableCreate
                onChange={(v) => void patch({ action: "assign", user_id: v?.id ?? null }, v ? `มอบให้ ${v.name} แล้ว` : "เอาคนรับผิดชอบออกแล้ว")} />
            </div>
            {c.status === "open"
              ? <button type="button" disabled={busy} onClick={() => void patch({ action: "status", status: "done" }, "จบห้องนี้แล้ว")}
                  className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-md bg-emerald-600 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
                  <Icon value="i:circle-check" /> จบแล้ว (ไม่ต้องตอบต่อ)
                </button>
              : <button type="button" disabled={busy} onClick={() => void patch({ action: "status", status: "open" }, "เปิดห้องกลับแล้ว")}
                  className="inline-flex h-9 w-full items-center justify-center gap-1 rounded-md border border-slate-200 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                  <Icon value="i:refresh" /> เปิดห้องกลับ
                </button>}
            <p className="text-[11px] text-slate-400">ลูกค้าทักใหม่ = ห้องเปิดกลับเอง</p>
          </>
        ) : (
          <div className="text-xs text-slate-500">คนรับผิดชอบ: {c.assigned_name ?? "ยังไม่มี"}</div>
        )}
      </section>

      <section className="space-y-2 border-b border-slate-100 p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">สินค้าที่คุยในห้องนี้</h3>
        {detail.products.length === 0
          ? <p className="text-xs text-slate-400">ส่งการ์ดสินค้าในห้อง แล้วสต็อกจะขึ้นที่นี่</p>
          : <ul className="space-y-1.5">
            {detail.products.map((p) => (
              <li key={p.sku_id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate text-slate-700"><b className="font-medium">{p.code}</b> {p.name}</span>
                <span className={`shrink-0 rounded px-1.5 ${p.on_hand == null ? "bg-slate-100 text-slate-500" : p.on_hand > 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  {p.on_hand == null ? "ไม่รู้สต็อก" : p.on_hand > 0 ? `เหลือ ${p.on_hand.toLocaleString("th-TH")}` : "หมด"}
                </span>
              </li>
            ))}
          </ul>}
      </section>

      <section className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">ออเดอร์ของลูกค้า</h3>
          {/* ⚠️ เปิดเรื่องปัญหา (ส่งผิด/สินค้ามีปัญหา) — ดึงข้อความ+รูปห้องนี้ไปหน้า /order-ops/returns?tab=problems (2026-11-30) */}
          {canProblem && (
            <a href={`/order-ops/returns?tab=problems&chat=${c.id}${(detail.orders ?? []).length === 1 ? `&order=${detail.orders![0].id}` : ""}`} target="_blank" rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100">
              <Icon value="i:alert-triangle" /> สร้างเรื่องปัญหา
            </a>
          )}
        </div>
        {canCreateOrder && orderChannel && (
          <button type="button" onClick={() => setOrderOpen(true)}
            className="inline-flex h-8 w-full items-center justify-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 text-xs font-medium text-indigo-800 hover:bg-indigo-100">
            <Icon value="i:plus" /> สร้างออเดอร์จากแชทนี้
          </button>
        )}
        {(detail.orders ?? []).length === 0
          ? <p className="text-xs text-slate-400">
            {orderChannel ? "ยังไม่มีออเดอร์จากแชทนี้ — สร้างแล้วจะผูกกับห้องนี้ พอได้เลขพัสดุจะขึ้นปุ่มส่งเลขให้ลูกค้า"
              : c.channel === "shopee" ? "ยังไม่พบออเดอร์ของลูกค้าคนนี้ในร้านนี้ (ดูจากชื่อผู้ใช้ Shopee + ออเดอร์ที่แนบในแชท)"
                : "Lazada / TikTok ปิดบังชื่อผู้ซื้อ — จะเห็นเฉพาะออเดอร์ที่ลูกค้าแนบในแชท"}
          </p>
          : <ul className="space-y-1.5">
            {(detail.orders ?? []).map((o) => (
              <li key={o.id} className="rounded-md border border-slate-100 px-2 py-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono font-medium text-slate-800">{o.order_no}</span>
                  {o.total != null && <span className="shrink-0 text-slate-700">฿{o.total.toLocaleString("th-TH")}</span>}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                  {(o.platform_status || o.status) && <span className="rounded bg-slate-100 px-1.5 text-slate-700">{o.platform_status || o.status}</span>}
                  {o.ordered_at && <span>{timeShort(o.ordered_at)}</span>}
                  {o.tracking_no && <span className="truncate">พัสดุ {o.tracking_no}</span>}
                  {o.via === "message" && <span className="text-indigo-600">แนบในแชท</span>}
                  {o.via === "chat" && <span className="text-indigo-600">สร้างจากแชทนี้</span>}
                  {canProblem && (detail.orders ?? []).length > 1 && (
                    <a href={`/order-ops/returns?tab=problems&chat=${c.id}&order=${o.id}`} target="_blank" rel="noreferrer" className="ml-auto text-amber-700 underline">มีปัญหา</a>
                  )}
                </div>
                {o.via === "chat" && o.tracking_notice && (
                  <TrackingNoticeActions orderId={o.id} notice={o.tracking_notice} channel={c.channel} windowClosed={windowClosed && c.channel !== "line"}
                    message={trackingMessageOf(trackingTemplate, o, c.customer_name)} canSend={canReply} onDone={onChanged} />
                )}
              </li>
            ))}
          </ul>}
      </section>

      {orderOpen && orderChannel && (
        <ManualOrderModal brands={brands} defaultBrandId={c.brand_id ?? ""} onClose={() => setOrderOpen(false)}
          fromChat={{ conversationId: c.id, channel: orderChannel, customerName: c.customer_name }}
          onCreated={() => { setOrderOpen(false); onChanged(); }} />
      )}
    </div>
  );
}
