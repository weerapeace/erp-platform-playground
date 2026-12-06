"use client";
/**
 * 📥 กระดาน "ไฟล์จากลูกค้า" ในคลังไฟล์ (/master/assets?source=customer_files)
 *   ซ้าย = ลูกค้า (+ ยังไม่ระบุลูกค้า · ถังขยะ) · ขวา = อัลบั้ม (1 การส่ง = 1 อัลบั้ม) · ปุ่ม ⚙️ ตั้งค่า (ผูกกลุ่ม/ชนิดไฟล์/แจ้งเตือน/บันทึก)
 *   กดไฟล์ = เปิดป๊อปรายละเอียดของคลังกลาง (onOpenAsset) — ส่งมาจากหน้าคลัง กันโหลดซ้ำ
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { EmptyState, LoadingState, ErrorState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { CustomerFileAlbumView } from "@/lib/customer-files-api";
import { CustomerFileAlbumCard } from "./album-card";
import { AlbumActionModals, patchAlbum, type AlbumAction } from "./album-actions";
import { CustomerFilesSettingsModal } from "./settings-modal";

type Sidebar = { customers: { id: string; name: string; count: number }[]; unlinked: number; recent: number };
type Filter = { kind: "all" } | { kind: "unlinked" } | { kind: "trash" } | { kind: "customer"; id: string; name: string };

export function CustomerFilesBoard({ openAlbumId, openSetup, onOpenAsset, reloadKey }: { openAlbumId?: string | null; openSetup?: boolean; onOpenAsset: (assetId: string) => void; reloadKey?: number }) {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [albums, setAlbums] = useState<CustomerFileAlbumView[] | null>(null);
  const [side, setSide] = useState<Sidebar | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [action, setAction] = useState<AlbumAction>(null);
  const [setup, setSetup] = useState(!!openSetup);
  const [custQ, setCustQ] = useState("");
  const [focusAlbum, setFocusAlbum] = useState<string | null>(openAlbumId ?? null);

  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);

  const load = useCallback(async () => {
    setErr(null);
    const p = new URLSearchParams({ sidebar: "1", limit: "80" });
    if (focusAlbum) p.set("album", focusAlbum);
    else {
      if (filter.kind === "unlinked") p.set("unlinked", "1");
      if (filter.kind === "trash") p.set("trash", "1");
      if (filter.kind === "customer") p.set("partner", filter.id);
      if (term) p.set("q", term);
    }
    try {
      const r = await apiFetch(`/api/customer-files?${p}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setAlbums(j.albums ?? []); setSide(j.sidebar ?? null); setCanManage(!!j.can_manage);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [filter, term, focusAlbum]);
  useEffect(() => { void load(); }, [load, reloadKey]);

  const restore = async (a: CustomerFileAlbumView) => {
    try { await patchAlbum(a.id, { action: "restore" }); toast.success("กู้คืนอัลบั้มแล้ว"); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "กู้คืนไม่สำเร็จ"); }
  };

  const customers = useMemo(() => {
    const list = side?.customers ?? [];
    const t = custQ.trim().toLowerCase();
    return t ? list.filter((c) => c.name.toLowerCase().includes(t)) : list;
  }, [side, custQ]);

  const pick = (f: Filter) => { setFocusAlbum(null); setFilter(f); };
  const sideBtn = (active: boolean) => `flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] ${active ? "bg-indigo-50 font-semibold text-indigo-700" : "text-slate-600 hover:bg-slate-50"}`;
  const active = (k: Filter["kind"], id?: string) => !focusAlbum && filter.kind === k && (k !== "customer" || (filter.kind === "customer" && filter.id === id));
  const noData = side && !side.customers.length && !side.unlinked && filter.kind === "all" && !term && !focusAlbum;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
      {/* ซ้าย: ลูกค้า — มือถือเป็นแถบเลื่อนแนวนอน */}
      <aside className="shrink-0 md:w-56">
        <div className="flex gap-1.5 overflow-x-auto pb-1 md:flex-col md:gap-0.5 md:overflow-visible">
          <button type="button" onClick={() => pick({ kind: "all" })} className={`${sideBtn(active("all"))} shrink-0 md:shrink`}><Icon name="folder" /> ทั้งหมด{side?.recent ? <span className="ml-auto rounded-full bg-indigo-600 px-1.5 text-[10px] text-white">{side.recent} ใหม่</span> : null}</button>
          <button type="button" onClick={() => pick({ kind: "unlinked" })} className={`${sideBtn(active("unlinked"))} shrink-0 md:shrink`}><Icon name="warning" /> ยังไม่ระบุลูกค้า{side?.unlinked ? <span className="ml-auto rounded-full bg-amber-500 px-1.5 text-[10px] text-white">{side.unlinked}</span> : null}</button>
          <div className="hidden px-1 pt-2 md:block">
            <input value={custQ} onChange={(e) => setCustQ(e.target.value)} placeholder="ค้นหาลูกค้า…" className="h-8 w-full rounded-lg border border-slate-200 px-2 text-[12px]" />
          </div>
          <div className="flex gap-1.5 md:mt-1 md:max-h-[50vh] md:flex-col md:gap-0.5 md:overflow-y-auto">
            {customers.map((c) => (
              <button key={c.id} type="button" onClick={() => pick({ kind: "customer", id: c.id, name: c.name })} className={`${sideBtn(active("customer", c.id))} shrink-0 md:shrink`}>
                <span className="truncate">{c.name}</span><span className="ml-auto text-[11px] text-slate-400">{c.count}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => pick({ kind: "trash" })} className={`${sideBtn(active("trash"))} shrink-0 md:mt-2 md:shrink`}><Icon name="trash" /> ถังขยะ</button>
        </div>
      </aside>

      {/* ขวา: อัลบั้ม */}
      <section className="min-w-0 flex-1">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <input value={q} onChange={(e) => { setQ(e.target.value); setFocusAlbum(null); }} placeholder="ค้นหาชื่ออัลบั้ม / ข้อความลูกค้า / คนส่ง…" className="h-9 w-full rounded-lg border border-slate-300 pl-8 pr-2 text-[13px]" />
            <span className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400"><Icon name="search" /></span>
          </div>
          {focusAlbum && <button type="button" onClick={() => setFocusAlbum(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-[13px] text-slate-600">ดูทั้งหมด</button>}
          <button type="button" onClick={() => setSetup(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-[13px] text-slate-700 hover:bg-slate-50"><Icon name="settings" /> ตั้งค่า / ผูกกลุ่ม</button>
        </div>
        {filter.kind === "trash" && !focusAlbum && <p className="mb-2 text-[12px] text-slate-500">อัลบั้มที่ลบแล้ว — กด ⋯ → กู้คืน</p>}
        {err ? <ErrorState title="โหลดไฟล์จากลูกค้าไม่สำเร็จ" hint={err} onRetry={() => void load()} />
          : albums === null ? <LoadingState label="กำลังโหลด…" variant="cards" />
          : noData ? (
            <EmptyState icon="📥" title="ยังไม่มีไฟล์จากลูกค้า"
              hint="เชิญบอทไลน์บริษัทเข้ากลุ่มแชตลูกค้า แล้วผูกกลุ่มกับลูกค้าในหน้าตั้งค่า — ลูกค้าส่งไฟล์เมื่อไหร่ จะมาอยู่ที่นี่เอง"
              action={{ label: "ดูวิธีตั้งค่า", onClick: () => setSetup(true) }} />
          ) : !albums.length ? <EmptyState icon="🔍" title="ไม่พบอัลบั้ม" hint="ลองเปลี่ยนคำค้นหรือเลือกลูกค้าอื่น" />
          : (
            <div className="flex flex-col gap-3">
              {albums.map((a) => (
                <CustomerFileAlbumCard key={a.id} a={a} canManage={canManage} highlight={a.id === focusAlbum} onOpenFile={onOpenAsset}
                  onRename={(x) => setAction({ kind: "rename", album: x })} onMoveCustomer={(x) => setAction({ kind: "customer", album: x })}
                  onLinkOrder={(x) => setAction({ kind: "order", album: x })} onDelete={(x) => setAction({ kind: "delete", album: x })} onRestore={restore} />
              ))}
            </div>
          )}
      </section>

      <AlbumActionModals action={action} onClose={() => setAction(null)} onDone={() => void load()} />
      {setup && <CustomerFilesSettingsModal canManage={canManage} onClose={() => { setSetup(false); void load(); }} />}
    </div>
  );
}
