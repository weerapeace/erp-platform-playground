"use client";
/**
 * ถังขยะสินค้าบนร้าน (?view=trash ในหน้าสินค้าบนร้าน) — ข้อ 3 + 5 (เจ้าของเลือก 2026-12-03)
 *   ทุกรายการที่ลบจากระบบ: ชื่อ · รหัส · ใครลบ · เมื่อไหร่ · ดูสำเนาก่อนลบ (ดาวน์โหลดเป็นไฟล์ได้) · TikTok กดกู้คืนได้
 *   เฉพาะผู้มีสิทธิ์ products.platforms.delete · ข้อมูล GET /api/platform-catalog/listing-remove · ของกลาง: MiniTable · ERPModal · state-views · useListingRemove
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { REMOVE_CAPS, isRemoveShop } from "@/lib/platform-listing-remove";
import { useListingRemove } from "./listing-remove";

type TrashRow = {
  id: string; listing_id: string; platform_code: string; external_product_id: string | null; title: string | null; parent_code: string | null;
  deleted_by_name: string | null; deleted_at: string; recoverable: boolean; restored_at: string | null; price: number | null;
};
type TrashFull = TrashRow & { listing_snapshot: Record<string, unknown> | null; live_snapshot: unknown };

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "—");

export function ListingTrashView({ platformId, brandId, where }: { platformId: string; brandId: string; where: string }) {
  const [rows, setRows] = useState<TrashRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<TrashFull | null>(null);
  const [viewBusy, setViewBusy] = useState(false);
  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch(`/api/platform-catalog/listing-remove?platform_id=${platformId}&brand_id=${brandId}`);
      const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` })) as { items?: TrashRow[]; error?: string };
      if (!r.ok || j.error) throw new Error(r.status === 401 || r.status === 403 ? "เฉพาะ admin ดูถังขยะได้" : j.error ?? `HTTP ${r.status}`);
      setRows(j.items ?? []);
    } catch (e) { setErr((e as Error).message); setRows([]); }
  }, [platformId, brandId]);
  useEffect(() => { setRows(null); void load(); }, [load]);
  const rm = useListingRemove(() => void load());

  const openSnap = async (id: string) => {
    setViewBusy(true);
    try {
      const j = await apiFetch(`/api/platform-catalog/listing-remove?trash_id=${id}`).then((r) => r.json()) as { item?: TrashFull | null };
      setView(j.item ?? null);
    } finally { setViewBusy(false); }
  };
  const download = (t: TrashFull) => {
    const blob = new Blob([JSON.stringify({ listing: t.listing_snapshot, shop_data: t.live_snapshot, deleted_at: t.deleted_at, deleted_by: t.deleted_by_name }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `ลบแล้ว-${t.platform_code}-${t.external_product_id ?? t.id}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!rm.canRemove) return <EmptyState title="เฉพาะ admin ดูถังขยะได้" hint="ถังขยะเก็บสำเนาสินค้าที่ลบออกจากร้านผ่านระบบ" className="py-8" />;
  if (err && !rows?.length) return <ErrorState title="โหลดถังขยะไม่สำเร็จ" hint={err} onRetry={() => void load()} className="py-8" />;
  if (!rows) return <LoadingState label="กำลังเปิดถังขยะ…" className="py-8" />;
  if (!rows.length) return <EmptyState title={`ยังไม่มีสินค้าที่ลบจากระบบบน ${where}`} hint="ลบสินค้าได้จากแถบติ๊กหลายรายการ ลิ้นชักสินค้า หรือหน้าสินค้าซ้ำ (เฉพาะ admin) — ทุกตัวที่ลบจะมาอยู่ที่นี่พร้อมสำเนา" className="py-8" />;

  const cols: MiniColumn<TrashRow>[] = [
    { key: "t", header: "สินค้าที่ลบ", width: "2fr", cell: (r) => (
      <div className="min-w-0">
        <div className="truncate" title={r.title ?? ""}>{r.title || "(ไม่มีชื่อ)"}</div>
        <div className="truncate font-mono text-[11px] text-slate-400">{r.parent_code ?? "ยังไม่จับคู่"} · #{r.external_product_id ?? "—"} · {isRemoveShop(r.platform_code) ? REMOVE_CAPS[r.platform_code].name : r.platform_code}</div>
      </div>
    ) },
    { key: "w", header: "ลบโดย", width: "1.2fr", cell: (r) => <div className="text-xs leading-tight"><div className="truncate">{r.deleted_by_name ?? "—"}</div><div className="text-slate-400">{when(r.deleted_at)}</div></div> },
    { key: "s", header: "สถานะ", width: "7rem", cell: (r) => (r.restored_at
      ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700" title={when(r.restored_at)}>กู้คืนแล้ว</span>
      : <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700">{r.recoverable ? "ลบแล้ว · กู้ได้" : "ลบแล้ว"}</span>) },
    { key: "a", header: "", width: "11rem", align: "right", cell: (r) => (
      <span className="inline-flex gap-1.5">
        <button type="button" disabled={viewBusy} onClick={() => void openSnap(r.id)} className="h-7 rounded-md border border-slate-200 px-2 text-xs text-slate-700 hover:bg-slate-50">ดูสำเนา</button>
        {r.recoverable && !r.restored_at && (
          <button type="button" disabled={rm.busy} onClick={() => rm.request("recover", [{ id: r.listing_id, title: r.title, externalId: r.external_product_id, code: r.parent_code, shop: "tiktok" }])}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-violet-200 px-2 text-xs text-violet-800 hover:bg-violet-50"><Icon name="history" />กู้คืน</button>
        )}
      </span>
    ) },
  ];
  const snapRaw = view?.listing_snapshot ?? null;
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">สินค้าที่ลบออกจาก {where} ผ่านระบบ ({rows.length.toLocaleString()} รายการล่าสุด) · ระบบเก็บสำเนาไว้ก่อนลบทุกตัว · Shopee/Lazada/LINE ลบแล้วกู้คืนไม่ได้ (ใช้สำเนาลงใหม่) · TikTok กู้คืนได้</p>
      <MiniTable rows={rows} columns={cols} rowKey={(r) => r.id} dense hideToolbar resizable storageKey="platform-listing-trash" emptyText="ไม่มีรายการ" />
      <ERPModal open={!!view} onClose={() => setView(null)} title="สำเนาก่อนลบ" size="md" storageKey="platform-listing-trash-snapshot"
        footer={view ? <div className="flex w-full justify-end gap-2"><button type="button" onClick={() => download(view)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="download" />ดาวน์โหลดสำเนา (.json)</button></div> : null}>
        {view && (
          <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-1.5 text-sm">
            <dt className="text-slate-500">ชื่อบนร้าน</dt><dd>{view.title ?? "—"}</dd>
            <dt className="text-slate-500">รหัสรุ่น</dt><dd className="font-mono">{view.parent_code ?? "ยังไม่จับคู่"}</dd>
            <dt className="text-slate-500">เลขบนร้าน</dt><dd className="font-mono">#{view.external_product_id ?? "—"}</dd>
            <dt className="text-slate-500">ราคาในระบบ</dt><dd>{snapRaw?.price != null ? `฿${Number(snapRaw.price).toLocaleString()}` : "—"}</dd>
            <dt className="text-slate-500">สถานะก่อนลบ</dt><dd>{String(snapRaw?.status ?? "—")}</dd>
            <dt className="text-slate-500">ลบโดย</dt><dd>{view.deleted_by_name ?? "—"} · {when(view.deleted_at)}</dd>
            <dt className="text-slate-500">ข้อมูลจากร้าน</dt><dd>{view.live_snapshot ? "เก็บไว้ครบ (ชื่อ รายละเอียด รูป ตัวเลือก ราคา) — กดดาวน์โหลดเพื่อดูทั้งหมด" : "ไม่มี (ดึงจากร้านไม่ได้ตอนลบ)"}</dd>
          </dl>
        )}
      </ERPModal>
      {rm.dialog}
    </div>
  );
}
