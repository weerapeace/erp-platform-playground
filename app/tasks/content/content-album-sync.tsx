"use client";
/**
 * ซิงก์รูปโพสต์ ↔ อัลบั้ม Contents — ส่วนของป๊อปโพสต์ (เจ้าของเลือก 2026-12-14 ข้อ 1-8 · เซิร์ฟเวอร์ lib/content-album-post-sync)
 *
 *   useContentAlbumSync() → ปุ่ม "เลือกจากอัลบั้ม" + ช่องติ๊ก "เก็บรูปที่อัปเข้าอัลบั้ม" (จำในเครื่อง ค่าเริ่มติ๊ก)
 *     afterUpload(attId)  เรียกหลังอัป/เพิ่มรูป-วิดีโอในโพสต์ → เก็บเข้าอัลบั้มของโพสต์
 *                          โพสต์ยังไม่มีอัลบั้ม → ถามครั้งเดียว: เลือกอัลบั้ม หรือสร้างใหม่ชื่อตามโพสต์ (ข้อ 5)
 *     albumKeys            รูป/วิดีโอในอัลบั้ม (r2_key + drive:<id>) → ป้าย "อัลบั้ม" บนรูปในโพสต์ (ข้อ 7)
 *   ดึงจากอัลบั้มแล้ว → แจ้งมุมจอมีปุ่ม "ย้อนกลับ" (ข้อ 8) · เอารูปออกจากโพสต์ไม่แตะอัลบั้ม (ข้อ 6 · ฝั่ง API)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { apiFetch } from "@/lib/api";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast, type ToastVariant } from "@/components/toast";
import { listContentAlbums, getContentAlbum } from "@/components/asset-library/contents/api";
import type { ContentAlbum } from "@/lib/content-albums-server";
import { deleteContentAttachment } from "../data";

const AssetPicker = dynamic(() => import("@/components/asset-picker").then((m) => m.AssetPicker), { ssr: false });

const SYNC_PREF = "erp.content.albumSync";

async function call<T>(contentId: string, body: Record<string, unknown>): Promise<T> {
  const res = await apiFetch(`/api/creative-content/${contentId}/album`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => null) as { data?: T; error?: string } | null;
  if (!res.ok || !j || j.error) throw new Error(j?.error || `HTTP ${res.status}`);
  return j.data as T;
}

type Ask = { mode: "upload"; pending: string[] } | { mode: "pick" };

export function useContentAlbumSync(p: {
  contentId: string; albumId: string | null; title: string; brandId: string | null;
  existingKeys: string[]; reloadPost: () => void | Promise<void>; reloadAttachments: () => void | Promise<void>;
  pushToast: (type: ToastVariant, m: string) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [syncOn, setSyncOnState] = useState(true);
  useEffect(() => { try { if (localStorage.getItem(SYNC_PREF) === "0") setSyncOnState(false); } catch { /* ignore */ } }, []);
  const setSyncOn = (v: boolean) => { setSyncOnState(v); try { localStorage.setItem(SYNC_PREF, v ? "1" : "0"); } catch { /* ignore */ } };

  // อัลบั้มของโพสต์ (ถามแล้วเลือก = ใช้ทันที ไม่ต้องรอโหลดโพสต์ใหม่)
  const [albumId, setAlbumId] = useState<string | null>(p.albumId);
  useEffect(() => { setAlbumId(p.albumId); }, [p.albumId]);
  const albumRef = useRef(albumId); albumRef.current = albumId;

  // ไฟล์ในอัลบั้ม → ป้าย "อัลบั้ม" บนรูปในโพสต์
  const [albumKeys, setAlbumKeys] = useState<Set<string>>(new Set());
  const [albumName, setAlbumName] = useState<string | null>(null);
  const loadAlbum = useCallback(async () => {
    if (!albumRef.current) { setAlbumKeys(new Set()); setAlbumName(null); return; }
    try {
      const a = await getContentAlbum(albumRef.current);
      const s = new Set<string>();
      for (const f of a.files) { if (f.r2_key) s.add(f.r2_key); if (f.drive_file_id) s.add(`drive:${f.drive_file_id}`); }
      setAlbumKeys(s); setAlbumName(a.name);
    } catch { setAlbumKeys(new Set()); }
  }, []);
  useEffect(() => { void loadAlbum(); }, [albumId, loadAlbum]);

  const [ask, setAsk] = useState<Ask | null>(null);
  const askedRef = useRef(false);   // ถาม "เก็บเข้าอัลบั้มไหน" ครั้งเดียวต่อการเปิดป๊อป (กด "ไม่เก็บ" = ไม่ถามซ้ำ)
  const [pickerOpen, setPickerOpen] = useState(false);

  const syncNow = useCallback(async (attIds: string[]) => {
    let added = 0;
    for (const id of attIds) {
      try { const r = await call<{ added: boolean }>(p.contentId, { op: "sync", attachment_id: id }); if (r.added) added++; }
      catch (e) { p.pushToast("error", t(`เก็บเข้าอัลบั้มไม่สำเร็จ: ${(e as Error).message}`, `Couldn't save to album: ${(e as Error).message}`)); }
    }
    if (added) { p.pushToast("success", t(`เก็บเข้าอัลบั้มแล้ว ${added} ไฟล์`, `Saved ${added} file(s) to the album`)); void loadAlbum(); }
  }, [p, t, loadAlbum]);

  /** เรียกหลังเพิ่มรูป/วิดีโอในโพสต์ (ไฟล์แนบที่สร้างแล้ว) */
  const afterUpload = useCallback((attIds: (string | null | undefined)[]) => {
    const ids = attIds.filter((x): x is string => !!x);
    if (!ids.length || !syncOn) return;
    if (albumRef.current) { void syncNow(ids); return; }
    if (askedRef.current) return;
    setAsk((cur) => cur?.mode === "upload" ? { mode: "upload", pending: [...cur.pending, ...ids] } : { mode: "upload", pending: ids });
  }, [syncOn, syncNow]);

  const chooseAlbum = async (choice: { albumId: string } | "create") => {
    const cur = ask; setAsk(null); askedRef.current = true;
    try {
      const r = choice === "create"
        ? await call<{ album_id: string; name?: string }>(p.contentId, { op: "create" })
        : await call<{ album_id: string; name?: string }>(p.contentId, { op: "link", album_id: choice.albumId });
      albumRef.current = r.album_id; setAlbumId(r.album_id);
      void p.reloadPost();
      if (choice === "create") p.pushToast("success", t(`สร้างอัลบั้ม "${r.name ?? p.title}" แล้ว`, `Album "${r.name ?? p.title}" created`));
      if (cur?.mode === "upload") await syncNow(cur.pending);
      else setPickerOpen(true);
    } catch (e) { p.pushToast("error", (e as Error).message); }
  };

  const openPicker = () => { if (albumRef.current) setPickerOpen(true); else setAsk({ mode: "pick" }); };

  const onPicked = async (assets: { id: string }[]) => {
    setPickerOpen(false);
    const aid = albumRef.current;
    if (!aid || !assets.length) return;
    try {
      const r = await call<{ attachment_ids: string[]; skipped: number }>(p.contentId, { op: "pick", album_id: aid, asset_ids: assets.map((a) => a.id) });
      await p.reloadAttachments();
      if (!r.attachment_ids.length) { p.pushToast("info", t("รูปที่เลือกอยู่ในโพสต์แล้ว (หรือไม่ได้อยู่ในอัลบั้มนี้)", "Those files are already in the post (or not in this album)")); return; }
      const msg = t(`ดึงจากอัลบั้ม ${r.attachment_ids.length} ไฟล์${r.skipped ? ` · ข้าม ${r.skipped} (มีแล้ว)` : ""}`, `Added ${r.attachment_ids.length} file(s) from the album${r.skipped ? ` · ${r.skipped} skipped (already in)` : ""}`);
      toast.undo(msg, async () => {
        for (const id of r.attachment_ids) await deleteContentAttachment(p.contentId, id).catch(() => {});
        await p.reloadAttachments();
      }, { label: t("ย้อนกลับ", "Undo") });
    } catch (e) { p.pushToast("error", (e as Error).message); }
  };

  const bar = (
    <div className="mb-2 flex items-center gap-2 flex-wrap">
      <button type="button" onClick={openPicker} title={t("เลือกรูป/วิดีโอจากอัลบั้ม Contents มาใส่โพสต์ (ไม่ก๊อปไฟล์ซ้ำ)", "Pick photos/videos from the Contents album (no duplicate copies)")}
        className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-100">
        <Icon name="library" size={13} />{t("เลือกจากอัลบั้ม", "Pick from album")}
      </button>
      <label className="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer" title={t("รูป/วิดีโอที่อัปในโพสต์นี้ จะเก็บเข้าอัลบั้มด้วย (ไฟล์เดียวกัน ไม่ก๊อปซ้ำ)", "Photos/videos uploaded in this post are also saved to the album (same file, no copy)")}>
        <input type="checkbox" checked={syncOn} onChange={(e) => setSyncOn(e.target.checked)} className="accent-violet-600" />
        <span className="truncate">{albumId
          ? t(`เก็บรูปที่อัปเข้าอัลบั้ม “${albumName ?? "…"}” ด้วย`, `Also save uploads to album “${albumName ?? "…"}”`)
          : t("เก็บรูปที่อัปเข้าอัลบั้มด้วย (ถามว่าอัลบั้มไหนตอนอัปรูปแรก)", "Also save uploads to an album (asks which on first upload)")}</span>
      </label>
    </div>
  );

  const ui = (
    <>
      {ask && <AskAlbumModal mode={ask.mode} title={p.title} brandId={p.brandId} onClose={() => { if (ask.mode === "upload") askedRef.current = true; setAsk(null); }} onChoose={chooseAlbum} />}
      {pickerOpen && albumId && (
        <AssetPicker open multiple kinds={["image", "video"]} defaultCollectionId={albumId} markedKeys={p.existingKeys}
          title={t("เลือกจากอัลบั้ม", "Pick from album")} contextLabel={albumName ?? undefined}
          onClose={() => setPickerOpen(false)} onSelect={(rows) => void onPicked(rows)} />
      )}
    </>
  );

  return { bar, ui, afterUpload, albumKeys, albumId };
}

