"use client";

/** 🖼 อัลบั้มชิ้นส่วน (รูปที่ตัดเป็นชิ้นแล้ว เช่น Coquette Elements): เลือกอัลบั้ม → กดวางบนภาพ
 *   อ่านอัลบั้มจากคลังไฟล์กลาง · อัลบั้มที่ชื่อมี element / ชิ้นส่วน / ตกแต่ง ขึ้นก่อน เพิ่มอัลบั้มใหม่ชื่อแบบนี้แล้วเจอเอง · จำอัลบั้มที่เลือกล่าสุดในเครื่อง */
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { ImageDropBox, useUploadResize } from "@/components/upload-resize";
import { useUserPref } from "@/lib/use-user-pref";
import { pieceBlob, uploadPicture } from "./cut-photo";
import { BTN, IN } from "./detail-parts";

type Album = { id: string; name: string; count: number; group?: string | null };
type Piece = { id: string; title: string | null; r2_key: string | null };
const PAGE = 60, LAST = "erp-studio-piece-album";
export const isPieceAlbum = (name: string) => /element|ชิ้นส่วน|ตกแต่ง/i.test(name);
const get = async (url: string) => { const r = await apiFetch(url), j = await r.json(); if (!r.ok || j.error) throw new Error("load"); return j; };

/** จำว่าให้ตัดพื้นหลังรูปที่โยนมาไหม (ใช้ร่วมกับการโยนลงบนภาพ) */
export const usePieceCut = () => useUserPref<boolean>("studio-piece-cut", true, (v) => (typeof v === "boolean" ? v : null));

