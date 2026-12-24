"use client";
/**
 * SampleAlbumNamesDialog — พิมพ์ชื่อรุ่นที่ลูกค้าเห็นของทุกอัลบั้มในหน้าเดียว (เจ้าของเลือกข้อ 1 · 2026-12-24)
 *   ปกอัลบั้ม + ชื่อไทย/อังกฤษ · Enter = ช่องถัดไป · บันทึกทั้งหมดครั้งเดียว · ลบชื่อ = ลบข้อความในช่อง · ย้อนกลับได้
 *   ไม่ได้พิมพ์ = ใช้ชื่อรุ่นที่เชื่อมไว้ (ตัวจางในช่อง) · ไม่มีอีก = ลูกค้าเห็น "ชุดที่ N" · ไม่แตะชื่ออัลบั้มภายใน
 * ของกลาง: ERPModal · Choice · SaveButton · AlbumCover · toast.undo
 * API /api/sample-gallery/names · คู่มือ docs/sample-customer-gallery.md
 */
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { AlbumCover } from "@/components/album-cover";
import { Choice } from "@/components/choice";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { ALBUM_NAME_MAX, type AlbumName, type AlbumNameRow } from "@/lib/sample-gallery";
import type { SkuMatchTarget } from "./sku-match-dialog";

type Filter = "none" | "all";
type Edit = { name: string; name_en: string };
async function call<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const r = await apiFetch("/api/sample-gallery/names", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.error) throw new Error(j?.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}
const saved = (r: AlbumNameRow): Edit => ({ name: r.name ?? "", name_en: r.name_en ?? "" });

export function SampleAlbumNamesDialog({ target, brandName, canEdit, onClose }: {
  /** null = ปิด · albumIds ว่าง = ทุกอัลบั้มของแบรนด์ */
  target: SkuMatchTarget | null;
  brandName: string | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useT(), toast = useToast();
  const [board, setBoard] = useState<{ ready: boolean; rows: AlbumNameRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(async () => {
    if (!target) return;
    setError(null);
    try { setBoard(await call("POST", { brand_id: target.brandId, album_ids: target.albumIds })); } catch (e) { setError((e as Error).message); }
  }, [target]);
  useEffect(() => { setBoard(null); setEdits({}); setFilter("all"); void load(); }, [load]);

  const rows = useMemo(() => board?.rows ?? [], [board]);
  const nameless = rows.filter((r) => !r.name && !r.linked);
  const shown = filter === "all" ? rows : nameless;
  const changed = rows.filter((r) => { const e = edits[r.album_id], s = saved(r); return !!e && (e.name.trim() !== s.name || e.name_en.trim() !== s.name_en); });

  const store = async (items: AlbumName[]): Promise<AlbumName[]> => {
    const { before } = await call<{ before: AlbumName[] }>("PATCH", { brand_id: target!.brandId, items });
    const now = new Map(items.map((i) => [i.album_id, { name: i.name?.trim() || i.name_en?.trim() || null, name_en: i.name_en?.trim() || null }]));
    setBoard((b) => b && { ...b, rows: b.rows.map((r) => ({ ...r, ...now.get(r.album_id) })) });
    setEdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => !now.has(id))));
    return before;
  };
  const save = async () => {
    if (!changed.length) return;
    try {
      const before = await store(changed.map((r) => ({ album_id: r.album_id, ...edits[r.album_id] })));
      toast.undo(t(`บันทึกแล้ว ${before.length} ชื่อ`, `${before.length} names saved`), async () => {
        try { await store(before); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
      }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { toast.error((e as Error).message); }
  };
  // Enter = ช่องภาษาเดียวกันของชุดถัดไป
  const next = (e: KeyboardEvent<HTMLInputElement>, lang: string) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const all = [...document.querySelectorAll<HTMLInputElement>(`input[data-album-name="${lang}"]`)];
    all[all.indexOf(e.currentTarget) + 1]?.focus();
  };

  const input = (r: AlbumNameRow, key: keyof Edit) => {
    const th = key === "name", e = edits[r.album_id] ?? saved(r);
    return (
      <input value={e[key]} maxLength={ALBUM_NAME_MAX} disabled={!canEdit || !board?.ready} data-album-name={key} aria-label={`${r.label} · ${th ? t("ชื่อรุ่น", "Model name") : t("ชื่ออังกฤษ", "English name")}`}
        placeholder={(th ? r.linked : r.linked_en) ?? (th ? t("ชื่อรุ่น", "Model name") : t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)"))}
        onChange={(ev) => setEdits((x) => ({ ...x, [r.album_id]: { ...e, [key]: ev.target.value } }))} onKeyDown={(ev) => next(ev, key)}
        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus:border-violet-400 focus:outline-none disabled:bg-slate-50 max-sm:h-11 max-sm:text-base" />
    );
  };

  return (
    <ERPModal open={!!target} onClose={onClose} size="xl" storageKey="sample-album-names" hasUnsavedChanges={changed.length > 0}
      title={brandName ? t(`ชื่อรุ่นที่ลูกค้าเห็น · ${brandName}`, `Names customers see · ${brandName}`) : t("ชื่อรุ่นที่ลูกค้าเห็น", "Names customers see")}
      description={t("ชุดที่ยังไม่มีชื่อ ลูกค้าจะเห็นเป็น \"ชุดที่ 1, 2, 3…\"", "Sets without a name show as \"Set 1, 2, 3…\"")}
      footer={canEdit && board?.ready ? <div className="flex items-center justify-end gap-3"><span className="text-[13px] text-slate-500">{t(`แก้ ${changed.length} ชื่อ`, `${changed.length} changed`)}</span><SaveButton onSave={save} disabled={!changed.length} label={t("บันทึกทั้งหมด", "Save all")} /></div> : undefined}>
      {error ? <ErrorState title={t("โหลดรายการไม่สำเร็จ", "Could not load the list")} hint={error} onRetry={() => void load()} /> : !board ? <LoadingState className="py-10" /> : (
        <div className="space-y-3">
          {!board.ready && <p className="rounded-lg bg-amber-50 p-3 text-[13px] text-amber-800">{t("ยังบันทึกชื่อไม่ได้ ระบบยังไม่ได้เพิ่มที่เก็บข้อมูล", "Names can't be saved yet. Storage has not been added.")}</p>}
          <Choice use="one" value={filter} onChange={setFilter} options={[{ key: "all", label: t("ทั้งหมด", "All"), count: rows.length }, { key: "none", label: t("ยังไม่มีชื่อ", "No name yet"), count: nameless.length }] satisfies { key: Filter; label: string; count: number }[]} />
          {!shown.length ? <EmptyState title={rows.length ? t("ตั้งชื่อครบทุกชุดแล้ว", "Every set has a name") : t("ยังไม่มีอัลบั้มที่มีรูป", "No albums with photos yet")} /> : (
            <div className="grid gap-2 lg:grid-cols-2">
              {shown.map((r) => (
                <div key={r.album_id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-2 [contain-intrinsic-size:auto_118px] [content-visibility:auto]">
                  <div className="w-[128px] shrink-0 overflow-hidden rounded-lg"><AlbumCover keys={r.keys} total={r.total} /></div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {input(r, "name")}{input(r, "name_en")}
                    <p className="truncate text-[12px] text-slate-500" title={r.label}>{r.label} · {t(`${r.total} รูป`, `${r.total} photos`)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </ERPModal>
  );
}
