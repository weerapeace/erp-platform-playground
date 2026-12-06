"use client";
/**
 * 📥 การ์ดอัลบั้ม "ไฟล์จากลูกค้า" (1 การส่ง = 1 การ์ด) — ใช้ในคลังไฟล์ (CustomerFilesBoard) และหน้าใบสั่งขาย (CustomerFilesPanel)
 *   ไฟล์ใน Drive โชว์รูปย่อที่ Drive ทำให้ · ทำพรีวิวไม่ได้ = ไอคอนชนิดไฟล์ + ชื่อ + ขนาด
 *   กดไฟล์ = ป๊อปรายละเอียดของคลังกลาง (แท็ก/เปลี่ยนชื่อ/ย้าย/ลบลงถังขยะ) · เมนูอัลบั้ม: เปลี่ยนชื่อ · ย้ายลูกค้า · ผูกใบสั่งขาย · ลบ (ย้อนกลับได้)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { FileTypeIcon } from "@/components/file-type-icon";
import { fileSizeText, ITEM_STATUS_LABEL } from "@/lib/customer-files";
import type { CustomerFileAlbumView, CustomerFileItemView } from "@/lib/customer-files-api";

const timeText = (iso: string) => {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

function FileTile({ it, onOpen, compact }: { it: CustomerFileItemView; onOpen: (it: CustomerFileItemView) => void; compact?: boolean }) {
  const [broken, setBroken] = useState(!it.thumb);
  const waiting = it.status === "queued" || it.status === "processing";
  const tone = it.status === "failed" ? "text-rose-600" : it.status === "pending_drive" ? "text-amber-600" : "text-slate-400";
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white">
      <button type="button" onClick={() => it.asset_id && onOpen(it)} disabled={!it.asset_id}
        className={`flex w-full items-center justify-center bg-slate-50 ${compact ? "h-20" : "h-28"} enabled:hover:bg-slate-100`} title={it.name}>
        {!broken && it.thumb
          ? <img src={it.thumb} alt={it.name} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain" />
          : <FileTypeIcon ext={it.ext || "file"} size={compact ? 30 : 38} />}
      </button>
      <div className="px-2 py-1.5">
        <p className="truncate text-[11px] font-medium text-slate-700" title={it.name}>{it.name}</p>
        <p className={`flex items-center gap-1 truncate text-[10px] ${tone}`}>
          {fileSizeText(it.size)}{it.size ? " · " : ""}
          {waiting ? "กำลังเก็บ…" : it.storage === "drive" && it.status === "drive" ? "Drive" : ITEM_STATUS_LABEL[it.status] ?? it.status}
        </p>
        {it.drive_url && (
          <a href={it.drive_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex h-6 w-full items-center justify-center gap-1 rounded-md border border-slate-200 text-[10px] text-slate-600 hover:bg-slate-50">
            <Icon name="external" /> เปิดใน Google Drive
          </a>
        )}
      </div>
    </div>
  );
}

export function CustomerFileAlbumCard({ a, onOpenFile, canManage, onRename, onMoveCustomer, onLinkOrder, onDelete, onRestore, highlight, compact }: {
  a: CustomerFileAlbumView;
  onOpenFile: (assetId: string) => void;
  canManage: boolean;
  onRename?: (a: CustomerFileAlbumView) => void;
  onMoveCustomer?: (a: CustomerFileAlbumView) => void;
  onLinkOrder?: (a: CustomerFileAlbumView) => void;
  onDelete?: (a: CustomerFileAlbumView) => void;
  onRestore?: (a: CustomerFileAlbumView) => void;
  highlight?: boolean;
  compact?: boolean;
}) {
  const [menu, setMenu] = useState(false);
  const total = a.items.reduce((n, i) => n + (i.size ?? 0), 0);
  return (
    <div className={`rounded-xl border bg-white p-3 ${highlight ? "border-indigo-400 ring-2 ring-indigo-100" : a.partner ? "border-slate-200" : "border-amber-300"}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-slate-800">{a.title}</p>
          <p className="mt-0.5 text-[12px] text-slate-500">
            {timeText(a.started_at)}{a.sender_name ? ` · ${a.sender_name}` : ""}{a.group?.name ? ` · กลุ่ม "${a.group.name}"` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {a.so && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700">{a.so.order_no}</span>}
          {!a.partner && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">ยังไม่ระบุลูกค้า</span>}
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{a.items.length} ไฟล์{total ? ` · ${fileSizeText(total)}` : ""}</span>
          {canManage && (
            <div className="relative">
              <button type="button" onClick={() => setMenu((v) => !v)} className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50" aria-label="จัดการอัลบั้ม">⋯</button>
              {menu && (
                <div className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-[13px] shadow-lg" onMouseLeave={() => setMenu(false)}>
                  {a.deleted_at ? (
                    <button type="button" onClick={() => { setMenu(false); onRestore?.(a); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50"><Icon name="history" /> กู้คืนอัลบั้ม</button>
                  ) : (<>
                    <button type="button" onClick={() => { setMenu(false); onRename?.(a); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50"><Icon name="edit" /> เปลี่ยนชื่ออัลบั้ม</button>
                    <button type="button" onClick={() => { setMenu(false); onMoveCustomer?.(a); }} className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50"><Icon name="user" /> {a.partner ? "ย้ายไปลูกค้าอื่น" : "ระบุลูกค้า"}</button>
                    <button type="button" onClick={() => { setMenu(false); onLinkOrder?.(a); }} disabled={!a.partner} className="flex w-full items-center gap-2 px-3 py-1.5 enabled:hover:bg-slate-50 disabled:text-slate-300"><Icon name="link" /> ผูกใบสั่งขาย</button>
                    <button type="button" onClick={() => { setMenu(false); onDelete?.(a); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-rose-600 hover:bg-rose-50"><Icon name="trash" /> ลบอัลบั้ม (ลงถังขยะ)</button>
                  </>)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {a.message_text && <p className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 px-2.5 py-1.5 text-[12px] text-slate-600">💬 {a.message_text}</p>}
      <div className={`mt-2 grid gap-2 ${compact ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"}`}>
        {a.items.map((it) => <FileTile key={it.id} it={it} compact={compact} onOpen={(x) => x.asset_id && onOpenFile(x.asset_id)} />)}
      </div>
    </div>
  );
}