export function AlbumPieces({ disabled, onAdd }: { disabled: boolean; onAdd: (key: string, label: string) => Promise<void> }) {
  const t = useT(), toast = useToast(), [albums, setAlbums] = useState<Album[] | null>(null), [id, setId] = useState(""), [rows, setRows] = useState<Piece[]>([]), [more, setMore] = useState(false);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading"), [busy, setBusy] = useState<string | null>(null), [again, setAgain] = useState(0), seq = useRef(0);
  const rz = useUploadResize("gift_card", { initial: 2400 }), [cut, setCut] = usePieceCut(), [saving, setSaving] = useState<string | null>(null), now = useRef(id); now.current = id;
  useEffect(() => {
    let on = true; setState("loading");
    get("/api/assets/collections").then((j) => {
      if (!on) return;
      const list = ((j.data ?? []) as Album[]).filter((a) => a.count > 0 || isPieceAlbum(a.name)), first = list.filter((a) => isPieceAlbum(a.name)).sort((a, b) => Number(/element/i.test(b.name)) - Number(/element/i.test(a.name)) || b.count - a.count);
      let last = ""; try { last = localStorage.getItem(LAST) ?? ""; } catch { /* ไม่มีที่จำ */ }
      setAlbums(list); setId((v) => v || (list.some((a) => a.id === last) ? last : first[0]?.id ?? "")); setState("ok");
    }).catch(() => { if (on) setState("error"); });
    return () => { on = false; };
  }, [again]);
  const load = async (offset: number) => {
    const my = ++seq.current; setState("loading");
    try {
      const got = ((await get(`/api/assets?${new URLSearchParams({ collection_id: id, type: "image", source: "all", limit: String(PAGE), offset: String(offset) })}`)).data ?? []) as Piece[];
      if (my !== seq.current) return;
      setRows((r) => (offset ? [...r, ...got.filter((x) => !r.some((y) => y.id === x.id))] : got)); setMore(got.length === PAGE); setState("ok");
    } catch { if (my === seq.current) setState("error"); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setRows([]); setMore(false); if (id) void load(0); }, [id, again]);
  const pick = (v: string) => { setId(v); try { localStorage.setItem(LAST, v); } catch { /* ไม่มีที่จำ */ } };
  const use = async (p: Piece) => {
    if (!p.r2_key) return;
    setBusy(p.id);
    try { await onAdd(p.r2_key, (p.title ?? "").replace(/\.\w{3,4}$/, "")); } catch { toast.error(t("วางรูปนี้ไม่ได้ ลองใหม่ หรือเลือกชิ้นอื่น", "Couldn't place this picture. Try again or pick another")); } finally { setBusy(null); }
  };
  const drop = async (files: File[]) => {
    const d = await rz.resolve(), album = albums?.find((a) => a.id === id); if (!d || !album) return;
    const done: Piece[] = []; let fail = 0;
    for (let i = 0; i < files.length; i++) {
      setSaving(cut ? t(`กำลังตัดพื้นหลังและเก็บ ${i + 1} จาก ${files.length}`, `Cutting out and saving ${i + 1} of ${files.length}`) : t(`กำลังเก็บ ${i + 1} จาก ${files.length}`, `Saving ${i + 1} of ${files.length}`));
      const title = files[i].name.replace(/\.\w{3,4}$/, "");
      try { const x = await uploadPicture(await pieceBlob(files[i], cut, d), title, t("อัปโหลดไม่สำเร็จ", "Upload failed"), album.id); done.push({ id: x.id, title, r2_key: x.key }); } catch { fail++; }
    }
    setSaving(null);
    if (fail) toast.error(t(`เก็บไม่สำเร็จ ${fail} รูป ลองใหม่ หรือปิด "ตัดพื้นหลัง"`, `${fail} picture(s) failed. Try again, or turn off the background removal`));
    if (!done.length) return;
    if (now.current === album.id) setRows((r) => [...done, ...r.filter((x) => !done.some((y) => y.id === x.id))]);
    toast.undo(t(`เก็บเข้า "${album.name}" แล้ว ${done.length} รูป กดรูปเพื่อวางบนภาพ`, `${done.length} picture(s) saved to "${album.name}". Press one to place it`), async () => {
      const r = await apiFetch("/api/assets/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove_from", asset_ids: done.map((x) => x.id), collection_id: album.id }) });
      if (!r.ok) { toast.error(t("เอาออกจากอัลบั้มไม่สำเร็จ", "Couldn't take them out of the album")); return; }
      setRows((c) => c.filter((x) => !done.some((y) => y.id === x.id)));
    });
  };
  const option = (a: Album) => <option key={a.id} value={a.id}>{a.group ? `${a.group} · ` : ""}{a.name} ({a.count})</option>, pieces = albums?.filter((a) => isPieceAlbum(a.name)) ?? [], rest = albums?.filter((a) => !isPieceAlbum(a.name)) ?? [];
  return (
    <section className="space-y-2">
      <select className={IN} value={id} disabled={!albums} onChange={(e) => pick(e.target.value)} aria-label={t("เลือกอัลบั้ม", "Pick an album")}>
        {!id && <option value="">{t("เลือกอัลบั้ม", "Pick an album")}</option>}
        {pieces.length > 0 && <optgroup label={t("อัลบั้มชิ้นส่วน", "Element albums")}>{pieces.map(option)}</optgroup>}
        {rest.length > 0 && <optgroup label={t("อัลบั้มอื่น", "Other albums")}>{rest.map(option)}</optgroup>}
      </select>
      {id && <div className="space-y-1">
        <ImageDropBox compact rz={rz} busy={!!saving} disabled={!albums} onFiles={(f) => void drop(f)} title={saving ?? t("โยนรูปเก็บเข้าอัลบั้มนี้ (Ctrl+V ได้)", "Drop pictures into this album (or Ctrl+V)")} />
        {saving && <p className="text-[12px] text-violet-700">{saving}</p>}
        <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-600"><input type="checkbox" className="accent-violet-600" checked={cut} onChange={(e) => setCut(e.target.checked)} /> {t("ตัดพื้นหลังให้อัตโนมัติ", "Remove backgrounds automatically")}</label>
      </div>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">{rows.filter((p) => p.r2_key).map((p) => { const name = (p.title ?? "").replace(/\.\w{3,4}$/, ""); return (
        <button key={p.id} type="button" disabled={disabled || !!busy} onClick={() => void use(p)} title={name} aria-label={t(`วาง ${name}`, `Place ${name}`)} className="flex aspect-square items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-1.5 hover:border-violet-400 disabled:opacity-50">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r2ImageUrl(p.r2_key, 200) ?? ""} alt="" loading="lazy" className={`h-full w-full object-contain ${busy === p.id ? "opacity-40" : ""}`} /></button>); })}</div>
      {state === "error" ? <p className="text-[12px] text-rose-600">{t("โหลดอัลบั้มไม่สำเร็จ", "Couldn't load the album")} <button type="button" className="underline" onClick={() => setAgain((n) => n + 1)}>{t("ลองใหม่", "Retry")}</button></p>
        : state === "loading" ? <p className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</p>
        : id && !rows.length ? <p className="text-[12px] text-slate-500">{t("อัลบั้มนี้ไม่มีรูป", "No pictures in this album")}</p>
        : more && <button type="button" className={`${BTN} w-full justify-center`} onClick={() => void load(rows.length)}>{t("ดูเพิ่ม", "Show more")}</button>}
    </section>
  );
}
