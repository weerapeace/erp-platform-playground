"use client";
/**
 * 📥 ส่วน "ไฟล์จากลูกค้า" ในหน้าใบสั่งขาย — อัลบั้มที่ผูกใบนี้ + อัลบั้มของลูกค้าคนนี้ที่ยังไม่ผูกใบไหน (กด "ผูกกับใบนี้")
 *   ไม่มีสิทธิ์ customer_files.view = ไม่แสดงเลย · ไม่มีไฟล์ = ไม่แสดง (ไม่รกหน้า)
 */
import { useCallback, useEffect, useState } from "react";
import nextDynamic from "next/dynamic";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { CustomerFileAlbumView } from "@/lib/customer-files-api";
import { CustomerFileAlbumCard } from "./album-card";
import { AlbumActionModals, patchAlbum, type AlbumAction } from "./album-actions";

const AssetDetailPopup = nextDynamic(() => import("@/components/asset-library").then((m) => m.AssetDetailPopup), { ssr: false });

export function CustomerFilesPanel({ soOrderId, partnerId }: { soOrderId: string; partnerId?: string | null }) {
  const { can } = useAuth();
  const toast = useToast();
  const allowed = can("customer_files.view");
  const [linked, setLinked] = useState<CustomerFileAlbumView[]>([]);
  const [loose, setLoose] = useState<CustomerFileAlbumView[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [asset, setAsset] = useState<string | null>(null);
  const [action, setAction] = useState<AlbumAction>(null);
  const [showLoose, setShowLoose] = useState(false);

  const load = useCallback(async () => {
    if (!allowed) return;
    const a = await apiFetch(`/api/customer-files?so=${soOrderId}&limit=30`).then((r) => r.json()).catch(() => ({}));
    setLinked(a.albums ?? []); setCanManage(!!a.can_manage);
    if (partnerId) {
      const b = await apiFetch(`/api/customer-files?partner=${partnerId}&limit=30`).then((r) => r.json()).catch(() => ({}));
      setLoose(((b.albums ?? []) as CustomerFileAlbumView[]).filter((x) => !x.so));
    } else setLoose([]);
  }, [allowed, soOrderId, partnerId]);
  useEffect(() => { void load(); }, [load]);

  const linkHere = async (al: CustomerFileAlbumView) => {
    try {
      await patchAlbum(al.id, { so_order_id: soOrderId });
      void load();
      toast.undo("ผูกอัลบั้มกับใบนี้แล้ว", async () => { await patchAlbum(al.id, { so_order_id: null }); void load(); });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ผูกไม่สำเร็จ"); }
  };

  if (!allowed || (!linked.length && !loose.length)) return null;
  const actions = {
    onRename: (x: CustomerFileAlbumView) => setAction({ kind: "rename", album: x }),
    onMoveCustomer: (x: CustomerFileAlbumView) => setAction({ kind: "customer", album: x }),
    onLinkOrder: (x: CustomerFileAlbumView) => setAction({ kind: "order", album: x }),
    onDelete: (x: CustomerFileAlbumView) => setAction({ kind: "delete", album: x }),
  };
  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-3 md:p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-[14px] font-semibold text-slate-800">📥 ไฟล์จากลูกค้า</h3>
        <span className="text-[12px] text-slate-500">{linked.length} อัลบั้มของใบนี้</span>
        <a href={`/master/assets?source=customer_files`} className="ml-auto text-[12px] text-indigo-600 hover:underline">เปิดในคลังไฟล์ →</a>
      </div>
      <div className="flex flex-col gap-2">
        {linked.map((a) => <CustomerFileAlbumCard key={a.id} a={a} compact canManage={canManage} onOpenFile={setAsset} {...actions} />)}
      </div>
      {loose.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowLoose((v) => !v)} className="text-[12px] font-medium text-slate-600 hover:underline">
            {showLoose ? "▾" : "▸"} ไฟล์อื่นของลูกค้าคนนี้ที่ยังไม่ผูกใบไหน ({loose.length})
          </button>
          {showLoose && (
            <div className="mt-2 flex flex-col gap-2">
              {loose.map((a) => (
                <div key={a.id}>
                  <CustomerFileAlbumCard a={a} compact canManage={canManage} onOpenFile={setAsset} {...actions} />
                  {canManage && <button type="button" onClick={() => void linkHere(a)} className="mt-1 h-8 rounded-lg border border-indigo-300 px-3 text-[12px] text-indigo-700 hover:bg-indigo-50">ผูกกับใบนี้</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <AlbumActionModals action={action} onClose={() => setAction(null)} onDone={() => void load()} />
      {asset && <AssetDetailPopup assetId={asset} onClose={() => setAsset(null)} onChanged={() => void load()} />}
    </section>
  );
}