/** ถามเลือกอัลบั้ม (โพสต์ยังไม่มีอัลบั้ม) — อัลบั้มแบรนด์เดียวกันขึ้นก่อน · ค้นชื่อได้ · หรือสร้างใหม่ชื่อตามโพสต์ */
function AskAlbumModal({ mode, title, brandId, onClose, onChoose }: {
  mode: "upload" | "pick"; title: string; brandId: string | null; onClose: () => void; onChoose: (c: { albumId: string } | "create") => void;
}) {
  const t = useT();
  const [albums, setAlbums] = useState<ContentAlbum[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => { listContentAlbums().then(setAlbums).catch((e) => { setErr((e as Error).message); setAlbums([]); }); }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (albums ?? []).filter((a) => !s || a.name.toLowerCase().includes(s) || (a.brand_name ?? "").toLowerCase().includes(s))
      .sort((a, b) => Number(b.brand_id === brandId) - Number(a.brand_id === brandId)).slice(0, 60);
  }, [albums, q, brandId]);
  return (
    <ERPModal open size="sm" onClose={onClose}
      title={mode === "upload" ? t("เก็บรูปที่อัปเข้าอัลบั้มไหน?", "Which album should uploads go to?") : t("เลือกอัลบั้มของโพสต์นี้", "Pick this post's album")}
      description={t("โพสต์นี้ยังไม่ได้ผูกอัลบั้ม — เลือกครั้งเดียว ต่อไปรูปจะเข้าอัลบั้มนี้", "This post has no album yet — choose once and uploads go there")}
      footer={<button type="button" onClick={onClose} className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">{mode === "upload" ? t("ไม่เก็บเข้าอัลบั้ม", "Don't save to an album") : t("ยกเลิก", "Cancel")}</button>}>
      <div className="space-y-2">
        <button type="button" onClick={() => onChoose("create")}
          className="w-full flex items-center gap-2 rounded-lg border border-dashed border-violet-300 bg-violet-50 px-3 py-2 text-left text-sm text-violet-800 hover:bg-violet-100">
          <Icon name="add" size={14} /><span className="min-w-0 truncate">{t(`สร้างอัลบั้มใหม่ชื่อ “${title || "โพสต์"}”`, `Create a new album “${title || "Post"}”`)}</span>
        </button>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่ออัลบั้ม", "Search albums")} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm" />
        {albums === null ? <p className="py-4 text-center text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
          : err ? <p className="text-xs text-rose-600">{err}</p>
          : list.length === 0 ? <p className="py-4 text-center text-xs text-slate-400">{t("ไม่พบอัลบั้ม — กดสร้างใหม่ด้านบน", "No albums found — create one above")}</p>
          : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-100">
              {list.map((a) => (
                <button key={a.id} type="button" onClick={() => onChoose({ albumId: a.id })} className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50">
                  <Icon name="library" size={14} className="text-slate-400" />
                  <span className="min-w-0 flex-1 truncate">{a.name}</span>
                  {a.brand_name && <span className="shrink-0 text-[10px] text-slate-400">{a.brand_name}</span>}
                  <span className="shrink-0 text-[10px] text-slate-400">{a.file_count} {t("ไฟล์", "files")}</span>
                </button>
              ))}
            </div>
          )}
      </div>
    </ERPModal>
  );
}
